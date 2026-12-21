"""유의차 선별 — data 폴더의 모든 ITEM 에 대해 두 그룹(gA 비교군 · gB 대조군)의 차이를 재고 판정한다.

    python tools/sig_screen.py <data 폴더> [--truth truth.csv] [--window N] [--default-check | --clear-default-check]
    python -m report_html.sigtool <data 폴더> …     같은 것 — 패키지만 가져다 쓰는 곳에서(2026-12-17 부터 본체는 이 파일, tools/sig_screen.py 는 이 파일을 부르는 껍데기)

만드는 것:
    data/sig.js     리포트용 선별 결과(window.SG_SCREEN, schema sig-1 — 계약은 report_html/INTEGRATION.md).
                    판정은 민감도 3단계(엄격 ×1.6 · 표준 ×1 · 민감 ×0.6) 모두 여기서 계산해 넣는다(리포트에는 판정 규칙이 없다).
                    리포트를 다시 만들면 분석 시트 바로 앞에 시트 "SenPIA 제안"가 들어간다. 데이터를 다시 만들면 이 도구도 다시 돌린다.
--default-check 를 주면 data 폴더의 manifest.js 도 고친다:
    표준 민감도에서 제안(강함 + 유의 중 갈래 — 이름 앞 3토큰 — 마다 유의차 큰 순 상위 3개)인 ITEM 을 status0 = "check" 로 기록한다. status0 은 리포트의 빌드 초기 판정이라
    대시보드는 브라우저에 저장된 판정이 없는 ITEM 을 CHECK 로 보여 준다(분석 · Check + · 요약 개수). 엔지니어가 바꾼 판정이 항상 우선.
    html 은 다시 만들 필요 없다(열 때 manifest.js 를 읽는다). 이미 status0 에 있던 ITEM(데이터 쪽이 정한 초기 판정)은 그대로 두고,
    이 도구가 쓴 키는 status0_auto 에 적어 두었다가 다시 돌릴 때 바꿔 쓴다. --clear-default-check = 이 도구가 쓴 것만 지움.

실험 구조(2026-12-16 — 판정 로직을 이 구조에 맞춰 바꿈):
    gA = 센터 타일을 기준으로 좌우 한 칸마다 가로 인자 한 단계, 상하 한 칸마다 세로 인자 한 단계를 바꾼 그룹(한쪽 + · 반대쪽 −).
    gB = 모든 타일이 같은 조건(= gA 센터 타일의 조건).
    묻는 것 = "두 그룹가 다른가" 가 아니라 "가로 · 세로 인자를 바꾸면 값이 반응하는가". 가로 · 세로 인자와 무관한 차이는 판정에 쓰지 않는다.
방법:
    타일 차이   타일마다 d = 같은 슬롯끼리 뺀 차이(gA − gB)의 절사평균(양끝 20% 버림 · 값 수준 4개 이하인 0/1 · 눈금형 ITEM 은 평균).
                gB 를 빼므로 두 그룹에 공통인 타일 · 그룹 고유 무늬는 지워진다. 타일 안에서 혼자 튄 슬롯(3×3 반쪽 이웃 넷이 모두 끊김)은 뺀다.
    좌표        h = 센터 타일에서 오른쪽으로 몇 칸(가로 단계) · v = 위쪽으로 몇 칸(세로 단계). 센터 타일 = 타일 중심이 원판 중심에 가장 가까운 타일
                (같으면 위쪽 → 오른쪽 — 리포트 Sweet Tile 의 기본 기준 타일과 같은 규칙).
    분해        d(h, v) = b0 + [bH·h + bHH·h²] + [bV·v + bVV·v²] + bHV·h·v + 잔차   (타일 슬롯 수 가중 · Huber 강건 회귀)
                b0 = 센터 조건에서도 나는 그룹 간 차이, 잔차 = 설계로 설명되지 않는 차이 → 둘 다 판정에 쓰지 않는다.
    지표 3개(설계 범위 안에서 그 효과가 만드는 변화폭 ÷ σ):
        H  가로 민감도   bH·h + bHH·h² 의 (최대 − 최소)
        V  세로 민감도   bV·v + bVV·v² 의 (최대 − 최소) — 포물선(센터가 최적이고 양쪽으로 나빠지는 반응) 포함
        X  가로×세로     bHV·h·v 의 (최대 − 최소) — 가로 인자에 따라 세로 인자 반응이 달라지는 정도
    σ           gB(조건이 같은 그룹)의 강건 척도 — gA 는 반응 때문에 퍼져 있어 쓰지 않는다. 척도 붕괴 하한은 그대로
                (연속값 = max(M-척도, ½·꼬리 척도, 분해능 × 2), 값 수준 4개 이하 = 두 그룹 합친 표준편차).
    표준오차    타일 차이의 회귀 잔차에서(gA · gB 두 그룹의 타일 흔들림이 모두 들어 있다) · 잔차 지도가 이웃끼리 닮으면
                (Moran's I = ρ) (1 + ρ)/(1 − ρ) 배로 키운다.
    방사 곡률   그룹 간 방사(센터–가장자리) 무늬 차이는 두 축에 같은 부호 · 같은 크기의 곡률로 나타난다 → bHH · bVV 에서
                실제 거리 기준으로 같은 부호인 공통 몫을 빼고 남은 것만 쓴다.
    재현성      가로 효과는 세로 단계(행)마다, 세로 효과는 가로 단계(열)마다 되풀이돼야 한다 — 같은 방향인 행(열)의 비율이 50% 면 0, 65% 이상이면 1 인 배수.
    가짜 효과   같은 분해를 gB 단독에도 돌린다. gB 는 조건이 같으므로 거기서 나오는 효과는 순수 그룹 고유 무늬 →
                그 크기 × PB_K 를 그 ITEM 의 '확실한 최소' 에서 뺀다(두 그룹의 무늬가 그만큼 다를 수 있다고 보는 여유).
판정(지표마다):
    최소 크기 lo = |크기| × 재현성 − 3·표준오차 − 가짜 효과,  최대 크기 hi = |크기| × 재현성 + 2·표준오차
    기준 T = 실무 기준 × 민감도
    lo ≥ 2.5T 강함 · lo ≥ T 유의 · 모든 지표에서 hi < T 없음 · 그 밖 경계
    데이터 부족 · 상수 · 타일 정보 없음(타일 12개 또는 가로 · 세로 단계 3개 미만) = 불가

numpy 가 필요하다(report_html 모듈 자체는 표준 라이브러리만 쓴다). partition 1개(ITEM 모드) · 그룹 2개만 다룬다.

--frank · --frank-method 는 이전 판정(구분인자 기울기)의 옵션이라 받기만 하고 쓰지 않는다."""
import argparse, base64, csv, gzip, hashlib, json, math, os, re, sys, time, warnings
from pathlib import Path

import numpy as np

COMP = ("H", "V", "X")
NAME = dict(H="EEE", V="FFF", X="EEE×FFF")     # 화면 이름(리포트는 자기 TERM_* 로 덮어씀)
T0 = dict(H=0.50, V=0.50, X=0.50)                                              # '반응 있음' 실무 기준: 설계 범위 안 변화폭 ÷ σ
STRONG, K, K_EQ, KB, MIN_N, K_TAIL = 2.5, 3.0, 2.0, 3.0, 30, 4.0
REC_FAM = 3                                                                    # 제안 = 강함 + 유의 중 갈래(family)마다 유의차 큰 순 상위 몇 개(리포트 sigscreen.js REC_FAM 과 같게)
C_HUB = 2.0
RES_K, TAIL_HALF = 2.0, 0.5        # σ_eff = max(M-척도, TAIL_HALF × 꼬리 척도, RES_K × 분해능)
K_EXT = 3.0                        # 타일 안에서 혼자 튄 슬롯: |차이 − 타일 중앙| > K_EXT·σ 이고 3×3 반쪽 이웃이 모두 끊김
TRIM = 0.2                         # 타일 값 = 타일 슬롯 차이의 절사평균(양끝 TRIM 씩 버림)
KLEV = 4                           # 값 수준이 KLEV 개 이하 = 0/1 · 눈금형(타일 값 = 평균, σ = 표준편차)
TILE_MIN, LEV_MIN = 12, 3          # 판정에 필요한 최소 타일 수 · 가로 · 세로 단계 수
HUB_T, FIT_IT = 2.0, 5             # 타일 회귀: Huber 꺾임(잔차 σ 의 몇 배) · 반복 수
REP_LO, REP_HI = 0.50, 0.65        # 재현성: 같은 방향인 행(열) 비율이 REP_LO 면 0 · REP_HI 이상이면 1
PB_K = 0.5                         # 가짜 효과(gB 단독 분해) 중 '확실한 최소' 에서 빼는 몫
_Phi = lambda x: 0.5 * (1 + math.erf(x / math.sqrt(2)))
_phi = lambda x: math.exp(-x * x / 2) / math.sqrt(2 * math.pi)
BETA = (2 * _Phi(C_HUB) - 1) - 2 * C_HUB * _phi(C_HUB) + 2 * C_HUB ** 2 * (1 - _Phi(C_HUB))


