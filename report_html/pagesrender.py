"""동적 페이지 정적 렌더: 검증된 PagesModel → body.html 의 nav · 페이지 순서를 바꾸고 동적 페이지 html 을 써 넣는다.

- 내장 5페이지의 nav 항목 · 섹션은 틀(body.html)의 원문을 그대로 옮긴다(순서만 바뀜).
- 모든 문자열은 html 이스케이프한다. pages.js 에서 html 을 그대로 넣는 경로는 없다.
- 표는 첫 페이지(pageSize 행)만 html 에 쓴다. 나머지 행 · 필터 · 정렬은 브라우저가 pages.js 로 처리(dynpages.js).
- 숫자 표시는 dynpages.js 와 같은 규칙(JsNumber)이라 정적 첫 페이지와 JS 가 그린 페이지가 글자 단위로 같다.
"""
from __future__ import annotations

import html
import re
from decimal import ROUND_HALF_UP, Decimal
from pathlib import PurePosixPath

from .errors import AssetError
from .pages import BUILTIN, Block, Figure, Page, PagesModel


class JsNumber:
    """JavaScript 와 같은 숫자 → 문자열 규칙(파이썬 쪽 구현)."""

    @staticmethod
    def _digits(x: float):
        """0 이 아닌 유한 수 → (부호, 유효숫자 문자열, n): |x| = 0.d1d2… × 10^n (최단 왕복 표기 기준)."""
        d = Decimal(repr(float(x)))
        sign, digs, exp = d.as_tuple()
        s = "".join(map(str, digs)).rstrip("0") or "0"
        n = len(digs) + exp
        return sign, s, n

    @classmethod
    def to_string(cls, x) -> str:
        """String(x) 와 같은 결과(Number::toString)."""
        if isinstance(x, int) and not isinstance(x, bool) and abs(x) < 10 ** 21:
            return str(x)
        x = float(x)
        if x == 0:
            return "0"
        sign, s, n = cls._digits(x)
        k = len(s)
        if k <= n <= 21:
            out = s + "0" * (n - k)
        elif 0 < n <= 21:
            out = s[:n] + "." + s[n:]
        elif -6 < n <= 0:
            out = "0." + "0" * (-n) + s
        else:
            e = n - 1
            out = s[0] + ("." + s[1:] if k > 1 else "") + "e" + ("+" if e >= 0 else "-") + str(abs(e))
        return ("-" if sign else "") + out

    @staticmethod
    def fixed(x, decimals: int, shift: int = 0, group: bool = False) -> str:
        """x × 10^shift 를 소수 decimals 자리로. 반올림은 0.5 에서 0 에서 먼 쪽, group = 천 단위 쉼표(dynpages.js fmtNum 과 같음)."""
        q = Decimal(repr(float(x))) if isinstance(x, float) else Decimal(int(x))
        r = int(q.scaleb(decimals + shift).to_integral_value(rounding=ROUND_HALF_UP))
        s = str(abs(r)).rjust(decimals + 1, "0")
        ip, fp = (s[:-decimals], s[-decimals:]) if decimals else (s, "")
        if group:
            ip = "{:,}".format(int(ip))
        return ("-" if r < 0 else "") + ip + ("." + fp if fp else "")


ICON_SVG = {
    "table": '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18M3 14.5h18M9 4v16"/>',
    "image": '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5.5-5.5L5 20"/>',
    "doc": '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    "chart": '<path d="M4 20V4M4 20h16"/><path d="M7 15l4-5 3 3 5-6"/>',
    "grid": '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
}


def esc(s) -> str:
    return html.escape(str(s), quote=True)


