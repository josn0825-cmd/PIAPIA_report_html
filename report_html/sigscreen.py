"""유의차 선별 결과(sig.js, schema "sig-1") — 읽기 · 검증 · 모델 · html 삽입.

- 파일: 데이터 폴더의 sig.js. `window.SG_SCREEN = {…};`(JSON 문법) 또는 `window.SG_SCREEN = JSON.parse("…");`
- 만드는 쪽 = 데이터 파이프라인의 선별 도구(이 저장소에서는 tools/sig_screen.py, numpy). 판정(민감도 단계마다 ITEM × 지표)까지
  파일에 들어 있다. 이 모듈과 화면은 계산하지 않고 보여 주기만 한다(판정 규칙 사본 없음).
- 없으면 아무 일도 하지 않는다(결과 html = 기존과 바이트 단위로 같음).
- 있으면 시트 "SenPIA 제안"를 분석 시트 바로 앞에 넣는다(틀 = assets/sigscreen.html · .css · .js). 다른 시트는 그대로.
  화면은 로더 머리의 동기 <script src> 로 sig.js 를 읽는다(대시보드보다 먼저). html 을 만든 뒤 sig.js 만 새로 써도 열 때 반영된다.
- 검증은 문제를 전부 모은다: 오류 = Issue(html 을 만들지 않음, 규칙 이름 sig-*), 경고 = 문자열(result.warnings).
"""
from __future__ import annotations

import hashlib
import math
import os
import re
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import Optional

from .errors import AssetError, Issue
from .jsdata import JsGlobalReader
from .pagesrender import TemplateParts

SIG_FILE = "sig.js"
GLOBAL_NAME = "SG_SCREEN"
SCHEMA = "sig-1"
COMP = ("L", "S", "T", "P", "F")                                   # 지표: 수준 · 산포 · 꼬리 · 패턴 · 인자
COMP_XY = ("H", "V", "X")                                         # 가로 · 세로 인자 반응 판정(2026-12-16, design "xy"): 가로 · 세로 인자 · 가로×세로
COMP_SETS = (COMP, COMP_XY)                                       # 화면이 아는 지표 묶음
CNT_KEYS = ("na", "none", "border", "sig", "strong")               # 판정 숫자 0–4: 불가 · 없음 · 경계 · 유의 · 강함
ITEM_NUM = ("sw", "medA", "medB", "sA", "sB", "dL", "psup", "cA", "cB")   # ITEM 별 수(null = 값 없음) — 판정 문장 · 수치 표용
ITEM_INT = ("nA", "nB", "nP", "ptype", "psign")                    # ITEM 별 정수
REQUIRED = frozenset(("schema", "created", "n", "keys_sha", "comp", "rule", "levels", "level0", "state", "e", "lo", "hi")
                     + ITEM_NUM + ITEM_INT)
OPTIONAL = frozenset(("made", "by", "factor", "pairs", "window", "name", "T0", "bg", "fam", "frank", "scope", "logic", "gq", "design", "xy", "sel", "argv"))   # logic · gq = 판정 로직 판 · 판정 품질 진단(2026-12-16)   # frank = 상관 랭크로 고른 인자(선택)
LEVEL_ID = re.compile(r"^[a-z][a-z0-9_-]{0,31}$")
STATE_RE = re.compile(r"^[0-4]*$")
SHA_RE = re.compile(r"^[0-9a-f]{16}$")
PAGE_ID, ANCHOR_ID = "sec-sig", "sec-analysis"                    # 새 시트 · 그 바로 뒤에 올 시트(분석)
MUST_FILE, MUST_NAME, MUST_SCHEMA = "must.js", "SG_MUST", "must-1"   # 필수 ITEM 목록(선택) — 분석 시트의 기본 보기 범위
SUM_FILE, SUM_NAME, SUM_SCHEMA = "summary.js", "SG_SUMMARY", "summary-1"   # 요약 시트 데이터 칸(선택) — 대표 지도 · 대표 분류케이스 표
SUM_MAPS = 2                                                       # 요약 첫 줄 지도 칸 수
FIX = "데이터를 다시 만든 뒤 선별 도구(tools/sig_screen.py)를 다시 돌리거나, 선별 결과를 넣지 않으려면 sig.js 를 지우세요"


