"""동적 페이지 계약(pages.js, schema "pages-1") — 읽기 · 검증 · 모델.

- 파일: 데이터 폴더의 pages.js. `window.PG_PAGES = {…};`(JSON 문법) 또는 `window.PG_PAGES = JSON.parse("…");`
- 없으면 아무 일도 하지 않는다(결과 html = 기존 5페이지).
- 검증은 문제를 전부 모은다: 오류 = Issue(html 을 만들지 않음), 경고 = 문자열(result.warnings).
- 블록(Phase 1): figure · gallery · table · tabs(깊이 1). text 는 Phase 2(지금은 오류).
"""
from __future__ import annotations

import math
import os
import re
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import Optional, Tuple

from .errors import Issue
from .imageprobe import ImageProbe
from .jsdata import JsGlobalReader

PAGES_FILE = "pages.js"
GLOBAL_NAME = "PG_PAGES"
SCHEMA = "pages-1"
BUILTIN = ("sec-summary", "sec-analysis", "sec-check", "sec-pass", "sec-tables")
ICONS = ("table", "image", "doc", "chart", "grid")
KINDS = ("figure", "gallery", "table", "tabs")
INNER_KINDS = ("figure", "gallery", "table")       # 탭 안에 올 수 있는 블록(탭 안 탭 금지)
PHASE2_KINDS = ("text",)
IMG_DIR = "img"
IMG_EXTS = (".png", ".jpg", ".jpeg", ".webp")
ID_RE = re.compile(r"^[a-z][a-z0-9_-]{0,63}$")
FORMAT_RE = re.compile(r"^(#,##)?0(?:\.(0{1,10}))?(%)?$")   # 천 단위 쉼표 · 소수 자릿수 · 백분율
RESERVED_PREFIXES = ("rk-", "mxc-", "pglb-")       # 틀 · 런타임이 만드는 id 접두
SCHEME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:")
BAD_PATH_CHARS = re.compile(r"[\\?#%\x00-\x1f\x7f]")


@dataclass(frozen=True)
class ImageLimits:
    """이미지 상한(경고 / 오류). 개발망 결정 값 — 바꾸려면 PagesAnalyzer(limits=…)."""
    file_warn: int = 2 * 1024 * 1024
    file_error: int = 20 * 1024 * 1024
    pixels_warn: int = 24_000_000
    pixels_error: int = 100_000_000
    count_warn: int = 1000
    total_warn: int = 500 * 1024 * 1024


# ---------------------------------------------------------------- 모델(검증을 통과한 값만)
@dataclass(frozen=True)
class Figure:
    id: str
    title: str
    src: str
    alt: str
    caption: str
    w: Optional[int]                   # 표시 비율용(주어진 값 또는 머리에서 읽은 값, 모르면 None)
    h: Optional[int]
    thumb: str                         # "" = 없음


@dataclass(frozen=True)
class Column:
    key: str
    label: str
    type: str                          # num | text
    align: str                         # left | right | center
    decimals: Optional[int]            # format "0.00" → 2, 없으면 None(받은 값 그대로)
    unit: str
    group: bool = False                # "#,##0" → 천 단위 쉼표
    percent: bool = False              # "0.0%" → 값 × 100 + "%"
    own_bounds: bool = False           # 열에 lower/upper 가 있으면 표 단위 대신 그것을 씀
    lower: Optional[float] = None
    upper: Optional[float] = None


@dataclass(frozen=True)
class Block:
    kind: str
    id: str
    title: str
    open: bool
    figures: tuple = ()                # figure = 1개, gallery = n개
    columns_n: int = 4                 # gallery 열 수
    columns: tuple = ()                # table
    rows: tuple = ()
    page_size: int = 50
    lower: Optional[float] = None
    upper: Optional[float] = None
    dups: Optional[int] = None
    n: Optional[int] = None
    tabs: tuple = ()                   # tabs: ((탭 제목, (Block, …)), …)


@dataclass(frozen=True)
class Page:
    ref: str = ""                      # 내장 페이지면 그 id
    id: str = ""
    title: str = ""
    icon: str = "doc"
    blocks: tuple = ()