class TemplateParts:
    """body.html 을 nav 항목 · 섹션 단위로 자른다. 틀 구조가 예상과 다르면 AssetError."""
    NAV_OPEN = '<ul class="rk-navlist">'
    MAIN_OPEN = '<main id="rk-main" tabindex="-1">'
    NAV_LI = re.compile(r"<li>.*?</li>", re.S)
    SECTION_TAG = re.compile(r"<section\b|</section>")
    PAGE_ID = re.compile(r'^<section class="rk-page[^"]*" id="([^"]+)"')

    def __init__(self, body: str):
        self.body = body
        a = body.find(self.NAV_OPEN)
        if a < 0:
            raise AssetError("body.html 에 nav 목록(rk-navlist)이 없음")
        self.nav_start = a + len(self.NAV_OPEN)
        self.nav_end = body.find("</ul>", self.nav_start)
        inner = body[self.nav_start:self.nav_end]
        self.nav = {}
        for m in self.NAV_LI.finditer(inner):
            pid = re.search(r'data-page="([^"]+)"', m.group(0))
            if pid:
                self.nav[pid.group(1)] = m.group(0)
        if re.sub(self.NAV_LI, "", inner).strip():
            raise AssetError("body.html nav 목록에 li 밖 내용이 있음(틀 구조 변경)")
        m0 = body.find(self.MAIN_OPEN)
        if m0 < 0:
            raise AssetError("body.html 에 main#rk-main 이 없음")
        self.main_start = m0 + len(self.MAIN_OPEN)
        self.sections, i = {}, self.main_start
        while True:
            j = body.find("<section", i)
            close = body.find("</main>", i)
            if j < 0 or j > close:
                if body[i:close].strip():
                    raise AssetError("body.html main 안에 섹션 밖 내용이 있음(틀 구조 변경)")
                self.main_end = close
                break
            if body[i:j].strip():
                raise AssetError("body.html main 안에 섹션 밖 내용이 있음(틀 구조 변경)")
            end = self._section_end(j)
            sec = body[j:end]
            pm = self.PAGE_ID.match(sec)
            if not pm:
                raise AssetError("body.html main 바로 아래 섹션이 rk-page 가 아님")
            self.sections[pm.group(1)] = sec
            i = end
        for b in BUILTIN:
            if b not in self.nav or b not in self.sections:
                raise AssetError(f"body.html 에 내장 페이지 {b} 의 nav 또는 섹션이 없음")

    def _section_end(self, start):
        depth = 0
        for m in self.SECTION_TAG.finditer(self.body, start):
            depth += 1 if m.group(0) == "<section" else -1
            if depth == 0:
                return m.end()
        raise AssetError("body.html 섹션이 닫히지 않음")


