"""유의차 선별 — data 폴더의 모든 ITEM 에 대해 두 그룹(gA 비교군 · gB 대조군)의 차이를 재고 판정한다.

    python tools/sig_screen.py <data 폴더> [--truth truth.csv] [--window N] [--default-check | --clear-default-check]

만드는 것:
    data/sig.js     리포트용 선별 결과(window.SG_SCREEN, schema sig-1 — 계약은 report_html/INTEGRATION.md).
                    판정은 민감도 3단계(엄격 ×1.6 · 표준 ×1 · 민감 ×0.6) 모두 여기서 계산해 넣는다(리포트에는 판정 규칙이 없다).
                    리포트를 다시 만들면 분석 시트 바로 앞에 시트 "SenPIA 제안"가 들어간다. 데이터를 다시 만들면 이 도구도 다시 돌린다.
--default-check 를 주면 data 폴더의 manifest.js 도 고친다:
    표준 민감도에서 제안(강함 + 유의 중 갈래 — 이름 앞 3토큰 — 마다 유의차 큰 순 상위 3개)인 ITEM 을 status0 = "check" 로 기록한다. status0 은 리포트의 빌드 초기 판정이라
    대시보드는 브라우저에 저장된 판정이 없는 ITEM 을 CHECK 로 보여 준다(분석 · Check + · 요약 개수). 엔지니어가 바꾼 판정이 항상 우선.
    html 은 다시 만들 필요 없다(열 때 manifest.js 를 읽는다). 이미 status0 에 있던 ITEM(데이터 쪽이 정한 초기 판정)은 그대로 두고,
    이 도구가 쓴 키는 status0_auto 에 적어 두었다가 다시 돌릴 때 바꿔 쓴다. --clear-default-check = 이 도구가 쓴 것만 지움.

방법(지표 5개, 전부 단위 없는 값):
    L 수준   같은 슬롯끼리 뺀 차이(gA − gB)의 가중 10% 절사평균 ÷ σ
    S 산포   그룹별 강건 척도(가중 Huber M-척도, σ 하한) 비의 로그
    T 꼬리   짝과 크게 어긋난 슬롯(차이 > 4σd)을 어느 그룹 값이 튄 것인지로 나눠 센 비율의 차 — 슬롯은 공간 지지 가중치만큼 센다
    P 패턴   차이 지도를 가중 h×h 평균으로 평활한 성분의 진폭(잡음 몫 제거) ÷ σ × 타일 연속성 배수
    F 인자   구분인자에 대한 그룹별 기울기 차 × 인자 범위 ÷ σ — 타일(shot) 중앙값끼리 회귀(구분인자는 타일 단위 값),
             볼 인자 = 상관 랭크(--frank)가 고른 상위 3개 중 가장 큰 것, 없으면 1번
    σ = 두 그룹 강건 척도의 제곱평균(그룹 안 산포). 값의 단위가 달라도 같은 눈금으로 비교된다.
가비지성 유의차 억제(2026-12-16 — 0/1 형 극값 · 공간 비연속 차이가 유의로 잡히던 것):
    σ_eff    연속값 = max(M-척도, ½ × (P99.5 − P0.5)/5.15, 분해능 × 2) · 값 수준 4개 이하 = max(M-척도, 표준편차) — 척도 붕괴 방지
    w_s      슬롯 지지: 극값(연속값 |값 − 중앙| > 3σ · 수준이 적은 ITEM 은 다수 수준이 아닌 값)은 3×3 반쪽 이웃 넷 중 하나가
             이어 줘야 1, 모두 끊기면 0(고립). 수준이 적은 ITEM 의 소수 수준 배치가 두 그룹 모두 공간 무작위(Moran's I < 0.1)면 소수 수준 슬롯 = 0
    W_t      타일 지지: 타일을 60% 이상 덮는 shot 단위 차이가 튀면(타일 간 3σ) shot 격자 인접 타일 또는 구분인자 순서의
             아래 · 위 타일 중 하나가 이어 줘야 1, 모두 끊기면 0 — 급변은 한쪽만 이어지면 인정. 타일 9개 미만이면 건너뜀
    가중치   w = w_s × W_t 를 L · S · T · P 에 · 유효 표본 수 = 가중치(Kish) × (1 − ρ)/(1 + ρ), ρ = 차이 지도 Moran's I
    패턴     타일 차이 지도의 Geary C 가 1 을 넘으면(이웃 타일끼리 엇갈림) 2 − C 배(0~1)
판정(지표마다):
    최소 크기 lo = |크기| − 3·표준오차,  최대 크기 hi = |크기| + 2·표준오차
    기준 T = max(실무 기준 × 민감도, 이번 비교의 평소 변동 상한)      평소 변동 상한 = 전체 ITEM 분포의 중앙 + 3 × 강건σ
    lo ≥ 2.5T 강함 · lo ≥ T 유의 · 모든 지표에서 hi < T 없음 · 그 밖 경계 · 데이터 부족/상수 불가

numpy 가 필요하다(report_html 모듈 자체는 표준 라이브러리만 쓴다). partition 1개(ITEM 모드) · 그룹 2개만 다룬다.

상관 랭크 연결(--frank, 선택) — ML 상관도 분석(모든 ITEM × 모든 구분인자)의 결과를 인자 지표에 씁니다:
    1. 결과를 CSV 한 장으로 저장합니다(UTF-8, 머리줄 필수, 열 순서 무관, 다른 열은 무시):
           item,factor,score,rank
           EV_C5_C6_C89,c4,0.62,1
           EV_C4_C1_C21,c2,-0.58,2
       item   = manifest.js metrics 의 key(리포트 ITEM 이름과 글자까지 같게)
       factor = manifest.js factors 의 name(없으면 key) — 분석 시트 '구분인자' 목록에 보이는 이름
       score  = 상관 점수(부호 있음: + 같은 방향 · − 반대 방향) — 판정에는 쓰지 않고 근거 문장에만
       rank   = ITEM × 인자 전체를 한 줄로 세운 순위(1 = 가장 강함, 동순위 허용)
    2. 선별 도구를 돌릴 때 경로를 줍니다:  python tools/sig_screen.py <data 폴더> --frank <CSV 경로> [--frank-method "모델 이름"]
       ITEM 마다 순위가 높은 인자 3개(FR_K)를 골라 gA · gB 기울기 차를 재고, 가장 확실한 것을 그 ITEM 의 인자 값으로 씁니다.
       3개 중 고른 만큼 표준오차를 늘려(다중 비교 보정) 우연히 하나 걸리는 일을 막습니다.
       CSV 에 없는 ITEM · 모르는 이름은 무시하고(개수를 출력), 그 ITEM 은 구분인자 1번을 봅니다.
    3. 결과는 data/sig.js 의 frank 에 같이 들어갑니다 — 리포트는 다시 만들 필요 없음(열 때 sig.js 를 읽음).
       ML 분석을 다시 돌렸으면 이 도구만 다시 돌리면 됩니다. CSV 를 주지 않으면 이전처럼 구분인자 1번만 봅니다."""