@dataclass(frozen=True)
class PagesModel:
    pages: tuple
    script_src: str                    # html 기준 pages.js 상대 경로(표 데이터용)


@dataclass
class PagesReport:
    issues: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    model: Optional[PagesModel] = None


# ---------------------------------------------------------------- 예약 id
def reserved_ids(template_texts) -> frozenset:
    """틀(body.html 등)에 이미 있는 id 전부."""
    out = set()
    for t in template_texts:
        out.update(re.findall(r'\bid="([^"{}]+)"', t))
    return frozenset(out)


# ---------------------------------------------------------------- 검증
class _Ctx:
    """분석 중 상태(문제 모음 · id 등록 · 이미지 사용 기록)."""

    def __init__(self, reserved):
        self.issues, self.warnings = [], []
        self.reserved = reserved
        self.ids = {}
        self.used = set()               # 확인된 이미지 실제 경로
        self.img_count = 0
        self.img_bytes = 0

    def err(self, rule, msg, where=""):
        self.issues.append(Issue(rule, msg, where))

    def warn(self, rule, msg, where=""):
        self.warnings.append(f"[{rule}] {msg}" + (f" ({where})" if where else ""))


class PagesAnalyzer:
    """pages.js 분석기. analyze() 는 예외를 내지 않는다(모두 PagesReport 에)."""
    PAGE_KEYS = {"id", "title", "icon", "blocks"}
    REF_KEYS = {"ref"}
    BLOCK_KEYS = {"kind", "id", "title", "open"}
    FIG_KEYS = {"src", "alt", "caption", "w", "h", "thumb"}
    GAL_KEYS = {"columns", "figures"}
    GAL_ITEM_KEYS = {"id", "title"} | FIG_KEYS
    TABLE_KEYS = {"columns", "rows", "pageSize", "lower", "upper", "dups", "n"}
    TABS_KEYS = {"tabs"}
    TAB_KEYS = {"title", "blocks"}
    COL_KEYS = {"key", "label", "type", "align", "format", "unit", "lower", "upper"}
    IGNORED = {"scroll": "이중 스크롤 금지(사용자 확정) - 모든 페이지는 본문 하나로 스크롤"}

    def __init__(self, limits: ImageLimits = ImageLimits(), probe: ImageProbe = None, reader: JsGlobalReader = None):
        self.limits, self.probe, self.reader = limits, probe or ImageProbe(), reader or JsGlobalReader()

    # ---- 진입점
    def analyze(self, data_root: Path, out_dir: Path, reserved: frozenset) -> PagesReport:
        path = Path(data_root) / PAGES_FILE
        rep = PagesReport()
        if not path.is_file():
            return rep
        c = _Ctx(reserved)
        try:
            doc = self.reader.read(path, GLOBAL_NAME)
        except (ValueError, OSError) as e:
            c.err("pages-readable", f"pages.js 를 읽을 수 없음: {e} - 형식은 window.{GLOBAL_NAME} = {{…}};(JSON 문법) "
                                    f"또는 window.{GLOBAL_NAME} = JSON.parse(\"…\");", str(path))
            rep.issues = c.issues
            return rep
        pages = self._doc(c, doc, Path(data_root), Path(out_dir))
        if pages is not None and not c.issues:
            self._image_totals(c, Path(data_root))
        rep.issues, rep.warnings = c.issues, c.warnings
        if not c.issues and pages is not None:
            rep.model = PagesModel(tuple(pages), self._rel(path, Path(out_dir)))
        return rep

    @staticmethod
    def _rel(path: Path, out_dir: Path) -> str:
        try:
            r = os.path.relpath(str(path), str(out_dir))
        except ValueError:
            return str(path)
        return str(PurePosixPath(*Path(r).parts))

    def _unknown(self, c, obj, allowed, where):
        for k in obj:
            if k in self.IGNORED:
                c.warn("pages-ignored", f"속성 {k} 는 받지 않아 무시됨: {self.IGNORED[k]}", where)
            elif k not in allowed:
                c.warn("pages-ignored", f"모르는 속성 {k} 무시됨", where)

    # ---- 문서 · 페이지
    def _doc(self, c, doc, root, out_dir):
        if doc.get("schema") != SCHEMA:
            c.err("pages-schema", f"schema 가 {doc.get('schema')!r} (기대 {SCHEMA!r})")
            return None
        pages = doc.get("pages")
        if not isinstance(pages, list) or not pages:
            c.err("pages-schema", "pages 는 길이 1 이상 리스트여야 함")
            return None
        self._unknown(c, doc, {"schema", "pages"}, "pages.js")
        out, seen_ref = [], {}
        for i, p in enumerate(pages):
            where = f"pages[{i}]"
            if not isinstance(p, dict):
                c.err("pages-fields", "페이지는 객체여야 함", where)
                continue
            if "ref" in p:
                ref = p.get("ref")
                if ref not in BUILTIN:
                    c.err("pages-refs", f"모르는 내장 페이지 ref {ref!r} (허용: {', '.join(BUILTIN)})", where)
                    continue
                if ref in seen_ref:
                    c.err("pages-refs", f"내장 페이지 {ref} 가 두 번 있음(pages[{seen_ref[ref]}] 와 중복)", where)
                    continue
                seen_ref[ref] = i
                self._unknown(c, p, self.REF_KEYS, where)
                out.append(Page(ref=ref))
            else:
                pg = self._page(c, p, where, root, out_dir)
                if pg is not None:
                    out.append(pg)
        for ref in BUILTIN:
            if ref not in seen_ref:
                c.err("pages-refs", f"내장 페이지 {ref} 가 없음 - 내장 5페이지는 각각 정확히 1번 {{\"ref\": \"{ref}\"}} 로 넣어야 함")
        return out

    def _id(self, c, value, where):
        if not isinstance(value, str) or not value:
            c.err("pages-ids", "id 가 없거나 빈 값", where)
            return None
        if not ID_RE.match(value):
            c.err("pages-ids", f"id {value!r} 형식 오류(소문자로 시작, 소문자 · 숫자 · _ · - 만, 최대 64자)", where)
            return None
        if value in c.reserved or value.startswith(RESERVED_PREFIXES):
            c.err("pages-ids", f"id {value!r} 는 html 틀이 이미 쓰는 id(또는 예약 접두 {', '.join(RESERVED_PREFIXES)})", where)
            return None
        if value in c.ids:
            c.err("pages-ids", f"id {value!r} 중복({c.ids[value]} 와 같음)", where)
            return None
        c.ids[value] = where
        return value

    @staticmethod
    def _title(c, value, where, what="title"):
        if not isinstance(value, str) or not value.strip():
            c.err("pages-fields", f"{what} 가 없거나 빈 문자열", where)
            return None
        return value.strip()

    def _page(self, c, p, where, root, out_dir):
        self._unknown(c, p, self.PAGE_KEYS, where)
        pid = self._id(c, p.get("id"), where + ".id")
        title = self._title(c, p.get("title"), where)
        icon = p.get("icon", "doc")
        if icon not in ICONS:
            c.err("pages-fields", f"모르는 icon {icon!r} (허용: {', '.join(ICONS)})", where)
        blocks = p.get("blocks")
        if not isinstance(blocks, list) or not blocks:
            c.err("pages-fields", "blocks 는 길이 1 이상 리스트여야 함 - 내용이 없는 페이지는 pages 에서 빼 주세요", where)
            blocks = []
        out = [self._block(c, b, f"{where}.blocks[{j}]", root, out_dir) for j, b in enumerate(blocks)]
        if pid is None or title is None or icon not in ICONS or any(b is None for b in out) or not out:
            return None
        return Page(id=pid, title=title, icon=icon, blocks=tuple(out))

    # ---- 블록
    def _block(self, c, b, where, root, out_dir, inner=False):
        if not isinstance(b, dict):
            c.err("pages-fields", "블록은 객체여야 함", where)
            return None
        kind = b.get("kind")
        if inner and kind == "tabs":
            c.err("pages-fields", "탭 안에 tabs 는 넣을 수 없음(깊이 1)", where)
            return None
        if kind in PHASE2_KINDS:
            c.err("pages-fields", f"kind {kind!r} 는 Phase 2 기능이라 이번 버전에서 지원하지 않음", where)
            return None
        if kind not in KINDS:
            c.err("pages-fields", f"모르는 kind {kind!r} (허용: {', '.join(KINDS)})", where)
            return None
        bid = self._id(c, b.get("id"), where + ".id")
        title = self._title(c, b.get("title"), where)
        op = b.get("open", True)
        if not isinstance(op, bool):
            c.err("pages-fields", "open 은 true/false", where)
        base = dict(kind=kind, id=bid, title=title, open=op is not False)
        if kind == "figure":
            self._unknown(c, b, self.BLOCK_KEYS | self.FIG_KEYS, where)
            fig = self._figure(c, b, where, root, out_dir, bid or "", title or "")
            ok = fig is not None
            res = dict(figures=(fig,) if ok else ())
        elif kind == "gallery":
            self._unknown(c, b, self.BLOCK_KEYS | self.GAL_KEYS, where)
            res, ok = self._gallery(c, b, where, root, out_dir)
        elif kind == "tabs":
            self._unknown(c, b, self.BLOCK_KEYS | self.TABS_KEYS, where)
            res, ok = self._tabs(c, b, where, root, out_dir)
        else:
            self._unknown(c, b, self.BLOCK_KEYS | self.TABLE_KEYS, where)
            res, ok = self._table(c, b, where)
        if not ok or bid is None or title is None or not isinstance(op, bool):
            return None
        return Block(**base, **res)

    def _tabs(self, c, b, where, root, out_dir):
        tabs = b.get("tabs")
        if not isinstance(tabs, list) or not tabs:
            c.err("pages-fields", "tabs 는 길이 1 이상 리스트여야 함", where)
            return {}, False
        ok, out = True, []
        for t, tab in enumerate(tabs):
            w = f"{where}.tabs[{t}]"
            if not isinstance(tab, dict):
                c.err("pages-fields", "탭은 {title, blocks} 객체여야 함", w)
                ok = False
                continue
            self._unknown(c, tab, self.TAB_KEYS, w)
            title = self._title(c, tab.get("title"), w)
            blocks = tab.get("blocks")
            if not isinstance(blocks, list) or not blocks:
                c.err("pages-fields", "탭의 blocks 는 길이 1 이상 리스트여야 함", w)
                ok = False
                continue
            inner = [self._block(c, x, f"{w}.blocks[{j}]", root, out_dir, inner=True) for j, x in enumerate(blocks)]
            if title is None or any(x is None for x in inner):
                ok = False
            else:
                out.append((title, tuple(inner)))
        return dict(tabs=tuple(out)), ok

    def _gallery(self, c, b, where, root, out_dir):
        cols = b.get("columns", 4)
        ok = True
        if not (isinstance(cols, int) and not isinstance(cols, bool) and 1 <= cols <= 6):
            c.err("pages-fields", f"gallery columns 는 1~6 정수여야 함: {cols!r}", where)
            ok = False
        figs = b.get("figures")
        if not isinstance(figs, list) or not figs:
            c.err("pages-fields", "gallery figures 는 길이 1 이상 리스트여야 함", where)
            return {}, False
        out = []
        for k, f in enumerate(figs):
            w = f"{where}.figures[{k}]"
            if not isinstance(f, dict):
                c.err("pages-fields", "figure 는 객체여야 함", w)
                ok = False
                continue
            self._unknown(c, f, self.GAL_ITEM_KEYS, w)
            fid = self._id(c, f.get("id"), w + ".id")
            t = f.get("title", "")
            if not isinstance(t, str):
                c.err("pages-fields", "title 은 문자열", w)
                ok = False
            fig = self._figure(c, f, w, root, out_dir, fid or "", t if isinstance(t, str) else "")
            if fig is None or fid is None:
                ok = False
            else:
                out.append(fig)
        return dict(figures=tuple(out), columns_n=cols if ok else 4), ok

    @staticmethod
    def _posint(v):
        return isinstance(v, int) and not isinstance(v, bool) and v > 0

    def _figure(self, c, f, where, root, out_dir, fid, title):
        ok = True
        alt = f.get("alt")
        if alt is None or (isinstance(alt, str) and not alt.strip()):
            c.warn("pages-images-meta", "alt 가 없음(대체 텍스트 권장)", where)
            alt = ""
        elif not isinstance(alt, str):
            c.err("pages-fields", "alt 는 문자열", where)
            ok = False
        cap = f.get("caption", "")
        if not isinstance(cap, str):
            c.err("pages-fields", "caption 은 문자열", where)
            ok = False
        w, h = f.get("w"), f.get("h")
        if (w is None) != (h is None):
            c.warn("pages-images-meta", "w · h 는 둘 다 있어야 해서 무시함(파일 머리에서 읽음)", where)
            w = h = None
        elif w is not None and not (self._posint(w) and self._posint(h)):
            c.err("pages-fields", f"w · h 는 양의 정수여야 함: {w!r} × {h!r}", where)
            ok = False
            w = h = None
        src = self._image(c, f.get("src"), where + ".src", root, out_dir, required=True)
        thumb = self._image(c, f.get("thumb"), where + ".thumb", root, out_dir, required=False) if "thumb" in f else ("", None)
        if src is None or thumb is None:
            return None
        src_path, real = src
        if real is not None:
            if w is None:
                w, h = real
            elif (w, h) != real:
                c.warn("pages-images-meta", f"w · h({w}×{h}) 가 실제 크기({real[0]}×{real[1]})와 다름 - 표시 비율은 w · h 기준", where)
        elif w is None:
            c.warn("pages-images-meta", "이미지 크기를 읽을 수 없어 4:3 상자로 표시함", where)
        self._pixels(c, w, h, where + ".src")
        if thumb[1] is not None:
            self._pixels(c, thumb[1][0], thumb[1][1], where + ".thumb")
        if not ok:
            return None
        return Figure(fid, title, src_path, alt, cap, w, h, thumb[0])

    def _pixels(self, c, w, h, where):
        if not w or not h:
            return
        px, L = w * h, self.limits
        if px > L.pixels_error:
            c.err("pages-images", f"픽셀 수 {w}×{h} = {px / 1e6:.1f}MP 가 상한 {L.pixels_error / 1e6:.0f}MP 초과", where)
        elif px > L.pixels_warn:
            c.warn("pages-images", f"픽셀 수 {w}×{h} = {px / 1e6:.1f}MP 가 {L.pixels_warn / 1e6:.0f}MP 초과", where)

    def _image(self, c, src, where, root, out_dir, required):
        """경로 규칙 · 존재 · 확장자 · 파일 크기. 통과하면 (src, (w,h) 또는 None), 실패하면 None."""
        if src is None or src == "":
            if required:
                c.err("pages-fields", "src 가 없음", where)
                return None
            return ("", None)
        if not isinstance(src, str):
            c.err("pages-fields", "경로는 문자열", where)
            return None
        bad = self._path_problem(src)
        if bad:
            c.err("pages-paths", f"{bad}: {src!r}", where)
            return None
        img_root = (root / IMG_DIR).resolve()
        target = (out_dir / src).resolve()
        try:
            target.relative_to(img_root)
        except ValueError:
            c.err("pages-paths", f"경로가 데이터 폴더의 {IMG_DIR}/ 아래가 아님(html 기준으로 풀어서 확인): {src!r}", where)
            return None
        ext = PurePosixPath(src).suffix.lower()
        if ext not in IMG_EXTS:
            c.err("pages-images", f"허용되지 않는 확장자 {ext or '(없음)'} (허용: {' '.join(IMG_EXTS)})", where)
            return None
        if not target.is_file():
            c.err("pages-images", f"이미지 파일이 없음: {src}", where)
            return None
        size = target.stat().st_size
        L = self.limits
        if size > L.file_error:
            c.err("pages-images", f"파일 크기 {size / 1048576:.1f}MB 가 상한 {L.file_error // 1048576}MB 초과", where)
            return None
        if size > L.file_warn and not where.endswith(".thumb"):
            c.warn("pages-images", f"파일 크기 {size / 1048576:.1f}MB 가 {L.file_warn // 1048576}MB 초과 - thumb(작은 미리보기) 제공 권장", where)
        elif size > L.file_warn:
            c.warn("pages-images", f"thumb 파일 크기 {size / 1048576:.1f}MB 가 {L.file_warn // 1048576}MB 초과", where)
        if target not in c.used:
            c.used.add(target)
            c.img_count += 1
            c.img_bytes += size
        return (src, self.probe.size(target))

    @staticmethod
    def _path_problem(src):
        if src.startswith("/") or re.match(r"^[A-Za-z]:[/\\]", src):
            return "절대 경로는 허용되지 않음"
        if SCHEME_RE.match(src):
            return "URL · 스킴(http: https: data: file: 등) 경로는 허용되지 않음"
        if BAD_PATH_CHARS.search(src):
            return "경로에 허용되지 않는 문자(\\ ? # % 제어문자)"
        parts = src.split("/")
        if ".." in parts:
            return "상위 폴더(..) 경로는 허용되지 않음"
        if any(p in ("", ".") for p in parts):
            return "빈 경로 조각 또는 . 은 허용되지 않음"
        return ""

    def _image_totals(self, c, root):
        L = self.limits
        if c.img_count > L.count_warn:
            c.warn("pages-images", f"리포트 이미지 {c.img_count}장이 {L.count_warn}장 초과")
        if c.img_bytes > L.total_warn:
            c.warn("pages-images", f"리포트 이미지 총용량 {c.img_bytes / 1048576:.0f}MB 가 {L.total_warn // 1048576}MB 초과")
        img_root = root / IMG_DIR
        if img_root.is_dir():
            unused = sorted(str(PurePosixPath(*p.relative_to(root).parts)) for p in img_root.rglob("*")
                            if p.is_file() and p.resolve() not in c.used)
            if unused:
                more = f" 외 {len(unused) - 5}개" if len(unused) > 5 else ""
                c.warn("pages-images-meta", f"pages.js 가 쓰지 않는 이미지 파일 {len(unused)}개: {', '.join(unused[:5])}{more}")

    # ---- 표
    @staticmethod
    def _num(v):
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)

    def _table(self, c, b, where):
        ok = True
        cols = b.get("columns")
        out_cols, keys = [], {}
        if not isinstance(cols, list) or not cols:
            c.err("pages-table", "columns 는 길이 1 이상 리스트여야 함", where)
            return {}, False
        for k, col in enumerate(cols):
            w = f"{where}.columns[{k}]"
            if not isinstance(col, dict):
                c.err("pages-table", "열은 {key, label, type, align, format, unit} 객체여야 함", w)
                ok = False
                continue
            self._unknown(c, col, self.COL_KEYS, w)
            key, label = col.get("key"), col.get("label")
            if not isinstance(key, str) or not key:
                c.err("pages-table", "key 가 없거나 빈 값", w)
                ok = False
            elif key in keys:
                c.err("pages-table", f"열 key {key!r} 중복(columns[{keys[key]}] 와 같음)", w)
                ok = False
            else:
                keys[key] = k
            if not isinstance(label, str):
                c.err("pages-table", "label 이 없음(문자열)", w)
                ok = False
            typ = col.get("type", "text")
            if typ not in ("num", "text"):
                c.err("pages-table", f"type 은 num · text: {typ!r}", w)
                ok = False
            align = col.get("align", "right" if typ == "num" else "left")
            if align not in ("left", "right", "center"):
                c.err("pages-table", f"align 은 left · right · center: {align!r}", w)
                ok = False
            fmt = col.get("format", "")
            dec, group, pct = None, False, False
            if not isinstance(fmt, str):
                c.err("pages-table", "format 은 문자열", w)
                ok = False
            elif fmt:
                m = FORMAT_RE.match(fmt)
                if m and typ == "num":
                    group, dec, pct = bool(m.group(1)), len(m.group(2) or ""), bool(m.group(3))
                elif m:
                    c.warn("pages-table-format", f"format {fmt!r} 는 num 열에만 적용 - 받은 값 그대로 표시", w)
                else:
                    c.warn("pages-table-format", f"format {fmt!r} 를 해석할 수 없음(지원: \"0\" \"0.00\" \"#,##0\" \"#,##0.0\" \"0.0%\" …) - 받은 값 그대로 표시", w)
            unit = col.get("unit", "")
            if not isinstance(unit, str):
                c.err("pages-table", "unit 은 문자열", w)
                ok = False
            own = "lower" in col or "upper" in col
            clo, chi = col.get("lower"), col.get("upper")
            for name, v in (("lower", clo), ("upper", chi)):
                if v is not None and not self._num(v):
                    c.err("pages-table", f"열 {name} 는 숫자 또는 null: {v!r}", w)
                    ok = False
            if own and typ != "num":
                c.warn("pages-table", "lower/upper 는 num 열에만 적용 - 무시됨", w)
            if ok:
                out_cols.append(Column(key, label, typ, align, dec, unit, group, pct, own, clo, chi))
        rows = b.get("rows")
        if not isinstance(rows, list) or not rows:
            c.err("pages-table", "rows 는 길이 1 이상 리스트여야 함 - 행이 없는 표는 블록에서 빼 주세요", where)
            return {}, False
        n = len(cols)
        bad_len, bad_cell = [], []
        for r, row in enumerate(rows):
            if not isinstance(row, list) or len(row) != n:
                bad_len.append(r)
                continue
            for v in row:
                if not (v is None or isinstance(v, str) or self._num(v)):
                    bad_cell.append(r)
                    break
        if bad_len:
            c.err("pages-table", f"행 길이 ≠ columns 길이 {n}: rows{self._few(bad_len)}", where)
            ok = False
        if bad_cell:
            c.err("pages-table", f"셀은 문자열 · 유한한 숫자 · null 만 허용: rows{self._few(bad_cell)}", where)
            ok = False
        ps = b.get("pageSize", 50)
        if not (isinstance(ps, int) and not isinstance(ps, bool) and 1 <= ps <= 1000):
            c.err("pages-table", f"pageSize 는 1~1000 정수: {ps!r}", where)
            ok = False
        lo, hi = b.get("lower"), b.get("upper")
        for name, v in (("lower", lo), ("upper", hi)):
            if v is not None and not self._num(v):
                c.err("pages-table", f"{name} 는 숫자 또는 null: {v!r}", where)
                ok = False
        meta = {}
        for name in ("dups", "n"):
            v = b.get(name)
            if v is not None and not (isinstance(v, int) and not isinstance(v, bool) and v >= 0):
                c.err("pages-table", f"{name} 는 0 이상 정수 또는 null: {v!r}", where)
                ok = False
            meta[name] = v
        if ok and (lo is not None or hi is not None):
            shared = [col.label for col in out_cols if col.type == "num" and not col.own_bounds]
            if len(shared) >= 2:
                c.warn("pages-table", f"표 단위 lower/upper 가 num 열 {len(shared)}개({', '.join(shared[:4])}) 모두에 적용됨 - "
                                      "열마다 범위가 다르면 열 객체에 lower/upper 를 넣으세요", where)
        if not ok:
            return {}, False
        return dict(columns=tuple(out_cols), rows=tuple(tuple(r) for r in rows), page_size=ps,
                    lower=lo, upper=hi, dups=meta["dups"], n=meta["n"]), True

    @staticmethod
    def _few(idx):
        s = ", ".join(f"[{i}]" for i in idx[:5])
        return s + (f" 외 {len(idx) - 5}개" if len(idx) > 5 else "")