# ---------------------------------------------------------------- data 폴더 읽기
class DataFolder:
    """manifest.js · frame.js · b0000.js… 디코드. V(k) = ITEM k 의 실수값(결측 NaN)."""
    KIND = {"uint8": "u1", "int8": "i1", "uint16": "<u2", "int16": "<i2", "uint32": "<u4"}

    def __init__(self, root):
        self.root = Path(root)
        t = (self.root / "manifest.js").read_text(encoding="utf-8")
        m = re.match(r'\s*window\.MX_MANIFEST\s*=\s*JSON\.parse\((".*")\);?\s*$', t, re.S)
        self.M = json.loads(json.loads(m.group(1))) if m else json.loads(re.match(r'\s*window\.MX_MANIFEST\s*=\s*(\{.*\});?\s*$', t, re.S).group(1))
        self._raw = {}
        self.F = {k: self.buf("frame", v) for k, v in self.M["chunks"]["frame"]["buffers"].items()}

    def raw(self, cid):
        if cid not in self._raw:
            self._raw = {k: v for k, v in self._raw.items() if k == "frame"}      # 묶음은 하나만 들고 있는다
            t = (self.root / f"{cid}.js").read_text(encoding="utf-8")
            m = re.match(r'^MX\.chunk\("([A-Za-z0-9_]+)","([^"]*)"\);?\s*$', t)
            self._raw[cid] = gzip.decompress(base64.b64decode(m.group(2)))
        return self._raw[cid]

    def buf(self, cid, spec):
        kind, off, n = spec
        return np.frombuffer(self.raw(cid), dtype=self.KIND[kind], count=n, offset=off)

    def bundles(self):
        """→ (묶음 id, [ITEM 번호…]) 를 묶음 순서대로."""
        for cid, c in self.M["chunks"].items():
            ks = sorted(int(k[1:]) for k in c["buffers"] if re.fullmatch(r"m\d+", k))
            if ks:
                yield cid, ks

    def values(self, cid, ks):
        out = np.empty((len(ks), self.M["rows"]))
        for n, k in enumerate(ks):
            q = self.buf(cid, self.M["chunks"][cid]["buffers"][f"m{k}"]).astype(np.float64); m = self.M["metrics"][k]
            v = m["lo"] + q / 65534 * (m["hi"] - m["lo"]); v[q == 65535] = np.nan
            out[n] = v
        return out

    def factor(self, i):
        q = self.F[f"f{i}"].astype(np.float64); f = self.M["factors"][i]
        v = f["lo"] + q / 65534 * (f["hi"] - f["lo"]); v[q == 65535] = np.nan
        return v


# ---------------------------------------------------------------- 지표 계산
def srt(X):
    return np.sort(X, axis=1), (~np.isnan(X)).sum(1)


def rowq(S, n, p):
    """정렬된 행(NaN 은 끝)의 분위수(선형 보간). n = 유효 개수."""
    pos = p * np.maximum(n - 1, 0); lo = np.floor(pos).astype(int); hi = np.minimum(lo + 1, np.maximum(n - 1, 0)); w = pos - lo
    r = np.arange(S.shape[0]); q = S[r, lo] * (1 - w) + S[r, hi] * w
    return np.where(n > 0, q, np.nan)


def mscale(X, center, S, n, it=12, W=None):
    """Huber M-척도: 이상치에 강하고, 값 종류가 적은 이산 데이터에서도 매끄럽다. 0 으로 수렴하면 거의 상수.
    W = 슬롯 가중치(공간 지지, 0~1) — 주면 반복식의 평균을 가중 평균으로(고립 극값이 척도를 키우지 않게)."""
    s = (rowq(S, n, .8413) - rowq(S, n, .1587)) / 2
    alt = (rowq(S, n, .975) - rowq(S, n, .025)) / 3.92
    s = np.where(s > 0, s, np.where(alt > 0, alt, np.nanstd(X, 1)))
    R2 = (X - center[:, None]) ** 2; ok = ~np.isnan(X)
    Wt = (np.ones_like(X) if W is None else W) * ok; sw_ = np.maximum(Wt.sum(1), 1e-12)
    for _ in range(it):
        t = np.where(ok, np.minimum(R2 / np.maximum(s * s, 1e-300)[:, None], C_HUB ** 2), 0)
        s = s * np.sqrt((t * Wt).sum(1) / sw_ / BETA)
    return np.nan_to_num(s)


def resolution(S, n):
    """정렬된 행 → 분해능(0 이 아닌 가장 작은 값 간격, 부동소수 잡음 간격은 무시). 값이 하나뿐이면 0."""
    d = np.diff(S, axis=1); big = np.nanmax(np.abs(S), 1); span = rowq(S, n, 1.0) - rowq(S, n, 0.0)
    tol = np.maximum(big, span) * 1e-9
    d = np.where(d > tol[:, None], d, np.inf); r = np.min(d, 1)
    return np.where(np.isfinite(r), r, 0.0)


def sig_eff(sM, S, n, res, few, sdp):
    """σ_eff — 값이 한쪽에 몰려 M-척도가 무너질 때(0/1 형 · 눈금 데이터)의 하한.
    연속값 ITEM = max(M-척도, ½·꼬리 척도, 분해능 × RES_K), 꼬리 척도 = (P99.5 − P0.5) / 5.15 (정규분포면 σ — 정규형은 바뀌지 않는다).
    값 수준이 KLEV 개 이하인 ITEM(few) = max(M-척도, 두 그룹을 합친 표준편차 sdp) — 0/1 형의 실제 산포(√(p(1−p)) × 간격)."""
    tail = (rowq(S, n, .995) - rowq(S, n, .005)) / 5.15
    cont = np.maximum(np.maximum(sM, TAIL_HALF * np.nan_to_num(tail)), RES_K * res)
    return np.where(few, np.maximum(sM, np.nan_to_num(sdp)), cont)


def halves(G, need):
    """(NM, H, W) 지도 → 4 반쪽 이웃(위 · 아래 · 왼 · 오른, 각 3칸)의 중앙값 (4, NM, H, W). 있는 칸이 need 개 미만이면 NaN."""
    Hh, Ww = G.shape[1], G.shape[2]; P = np.pad(G, ((0, 0), (1, 1), (1, 1)), constant_values=np.nan)
    sh = lambda dy, dx: P[:, 1 + dy:1 + dy + Hh, 1 + dx:1 + dx + Ww]
    out = []
    for cells in (((-1, -1), (-1, 0), (-1, 1)), ((1, -1), (1, 0), (1, 1)), ((-1, -1), (0, -1), (1, -1)), ((-1, 1), (0, 1), (1, 1))):
        a, b, d = (sh(dy, dx) for dy, dx in cells); c = (~np.isnan(a)).astype(np.int8) + ~np.isnan(b) + ~np.isnan(d)
        # 3칸의 중앙값을 직접 계산(2026-12-21 — np.nanmedian 은 칸마다 느린 경로 + 경고를 거쳐 ITEM 이 많으면 대부분의 시간을 씀. 값은 같음):
        # 3칸 다 있으면 가운데 값, 2칸이면 두 값의 평균, 1칸이면 그 값, 없으면 NaN (fmin · fmax = NaN 을 건너뛰는 최소 · 최대)
        lo, hi = np.fmin(np.fmin(a, b), d), np.fmax(np.fmax(a, b), d)
        mid = np.maximum(np.minimum(a, b), np.minimum(np.maximum(a, b), d))
        m = np.where(c == 3, mid, np.where(c == 2, (lo + hi) / 2, lo)); out.append(np.where(c >= need, m, np.nan))
    return np.stack(out)


def support(dev, nb):
    """극값의 이웃 지지(0~1). dev = 중심에서 벗어난 양, nb = 이웃 집합들의 대표값(dev 와 같은 기준, 마지막 축 앞 = 집합).
    한 집합이라도 그 값을 이어 주면(|이웃 − 값| ≤ ½|dev|) 1, 모든 집합이 끊기면 0 — 한쪽 이웃만 맞아도 되므로 급변 경계는 산다.
    판단할 이웃이 없으면 1(지우지 않음)."""
    a = 1 - np.abs(nb - dev[None]) / np.maximum(np.abs(dev), 1e-300)[None]
    best = np.nanmax(np.where(np.isnan(nb), -np.inf, a), 0)
    return np.where(np.isfinite(best), np.clip(2 * best, 0, 1), 1.0)