class PagesRenderer:
    NAV_SEP = "\n        "
    SEC_SEP = "\n\n    "
    NOSCRIPT = '<noscript><style>main .rk-page[hidden],.pg-tabpanel[hidden]{display:block}</style></noscript>\n'

    def body(self, body: str, model: PagesModel) -> str:
        t = TemplateParts(body)
        navs, secs = [], []
        for pi, p in enumerate(model.pages):
            if p.ref:
                navs.append(t.nav[p.ref])
                secs.append(t.sections[p.ref])
            else:
                navs.append(self.nav_item(p))
                secs.append(self.section(p, pi))
        nav = self.NAV_SEP + self.NAV_SEP.join(navs) + "\n      "
        main = self.SEC_SEP + self.SEC_SEP.join(secs) + "\n  "
        out = body[:t.nav_start] + nav + body[t.nav_end:t.main_start] + main + body[t.main_end:]
        return self.NOSCRIPT + out

    # ---- nav · 섹션
    @staticmethod
    def count(blocks) -> int:
        """블록 수(탭 블록 = 1 + 탭 안 블록) — 셸 검색이 세는 .rk-block 수와 같다."""
        return sum(1 + sum(len(bs) for _, bs in b.tabs) if b.kind == "tabs" else 1 for b in blocks)

    def nav_item(self, p: Page) -> str:
        n = self.count(p.blocks)
        return (f'<li><button type="button" class="rk-navbtn" data-page="{esc(p.id)}" aria-controls="{esc(p.id)}" title="{esc(p.title)}">'
                f'<svg class="ico" viewBox="0 0 24 24">{ICON_SVG[p.icon]}</svg><span class="lbl">{esc(p.title)}</span>'
                f'<span class="cnt" data-n="{n}">{n}</span></button></li>')

    def section(self, p: Page, pi: int) -> str:
        blocks = "\n        ".join(self.block(b, f"{pi}.{bi}") for bi, b in enumerate(p.blocks))
        return (f'<section class="rk-page pg-page" id="{esc(p.id)}" data-title="{esc(p.title)}" aria-label="{esc(p.title)}" hidden>\n'
                f'      <div class="ph"><h2>{esc(p.title)}</h2><p class="pg-crumb" aria-live="polite"><span class="pg-crumb-blk"></span></p></div>\n'
                f'      <div class="rk-blocks">\n        {blocks}\n      </div>\n    </section>')

    def block(self, b: Block, path: str) -> str:
        """path = pages.js 안 위치(표 데이터 찾기용): "페이지.블록" 또는 "페이지.블록.탭.블록"."""
        meta = ""
        if b.kind == "table":
            bits = [f"n={b.n}" if b.n is not None else "", f"dups={b.dups}" if b.dups is not None else ""]
            bits = [x for x in bits if x]
            if bits:
                meta = f'<span class="pg-meta">{esc(" · ".join(bits))}</span>'
        elif b.kind == "gallery":
            meta = f'<span class="pg-meta">{len(b.figures)}장</span>'
        body = {"figure": lambda: self.figure(b.figures[0], True),
                "gallery": lambda: self.gallery(b),
                "table": lambda: self.table(b, path),
                "tabs": lambda: self.tabs(b, path)}[b.kind]()
        return (f'<details class="rk-block pg-blk" id="{esc(b.id)}" data-kind="{b.kind}" data-title="{esc(b.title)}"{" open" if b.open else ""}>'
                f'<summary><span class="pg-bt">{esc(b.title)}</span>{meta}</summary><div class="body">{body}</div></details>')

    # ---- 이미지
    @staticmethod
    def figure(f: Figure, solo: bool) -> str:
        shown = f.thumb or f.src
        size = f' width="{f.w}" height="{f.h}"' if f.w and f.h else ""
        cls = "pg-fig" + (" pg-solo" if solo else "") + ("" if size else " pg-noratio")
        name = PurePosixPath(f.src).name
        label = f.title or f.alt or name
        cap = ""
        if not solo and f.title:
            cap += f'<b class="pg-ft">{esc(f.title)}</b>'
        if f.caption:
            cap += f'<span class="pg-fc">{esc(f.caption)}</span>'
        idattr = "" if solo else f' id="{esc(f.id)}"'
        return (f'<figure class="{cls}"{idattr}>'
                f'<a class="pg-zoom" href="{esc(f.src)}" data-title="{esc(label)}" title="크게 보기">'
                f'<img src="{esc(shown)}" alt="{esc(f.alt)}"{size} loading="lazy" decoding="async"></a>'
                f'<a class="pg-dl" href="{esc(f.src)}" download="{esc(name)}" target="_blank" rel="noopener" title="원본 해상도 ({esc(name)}) - 새 탭에서 열림, Ctrl+S 로 저장" aria-label="원본 해상도 열기 {esc(name)}">↓</a>'
                + (f"<figcaption>{cap}</figcaption>" if cap else "") + "</figure>")

    def tabs(self, b: Block, path: str) -> str:
        """탭 머리(첫 탭 선택) + 탭마다 패널. 모든 탭 내용을 html 에 쓴다(Ctrl-F · JS 없이도 내용 존재)."""
        heads, panels = [], []
        for t, (title, blocks) in enumerate(b.tabs):
            sel = t == 0
            heads.append(f'<button type="button" role="tab" class="pg-tab" data-tab="{t}" aria-selected="{"true" if sel else "false"}"'
                         f' tabindex="{0 if sel else -1}">{esc(title)}<span class="pg-tabn">{len(blocks)}</span></button>')
            inner = "".join(self.block(x, f"{path}.{t}.{j}") for j, x in enumerate(blocks))
            panels.append(f'<div class="pg-tabpanel" role="tabpanel" data-tab="{t}" data-title="{esc(title)}"{"" if sel else " hidden"}>'
                          f'<div class="rk-blocks">{inner}</div></div>')
        return f'<div class="pg-tabs" role="tablist" aria-label="{esc(b.title)}">{"".join(heads)}</div>' + "".join(panels)

    def gallery(self, b: Block) -> str:
        items = "".join(self.figure(f, False) for f in b.figures)
        return f'<div class="pg-gal" style="--cols:{b.columns_n}">{items}</div>'

    # ---- 표
    @staticmethod
    def cell_text(v, col) -> str:
        if v is None:
            return ""
        if isinstance(v, str):
            return v
        if col.type == "num" and col.decimals is not None:
            return JsNumber.fixed(v, col.decimals, 2 if col.percent else 0, col.group) + ("%" if col.percent else "")
        return JsNumber.to_string(v)

    @staticmethod
    def out_of_range(v, col, b) -> str:
        if col.type != "num" or isinstance(v, (str, type(None))):
            return ""
        lo, hi = (col.lower, col.upper) if col.own_bounds else (b.lower, b.upper)
        if lo is not None and v < lo:
            return "lo"
        if hi is not None and v > hi:
            return "hi"
        return ""

    def table(self, b: Block, path: str) -> str:
        cols = b.columns
        head = "".join(
            f'<th scope="col" class="a-{c.align}" data-col="{k}" aria-sort="none"><span class="pg-th">{esc(c.label)}'
            + (f' <span class="pg-unit">({esc(c.unit)})</span>' if c.unit else "") + "</span></th>"
            for k, c in enumerate(cols))
        rows = []
        for row in b.rows[:b.page_size]:
            tds = []
            for v, c in zip(row, cols):
                o = self.out_of_range(v, c, b)
                cls = f"a-{c.align}" + (f" pg-out pg-{o}" if o else "")
                mark = ' title="상한 초과"' if o == "hi" else (' title="하한 미만"' if o == "lo" else "")
                tds.append(f'<td class="{cls}"{mark}>{esc(self.cell_text(v, c))}</td>')
            rows.append("<tr>" + "".join(tds) + "</tr>")
        total = len(b.rows)
        shown = min(total, b.page_size)
        pager = "" if total <= b.page_size else (
            '<span class="pg-pager"><button type="button" class="pg-pb" data-go="first" disabled aria-label="첫 페이지">«</button>'
            '<button type="button" class="pg-pb" data-go="prev" disabled aria-label="이전 페이지">‹</button>'
            f'<span class="pg-pn">1 / {-(-total // b.page_size)}</span>'
            '<button type="button" class="pg-pb" data-go="next" disabled aria-label="다음 페이지">›</button>'
            '<button type="button" class="pg-pb" data-go="last" disabled aria-label="마지막 페이지">»</button></span>')
        bounds = []
        if b.lower is not None:
            bounds.append(f"하한 {JsNumber.to_string(b.lower)}")
        if b.upper is not None:
            bounds.append(f"상한 {JsNumber.to_string(b.upper)}")
        if not bounds and any(c.own_bounds and (c.lower is not None or c.upper is not None) for c in cols):
            bounds = ["열별 범위"]
        legend = f'<span class="pg-bounds">{esc(" · ".join(bounds))} 벗어남 = <i class="pg-swatch"></i></span>' if bounds else ""
        tools = ('<span class="pg-ttools"><button type="button" class="pg-tbtn" data-act="copy" disabled title="보이는 조건(검색 · 정렬)의 전체 행을 탭 구분 텍스트로 복사">복사</button>'
                 '<button type="button" class="pg-tbtn" data-act="csv" disabled title="보이는 조건(검색 · 정렬)의 전체 행을 CSV 파일로 저장">CSV</button></span>')
        return (f'<div class="pg-tbl" data-pg="{path}" data-rows="{total}" data-psize="{b.page_size}">'
                f'<div class="pg-tbar"><input type="search" class="pg-tq" placeholder="표 안 검색…" aria-label="{esc(b.title)} 표 안 검색" disabled>'
                f'<span class="pg-tinfo">{total:,}행 중 1–{shown:,}</span>{pager}{legend}{tools}</div>'
                f'<table class="pg-t"><thead><tr>{head}</tr></thead><tbody>{"".join(rows)}</tbody></table></div>')