def keys_sha(keys) -> str:
    """ITEM 키 목록의 지문(manifest metrics 순서, 줄바꿈으로 이음) — 만드는 쪽과 같은 계산."""
    return hashlib.sha256("\n".join(keys).encode("utf-8")).hexdigest()[:16]


def _num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _int(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


@dataclass(frozen=True)
class SigModel:
    script_src: str                    # html 기준 sig.js 상대 경로(로더 머리의 동기 <script src>)
    n: int                             # ITEM 수
    must_src: Optional[str] = None     # html 기준 must.js 상대 경로(필수 ITEM 목록, 있을 때만 — sig.js 다음 동기 <script src>)
    summary_src: Optional[str] = None  # html 기준 summary.js 상대 경로(요약 시트 지도 · 분류케이스, 있을 때만)


@dataclass
class SigReport:
    issues: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    model: Optional[SigModel] = None


class _Ctx:
    def __init__(self, where: str):
        self.issues, self.warnings, self.where = [], [], where

    def err(self, rule, msg):
        self.issues.append(Issue(rule, msg, self.where))

    def warn(self, rule, msg):
        self.warnings.append(f"[{rule}] {msg} ({self.where})")


# ---------------------------------------------------------------- 검증
class SigAnalyzer:
    """sig.js 분석기. analyze() 는 예외를 내지 않는다(모두 SigReport 에).
    규칙: sig-readable 읽기 · sig-schema 형식 · sig-match 지금 데이터와 짝 · sig-values 값(길이 · 숫자 · 개수 일치), 경고 sig-ignored."""

    def __init__(self, reader: JsGlobalReader = None):
        self.reader = reader or JsGlobalReader()

    def analyze(self, data_root: Path, out_dir: Path, manifest=None) -> SigReport:
        """manifest = 읽은 dict, 못 읽었으면 None(짝 확인을 건너뜀 — 그 문제는 다른 규칙이 보고)."""
        path = Path(data_root) / SIG_FILE
        rep = SigReport()
        if not path.is_file():
            return rep
        c = _Ctx(str(path))
        try:
            doc = self.reader.read(path, GLOBAL_NAME)
        except (ValueError, OSError) as e:
            c.err("sig-readable", f"sig.js 를 읽을 수 없음: {e} - 형식은 window.{GLOBAL_NAME} = {{…}};(JSON 문법) "
                                  f"또는 window.{GLOBAL_NAME} = JSON.parse(\"…\");")
        else:
            if not isinstance(doc, dict):
                c.err("sig-schema", f"window.{GLOBAL_NAME} 는 객체({{…}})여야 함 (지금 {type(doc).__name__})")
            elif self._schema(c, doc):
                self._match(c, doc, manifest)
                self._values(c, doc)
        must = self._must(c, Path(data_root) / MUST_FILE, manifest) if not c.issues else None
        summ = self._summary(c, Path(data_root) / SUM_FILE, Path(out_dir)) if not c.issues else None
        rep.issues, rep.warnings = c.issues, c.warnings
        if not c.issues:
            rep.model = SigModel(self._rel(path, Path(out_dir)), doc["n"], self._rel(must, Path(out_dir)) if must else None,
                                 self._rel(summ, Path(out_dir)) if summ else None)
        return rep

    def _must(self, c, path: Path, manifest):
        """must.js(필수 ITEM 목록) — 없으면 None. 형식이 틀리면 오류, 리포트에 없는 ITEM · 빈 목록은 경고."""
        if not path.is_file():
            return None
        where, c.where = c.where, str(path)
        try:
            doc = self.reader.read(path, MUST_NAME)
        except (ValueError, OSError) as e:
            c.err("sig-must", f"must.js 를 읽을 수 없음: {e} - 형식은 window.{MUST_NAME} = {{\"schema\": \"{MUST_SCHEMA}\", \"keys\": [\"ITEM\", …]}};")
            doc = None
        if doc is not None and (not isinstance(doc, dict) or doc.get("schema") != MUST_SCHEMA
                                or not isinstance(doc.get("keys"), list) or not all(isinstance(k, str) for k in doc["keys"])):
            c.err("sig-must", f"must.js 는 {{\"schema\": \"{MUST_SCHEMA}\", \"keys\": [ITEM 이름 문자열 …]}} 이어야 함")
            doc = None
        if doc is not None:
            keys = doc["keys"]
            if not keys:
                c.warn("sig-must-empty", "필수 ITEM 목록이 비어 있음 - 분석 시트는 전체 ITEM 을 보여 줌")
            if isinstance(manifest, dict) and isinstance(manifest.get("metrics"), list):
                known = {str(m.get("key")) for m in manifest["metrics"] if isinstance(m, dict)}
                miss = [k for k in keys if k not in known]
                if miss:
                    c.warn("sig-must-unknown", f"리포트에 없는 ITEM {len(miss)}개 무시됨 (예: {', '.join(miss[:3])})")
        c.where = where
        return path if doc is not None else None

    def _summary(self, c, path: Path, out_dir: Path):
        """summary.js(요약 시트의 데이터 칸) — 없으면 None. 형식이 틀리면 오류, 없는 이미지 · 빈 내용 · 넘치는 지도는 경고.
        maps = [{title, src(html 기준), alt?, caption?}] (앞 SUM_MAPS 장) · cases = {title?, columns: [{key, label, type?, format?, unit?}], rows: [[…]]}
        side_img = {src, title?, alt?, caption?}(선택, 2026-12-11) — Sweet Tile 제안 왼쪽 정사각 이미지 칸"""
        if not path.is_file():
            return None
        where, c.where = c.where, str(path)
        form = (f"window.{SUM_NAME} = {{\"schema\": \"{SUM_SCHEMA}\", \"maps\": [{{\"title\", \"src\"}} …], "
                f"\"cases\": {{\"columns\": [{{\"key\", \"label\"}} …], \"rows\": [[…] …]}}}};")
        try:
            doc = self.reader.read(path, SUM_NAME)
        except (ValueError, OSError) as e:
            c.err("sig-summary", f"summary.js 를 읽을 수 없음: {e} - 형식은 {form}")
            doc = None
        bad = []
        if doc is not None:
            if not isinstance(doc, dict) or doc.get("schema") != SUM_SCHEMA:
                bad.append(f"schema 가 {SUM_SCHEMA!r} 인 객체여야 함")
            else:
                maps, cases, side = doc.get("maps", []), doc.get("cases"), doc.get("side_img")
                if side is not None and not (isinstance(side, dict) and isinstance(side.get("src"), str)
                                             and all(isinstance(side.get(k, ""), str) for k in ("title", "alt", "caption"))):
                    bad.append("side_img 는 {\"src\": 문자열, \"title\"?, \"alt\"?, \"caption\"?}")
                if not isinstance(maps, list) or not all(isinstance(m, dict) and isinstance(m.get("title"), str) and isinstance(m.get("src"), str)
                                                         and all(isinstance(m.get(k, ""), str) for k in ("alt", "caption")) for m in maps):
                    bad.append("maps 는 [{\"title\": 문자열, \"src\": 문자열, \"alt\"?, \"caption\"?} …]")
                if cases is not None:
                    cols = cases.get("columns") if isinstance(cases, dict) else None
                    rows = cases.get("rows") if isinstance(cases, dict) else None
                    if (not isinstance(cols, list) or not cols
                            or not all(isinstance(k, dict) and isinstance(k.get("key"), str) and isinstance(k.get("label"), str) for k in cols)):
                        bad.append("cases.columns 는 [{\"key\": 문자열, \"label\": 문자열, …}] (1개 이상)")
                    elif not isinstance(rows, list) or not all(isinstance(r, list) and len(r) == len(cols) for r in rows):
                        bad.append(f"cases.rows 는 칸 {len(cols)}개짜리 리스트의 리스트")
                if not bad:
                    if not maps and not cases and not side:
                        c.warn("sig-summary-empty", "summary.js 에 maps · cases 가 없음 - 요약 시트는 자동 칸만 보여 줌")
                    if len(maps) > SUM_MAPS:
                        c.warn("sig-summary-maps", f"Map {len(maps)}장 중 앞 {SUM_MAPS}장만 보여 줌")
                    miss = [m["src"] for m in maps[:SUM_MAPS] + ([side] if side else []) if not (out_dir / m["src"]).is_file()]
                    if miss:
                        c.warn("sig-summary-img", f"html 기준으로 찾지 못한 Map 이미지 {len(miss)}개 (예: {miss[0]})")
            if bad:
                c.err("sig-summary", "summary.js 형식: " + " · ".join(bad) + f" - 형식은 {form}")
                doc = None
        c.where = where
        return path if doc is not None else None

    @staticmethod
    def _rel(path: Path, out_dir: Path) -> str:
        try:
            r = os.path.relpath(str(path), str(out_dir))
        except ValueError:
            return str(path)
        return str(PurePosixPath(*Path(r).parts))

    # ---- 형식(필드 · 타입). 통과해야 짝 · 값을 본다
    def _schema(self, c, d) -> bool:
        if d.get("schema") != SCHEMA:
            c.err("sig-schema", f"schema 가 {d.get('schema')!r} (기대 {SCHEMA!r}) - 이 모듈이 읽는 형식이 아님")
            return False
        n0 = len(c.issues)
        for k in sorted(set(d) - REQUIRED - OPTIONAL):
            c.warn("sig-ignored", f"모르는 속성 {k} 무시됨")
        for k in sorted(REQUIRED - set(d)):
            c.err("sig-schema", f"필수 필드 {k} 없음")
        if len(c.issues) > n0:
            return False

        def bad(msg):
            c.err("sig-schema", msg)
        if not (_int(d["n"]) and d["n"] >= 1):
            bad("n(ITEM 수)은 1 이상 정수여야 함")
        if not (d["created"] is None or isinstance(d["created"], str)):
            bad("created 는 문자열(manifest 의 created 와 같은 값)이어야 함")
        if not (isinstance(d["keys_sha"], str) and SHA_RE.match(d["keys_sha"])):
            bad("keys_sha 는 16자리 16진수(소문자) 문자열이어야 함")
        comp = tuple(d["comp"]) if isinstance(d["comp"], list) and all(isinstance(x, str) for x in d["comp"]) else ()
        if comp not in COMP_SETS:
            bad("comp 는 " + " 또는 ".join(str(list(x)) for x in COMP_SETS) + " 이어야 함(화면이 아는 지표 묶음)")
            comp = COMP
        if not (isinstance(d["rule"], dict) and _num(d["rule"].get("STRONG")) and d["rule"]["STRONG"] > 1):
            bad("rule.STRONG(강함 = 기준의 몇 배)은 1보다 큰 수여야 함")
        ids = self._levels(c, d["levels"], comp)
        if ids is not None:
            if d["level0"] not in ids:
                bad(f"level0 {d['level0']!r} 이 levels 의 id 가 아님")
            if not (isinstance(d["state"], dict) and set(d["state"]) == set(ids)):
                bad("state 는 levels 의 id 마다 숫자열 하나를 가진 객체여야 함")
        for f in ("e", "lo", "hi"):
            v = d[f]
            if not (isinstance(v, dict) and set(v) == set(comp) and all(isinstance(v[k], list) for k in comp)):
                bad(f"{f} 는 지표({'·'.join(comp)})마다 배열 하나를 가진 객체여야 함")
        for f in ITEM_NUM + ITEM_INT:
            if not isinstance(d[f], list):
                bad(f"{f} 는 배열이어야 함")
        sc = d.get("scope")                           # 판정 범위(선택): {kind: "must", n, inn: ITEM 마다 "1"(판정) / "0"(안 함)}
        if sc is not None and not (isinstance(sc, dict) and isinstance(sc.get("inn"), str) and _int(d["n"]) and len(sc["inn"]) == d["n"]
                                   and set(sc["inn"]) <= {"0", "1"}):
            bad("scope 는 {kind, n, inn: ITEM 수 길이의 '0' · '1' 문자열} 이어야 함")
        se = d.get("sel")                             # 판정 영역(선택, 2026-12-17): {n: 쓴 슬롯 짝 수, of: 전체, tiles, tilesOf} — frame us 로 판정했다는 표시
        if se is not None and not (isinstance(se, dict) and _int(se.get("n")) and _int(se.get("of")) and 0 <= se["n"] <= se["of"]):
            bad("sel 은 {n, of(정수, 0 <= n <= of), tiles?, tilesOf?} 이어야 함")
        fr = d.get("frank")                           # {method, k, n, factors: [이름…], top: ITEM 별 [[인자 번호, 순위, 점수, 기울기 차] …], sel: ITEM 별 고른 후보 번호(-1 없음)}
        if fr is not None:
            ok = (isinstance(fr, dict) and isinstance(fr.get("factors"), list) and all(isinstance(x, str) for x in fr["factors"])
                  and isinstance(fr.get("top"), list) and isinstance(fr.get("sel"), list) and _int(d["n"])
                  and len(fr["top"]) == d["n"] and len(fr["sel"]) == d["n"])
            if ok:
                nf = len(fr["factors"])
                ok = all(isinstance(t, list) and all(isinstance(q, list) and len(q) == 4 and _int(q[0]) and 0 <= q[0] < nf for q in t) for t in fr["top"]) \
                    and all(_int(j) and -1 <= j < len(t) for j, t in zip(fr["sel"], fr["top"]))
            if not ok:
                bad("frank 은 {factors: [인자 이름…], top: ITEM 별 [[인자 번호, 순위, 점수, 기울기 차] …], sel: ITEM 별 고른 후보 번호} 이어야 함(ITEM 수 n 과 길이가 같게)")
        gq = d.get("gq")                              # 판정 품질 진단(선택): {iso, tdn, sfl, few, rho, kap} — 각각 ITEM 수 길이의 수(null 가능) 배열
        if gq is not None and not (isinstance(gq, dict) and _int(d["n"]) and all(isinstance(v, list) and len(v) == d["n"] for v in gq.values())):
            bad("gq 는 {이름: ITEM 수 길이의 배열} 이어야 함")
        if d.get("logic") is not None and not isinstance(d["logic"], str):
            bad("logic 은 문자열이어야 함")
        if d.get("design") is not None and not isinstance(d["design"], str):
            bad("design 은 문자열이어야 함")
        if d.get("xy") is not None and not isinstance(d["xy"], dict):
            bad("xy 는 객체여야 함")
        fam = d.get("fam")
        if fam is not None and not (isinstance(fam, dict) and isinstance(fam.get("names"), list) and isinstance(fam.get("idx"), list)):
            bad("fam 은 {names: [계열 이름…], idx: [ITEM 별 계열 번호…]} 이어야 함")
        for f in ("made", "by", "factor"):
            if d.get(f) is not None and not isinstance(d[f], str):
                bad(f"{f} 는 문자열이어야 함")
        for f in ("pairs", "window"):
            if d.get(f) is not None and not (_int(d[f]) and d[f] >= 0):
                bad(f"{f} 는 0 이상 정수여야 함")
        if d.get("name") is not None and not (isinstance(d["name"], dict) and set(d["name"]) <= set(comp)
                                              and all(isinstance(x, str) for x in d["name"].values())):
            bad("name 은 지표 → 이름(문자열) 객체여야 함")
        for f in ("T0", "bg"):
            v = d.get(f)
            if v is not None and not (isinstance(v, dict) and set(v) <= set(comp) and all(_num(x) for x in v.values())):
                bad(f"{f} 는 지표 → 수 객체여야 함")
        return len(c.issues) == n0

    @staticmethod
    def _levels(c, levels, comp=COMP):
        """민감도 단계 형식. 반환 = id 목록(id 에 문제가 있으면 None)."""
        if not (isinstance(levels, list) and levels):
            c.err("sig-schema", "levels(민감도 단계)는 길이 1 이상 배열이어야 함")
            return None
        ids, ok = [], True
        for i, lv in enumerate(levels):
            w = f"levels[{i}]"
            if not isinstance(lv, dict):
                c.err("sig-schema", f"{w} 는 객체여야 함")
                ok = False
                continue
            lid = lv.get("id")
            if not (isinstance(lid, str) and LEVEL_ID.match(lid)):
                c.err("sig-schema", f"{w}.id 는 영문 소문자로 시작하는 32자 이하 이름이어야 함")
                ok = False
            elif lid in ids:
                c.err("sig-schema", f"{w}.id {lid!r} 가 겹침")
                ok = False
            else:
                ids.append(lid)
            if not (isinstance(lv.get("label"), str) and lv["label"].strip()):
                c.err("sig-schema", f"{w}.label(화면 이름)이 필요")
            if not (_num(lv.get("x")) and lv["x"] > 0):
                c.err("sig-schema", f"{w}.x(실무 기준 배수)는 양수여야 함")
            t = lv.get("T")
            if not (isinstance(t, dict) and set(t) == set(comp) and all(_num(t[k]) and t[k] > 0 for k in comp)):
                c.err("sig-schema", f"{w}.T 는 지표마다 양수 기준을 가진 객체여야 함")
            cnt = lv.get("cnt")
            if not (isinstance(cnt, dict) and set(cnt) == set(CNT_KEYS) and all(_int(cnt[k]) and cnt[k] >= 0 for k in CNT_KEYS)):
                c.err("sig-schema", f"{w}.cnt 는 {'·'.join(CNT_KEYS)} 개수(0 이상 정수)를 가진 객체여야 함")
        return ids if ok else None

    # ---- 지금 데이터와 짝
    @staticmethod
    def _match(c, d, m):
        if not isinstance(m, dict):
            return
        parts, groups, metrics = m.get("partitions"), m.get("groups"), m.get("metrics")
        if isinstance(parts, list) and isinstance(groups, list) and (len(parts) != 1 or len(groups) != 2):
            c.err("sig-match", f"선별 결과는 partition 1개(ITEM 모드) · 그룹 2개 데이터에만 쓸 수 있음 "
                               f"(지금 partition {len(parts)}개 · 그룹 {len(groups)}개)")
        diff = []
        if d["created"] != m.get("created"):
            diff.append(f"created {d['created']!r} ≠ manifest {m.get('created')!r}")
        if isinstance(metrics, list):
            if d["n"] != len(metrics):
                diff.append(f"ITEM 수 {d['n']} ≠ manifest {len(metrics)}")
            else:
                keys = [x.get("key") if isinstance(x, dict) else None for x in metrics]
                if all(isinstance(k, str) for k in keys) and keys_sha(keys) != d["keys_sha"]:
                    diff.append("ITEM 키 목록이 다름(keys_sha)")
        if diff:
            c.err("sig-match", "sig.js 가 지금 데이터로 만든 것이 아님: " + " · ".join(diff) + " - " + FIX)

    # ---- 값: 길이 · 숫자열 · 개수 일치 · 유한한 수
    def _values(self, c, d):
        n = d["n"]; comp = tuple(d["comp"]); nc = len(comp)

        def length(f, v):
            if len(v) != n:
                c.err("sig-values", f"{f} 의 길이 {len(v)} ≠ n {n}")
                return False
            return True
        for lv in d["levels"]:
            lid, s = lv["id"], d["state"][lv["id"]]
            if not (isinstance(s, str) and len(s) == nc * n and STATE_RE.match(s)):
                c.err("sig-values", f"state[{lid!r}] 는 0–4 숫자 {nc * n}글자(ITEM {n}개 × 지표 {nc}개)여야 함")
                continue
            got = [0] * 5
            for i in range(0, nc * n, nc):                    # ITEM 판정 = 지표 판정 중 최댓값
                got[int(max(s[i:i + nc]))] += 1
            want = [lv["cnt"][k] for k in CNT_KEYS]
            if got != want:
                c.err("sig-values", f"levels[{lid!r}].cnt {dict(zip(CNT_KEYS, want))} ≠ state 로 센 개수 {dict(zip(CNT_KEYS, got))}")
        for f in ("e", "lo", "hi"):
            for k in comp:
                v = d[f][k]
                if length(f"{f}.{k}", v):
                    if f == "e":
                        self._each(c, f"{f}.{k}", v, lambda x: x is None or _num(x), "수")
                    else:
                        self._each(c, f"{f}.{k}", v, lambda x: x is None or (_num(x) and x >= 0), "0 이상 수")
        for f in ITEM_NUM:
            if length(f, d[f]):
                self._each(c, f, d[f], lambda x: x is None or _num(x), "수")
        for f in ITEM_INT:
            if length(f, d[f]):
                self._each(c, f, d[f], _int, "정수")
        fam = d.get("fam")
        if fam is not None:
            names, idx = fam["names"], fam["idx"]
            if not all(isinstance(x, str) for x in names):
                c.err("sig-values", "fam.names 는 문자열 배열이어야 함")
            elif length("fam.idx", idx):
                self._each(c, "fam.idx", idx, lambda x: _int(x) and 0 <= x < len(names), f"0–{len(names) - 1} 정수")

    @staticmethod
    def _each(c, f, values, ok, what):
        bad = [i for i, x in enumerate(values) if not ok(x)]
        if bad:
            c.err("sig-values", f"{f} 에 {what}가 아닌 값 {len(bad)}개 (처음: [{bad[0]}] = {values[bad[0]]!r})")


# ---------------------------------------------------------------- html 삽입
class SigRenderer:
    """틀 sigscreen.html(조각 2개: nav = 시트 버튼, section = 시트)을 body 에 넣는다.
    위치 = 분석 시트 바로 앞(버튼 · 시트 모두). pages.js 가 순서를 바꿨어도 분석 바로 앞. 다른 시트 내용은 건드리지 않는다."""
    MARK = re.compile(r"^<!-- sg:([a-z]+) -->\n", re.M)
    PARTS = ("nav", "section")
    NAV_SEP = "\n        "
    SEC_SEP = "\n\n    "

    @classmethod
    def split(cls, template: str) -> dict:
        bits = cls.MARK.split(template)
        if bits[0].strip():
            raise AssetError("sigscreen.html: 첫 조각 표시(<!-- sg:… -->) 앞에 내용이 있음")
        out = {}
        for name, text in zip(bits[1::2], bits[2::2]):
            if name in out:
                raise AssetError(f"sigscreen.html: 조각 {name} 이 두 번 나옴")
            out[name] = text.strip("\n")
        if set(out) != set(cls.PARTS):
            raise AssetError(f"sigscreen.html: 조각이 {list(cls.PARTS)} 이어야 함 (지금 {sorted(out)})")
        return out

    def body(self, body: str, template: str) -> str:
        p = self.split(template)
        t = TemplateParts(body)                                     # 틀 구조가 다르면 AssetError
        nav, sec = t.nav.get(ANCHOR_ID), t.sections.get(ANCHOR_ID)
        if nav is None or sec is None or body.count(nav) != 1 or body.count(sec) != 1:
            raise AssetError("body.html 에서 분석 시트 버튼 · 시트를 한 곳으로 찾을 수 없음")
        body = body.replace(nav, p["nav"] + self.NAV_SEP + nav, 1)
        return body.replace(sec, p["section"] + self.SEC_SEP + sec, 1)