def slot_weight(G, cen, thr):
    """슬롯 지지 가중치 w_s(2026-12-16): |값 − 중앙| > thr 인 극값만 보고(연속값 = K_EXT·σ, 수준이 적은 ITEM = 다수 수준이 아닌 값),
    3×3 의 반쪽 이웃 넷 중 하나라도 이어 주면 지지. 고립 극값(0/1 산발 · 외딴 스파이크) = 0, 군집 · 경계의 극값 = 1, 극값이 아닌 슬롯 = 1."""
    dev = G - cen[:, None, None]; ext = np.abs(dev) > thr[:, None, None]
    with np.errstate(all="ignore"):
        nb = halves(G, 2) - cen[None, :, None, None]
        w = support(dev, nb)
    return np.where(ext, w, 1.0)


def slot_weight_rows(rs, x, y, thr):
    """slot_weight 와 같은 값을 격자 지도 없이 구한다(2026-12-21). rs = (NM, n) 슬롯 값(중앙 0 기준), x · y = 슬롯 좌표(n).
    이웃 값은 "좌표 → 행 번호" 표 한 장으로 찾아 모은다 — 메모리 · 시간이 좌표 범위(빈 칸 포함)가 아니라 슬롯 수에 비례.
    같은 좌표의 행이 여럿이면 격자 방식과 같이 마지막 행의 값을 그 칸의 값으로 본다."""
    gy, gx = y - y.min() + 1, x - x.min() + 1; n = len(gx)
    L = np.full((int(gy.max()) + 2, int(gx.max()) + 2), -1, dtype=np.int64); L[gy, gx] = np.arange(n)
    rep = L[gy, gx]; dev = rs[:, rep]; ext = np.abs(dev) > thr[:, None]
    pad = np.concatenate([rs, np.full((rs.shape[0], 1), np.nan)], 1)          # 마지막 열 = 없는 이웃(NaN) — 표의 -1 이 여기를 가리킴
    nbv = {}
    def nb(dy, dx):
        if (dy, dx) not in nbv:
            nbv[(dy, dx)] = pad[:, L[gy + dy, gx + dx]]
        return nbv[(dy, dx)]
    out = []
    with np.errstate(all="ignore"):
        for cells in (((-1, -1), (-1, 0), (-1, 1)), ((1, -1), (1, 0), (1, 1)), ((-1, -1), (0, -1), (1, -1)), ((-1, 1), (0, 1), (1, 1))):
            a, b, d = (nb(dy, dx) for dy, dx in cells); c = (~np.isnan(a)).astype(np.int8) + ~np.isnan(b) + ~np.isnan(d)
            lo, hi = np.fmin(np.fmin(a, b), d), np.fmax(np.fmax(a, b), d)
            mid = np.maximum(np.minimum(a, b), np.minimum(np.maximum(a, b), d))
            m = np.where(c == 3, mid, np.where(c == 2, (lo + hi) / 2, lo)); out.append(np.where(c >= 2, m, np.nan))
        w = support(dev, np.stack(out))
    return np.where(ext, w, 1.0)


def moran(Z, ok):
    """격자 지도(NM, H, W)의 Moran's I(상하좌우 이웃). 값이 없거나 상수면 0."""
    z = np.where(ok, Z - (np.where(ok, Z, 0).sum((1, 2)) / np.maximum(ok.sum((1, 2)), 1))[:, None, None], 0.0)
    num = (z[:, 1:, :] * z[:, :-1, :]).sum((1, 2)) + (z[:, :, 1:] * z[:, :, :-1]).sum((1, 2))
    wsum = (ok[:, 1:, :] & ok[:, :-1, :]).sum((1, 2)) + (ok[:, :, 1:] & ok[:, :, :-1]).sum((1, 2))
    den = (z ** 2).sum((1, 2)); n = ok.sum((1, 2))
    return np.where((wsum > 0) & (den > 0), n / np.maximum(wsum, 1) * num / np.maximum(den, 1e-300), 0.0)


def tile_axis(a0, a1):
    """한 축의 타일 격자(2026-12-16): 타일마다 시작 · 끝 슬롯(a0 · a1) → 폭 w · 간격 q · 원점 o · 타일 칸 번호 g.
    간격 = 폭이 온전한 타일들의 서로 다른 시작 위치 차 중 가장 작은 값(폭보다 작으면 폭). 타일 칸 = 온전한 쪽 모서리(시작이 격자에 맞으면 시작,
    아니면 끝 − 폭 + 1 — 원판 가장자리에서 잘린 타일)로 셈. 타일 사이 빈 줄이 없으면 예전 계산(간격 = 폭)과 같음."""
    w = int((a1 - a0 + 1).max()); st = np.unique(a0[a1 - a0 + 1 == w]); d = np.diff(st)
    q = int(d.min()) if d.size else w; q = max(q, w); o = int(st[0]) % q
    al = lambda v: (v - o) % q == 0
    s0 = np.where(al(a0), a0, np.where(al(a1 - w + 1), a1 - w + 1, a0))
    return w, q, o, np.floor((s0 - o) / q + 1e-9).astype(int)