import argparse, base64, csv, gzip, hashlib, json, math, os, re, sys, time, warnings
from pathlib import Path

import numpy as np

COMP = ("L", "S", "T", "P", "F")
NAME = dict(L="수준", S="산포", T="꼬리", P="패턴", F="인자")
T0 = dict(L=0.30, S=round(math.log(1.25), 4), T=0.015, P=0.20, F=0.70)      # '차이 있음' 실무 기준
STRONG, K, K_EQ, KB, MIN_N, K_TAIL = 2.5, 3.0, 2.0, 3.0, 30, 4.0
FR_K = 3                                                                       # 상관 랭크에서 ITEM 마다 볼 인자 수
REC_FAM = 3                                                                    # 제안 = 강함 + 유의 중 갈래(family)마다 유의차 큰 순 상위 몇 개(리포트 sigscreen.js REC_FAM 과 같게)
C_HUB = 2.0
# 2026-12-16 가비지성 유의차 억제(σ 붕괴 · 공간 비연속) — 근거: docs 의 문헌 조사(분해능 하한 · 한쪽 이웃 지지 · 타일 단위 인자)
RES_K, TAIL_HALF = 2.0, 0.5        # σ_eff = max(M-척도, TAIL_HALF × 꼬리 척도, RES_K × 분해능)
K_EXT, K_EXT_T = 3.0, 3.0          # 공간 지지를 따질 극값: 슬롯 |값 − 중앙| > K_EXT·σ · 타일 |d_t − 중앙| > K_EXT_T·타일 간 σ
TILE_MIN = 9                       # 타일 단계(타일 지지 · 타일 Geary · 타일 회귀)를 쓰는 최소 타일 수
T_COVER = 0.6                      # 타일 지지를 따지는 shot 단위 차이 = 타일 슬롯의 60% 이상이 같은 방향으로 벗어남
KLEV, I_MIN = 4, 0.1               # 값 수준이 KLEV 개 이하 = 0/1 · 눈금형 · 그 소수 수준 지시 지도의 Moran's I 가 두 그룹 모두 I_MIN 미만 = 공간 무작위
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


def trimmean(S, n, frac=0.1):
    lo, hi = np.floor(n * frac).astype(int), np.ceil(n * (1 - frac)).astype(int)
    cs = np.concatenate([np.zeros((S.shape[0], 1)), np.cumsum(np.nan_to_num(S), 1)], 1); r = np.arange(S.shape[0])
    return np.where(hi > lo, (cs[r, hi] - cs[r, lo]) / np.maximum(hi - lo, 1), np.nan)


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
        st = np.stack([sh(dy, dx) for dy, dx in cells]); c = (~np.isnan(st)).sum(0)
        m = np.nanmedian(st, 0); out.append(np.where(c >= need, m, np.nan))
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


def moran(Z, ok):
    """격자 지도(NM, H, W)의 Moran's I(상하좌우 이웃). 값이 없거나 상수면 0."""
    z = np.where(ok, Z - (np.where(ok, Z, 0).sum((1, 2)) / np.maximum(ok.sum((1, 2)), 1))[:, None, None], 0.0)
    num = (z[:, 1:, :] * z[:, :-1, :]).sum((1, 2)) + (z[:, :, 1:] * z[:, :, :-1]).sum((1, 2))
    wsum = (ok[:, 1:, :] & ok[:, :-1, :]).sum((1, 2)) + (ok[:, :, 1:] & ok[:, :, :-1]).sum((1, 2))
    den = (z ** 2).sum((1, 2)); n = ok.sum((1, 2))
    return np.where((wsum > 0) & (den > 0), n / np.maximum(wsum, 1) * num / np.maximum(den, 1e-300), 0.0)


def geary(Z, ok):
    """격자 지도(NM, H, W)의 Geary's C(상하좌우 이웃). 1 = 무작위 · 1 미만 = 이웃끼리 닮음(연속). 판단 불가면 1."""
    mu = np.where(ok, Z, 0).sum((1, 2)) / np.maximum(ok.sum((1, 2)), 1); n = ok.sum((1, 2))
    dz = lambda a, b, m: np.where(m, (a - b) ** 2, 0).sum((1, 2))
    m1 = ok[:, 1:, :] & ok[:, :-1, :]; m2 = ok[:, :, 1:] & ok[:, :, :-1]
    num = dz(Z[:, 1:, :], Z[:, :-1, :], m1) + dz(Z[:, :, 1:], Z[:, :, :-1], m2); wsum = m1.sum((1, 2)) + m2.sum((1, 2))
    den = np.where(ok, (Z - mu[:, None, None]) ** 2, 0).sum((1, 2))
    return np.where((wsum > 0) & (den > 0), (n - 1) * num / np.maximum(2 * wsum * den, 1e-300), 1.0)


def wtrim(X, Wt, frac=0.1):
    """가중 절사평균: 값 순으로 놓고 누적 가중치 양끝 frac 씩을 버린 가중 평균. 가중치 합이 0 이면 NaN."""
    Xn = np.where(np.isnan(X), np.inf, X); o = np.argsort(Xn, 1); r = np.arange(X.shape[0])[:, None]
    Xs = X[r, o]; Ws = np.where(np.isnan(Xs), 0, Wt[r, o]); cw = Ws.cumsum(1); tot = cw[:, -1:]; mid = cw - Ws / 2
    keep = (mid >= frac * tot) & (mid <= (1 - frac) * tot); kw = Ws * keep
    return np.where(kw.sum(1) > 0, np.where(keep, np.nan_to_num(Xs) * kw, 0).sum(1) / np.maximum(kw.sum(1), 1e-300), np.nan)


class Tiles:
    """타일(shot) 구조: 행 → 타일 번호, 타일 → shot 격자 칸(gx, gy). 타일 정보가 없거나 TILE_MIN 개 미만이면 ok = False."""

    def __init__(self, t, sx, sy):
        self.ok = False
        if t is None:
            return
        t = t.astype(int); have = t != 65535
        if not have.any():
            return
        ids = np.unique(t[have]); self.ids = ids; NT = len(ids); idx = np.full(int(ids.max()) + 1, -1); idx[ids] = np.arange(NT)
        self.of = np.where(have, idx[np.where(have, t, 0)], -1)                  # 행 → 0..NT-1, 없음 −1
        cx = np.array([sx[self.of == i].mean() for i in range(NT)]); cy = np.array([sy[self.of == i].mean() for i in range(NT)])
        wx = np.array([np.ptp(sx[self.of == i]) + 1 for i in range(NT)]); wy = np.array([np.ptp(sy[self.of == i]) + 1 for i in range(NT)])
        px, py = int(np.max(wx)), int(np.max(wy))                               # shot 피치 = 가장 큰 타일 폭(가장자리 타일은 잘림)
        fx = [i for i in range(NT) if wx[i] == px]; fy = [i for i in range(NT) if wy[i] == py]
        ox = int(sx[self.of == fx[0]].min()) % px if fx else 0; oy = int(sy[self.of == fy[0]].min()) % py if fy else 0
        self.gx = np.floor((cx - ox) / px).astype(int); self.gy = np.floor((cy - oy) / py).astype(int)
        self.gx -= self.gx.min(); self.gy -= self.gy.min(); self.NT = NT
        self.ok = NT >= TILE_MIN

    def grid(self, X):
        """(NM, NT) → shot 격자 지도 (NM, GH, GW), 없는 칸 NaN."""
        G = np.full((X.shape[0], self.gy.max() + 1, self.gx.max() + 1), np.nan); G[:, self.gy, self.gx] = X
        return G

    def med(self, X, rows, Wt=None, cnt=False):
        """(NM, n) 값(행 번호 rows) → 타일별 중앙값 (NM, NT) — 가중치 ½ 미만 슬롯은 빼고, 타일 슬롯의 절반 이상이 남은 타일만.
        cnt = True 면 (중앙값, 쓴 슬롯 수)."""
        of = self.of[rows]; out = np.full((X.shape[0], self.NT), np.nan); nn = np.zeros((X.shape[0], self.NT))
        for i in range(self.NT):
            c = np.flatnonzero(of == i)
            if len(c) == 0:
                continue
            x = X[:, c] if Wt is None else np.where(Wt[:, c] >= .5, X[:, c], np.nan)
            k = (~np.isnan(x)).sum(1); out[:, i] = np.where(k >= max(2, (len(c) + 1) // 2), np.nanmedian(x, 1), np.nan); nn[:, i] = k
        return (out, nn) if cnt else out


def tile_weight(TL, Dt, ft, frac, se):
    """타일 지지 W_t(2026-12-16, 0~1). Dt = 타일 차이(NM, NT), ft = ITEM 마다 볼 구분인자의 타일 값(NM, NT),
    frac = 타일 슬롯 중 그 타일 차이의 절반 이상 같은 방향으로 벗어난 비율(덮음 정도).
    튀는 타일(|d_t − 중앙| > K_EXT_T · max(타일 간 강건 σ, 그 타일 중앙값의 표준오차 se)) 중 타일을 거의 덮는(frac ≥ T_COVER) shot 단위 차이만 본다 —
    ① shot 격자 반쪽 이웃 ② 구분인자 순서의 아래 · 위 이웃(각 3타일, 같은 값 포함) 중 하나라도 이어 주면 지지, 모두 끊기면 0.
    수준 사이 급변은 한쪽만 맞으면 된다. 타일 일부만 덮는 국소 군집은 슬롯 지지로만 판단한다(W_t = 1)."""
    NM, NT = Dt.shape
    with np.errstate(all="ignore"):
        cen = np.nanmedian(Dt, 1); q = np.nanpercentile(Dt, [25, 75], axis=1); sd = (q[1] - q[0]) / 1.349
        dev = Dt - cen[:, None]; ext = np.abs(dev) > K_EXT_T * np.maximum(sd[:, None], se)   # 가장자리의 잘린 타일은 슬롯이 적어 중앙값이 더 흔들림
        G = TL.grid(dev); nbg = halves(G, 1)[:, :, TL.gy, TL.gx]                      # (4, NM, NT)
        o = np.argsort(np.where(np.isnan(ft), np.inf, ft), 1); r = np.arange(NM)[:, None]
        ds = dev[r, o]; P = np.pad(ds, ((0, 0), (3, 3)), constant_values=np.nan)
        lo_ = np.nanmedian(np.stack([P[:, 3 - k:3 - k + NT] for k in (1, 2, 3)]), 0)
        hi_ = np.nanmedian(np.stack([P[:, 3 + k:3 + k + NT] for k in (1, 2, 3)]), 0)
        inv = np.empty_like(o); inv[r, o] = np.arange(NT)[None, :]
        nbf = np.stack([lo_[r, inv], hi_[r, inv]])
        w = support(dev, np.concatenate([nbg, nbf]))
    return np.where(ext & np.isfinite(dev) & (np.nan_to_num(frac) >= T_COVER), w, 1.0), sd


def box(G, h):
    """h×h 합(가장자리는 있는 것만) — 누적합."""
    r = h // 2; P = np.pad(G, ((0, 0), (r + 1, r), (r + 1, r))); c = P.cumsum(1).cumsum(2); n1, n2 = G.shape[1], G.shape[2]
    return c[:, h:h + n1, h:h + n2] - c[:, :n1, h:h + n2] - c[:, h:h + n1, :n2] + c[:, :n1, :n2]


def fr_scale(k):
    """인자 k 개 중 가장 확실한 것을 고를 때의 표준오차 배수(단측 꼬리 확률을 k 로 나눔, k = 1 이면 1)."""
    from statistics import NormalDist
    if k <= 1:
        return 1.0
    return NormalDist().inv_cdf(1 - (1 - NormalDist().cdf(K)) / k) / K


def analyze(V, gs, ia, ib, sx, sy, f0=None, h=7, fac=None, cand=None, TL=None, fsel0=None):
    """V(ITEM × 행) → 지표별 크기 e_* 와 표준오차 u_* (패턴은 분산 vP · u_vP).
    2026-12-16 판정 로직 개편: ① σ_eff(척도 붕괴 하한) ② 슬롯 지지 w_s × 타일 지지 W_t 로 가중한 L · S · T · P
    ③ 공간 상관을 뺀 유효 표본 수 ④ 패턴에 타일 지도 연속성(Geary) ⑤ 인자 = 타일 단위 회귀. TL = Tiles, fsel0 = ITEM 마다 타일 순서에 쓸 인자 번호."""
    NM, R = V.shape[0], {}
    with np.errstate(all="ignore"):
        A, B = V[:, :gs], V[:, gs:]
        SA, nA = srt(A); SB, nB = srt(B)
        medA, medB = rowq(SA, nA, .5), rowq(SB, nB, .5)
        resA, resB = resolution(SA, nA), resolution(SB, nB); res = np.where((resA > 0) & (resB > 0), np.minimum(resA, resB), np.maximum(resA, resB))
        # 값 수준 수(두 그룹 합침): KLEV 개 이하 = 0/1 · 눈금형(few) — σ 는 표준편차, 극값 = 다수 수준이 아닌 값
        SV, nV = srt(V); dv = np.diff(SV, axis=1); tolv = np.maximum(np.nanmax(np.abs(SV), 1), 1e-300) * 1e-9
        lev = 1 + (dv > tolv[:, None]).sum(1); few = (lev <= KLEV) & (nV > 0); sdp = np.nanstd(V, 1)
        s0A = sig_eff(mscale(A, medA, SA, nA), SA, nA, res, few, sdp); s0B = sig_eff(mscale(B, medB, SB, nB), SB, nB, res, few, sdp)
        thrA, thrB = np.where(few, .5 * res, K_EXT * s0A), np.where(few, .5 * res, K_EXT * s0B)
        # ---- 슬롯 지지(그룹 지도마다)
        W = int(max(sx.max(), sy.max())) + 1; ax, ay, bx, by = sx[:gs], sy[:gs], sx[gs:], sy[gs:]
        GA = np.full((NM, W, W), np.nan); GA[:, ay, ax] = A; GB = np.full((NM, W, W), np.nan); GB[:, by, bx] = B
        wA = slot_weight(GA, medA, thrA)[:, ay, ax]; wB = slot_weight(GB, medB, thrB)[:, by, bx]
        # 수준이 적은 ITEM: 소수 수준 슬롯의 배치가 공간 무작위(두 그룹 모두 지시 지도 Moran's I < I_MIN)면 소수 수준 슬롯은 전부 0 — 0/1 산발 가비지
        mA, mB = np.abs(GA - medA[:, None, None]) > (.5 * res)[:, None, None], np.abs(GB - medB[:, None, None]) > (.5 * res)[:, None, None]
        IA, IB = moran(mA.astype(float), ~np.isnan(GA)), moran(mB.astype(float), ~np.isnan(GB)); rnd = few & (np.maximum(IA, IB) < I_MIN)
        wA = np.where(rnd[:, None] & mA[:, ay, ax], 0.0, wA); wB = np.where(rnd[:, None] & mB[:, by, bx], 0.0, wB); del GA, GB, mA, mB
        R["few"] = few.astype(int); R["jc"] = np.maximum(IA, IB)
        PA, PB = V[:, ia], V[:, ib]; D = PA - PB; wp = wA[:, ia] * wB[:, ib - gs]
        # ---- 타일 지지
        nT = 0; Wt = np.ones((NM, 1)); tA = tB = tP = None
        if TL is not None and TL.ok:
            Dt, nDt = TL.med(D, ia, wp, cnt=True); nT = TL.NT
            seT = 1.2533 * np.sqrt(s0A ** 2 + s0B ** 2)[:, None] / np.sqrt(np.maximum(nDt, 1))      # 타일 중앙값 차이의 표준오차
            cD = np.nanmedian(np.where(wp >= .5, D, np.nan), 1); dtv = Dt - np.nanmedian(Dt, 1)[:, None]
            frac = np.full((NM, nT), np.nan); of = TL.of[ia]
            for i in range(nT):
                c = np.flatnonzero(of == i)
                if len(c):
                    ok_ = (wp[:, c] >= .5) & ~np.isnan(D[:, c])
                    same = ((D[:, c] - cD[:, None]) * np.sign(dtv[:, i])[:, None] > .5 * np.abs(dtv[:, i])[:, None]) & ok_
                    frac[:, i] = same.sum(1) / np.maximum(ok_.sum(1), 1)
            ft = np.full((NM, nT), np.nan)
            for fi in np.unique(fsel0):
                rows_ = np.flatnonzero(fsel0 == fi); fv = fac(int(fi)) if fac is not None else f0
                if fv is not None:
                    ft[rows_] = TL.med(fv[None, :gs], np.arange(gs))[0][None, :]
            Wt, _ = tile_weight(TL, Dt, ft, frac, seT)
            wtA = np.where(TL.of[:gs] >= 0, Wt[:, np.maximum(TL.of[:gs], 0)], 1.0); wtB = np.where(TL.of[gs:] >= 0, Wt[:, np.maximum(TL.of[gs:], 0)], 1.0)
            wA, wB = wA * wtA, wB * wtB; wp = wA[:, ia] * wB[:, ib - gs]
            tA, tB, tP = TL.med(A, np.arange(gs), wA), TL.med(B, np.arange(gs, gs + B.shape[1]), wB), Dt
        R["iso"] = ((wp < .5) & ~np.isnan(D)).sum(1); R["tdn"] = (Wt < .5).sum(1) if nT else np.zeros(NM, int)
        # ---- 척도(가중) · σ
        sMA, sMB = mscale(A, medA, SA, nA, W=wA), mscale(B, medB, SB, nB, W=wB)
        sA, sB = sig_eff(sMA, SA, nA, res, few, sdp), sig_eff(sMB, SB, nB, res, few, sdp)
        sw = np.sqrt((sA ** 2 + sB ** 2) / 2); R["sfl"] = (sw > 1.01 * np.sqrt((sMA ** 2 + sMB ** 2) / 2)).astype(int)
        R.update(nA=nA, nB=nB, medA=medA, medB=medB, sA=sA, sB=sB, sw=sw, res=res)
        # ---- 유효 표본 수: 가중치(Kish) × 공간 상관(차이 지도 Moran's I, 0~0.9)
        nW = wp.sum(1) ** 2 / np.maximum((wp ** 2).sum(1), 1e-300)
        GD = np.full((NM, W, W), np.nan); GD[:, ay[ia], ax[ia]] = np.where(wp >= .5, D, np.nan); okD = ~np.isnan(GD)
        rho = np.clip(moran(GD, okD), 0, .9); neff = np.maximum(nW * (1 - rho) / (1 + rho), 1); R["rho"] = rho
        # ---- L 수준
        SD_, nP = srt(D); medD = rowq(SD_, nP, .5); okp = ~np.isnan(D); wq = np.where(okp, wp, 0)
        mD = (wq * np.nan_to_num(D)).sum(1) / np.maximum(wq.sum(1), 1e-12); sdD = np.sqrt((wq * np.where(okp, D - mD[:, None], 0) ** 2).sum(1) / np.maximum(wq.sum(1), 1e-12))
        flD = np.where(few, sdD, RES_K * res)                    # 차이 척도 하한: 연속값 = 분해능 × RES_K · 수준이 적은 ITEM = 가중 표준편차
        sD = np.maximum(mscale(D, medD, SD_, nP, W=wp), flD); tr = wtrim(D, wp)
        eL, uL, dL = tr / sw, 1.03 * sD / np.sqrt(neff) / sw, tr
        unp = nP < 0.5 * np.minimum(nA, nB)                       # 짝이 절반도 안 되면 그룹별 절사평균의 차
        trA, trB = wtrim(A, wA), wtrim(B, wB)
        R["e_L"] = np.where(unp, (trA - trB) / sw, eL); R["dL"] = np.where(unp, trA - trB, dL)
        R["u_L"] = np.where(unp, 1.03 * np.sqrt(sA ** 2 / np.maximum(nA, 1) + sB ** 2 / np.maximum(nB, 1)) / sw, uL)
        R["nP"] = nP; R["psup"] = ((D > 0).sum(1) + .5 * (D == 0).sum(1)) / np.maximum(nP, 1)
        # ---- S 산포
        R["e_S"] = np.log(sA / sB); R["u_S"] = 0.80 * np.sqrt(1 / np.maximum(nA, 1) + 1 / np.maximum(nB, 1))
        # ---- T 꼬리(짝 기준). 울타리 = 차이 분포의 사분위 σ(분해능 하한), 튄 슬롯은 공간 지지 가중치만큼만 센다
        sDq = (rowq(SD_, nP, .75) - rowq(SD_, nP, .25)) / 1.349; sDq = np.maximum(np.where(sDq > 0, sDq, sD), flD)
        ext = np.abs(D - medD[:, None]) > (K_TAIL * sDq)[:, None]
        dA_, dB_ = np.abs(PA - medA[:, None]), np.abs(PB - medB[:, None]); tie = ext & (dA_ == dB_)
        cA = (wp * (ext & (dA_ > dB_))).sum(1) + .5 * (wp * tie).sum(1); cB = (wp * (ext & (dA_ < dB_))).sum(1) + .5 * (wp * tie).sum(1)
        cA, cB = np.round(cA * 2) / 2, np.round(cB * 2) / 2
        R["e_T"] = (cA - cB) / np.maximum(nP, 1); R["u_T"] = np.sqrt(cA + cB + 1.0) / np.maximum(nP, 1); R["cA"], R["cB"] = cA, cB
        # ---- P 패턴: 차이 지도(절사평균 제거, ±4σD 로 자름) → 가중 h×h 평균 → 분산 − 잡음 몫 · 타일 지도가 무작위면 줄임
        Dz = (np.clip(D, (tr - 4 * sD)[:, None], (tr + 4 * sD)[:, None]) - tr[:, None]) / sw[:, None]
        ok = ~np.isnan(Dz); wz = np.where(ok, wp, 0.0); D0 = np.where(ok, Dz, 0.0)
        px, py = sx[ia], sy[ia]
        G = np.zeros((NM, W, W)); Mk = np.zeros((NM, W, W)); G[:, py, px] = D0 * wz; Mk[:, py, px] = wz
        cn = box(Mk, h)[:, py, px]; s = np.where(cn > 0, box(G, h)[:, py, px] / np.maximum(cn, 1e-12), 0.0)
        w = (wz >= .5) & (cn >= max(3, h * h // 4)); nw = np.maximum(w.sum(1), 1)
        mu = (s * w).sum(1) / nw; sc = (s - mu[:, None]) * w; var = (sc ** 2).sum(1) / nw
        nz = (w / np.maximum(cn, 1)).sum(1) / nw * ((D0 ** 2 * wz).sum(1) / np.maximum(wz.sum(1), 1e-12))
        kap = np.ones(NM)
        if tP is not None:                                     # 타일 지도의 이웃 연속성: Geary C ≤ 1 = 1(무작위 · 연속) · C ≥ 2 = 0 — 이웃 타일끼리 엇갈리는(체커보드) 패턴만 줄임
            Gt = TL.grid(tP / sw[:, None]); okT = ~np.isnan(Gt); kap = np.clip(2 - geary(Gt, okT), 0, 1)
        R["kap"] = kap
        R["vP"] = (var - nz) * kap ** 2; R["u_vP"] = 0.66 * nz * np.sqrt(2.0 * h * h / nw) * kap ** 2; R["e_P"] = np.sqrt(np.maximum(R["vP"], 0))
        # 패턴 모양: 평활 지도와 x · y · 반지름² 의 상관이 가장 큰 쪽(0.6 이상일 때만)
        cx, cy = (px.max() + px.min()) / 2, (py.max() + py.min()) / 2
        basis = np.stack([px - cx, py - cy, (px - cx) ** 2 + (py - cy) ** 2]).astype(float)
        cor = np.zeros((3, NM))
        for j in range(3):
            b = basis[j][None, :] * w; bm = b.sum(1) / nw; bc = (basis[j][None, :] - bm[:, None]) * w
            cor[j] = (bc * sc).sum(1) / np.sqrt(np.maximum((bc ** 2).sum(1) * (sc ** 2).sum(1), 1e-300))
        best = np.abs(cor).argmax(0); cb = cor[best, np.arange(NM)]
        R["ptype"] = np.where(np.abs(cb) >= 0.6, best + 1, 4); R["psign"] = np.sign(cb)
        # ---- F 인자: 구분인자는 타일 단위 값 → 타일 중앙값끼리 회귀(n = 타일 수, 슬롯을 독립 표본으로 세지 않음). 타일이 없으면 슬롯 회귀
        def slope(X, fx, med, s, Wr=None):
            Xc = np.clip(X, (med - 4 * s)[:, None], (med + 4 * s)[:, None])
            m = ~np.isnan(Xc) & ~np.isnan(fx)[None, :]; ww = m * (1.0 if Wr is None else np.nan_to_num(Wr)); n = ww.sum(1)
            fx0 = np.where(np.isnan(fx), 0, fx); fm = (ww * fx0).sum(1) / np.maximum(n, 1e-12); xm = (ww * np.where(m, Xc, 0)).sum(1) / np.maximum(n, 1e-12)
            dx = (fx0[None, :] - fm[:, None]) * m; sxx = (ww * dx ** 2).sum(1)
            b = (ww * dx * np.where(m, Xc - xm[:, None], 0)).sum(1) / np.maximum(sxx, 1e-300)
            res_ = np.where(m, Xc - xm[:, None] - b[:, None] * dx, 0); k = m.sum(1)
            return b, np.sqrt((ww * res_ ** 2).sum(1) / np.maximum(n, 1e-12) * k / np.maximum(k - 2, 1) / np.maximum(sxx / np.maximum(n, 1e-12) * k, 1e-300))

        def fslope(rows, fx):                     # 고른 ITEM 들(rows)의 인자 fx 에 대한 (기울기 차 × 범위 ÷ σ, 표준오차)
            lo_, hi_ = np.nanpercentile(fx, [2.5, 97.5]); span = hi_ - lo_; s = sw[rows]
            if tA is not None:
                fT = TL.med(fx[None, :gs], np.arange(gs))[0]; Wr = Wt[rows] if Wt.shape[1] == len(fT) else None
                bA, seA = slope(tA[rows], fT, medA[rows], sA[rows], Wr); bB, seB = slope(tB[rows], fT, medB[rows], sB[rows], Wr)
            else:
                bA, seA = slope(A[rows], fx[:gs], medA[rows], s); bB, seB = slope(B[rows], fx[gs:], medB[rows], s)
            return (bA - bB) * span / sw[rows], np.sqrt(seA ** 2 + seB ** 2) * span / sw[rows]
        if cand is None:                              # 상관 랭크 없음 = 구분인자 1번(이전 그대로)
            if f0 is not None:
                R["e_F"], R["u_F"] = fslope(np.arange(NM), f0)
            else:
                R["e_F"] = np.zeros(NM); R["u_F"] = np.zeros(NM)
        else:                                         # ITEM 마다 후보 인자(cand, -1 = 빈 칸) 중 가장 확실한 것
            KC = cand.shape[1]; E = np.full((NM, KC), np.nan); U = np.full((NM, KC), np.nan)
            for j in range(KC):
                for fi in np.unique(cand[:, j]):
                    if fi < 0:
                        continue
                    rows = np.flatnonzero(cand[:, j] == fi); E[rows, j], U[rows, j] = fslope(rows, fac(int(fi)))
            nk = (cand >= 0).sum(1); scl = np.array([fr_scale(int(k)) for k in nk])
            Ua = U * scl[:, None]; score = np.where(np.isfinite(E) & np.isfinite(Ua), np.abs(E) - K * Ua, -np.inf)
            sel = np.where(nk > 0, score.argmax(1), -1); r_ = np.arange(NM); s0 = np.maximum(sel, 0)
            R["e_F"] = np.where(sel >= 0, E[r_, s0], 0.0); R["u_F"] = np.where(sel >= 0, Ua[r_, s0], 0.0)
            R["e_F"] = np.nan_to_num(R["e_F"]); R["u_F"] = np.nan_to_num(R["u_F"])
            R["fE"], R["fsel"] = E, sel
    return R


# ---------------------------------------------------------------- 판정
def rob(x):
    x = x[np.isfinite(x)]
    if not x.size:                                # 판정할 수 있는 ITEM 이 하나도 없을 때
        return 0.0, 0.0
    q = np.percentile(x, [25, 50, 75]); return q[1], (q[2] - q[0]) / 1.349


def judge(R, sens=1.0, bg=True):
    n = len(R["nA"]); valid = (R["nA"] >= MIN_N) & (R["nB"] >= MIN_N) & (R["sw"] > 0)
    out = dict(valid=valid, lo={}, hi={}, e={}, T={}, bg={})
    with np.errstate(all="ignore"):
        for c in COMP:
            if c == "P":                              # 분산 영역에서 구하고 진폭(제곱근)으로 돌려놓는다
                v, u = R["vP"], R["u_vP"]; cen, rsd = rob(v[valid])
                lo, hi, e = np.sqrt(np.maximum(v - K * u, 0)), np.sqrt(np.maximum(v + K_EQ * u, 0)), np.sqrt(np.maximum(v, 0))
                b = float(np.sqrt(max(cen + KB * rsd, 0)))
            else:
                e, u = R["e_" + c], R["u_" + c]; cen, rsd = rob(np.abs(e[valid]))
                lo, hi = np.maximum(np.abs(e) - K * u, 0), np.abs(e) + K_EQ * u
                b = float(cen + KB * rsd)
            out["lo"][c], out["hi"][c], out["e"][c], out["bg"][c] = lo, hi, e, b
            out["T"][c] = max(T0[c] * sens, b) if bg else T0[c] * sens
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


def sig1(M, R, keys, levels, factor, pairs, window, fr=None):
    """리포트용 선별 결과(dict, schema sig-1). levels = [(id, 이름, 배수, judge 결과)].
    지표 크기 · 최소 · 최대(e · lo · hi)와 평소 변동 상한은 민감도와 무관하다 — 단계마다 다른 것은 기준 T 와 판정뿐."""
    J0 = next(J for lid, _, _, J in levels if lid == LEVEL0)
    col = lambda x, d: [sig(t, d) for t in x]
    whole = lambda x: [int(t) if float(t).is_integer() else float(t) for t in x]      # 0.5 단위 개수(동점 반씩)
    fams = [family(k) for k in keys]; names = list(dict.fromkeys(fams)); fi = {f: i for i, f in enumerate(names)}
    out = dict(schema="sig-1", created=M.get("created"), n=len(keys),
               keys_sha=hashlib.sha256("\n".join(keys).encode("utf-8")).hexdigest()[:16],
               made=time.strftime("%Y-%m-%dT%H:%M:%S"), by="tools/sig_screen.py",
               factor=factor, pairs=pairs, window=window, comp=list(COMP), name=NAME,
               rule=dict(K=K, K_EQ=K_EQ, KB=KB, STRONG=STRONG, MIN_N=MIN_N, K_TAIL=K_TAIL, RES_K=RES_K, TAIL_HALF=TAIL_HALF, K_EXT=K_EXT,
                         K_EXT_T=K_EXT_T, TILE_MIN=TILE_MIN, T_COVER=T_COVER, KLEV=KLEV, I_MIN=I_MIN),
               logic="2026-12-16",
               T0=T0, bg={c: sig(J0["bg"][c]) for c in COMP}, level0=LEVEL0, levels=[], state={})
    for lid, label, x, J in levels:
        S = states(J); v = S.max(1)
        out["levels"].append(dict(id=lid, label=label, x=x, T={c: sig(J["T"][c]) for c in COMP},
                                  cnt={CNT_KEYS[k]: int((v == k).sum()) for k in range(5)}))
        out["state"][lid] = "".join(map(str, S.ravel().tolist()))
    for f in ("e", "lo", "hi"):
        out[f] = {c: col(J0[f][c], 4) for c in COMP}
    out["fam"] = dict(names=names, idx=[fi[f] for f in fams])
    out.update(nA=R["nA"].tolist(), nB=R["nB"].tolist(), nP=R["nP"].tolist(),
               sw=col(R["sw"], 5), medA=col(R["medA"], 5), medB=col(R["medB"], 5), sA=col(R["sA"], 5), sB=col(R["sB"], 5),
               dL=col(R["dL"], 5), psup=col(R["psup"], 3), cA=whole(R["cA"]), cB=whole(R["cB"]),
               ptype=R["ptype"].astype(int).tolist(), psign=np.nan_to_num(R["psign"]).astype(int).tolist())
    # 판정 품질 진단(2026-12-16): iso = 공간 지지를 못 받아 뺀 슬롯 짝 수 · tdn = 인접 타일 · 인자 순서 지지를 못 받은 shot 단위 타일 수 ·
    # sfl = σ 하한 적용(1) · few = 값 수준이 KLEV 개 이하(1) · rho = 차이 지도 Moran's I(유효 표본 보정) · kap = 패턴의 타일 연속성 배수
    out["gq"] = dict(iso=R["iso"].astype(int).tolist(), tdn=R["tdn"].astype(int).tolist(), sfl=R["sfl"].astype(int).tolist(),
                     few=R["few"].astype(int).tolist(), rho=col(R["rho"], 3), kap=col(R["kap"], 3))
    if fr is not None:                                # 상관 랭크(--frank): ITEM 마다 후보 [인자 번호, 순위, 점수, 기울기 차(σ)] · 고른 후보 번호
        top = []
        for i in range(len(keys)):
            top.append([[int(fi), sig(rk, 6), sig(scr, 4), sig(R["fE"][i, j], 4)] for j, (fi, rk, scr) in enumerate(fr["top"][i])])
        out["frank"] = dict(method=fr["method"], k=FR_K, n=fr["n"], factors=fr["names"], top=top,
                            sel=[int(x) for x in R["fsel"]])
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


def read_frank(path, M, keys):
    """상관 랭크 CSV(item, factor, score, rank) → ITEM 마다 순위 높은 인자 FR_K 개 [(인자 번호, 순위, 점수)] 와 후보 행렬."""
    fac = M.get("factors") or []
    if not fac:
        raise SystemExit("--frank: manifest.js 에 구분인자(factors)가 없음 — 상관 랭크를 쓸 수 없음")
    names = [str(f.get("name") or f.get("key") or f"구분인자 {i + 1}") for i, f in enumerate(fac)]
    fidx = {}
    for i, f in enumerate(fac):
        for nm in (f.get("name"), f.get("key")):
            if nm is not None:
                fidx.setdefault(str(nm), i)
    kidx = {k: i for i, k in enumerate(keys)}
    rows, bad_i, bad_f, bad_r = [], set(), set(), 0
    with open(path, encoding="utf-8-sig", newline="") as fh:
        rd = csv.DictReader(fh)
        need = {"item", "factor", "score", "rank"}
        if not rd.fieldnames or not need <= {c.strip().lower() for c in rd.fieldnames}:
            raise SystemExit(f"--frank {path}: 머리줄에 item, factor, score, rank 열이 있어야 함 (지금 {rd.fieldnames})")
        for r in rd:
            r = {(k or "").strip().lower(): (v or "").strip() for k, v in r.items()}
            i, f = kidx.get(r["item"]), fidx.get(r["factor"])
            if i is None:
                bad_i.add(r["item"]); continue
            if f is None:
                bad_f.add(r["factor"]); continue
            try:
                rk, sc = float(r["rank"]), float(r["score"])
            except ValueError:
                bad_r += 1; continue
            if not (math.isfinite(rk) and math.isfinite(sc)):
                bad_r += 1; continue
            rows.append((rk, i, f, sc))
    rows.sort(key=lambda t: t[0])
    top = [[] for _ in keys]
    for rk, i, f, sc in rows:
        if len(top[i]) < FR_K and all(f != t[0] for t in top[i]):
            top[i].append((f, rk, sc))
    cand = np.full((len(keys), FR_K), -1, dtype=int)
    for i, t in enumerate(top):
        for j, (f, _, _) in enumerate(t):
            cand[i, j] = f
        if not t:                                     # CSV 에 없는 ITEM = 구분인자 1번(이전 그대로)
            cand[i, 0] = 0
    miss = sum(1 for t in top if not t)
    msg = f"상관 랭크: {len(rows)}행 · ITEM {len(keys) - miss}/{len(keys)}개에 후보 인자(최대 {FR_K}개)"
    if miss:
        msg += f" · 랭크에 없는 ITEM {miss}개는 구분인자 1번({names[0]})"
    if bad_i or bad_f or bad_r:
        msg += (f" · 무시: 모르는 ITEM {len(bad_i)}개" + (f"(예: {sorted(bad_i)[0]})" if bad_i else "")
                + f" · 모르는 인자 {len(bad_f)}개" + (f"(예: {sorted(bad_f)[0]})" if bad_f else "") + f" · 숫자가 아닌 행 {bad_r}개")
    print(msg)
    return dict(names=names, top=top, n=len(rows)), cand


def main():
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
    ap.add_argument("--frank", metavar="CSV", help="ML 상관 랭크(item, factor, score, rank — ITEM × 인자 전체 한 줄 순위). "
                    f"인자 지표가 ITEM 마다 순위 높은 인자 {FR_K}개를 봄. 형식 · 연결 방법은 이 파일 머리 설명 참고")
    ap.add_argument("--frank-method", metavar="이름", help="상관 랭크를 만든 방법 이름(화면 도움말에 표시, 기본 = CSV 파일 이름)")
    a = ap.parse_args()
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
    f0 = F.factor(0) if M.get("factors") else None
    keys = [m["key"] for m in M["metrics"]]; fr = cand = None
    if a.frank:
        fr, cand = read_frank(a.frank, M, keys); fr["method"] = a.frank_method or Path(a.frank).name
    fcache = {}

    def fac(i):
        if i not in fcache:
            fcache[i] = F.factor(i)
        return fcache[i]
    TL = Tiles(F.F.get("t"), sx[:rows], sy[:rows])               # 2026-12-16: 타일(shot) 구조 — 타일 지지 · 타일 Geary · 타일 단위 인자 회귀
    print(f"타일 {TL.NT}개 — 타일 단계 사용" if TL.ok else f"타일 {getattr(TL, 'NT', 0)}개 — 타일 단계 건너뜀(최소 {TILE_MIN}개)")
    parts = []
    for cid, ks in F.bundles():
        V = F.values(cid, ks)
        if len(dropB):
            V[:, dropB] = np.nan
        cc = cand[ks] if cand is not None else None
        fsel0 = np.where(cc[:, 0] >= 0, cc[:, 0], 0) if cc is not None else np.zeros(len(ks), int)
        r = analyze(V, gs, ia, ib, sx, sy, f0, h, fac, cc, TL, fsel0); r["k"] = np.array(ks); parts.append(r)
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
    print(f"가비지 억제: σ 하한 {int(R['sfl'].sum())}개 · 수준 {KLEV}개 이하 {int(R['few'].sum())}개 · 고립 극값을 뺀 ITEM {int((R['iso'] > 0).sum())}개"
          f"(슬롯 짝 {int(R['iso'].sum())}개) · 지지 없는 shot 단위 타일을 뺀 ITEM {int((R['tdn'] > 0).sum())}개")
    print("평소 변동 상한: " + " · ".join(f"{NAME[c]} {J['bg'][c]:.3g}" for c in COMP) + f"   적용 기준({LEVEL0}): " + " · ".join(f"{NAME[c]} {J['T'][c]:.3g}" for c in COMP))
    for lid, label, x, Jl in levels:
        inn = scope if scope is not None else np.ones(len(keys), bool)
        print(f"판정({label} ×{x:g}): " + " · ".join(f"{s} {int(((Jl['verdict'] == s) & inn).sum())}" for s in ("강함", "유의", "경계", "없음", "불가"))
              + (f" · 판정 안 함 {int((~inn).sum())}" if scope is not None else ""))
    factor = (M["factors"][0].get("name") or M["factors"][0].get("key") or "구분인자 1") if M.get("factors") else None

    T = None
    if a.truth:
        T = {r["key"]: r for r in csv.DictReader(open(a.truth, encoding="utf-8"))}
    out = sig1(M, R, keys, levels, factor, int(len(ia)), h, fr)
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
    p = write_js(Path(a.data) / "sig.js", "SG_SCREEN", out)
    print(f"→ {p} ({p.stat().st_size / 1024:.0f} KB, sig-1) · 리포트를 다시 만들면 'SenPIA 제안' 시트가 들어감")
    if T:
        tt = np.array([T[k]["tier"] or "none" for k in keys]); VS = ("강함", "유의", "경계", "없음", "불가")
        print("\n정답표와 비교(행 = 심은 세기, 열 = 판정)\n" + f"{'':8s}{'n':>6s}" + "".join(f"{x:>6s}" for x in VS))
        for t in ("none", "weak", "medium", "strong"):
            m = tt == t; print(f"{t:8s}{int(m.sum()):6d}" + "".join(f"{int((v[m] == x).sum()):6d}" for x in VS))


if __name__ == "__main__":
    main()