class Tiles:
    """타일 구조: 행 → 타일 번호, 타일 → 타일 격자 칸, 가로 · 세로 단계(h 오른쪽 + · v 위쪽 +, 센터 타일 = 0).
    타일 정보가 없거나 TILE_MIN 개 미만, 가로 · 세로 단계가 LEV_MIN 개 미만이면 ok = False."""

    def __init__(self, t, sx, sy, gs, keep=None):
        """keep(행 → 쓸지, 없으면 전부) = 사용자 선택 영역(frame us): 타일 격자 · 센터 타일은 전체 행으로 정하고, 타일 구성원 · 슬롯 수 · 설계 범위는 선택된 행만."""
        self.ok = False; self.NT = 0; self.used = 0; self.why = "frame 에 타일(t) 정보가 없음"
        if t is None:
            return
        t = t.astype(int); have = t != 65535
        if not have.any():
            return
        ids = np.unique(t[have]); self.ids = ids; NT = len(ids); idx = np.full(int(ids.max()) + 1, -1); idx[ids] = np.arange(NT)
        self.of = np.where(have, idx[np.where(have, t, 0)], -1)                  # 행 → 0..NT-1, 없음 −1
        x0 = np.array([sx[self.of == i].min() for i in range(NT)]); x1 = np.array([sx[self.of == i].max() for i in range(NT)])
        y0 = np.array([sy[self.of == i].min() for i in range(NT)]); y1 = np.array([sy[self.of == i].max() for i in range(NT)])
        # 타일 폭 = 가장 큰 타일 폭(가장자리 타일은 잘림) · 타일 간격 = 폭이 온전한 타일들의 시작 위치 차 중 가장 작은 값(타일 사이에 슬롯 없는 빈 줄이 있으면 폭보다 큼)
        wx, qx, ox, gx = tile_axis(x0, x1); wy, qy, oy, gy = tile_axis(y0, y1); px, py = qx, qy
        # 센터 타일: 타일 칸 중심이 원판(gA 슬롯 범위) 중심에 가장 가까운 타일 — 같으면 위쪽(y 작은 쪽) → 오른쪽
        cx, cy = (sx[:gs].min() + sx[:gs].max() + 1) / 2, (sy[:gs].min() + sy[:gs].max() + 1) / 2
        d2 = (ox + gx * qx + wx / 2 - cx) ** 2 + (oy + gy * qy + wy / 2 - cy) ** 2
        c = min(range(NT), key=lambda i: (round(float(d2[i]), 6), gy[i], -gx[i]))
        self.h, self.v = gx - gx[c], gy[c] - gy; self.center = int(ids[c])
        self.gx, self.gy = gx - gx.min(), gy - gy.min(); self.NT, self.px, self.py = NT, px, py
        if keep is not None:
            self.of = np.where(keep[:len(self.of)], self.of, -1)                  # 선택 밖 행은 어느 타일에도 속하지 않음
        self.n = np.array([(self.of[:gs] == i).sum() for i in range(NT)])        # 타일 슬롯 수(gA, 선택된 것만)
        u = self.n > 0; self.used = int(u.sum()); self.NT, self.px, self.py = NT, px, py   # 쓰는 타일 = 선택된 슬롯이 하나라도 있는 타일
        if not u.any():
            self.why = "선택된 슬롯이 있는 타일이 없음"; self.hlo = self.hhi = self.vlo = self.vhi = 0; self.xlo = self.xhi = 0.0
            return
        hu, vu = self.h[u], self.v[u]
        self.hlo, self.hhi = (int(round(q)) for q in np.percentile(hu, [2.5, 97.5]))   # 설계 범위(끝의 드문 타일 한두 개는 범위에서 뺌) — 선택 영역이 있으면 그 안에서만
        self.vlo, self.vhi = (int(round(q)) for q in np.percentile(vu, [2.5, 97.5]))
        hv = hu * vu; self.xlo, self.xhi = (float(q) for q in np.percentile(hv, [2.5, 97.5]))
        nH, nV = len(np.unique(hu)), len(np.unique(vu))
        self.ok = self.used >= TILE_MIN and nH >= LEV_MIN and nV >= LEV_MIN
        self.why = "" if self.ok else f"타일 {self.used}개 · 가로 단계 {nH}개 · 세로 단계 {nV}개 (최소 타일 {TILE_MIN}개 · 단계 {LEV_MIN}개)" + (" — 선택 영역(us) 안에서" if keep is not None else "")

    def grid(self, X):
        """(NM, NT) → 타일 격자 지도 (NM, GH, GW), 없는 칸 NaN."""
        G = np.full((X.shape[0], self.gy.max() + 1, self.gx.max() + 1), np.nan); G[:, self.gy, self.gx] = X
        return G

    def stat(self, X, rows, Wt=None, mean=None):
        """(NM, n) 값(행 번호 rows) → 타일 값 (NM, NT) 과 쓴 슬롯 수. 양끝 TRIM 씩 버린 절사평균(중앙값보다 흔들림이 작고 튀는 슬롯에는 강함),
        mean 이 참인 ITEM(0/1 · 눈금형)은 평균. 가중치 ½ 미만 슬롯은 빼고, 타일 슬롯의 절반 이상이 남은 타일만(아니면 NaN)."""
        of = self.of[rows]; out = np.full((X.shape[0], self.NT), np.nan); nn = np.zeros((X.shape[0], self.NT))
        for i in range(self.NT):
            c = np.flatnonzero(of == i)
            if len(c) == 0:
                continue
            x = X[:, c] if Wt is None else np.where(Wt[:, c] >= .5, X[:, c], np.nan)
            xs = np.sort(x, 1); k = (~np.isnan(x)).sum(1); a = np.floor(k * TRIM).astype(int); r_ = np.arange(x.shape[0])
            cs = np.concatenate([np.zeros((x.shape[0], 1)), np.cumsum(np.nan_to_num(xs), 1)], 1)
            v = np.where(k - 2 * a > 0, (cs[r_, k - a] - cs[r_, a]) / np.maximum(k - 2 * a, 1), np.nan)
            if mean is not None:
                v = np.where(mean, np.nanmean(x, 1), v)
            out[:, i] = np.where(k >= max(2, (len(c) + 1) // 2), v, np.nan); nn[:, i] = k
        return out, nn


BATCH = 256     # 한 번에 계산하는 ITEM 수(묶음이 이보다 크면 나눠서)
CF_KEYS = ("h1", "h2", "v1", "v2", "x")     # sig.js xy.cf: Sweet Tile 반응 계수(σ 단위) — g(h, v) = h1·h + h2·h² + v1·v + v2·v² + x·h·v


def xy_fit(TL, Y, n):
    """타일 값 Y(NM, NT, 없는 타일 NaN) 를 가로 · 세로 인자 반응 모형에 맞춘다: Y = b0 + bH·h + bV·v + bHH·h² + bVV·v² + bHV·h·v + 잔차.
    가중치 = 타일 슬롯 수(n) · Huber 강건 반복(튀는 타일은 덜 믿음). → 계수 b(NM, 6) · 공분산 C(NM, 6, 6) · 잔차 r · Huber 가중치 h ·
    맞춤 가능 ok(타일 TILE_MIN 개 · 가로 · 세로 단계 LEV_MIN 개 이상) · 잔차 지도의 Moran's I(rho, 공분산에 이미 반영)."""
    h_, v_ = TL.h.astype(float), TL.v.astype(float); X = np.stack([np.ones_like(h_), h_, v_, h_ * h_, v_ * v_, h_ * v_], 1); P = X.shape[1]
    has = ~np.isnan(Y) & (n > 0); w0 = np.where(has, n / max(TL.n.max(), 1), 0.0); Y0 = np.where(has, Y, 0.0)
    lev = lambda v: np.stack([(has & (v == q)[None, :]).any(1) for q in np.unique(v)]).sum(0)
    ok = (has.sum(1) >= TILE_MIN) & (lev(TL.h) >= LEV_MIN) & (lev(TL.v) >= LEV_MIN)
    h = np.ones_like(w0); eye = np.eye(P) * 1e-9
    for it in range(FIT_IT + 1):
        w = w0 * h; A = np.einsum("it,tp,tq->ipq", w, X, X); A = np.where(ok[:, None, None], A, np.eye(P)[None]) + eye
        b = np.linalg.solve(A, np.einsum("it,tp->ip", w * Y0, X)[..., None])[..., 0]
        r = np.where(has, Y0 - b @ X.T, 0.0); z = r * np.sqrt(w0)                # 슬롯 수로 맞춘 잔차(분산이 같아짐)
        if it == FIT_IT:
            break
        s = 1.4826 * np.nanmedian(np.where(has, np.abs(z), np.nan), 1); s = np.where(s > 0, s, np.sqrt((z ** 2).sum(1) / np.maximum(has.sum(1), 1)))
        h = np.where(has, np.minimum(1.0, HUB_T * s[:, None] / np.maximum(np.abs(z), 1e-300)), 0.0)
    s2 = (h * z ** 2).sum(1) / np.maximum(h.sum(1) - P, 1)
    G = TL.grid(np.where(has & (h >= .5), r, np.nan)); rho = np.clip(moran(G, ~np.isnan(G)), 0, .9)
    C = np.linalg.inv(A) * (s2 * (1 + rho) / (1 - rho))[:, None, None]
    tot = np.where(has, Y0 - ((w0 * Y0).sum(1) / np.maximum(w0.sum(1), 1e-12))[:, None], 0.0)
    r2 = 1 - (w0 * r ** 2).sum(1) / np.maximum((w0 * tot ** 2).sum(1), 1e-300)
    return dict(b=b, C=C, r=r, h=h, has=has, w0=w0, ok=ok, rho=rho, s=np.sqrt(s2), r2=np.clip(r2, 0, 1), X=X)


def xy_effects(TL, fit, sg):
    """맞춘 계수 → 지표 크기(설계 범위 안 변화폭 ÷ σ) · 표준오차 · 모양. 방사 곡률(두 축 공통 · 같은 부호)은 먼저 뺀다."""
    b, C = fit["b"], fit["C"]; px2, py2 = float(TL.px) ** 2, float(TL.py) ** 2; out = {}
    kH, kV = b[:, 3] / px2, b[:, 4] / py2                                       # 실제 거리(슬롯) 기준 곡률
    com = np.where(np.sign(kH) == np.sign(kV), np.sign(kH) * np.minimum(np.abs(kH), np.abs(kV)), 0.0)
    dx_, dy_ = TL.h * float(TL.px), TL.v * float(TL.py); r2t = dx_ ** 2 + dy_ ** 2
    out["rad"] = np.abs(com) * (np.percentile(r2t, 97.5) - r2t.min()) / sg       # 뺀 방사 몫이 설계 범위에서 만드는 변화폭(σ)
    for c, i1, i2, lo, hi, q2 in (("H", 1, 3, TL.hlo, TL.hhi, px2), ("V", 2, 4, TL.vlo, TL.vhi, py2)):
        st = np.arange(lo, hi + 1).astype(float); b2 = b[:, i2] - com * q2
        g = b[:, i1][:, None] * st[None, :] + b2[:, None] * st[None, :] ** 2
        a1, a2 = g.argmax(1), g.argmin(1); c1 = st[a1] - st[a2]; c2 = st[a1] ** 2 - st[a2] ** 2
        var = c1 ** 2 * C[:, i1, i1] + 2 * c1 * c2 * C[:, i1, i2] + c2 ** 2 * C[:, i2, i2]
        end = len(st) - 1; mono = ((a1 == 0) | (a1 == end)) & ((a2 == 0) | (a2 == end))
        sh = np.where(mono, np.where(g[:, -1] >= g[:, 0], 1, 2), np.where((a1 != 0) & (a1 != end), 3, 4))   # 1 증가 · 2 감소 · 3 가운데 높음 · 4 가운데 낮음
        out["e_" + c] = (g.max(1) - g.min(1)) / sg * np.where((sh == 1) | (sh == 3), 1, -1)
        out["u_" + c] = np.sqrt(np.maximum(var, 0)) / sg; out["sh_" + c] = sh; out["k_" + c] = b2                       # 방사 몫을 뺀 2차 계수(Sweet Tile 반응 계수용)
        out["vx_" + c] = np.where(mono | (b2 == 0), np.nan, -b[:, i1] / np.where(b2 == 0, 1, 2 * b2))        # 꼭짓점 위치(단계)
        out["g_" + c] = b[:, i1][:, None] * (TL.h if c == "H" else TL.v)[None, :] + b2[:, None] * (TL.h if c == "H" else TL.v)[None, :] ** 2
    span = TL.xhi - TL.xlo
    out["e_X"] = b[:, 5] * span / sg; out["u_X"] = np.sqrt(np.maximum(C[:, 5, 5], 0)) * span / sg
    out["g_X"] = b[:, 5][:, None] * (TL.h * TL.v)[None, :]
    return out


def repro(Y, w, g, other):
    """재현성 배수(0~1): 효과 곡선 g(NM, NT) 가 다른 축의 단계(other)마다 되풀이되는가. 단계마다(타일 4개 이상) 그 줄의 값 Y 를 g 에
    맞춘 기울기가 양수면 '같은 방향'. 같은 방향인 줄의 비율이 REP_LO 면 0 · REP_HI 이상이면 1. 볼 줄이 4개 미만이면 1."""
    NM = Y.shape[0]; agree = np.zeros(NM); tot = np.zeros(NM)
    for v in np.unique(other):
        c = np.flatnonzero(other == v)
        if len(c) < 4:
            continue
        ww, gg, yy = w[:, c], g[:, c], Y[:, c]; sw_ = np.maximum(ww.sum(1), 1e-12)
        gm, ym = (ww * gg).sum(1) / sw_, (ww * yy).sum(1) / sw_
        num = (ww * (gg - gm[:, None]) * (yy - ym[:, None])).sum(1); den = (ww * (gg - gm[:, None]) ** 2).sum(1)
        use = ((ww > 0).sum(1) >= 4) & (den > 0); agree += use & (num > 0); tot += use
    frac = np.where(tot >= 4, agree / np.maximum(tot, 1), 1.0)
    return np.clip((frac - REP_LO) / (REP_HI - REP_LO), 0, 1), frac


def analyze(V, gs, ia, ib, sx, sy, TL):
    """V(ITEM × 행) → 가로 · 세로 인자 반응 지표(H · V · X)의 크기 e_* · 표준오차 u_* · 가짜 효과 p_* 와 판정 문장용 값.
    타일 차이(gA − gB)를 가로 × 세로 인자 반응 모형에 맞춘다 — 방법은 파일 머리 설명."""
    NM, R = V.shape[0], {}
    with np.errstate(all="ignore"):
        A, B = V[:, :gs], V[:, gs:]
        SA, nA = srt(A); SB, nB = srt(B); medA, medB = rowq(SA, nA, .5), rowq(SB, nB, .5)
        resA, resB = resolution(SA, nA), resolution(SB, nB); res = np.where((resA > 0) & (resB > 0), np.minimum(resA, resB), np.maximum(resA, resB))
        SV, nV = srt(V); dv = np.diff(SV, axis=1); tolv = np.maximum(np.nanmax(np.abs(SV), 1), 1e-300) * 1e-9
        few = ((1 + (dv > tolv[:, None]).sum(1)) <= KLEV) & (nV > 0); sdp = np.nanstd(V, 1)
        mA, mB = mscale(A, medA, SA, nA), mscale(B, medB, SB, nB)
        sA, sB = sig_eff(mA, SA, nA, res, few, sdp), sig_eff(mB, SB, nB, res, few, sdp)
        sg = np.where(sB > 0, sB, sA)                              # σ = gB(조건이 같은 그룹). gA 는 가로 · 세로 인자 반응으로 퍼져 있다
        R.update(nA=nA, nB=nB, medA=medA, medB=medB, sA=sA, sB=sB, sw=sg, few=few.astype(int), sfl=(sg > 1.01 * mB).astype(int))
        PA, PB = V[:, ia], V[:, ib]; D = PA - PB; R["nP"] = (~np.isnan(D)).sum(1)
        R["psup"] = ((D > 0).sum(1) + .5 * (D == 0).sum(1)) / np.maximum(R["nP"], 1)
        zero = np.zeros(NM); R.update(cA=zero, cB=zero, ptype=np.full(NM, 4), psign=zero)
        if TL is None or not TL.ok:
            for c in COMP:
                R["e_" + c] = zero; R["u_" + c] = zero; R["p_" + c] = zero; R["rep_" + c] = np.ones(NM); R["sh_" + c] = zero; R["vx_" + c] = np.full(NM, np.nan)
            R["cf"] = np.zeros((NM, 5))
            R.update(okfit=np.zeros(NM, bool), dL=medA - medB, iso=zero, tdn=zero, rho=zero, r2=zero, b0=zero, rad=zero, tsd=zero)
            return R
        # ---- 타일 안에서 혼자 튄 슬롯(연속값 ITEM): 차이의 타일 중앙값에서 K_EXT·σ 넘게 벗어났는데 3×3 반쪽 이웃이 모두 끊김
        of = TL.of[ia]; D0, _ = TL.stat(D, ia); rs = D - np.where(of >= 0, D0[:, np.maximum(of, 0)], np.nan)
        sr = np.maximum(1.4826 * np.nanmedian(np.abs(rs), 1), RES_K * res)
        wp = np.where(few[:, None], 1.0, slot_weight_rows(rs, sx[ia], sy[ia], K_EXT * sr))
        R["iso"] = ((wp < .5) & ~np.isnan(D)).sum(1)
        # ---- 타일 값 · 반응 모형
        Dt, nD = TL.stat(D, ia, wp, few); Bt, nBt = TL.stat(B, np.arange(gs, gs + B.shape[1]), None, few)
        fit = xy_fit(TL, Dt, nD); eff = xy_effects(TL, fit, sg)
        fitB = xy_fit(TL, Bt - np.nanmedian(Bt, 1)[:, None], nBt); effB = xy_effects(TL, fitB, sg)   # 가짜 효과: gB 단독(조건이 같음)
        b = fit["b"]; Yc = np.where(fit["has"], Dt - b[:, :1], 0.0); w = fit["w0"] * fit["h"]
        repH, _ = repro(Yc - eff["g_V"] - eff["g_X"], w, eff["g_H"], TL.v)       # 가로 효과는 행마다
        repV, _ = repro(Yc - eff["g_H"] - eff["g_X"], w, eff["g_V"], TL.h)       # 세로 효과는 열마다
        rep = dict(H=repH, V=repV, X=np.ones(NM))
        for c in COMP:
            R["e_" + c] = np.nan_to_num(eff["e_" + c] * rep[c]); R["u_" + c] = np.nan_to_num(eff["u_" + c], nan=np.inf)
            R["p_" + c] = np.nan_to_num(PB_K * np.abs(effB["e_" + c])) * fitB["ok"]; R["rep_" + c] = rep[c]
        for c in ("H", "V"):
            R["sh_" + c] = eff["sh_" + c]; R["vx_" + c] = eff["vx_" + c]
        R["sh_X"] = np.where(b[:, 5] >= 0, 1, 2); R["vx_X"] = np.full(NM, np.nan)
        # Sweet Tile 반응 계수(σ 단위): g(h, v) = h1·h + h2·h² + v1·v + v2·v² + x·h·v. 센터 조건 차이(b0) · 방사 몫은 빼고, 재현성 배수를 곱함
        R["cf"] = np.nan_to_num(np.stack([b[:, 1] * repH, eff["k_H"] * repH, b[:, 2] * repV, eff["k_V"] * repV, b[:, 5]], 1) / sg[:, None] * fit["ok"][:, None])
        R.update(okfit=fit["ok"], dL=b[:, 0], b0=b[:, 0] / sg, rad=np.nan_to_num(eff["rad"]), rho=fit["rho"], r2=fit["r2"],
                 tdn=((fit["h"] < .5) & fit["has"]).sum(1), tsd=fit["s"] / sg)
    return R


# ---------------------------------------------------------------- 판정
def rob(x):
    x = x[np.isfinite(x)]
    if not x.size:                                # 판정할 수 있는 ITEM 이 하나도 없을 때
        return 0.0, 0.0
    q = np.percentile(x, [25, 50, 75]); return q[1], (q[2] - q[0]) / 1.349


def judge(R, sens=1.0):
    n = len(R["nA"]); valid = (R["nA"] >= MIN_N) & (R["nB"] >= MIN_N) & (R["sw"] > 0) & R["okfit"]
    out = dict(valid=valid, lo={}, hi={}, e={}, T={})
    with np.errstate(all="ignore"):
        for c in COMP:
            e, u, p = R["e_" + c], R["u_" + c], R["p_" + c]
            out["lo"][c], out["hi"][c], out["e"][c] = np.maximum(np.abs(e) - K * u - p, 0), np.abs(e) + K_EQ * u, e
            out["T"][c] = T0[c] * sens
        ratio = np.stack([out["lo"][c] / out["T"][c] for c in COMP]); ratio = np.where(np.isfinite(ratio), ratio, 0)
        allin = np.all(np.stack([out["hi"][c] < out["T"][c] for c in COMP]), 0)
    best = ratio.max(0); v = np.full(n, "경계", dtype=object)
    v[best >= 1] = "유의"; v[best >= STRONG] = "강함"; v[(best < 1) & allin] = "없음"; v[~valid] = "불가"
    out.update(ratio=ratio, best=np.where(valid, best, 0), why=np.array(COMP)[ratio.argmax(0)], verdict=v)
    return out


# ---------------------------------------------------------------- 실행
def sig(x, n=5):
    x = float(x)
    if not math.isfinite(x):
        return None
    return 0 if x == 0 else round(x, n - 1 - int(math.floor(math.log10(abs(x)))))


# ---------------------------------------------------------------- 리포트용 결과(data/sig.js, schema sig-1)
LEVELS = (("strict", "엄격", 1.6), ("std", "표준", 1.0), ("loose", "민감", 0.6))   # 민감도 단계: id · 이름 · 실무 기준 배수
LOGIC = "2026-12-17 xy cf"   # 결과 판(형식 · 계산이 바뀌면 올림). 리포트 빌드가 이 값이 다른 sig.js 를 보면 이 도구를 다시 돌림(report_html/sigrefresh.py)
LEVEL0 = "std"                                                                    # 기본 단계(= 화면 · 기본 CHECK 기준, --level0 로 바꿈)
CODE = {"불가": 0, "없음": 1, "경계": 2, "유의": 3, "강함": 4}                     # 판정 숫자(클수록 강함)
CNT_KEYS = ("na", "none", "border", "sig", "strong")                             # 숫자 0–4 의 개수 이름


def family(key):
    """목록 묶음용 계열 이름: 토큰이 4개 이상이면 앞 3개(CP_CB_L2_S01_C1 → CP_CB_L2), 아니면 키 그대로."""
    t = key.split("_")
    return "_".join(t[:3]) if len(t) >= 4 else key


def states(J):
    """judge() 결과 → ITEM × 지표 판정 숫자. 지표마다 lo/T ≥ 2.5 강함 · ≥ 1 유의 · hi < T 없음 · 그 밖 경계, 불가 ITEM 은 모두 0.
    ITEM 판정 = 다섯 지표 판정의 최댓값 — judge() 의 판정과 다르면 쓰지 않는다."""
    S = np.zeros((len(J["valid"]), len(COMP)), dtype=np.int8)
    with np.errstate(all="ignore"):
        for j, c in enumerate(COMP):
            r = J["lo"][c] / J["T"][c]; r = np.where(np.isfinite(r), r, 0)
            S[:, j] = np.where(r >= STRONG, 4, np.where(r >= 1, 3, np.where(J["hi"][c] < J["T"][c], 1, 2)))
    S[~J["valid"]] = 0
    if not np.array_equal(S.max(1), np.array([CODE[x] for x in J["verdict"]], dtype=np.int8)):
        raise SystemExit("내부 오류: 지표별 판정의 최댓값이 ITEM 판정과 다름 — sig.js 를 쓰지 않음")
    return S


def sig1(M, R, keys, levels, factor, pairs, window, TL):
    """리포트용 선별 결과(dict, schema sig-1). levels = [(id, 이름, 배수, judge 결과)].
    지표 크기 · 최소 · 최대(e · lo · hi)는 민감도와 무관하다 — 단계마다 다른 것은 기준 T 와 판정뿐."""
    J0 = next(J for lid, _, _, J in levels if lid == LEVEL0)
    col = lambda x, d: [sig(t, d) for t in x]
    fams = [family(k) for k in keys]; names = list(dict.fromkeys(fams)); fi = {f: i for i, f in enumerate(names)}
    out = dict(schema="sig-1", created=M.get("created"), n=len(keys),
               keys_sha=hashlib.sha256("\n".join(keys).encode("utf-8")).hexdigest()[:16],
               made=time.strftime("%Y-%m-%dT%H:%M:%S"), by="tools/sig_screen.py",
               factor=factor, pairs=pairs, window=window, comp=list(COMP), name=NAME,
               rule=dict(K=K, K_EQ=K_EQ, STRONG=STRONG, MIN_N=MIN_N, K_TAIL=K_TAIL, RES_K=RES_K, TAIL_HALF=TAIL_HALF, K_EXT=K_EXT, KLEV=KLEV,
                         TILE_MIN=TILE_MIN, LEV_MIN=LEV_MIN, HUB_T=HUB_T, REP_LO=REP_LO, REP_HI=REP_HI, PB_K=PB_K),
               logic=LOGIC, design="xy", T0=T0, level0=LEVEL0, levels=[], state={})
    for lid, label, x, J in levels:
        S = states(J); v = S.max(1)
        out["levels"].append(dict(id=lid, label=label, x=x, T={c: sig(J["T"][c]) for c in COMP},
                                  cnt={CNT_KEYS[k]: int((v == k).sum()) for k in range(5)}))
        out["state"][lid] = "".join(map(str, S.ravel().tolist()))
    for f in ("e", "lo", "hi"):
        out[f] = {c: col(np.where(np.isfinite(J0[f][c]), J0[f][c], np.nan), 4) for c in COMP}
    out["fam"] = dict(names=names, idx=[fi[f] for f in fams])
    out.update(nA=R["nA"].tolist(), nB=R["nB"].tolist(), nP=R["nP"].tolist(),
               sw=col(R["sw"], 5), medA=col(R["medA"], 5), medB=col(R["medB"], 5), sA=col(R["sA"], 5), sB=col(R["sB"], 5),
               dL=col(R["dL"], 5), psup=col(R["psup"], 3), cA=[0] * len(keys), cB=[0] * len(keys),
               ptype=R["ptype"].astype(int).tolist(), psign=np.nan_to_num(R["psign"]).astype(int).tolist())
    # 가로 · 세로 인자 실험 정보: 센터 타일 · 설계 범위(단계) · 지표별 모양(1 증가 · 2 감소 · 3 가운데 높음 · 4 가운데 낮음, h 는 오른쪽 + · v 는 위쪽 +) ·
    # 꼭짓점 위치(단계, 모양 3 · 4 일 때) · 재현성 배수 · 가짜 효과(σ) · cc = 센터 타일 번호 · cf = Sweet Tile 반응 계수
    tiles = M.get("tiles") or []
    if TL is not None and TL.NT:
        cname = tiles[TL.center] if TL.center < len(tiles) else str(TL.center)
        out["xy"] = dict(center=str(cname), tiles=int(TL.NT), ok=bool(TL.ok), h=[int(TL.hlo), int(TL.hhi)], v=[int(TL.vlo), int(TL.vhi)],
                          sh={c: R["sh_" + c].astype(int).tolist() for c in COMP}, vx={c: col(R["vx_" + c], 3) for c in ("H", "V")},
                          rep={c: col(R["rep_" + c], 3) for c in ("H", "V")}, pb={c: col(R["p_" + c], 3) for c in COMP},
                          cc=int(TL.center), cf={f: col(R["cf"][:, j], 4) for j, f in enumerate(CF_KEYS)})
    else:
        out["xy"] = dict(ok=False, tiles=0)
    # 판정 품질 진단: iso = 타일 안에서 혼자 튀어 뺀 슬롯 짝 수 · tdn = 회귀에서 덜 믿은(튀는) 타일 수 · sfl = σ 하한 적용(1) · few = 값 수준 KLEV 개 이하(1) ·
    # rho = 타일 잔차 지도 Moran's I · r2 = 타일 차이 중 가로 · 세로 인자로 설명되는 몫 · b0 = 센터 조건의 그룹 간 차이(σ, 판정 제외) ·
    # rad = 방사 무늬로 보고 뺀 곡률 몫(σ, 판정 제외) · tsd = 타일 잔차 σ(σ 단위)
    out["gq"] = dict(iso=R["iso"].astype(int).tolist(), tdn=R["tdn"].astype(int).tolist(), sfl=R["sfl"].astype(int).tolist(),
                     few=R["few"].astype(int).tolist(), rho=col(R["rho"], 3), r2=col(R["r2"], 3), b0=col(R["b0"], 3), rad=col(R["rad"], 3),
                     tsd=col(R["tsd"], 3))
    return out


def rec_of(out):
    """제안(= 리포트 'SenPIA 제안' · 기본 CHECK) ITEM 번호. 판정 ≥ 유의 중 갈래마다 유의차 큰 순 상위 REC_FAM 개.
    순서 = 판정 → 확실한 최소 배수(lo/T 최대) → 추정 배수(|e|/T 최대) → 이름 → 번호. sig.js 에 쓴 값(반올림 뒤)으로 계산해 리포트와 똑같이 고른다."""
    lv = next(L for L in out["levels"] if L["id"] == out["level0"]); T = lv["T"]; st = out["state"][out["level0"]]; nc = len(COMP)
    keys_n = out["n"]; rows = []
    for i in range(keys_n):
        vd = max(int(ch) for ch in st[nc * i:nc * i + nc]); b = eb = 0.0
        if vd:
            for c in COMP:
                lo, e = out["lo"][c][i], out["e"][c][i]
                r = 0.0 if lo is None else lo / T[c]; b = max(b, r)
                re_ = 0.0 if e is None else abs(e) / T[c]; eb = max(eb, re_)
        rows.append((vd, b, eb, i))
    return rows


def pick_rec(out, keys, must=None):
    """갈래마다 REC_FAM 개: 필수 ITEM(must) 먼저 — 갈래 안 유의차 순서와 무관, 필수끼리는 유의차 순 — 남은 자리를 나머지로(2026-12-11, 리포트 sigscreen.js 와 같은 규칙)"""
    rows = rec_of(out); fam = out["fam"]["idx"]
    order = sorted(range(len(rows)), key=lambda i: (-rows[i][0], -rows[i][1], -rows[i][2], keys[i], i))
    per, rec = {}, []
    for first in ((True, False) if must is not None else (None,)):
        for i in order:
            if rows[i][0] < 3:
                break
            if first is not None and bool(must[i]) != first:
                continue
            if per.get(fam[i], 0) < REC_FAM:
                per[fam[i]] = per.get(fam[i], 0) + 1; rec.append(i)
    return sorted(rec)


def read_must(path, keys):
    """must.js(window.SG_MUST = {"schema": "must-1", "keys": [...]}) → ITEM 마스크(없으면 None). 리포트에 없는 이름은 무시, 맞는 ITEM 이 없으면 None(전부 판정)."""
    if not Path(path).is_file():
        return None
    t = Path(path).read_text(encoding="utf-8")
    m = re.match(r'\s*window\.SG_MUST\s*=\s*(\{.*\})\s*;?\s*$', t, re.S) or re.match(r'\s*window\.SG_MUST\s*=\s*JSON\.parse\((".*")\)\s*;?\s*$', t, re.S)
    if not m:
        raise SystemExit(f"{path}: 형식이 window.SG_MUST = {{\"schema\": \"must-1\", \"keys\": [...]}}; 가 아님")
    d = json.loads(m.group(1)); d = json.loads(d) if isinstance(d, str) else d
    want = set(d.get("keys") or []); mask = np.array([k in want for k in keys])
    if not mask.any():
        print(f"판정 범위: must.js 에 리포트 ITEM 과 맞는 이름이 없음 — 필수 목록 없이 진행"); return None
    miss = len(want - set(keys))
    if miss:
        print(f"  must.js 의 {miss}개 이름은 리포트에 없어 무시")
    return mask


def write_js(path, name, obj):
    """window.<name> = {…}; 를 임시 파일에 쓴 뒤 바꿔 끼운다."""
    p = Path(path); tmp = p.with_name(p.name + ".tmp")
    tmp.write_bytes(("window." + name + " = " + json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + ";\n").encode("utf-8"))
    os.replace(tmp, p)
    return p


AUTO_RULE = "표준(×1.0) 강함+유의 · 갈래마다 상위 3"
_MAN_PARSE = re.compile(r'^(\s*window\.MX_MANIFEST\s*=\s*)JSON\.parse\((".*")\)(\s*;?\s*)$', re.S)
_MAN_LITERAL = re.compile(r'^(\s*window\.MX_MANIFEST\s*=\s*)(\{.*\})(\s*;?\s*)$', re.S)


def default_check(data_dir, keys):
    """keys 를 manifest.js 의 status0 = "check"(빌드 초기 판정)로 기록한다. keys = [] 이면 이 도구가 쓴 것만 지운다.
    - status0 에 이미 있는 ITEM 은 건드리지 않는다(데이터 쪽이 정한 초기 판정이 우선).
    - 이 도구가 전에 쓴 키(status0_auto.keys)는 아직 "check" 일 때만 지우고 새로 쓴다 → 몇 번을 돌려도 같은 결과.
    - 파일 형식(JSON.parse("…") / 객체 리터럴)과 키 순서를 유지하고, 임시 파일에 쓴 뒤 바꿔 끼운다.
    반환: (새로 쓴 키 수, 기존 초기 판정이 있어 그대로 둔 키 수)"""
    p = Path(data_dir) / "manifest.js"; text = p.read_bytes().decode("utf-8")      # 바이트 그대로(줄바꿈 변환 없이) 읽고 쓴다
    m = _MAN_PARSE.match(text) or _MAN_LITERAL.match(text)
    if not m:
        raise SystemExit(f"{p}: 형식이 'window.MX_MANIFEST = JSON.parse(\"…\");' 또는 객체 리터럴이 아님 — 고치지 않음")
    parsed = m.re is _MAN_PARSE
    M = json.loads(json.loads(m.group(2))) if parsed else json.loads(m.group(2))
    cur = dict(M.get("status0") or {})
    auto = M.get("status0_auto") if isinstance(M.get("status0_auto"), dict) else {}
    fresh = bool(auto.get("fresh", "status0" not in M))       # status0 필드를 이 도구가 새로 만들었나 — 지울 때 원래 모양으로
    for k in auto.get("keys") or []:
        if cur.get(k) == "check":
            del cur[k]
    added = [k for k in keys if k not in cur]
    for k in added:
        cur[k] = "check"
    if cur or not fresh:
        M["status0"] = cur
    else:
        M.pop("status0", None)
    if added:
        M["status0_auto"] = dict(by="tools/sig_screen.py", rule=AUTO_RULE, fresh=fresh, keys=added)
    else:
        M.pop("status0_auto", None)
    inner = json.dumps(M, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    body = "JSON.parse(" + json.dumps(inner) + ")" if parsed else inner      # 바깥 문자열은 ASCII 이스케이프(기존 생성기와 같음)
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_bytes((m.group(1) + body + m.group(3)).encode("utf-8")); os.replace(tmp, p)
    return len(added), len(keys) - len(added)


KEEP_FLAGS = {"--window": 1, "--level0": 1, "--must-only": 0}   # 결과를 바꾸는 선택만(값 개수). manifest 를 고치는 --default-check 류 · --truth 는 빼고 남김

def keep_argv(argv, data):
    """명령줄에서 결과를 바꾸는 선택만 남김(데이터 경로 · 한 번만 쓰는 선택은 뺌)."""
    out, i = [], 0
    while i < len(argv):
        t = argv[i]; k = t.split("=", 1)[0]
        if k in KEEP_FLAGS:
            n = 0 if "=" in t else KEEP_FLAGS[k]; out.extend(argv[i:i + 1 + n]); i += 1 + n; continue
        i += 1
    return out


def main(argv=None):
    global LEVEL0
    ap = argparse.ArgumentParser(description="유의차 선별: data 폴더 → data/sig.js (리포트의 'SenPIA 제안' 시트용)")
    ap.add_argument("data"); ap.add_argument("--truth", help="생성 샘플의 정답표(truth.csv) — 혼동표를 출력")
    ap.add_argument("--window", type=int, default=0, help="패턴 평활 창(홀수). 기본 = 타일 크기")
    ap.add_argument("--level0", choices=[lid for lid, _, _ in LEVELS], default=LEVEL0,
                    help="리포트가 쓰는 선별 기준(화면 추천 · 기본 CHECK): " + " · ".join(f"{lid} = {lab} ×{x:g}" for lid, lab, x in LEVELS) + f" (기본 {LEVEL0})")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--default-check", action="store_true", help=f"기본 단계(--level0) 제안(강함+유의 중 갈래마다 상위 {REC_FAM}개) ITEM 을 리포트 기본 CHECK 로(manifest.js 의 status0 에 기록)")
    g.add_argument("--clear-default-check", action="store_true", help="이 도구가 manifest.js 에 쓴 기본 CHECK 를 지움")
    ap.add_argument("--must-only", action="store_true", help="data/must.js 의 필수 ITEM 만 판정(나머지는 '판정 안 함'). 기본 = 전체 ITEM 판정, 필수 ITEM 은 제안에서 갈래마다 먼저 뽑음")
    ap.add_argument("--all-items", action="store_true", help=argparse.SUPPRESS)   # 이전 옵션(2026-12-10) — 이제 기본이 전체 판정이라 아무것도 하지 않음
    ap.add_argument("--frank", metavar="CSV", help="(쓰지 않음) 이전 판정의 상관 랭크 — 가로 · 세로 인자 반응 판정은 구분인자 랭크를 쓰지 않는다")
    ap.add_argument("--frank-method", metavar="이름", help="(쓰지 않음)")
    a = ap.parse_args(argv)
    LEVEL0 = a.level0
    warnings.simplefilter("ignore", RuntimeWarning)             # 전부 결측인 ITEM 의 평균 등 — 결과는 NaN 으로 처리된다
    t0 = time.time(); F = DataFolder(a.data); M = F.M
    if len(M["partitions"]) != 1 or len(M["groups"]) != 2:
        sys.exit(f"선별은 partition 1개 · 그룹 2개 데이터만 다룬다(현재 partition {len(M['partitions'])}개 · 그룹 {len(M['groups'])}개)")
    P = M["partitions"][0]; gs = P["gs"] - P["r0"]; rows = P["r1"] - P["r0"]
    sx, sy = F.F["sx"].astype(int), F.F["sy"].astype(int)
    ixA = {(int(sx[r]), int(sy[r])): r for r in range(gs)}; ia, ib = [], []
    for r in range(gs, rows):
        k = ixA.get((int(sx[r]), int(sy[r])))
        if k is not None:
            ia.append(k); ib.append(r)
    ia, ib = np.array(ia), np.array(ib)
    dropB = np.array([r for r in range(gs, rows) if (int(sx[r]), int(sy[r])) not in ixA], dtype=int)   # 2026-12-11: gA 에 없는 슬롯의 gB 값은 제외(리포트 화면과 같은 규칙)
    if len(dropB):
        print(f"gA 에 없는 슬롯 {len(dropB)}개의 gB 값은 제외")
    size = int(max(sx.max(), sy.max())); h = a.window or (max(3, round(size / 9)) | 1)
    keys = [m["key"] for m in M["metrics"]]
    if a.frank:
        print("--frank 는 쓰지 않음: 가로 · 세로 인자 반응 판정은 구분인자 랭크를 보지 않는다")
    # 사용자 선택 영역(2026-12-17, frame 버퍼 us: 1 = 선택 · 0 = 선택 밖, 없으면 전부). 판정은 선택된 슬롯만 — 같은 슬롯 짝은 두 그룹 모두 선택된 것만
    us = F.F.get("us"); keep = None; sel = None
    if us is not None:
        k0 = np.asarray(us[:rows]) != 0; keep = k0.copy()
        if len(ia):
            keep[ia] &= k0[ib]; keep[ib] &= k0[ia]
        if len(dropB):
            keep[dropB] = False
        sel = dict(n=int(keep[ia].sum()) if len(ia) else int(keep[:gs].sum()), of=int(len(ia)) if len(ia) else int(gs))
        print(f"선택 영역(us): 같은 슬롯 짝 {sel['n']}/{sel['of']}개({sel['n'] / max(sel['of'], 1) * 100:.0f}%)만 판정에 씀")
    TL = Tiles(F.F.get("t"), sx[:rows], sy[:rows], gs, keep)     # 타일 구조 · 가로 · 세로 단계
    tiles = M.get("tiles") or []
    if TL.ok:
        print(f"타일 {TL.used if keep is not None else TL.NT}개{f'(전체 {TL.NT}개 중)' if keep is not None else ''} · 센터 타일 {tiles[TL.center] if TL.center < len(tiles) else TL.center} · 가로 단계 {TL.hlo:+d} ~ {TL.hhi:+d}(오른쪽 +) · 세로 단계 {TL.vlo:+d} ~ {TL.vhi:+d}(위쪽 +)")
    else:
        print(f"경고: 가로 · 세로 인자 반응을 잴 수 없음 — {TL.why} → 모든 ITEM 이 '판정 불가'")
    parts = []
    for cid, ks in F.bundles():
        V = F.values(cid, ks)
        if len(dropB):
            V[:, dropB] = np.nan
        if keep is not None:
            V[:, ~keep] = np.nan
        for i0 in range(0, len(ks), BATCH):                     # 묶음이 커도 한 번에 BATCH 개씩만(2026-12-21 — 메모리가 ITEM 수에 비례해 커지지 않게. ITEM 마다 따로 계산하므로 결과는 같음)
            r = analyze(V[i0:i0 + BATCH], gs, ia, ib, sx, sy, TL); r["k"] = np.array(ks[i0:i0 + BATCH]); parts.append(r)
        print(f"\r  {cid} ({sum(len(p['k']) for p in parts)}/{len(M['metrics'])})", end="", flush=True)
    order = np.argsort(np.concatenate([p["k"] for p in parts]))
    R = {k: np.concatenate([p[k] for p in parts])[order] for k in parts[0]}
    levels = [(lid, label, x, judge(R, x)) for lid, label, x in LEVELS]
    must = read_must(Path(a.data) / "must.js", keys)              # 필수 목록(없으면 None) — 제안 갈래마다 먼저(2026-12-11)
    scope = must if a.must_only and not a.all_items else None    # --must-only 일 때만 판정 = 필수 ITEM 만(2026-12-10 동작) — 기준 T 는 전체 ITEM 에서
    if scope is not None:
        for _, _, _, Jl in levels:
            Jl["valid"] = Jl["valid"] & scope; Jl["verdict"] = np.where(scope, Jl["verdict"], "불가")
            Jl["best"] = np.where(scope, Jl["best"], 0)
        print(f"판정 범위: must.js 필수 ITEM {int(scope.sum())}/{len(keys)}개만 판정(나머지는 '판정 안 함') · 기준은 전체 ITEM 에서 · 전부 판정하려면 --must-only 를 빼고")
    J = next(Jl for lid, _, _, Jl in levels if lid == LEVEL0); v = J["verdict"]
    print(f"\rITEM {len(keys)}개 · 그룹당 {gs}/{rows - gs}행 · 같은 슬롯 짝 {len(ia)}개 · 평활 창 {h}×{h} · {time.time() - t0:.1f}s")
    print(f"σ 하한 {int(R['sfl'].sum())}개 · 수준 {KLEV}개 이하 {int(R['few'].sum())}개 · 혼자 튄 슬롯 짝 {int(R['iso'].sum())}개 제외 · "
          f"판정에서 뺀 것(중앙값): 센터 조건 차이 {np.nanmedian(np.abs(R['b0'])):.2f}σ · 방사 곡률 {np.nanmedian(R['rad']):.2f}σ")
    print(f"적용 기준({LEVEL0}): " + " · ".join(f"{NAME[c]} {J['T'][c]:.3g}σ" for c in COMP))
    for lid, label, x, Jl in levels:
        inn = scope if scope is not None else np.ones(len(keys), bool)
        print(f"판정({label} ×{x:g}): " + " · ".join(f"{s} {int(((Jl['verdict'] == s) & inn).sum())}" for s in ("강함", "유의", "경계", "없음", "불가"))
              + (f" · 판정 안 함 {int((~inn).sum())}" if scope is not None else ""))
    factor = (M["factors"][0].get("name") or M["factors"][0].get("key") or "구분인자 1") if M.get("factors") else None

    T = None
    if a.truth:
        T = {r["key"]: r for r in csv.DictReader(open(a.truth, encoding="utf-8"))}
    out = sig1(M, R, keys, levels, factor, int(len(ia)), h, TL)
    if sel is not None:                                         # 리포트: '선택 영역으로 판정' 표시 · 선택 밖 흐리게
        sel.update(tiles=int(TL.used), tilesOf=int(TL.NT)); out["sel"] = sel
    if scope is not None:                                       # 판정 범위 = 필수 ITEM(리포트: 범위 밖 = '판정 안 함', SenPIA 제안 시트에서 빠짐)
        out["scope"] = dict(kind="must", n=int(scope.sum()), inn="".join("1" if b else "0" for b in scope))   # levels[].cnt 는 state 그대로(범위 밖 = 0 에 셈) — 리포트가 범위 안만 다시 셈
    rec_i = pick_rec(out, keys, must)
    print(f"제안: 강함 + 유의 {int(((v == '강함') | (v == '유의')).sum())}개 중 갈래마다 상위 {REC_FAM}개 = {len(rec_i)}개"
          + (f" (필수 먼저: 필수 {int(must.sum())}개 중 제안 {int(sum(1 for i in rec_i if must[i]))}개)" if must is not None else ""))
    if a.default_check or a.clear_default_check:                # judge() 기본 = 표준(×1.0)
        rec = [keys[i] for i in rec_i] if a.default_check else []
        n_add, n_kept = default_check(a.data, rec)
        if a.default_check:
            print(f"기본 CHECK: 추천 {len(rec)}개 → manifest.js status0 에 {n_add}개 기록"
                  + (f" (이미 초기 판정이 있던 {n_kept}개는 그대로 둠)" if n_kept else "")
                  + " · html 은 다시 만들 필요 없음 · 브라우저에 저장된 판정이 우선")
        else:
            print("기본 CHECK: 이 도구가 manifest.js status0 에 쓴 것을 지움")
    out["argv"] = keep_argv(list(argv) if argv is not None else sys.argv[1:], a.data)               # 다시 만들 때(리포트 빌드의 자동 갱신) 같은 선택으로
    p = write_js(Path(a.data) / "sig.js", "SG_SCREEN", out)
    print(f"→ {p} ({p.stat().st_size / 1024:.0f} KB, sig-1) · 리포트를 다시 만들면 'SenPIA 제안' 시트가 들어감")
    if T:
        tt = np.array([T[k]["tier"] or "none" for k in keys]); VS = ("강함", "유의", "경계", "없음", "불가")
        print("\n정답표와 비교(행 = 심은 세기, 열 = 판정)\n" + f"{'':8s}{'n':>6s}" + "".join(f"{x:>6s}" for x in VS))
        for t in ("none", "weak", "medium", "strong"):
            m = tt == t; print(f"{t:8s}{int(m.sum()):6d}" + "".join(f"{int((v[m] == x).sum()):6d}" for x in VS))


if __name__ == "__main__":
    main()
