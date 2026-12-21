/* sigscreen.js — 시트 "SenPIA 제안"(유의차 자동 선별 결과) + 대시보드가 함께 쓰는 선별 모델 RK.sig. sig.js 가 있을 때만 html 에 들어간다.
   데이터 = window.SG_SCREEN (data/sig.js, schema sig-1). 로더 머리의 동기 <script src> 로 읽힌다. 계약 = INTEGRATION.md §11.
   판정은 데이터에 들어 있다(민감도 단계마다 ITEM × 지표 숫자 0–4). 여기서는 보여 주기 · 정렬만 한다 — 판정 규칙 사본 없음.
   순서: shell.js → 이 파일 → widedash.js. 이 파일이 읽히는 순간(시작 전) RK.sig(선별 모델)를 만든다 — DOM · RK.dash 는 쓰지 않음.
     실패하면 RK.sig = null, RK.sigErr = 안내 글(대시보드는 패턴차 그대로, 시트는 시작 때 안내).
   셸 · 대시보드와의 연결:
     - RK.start 를 감싸 시작 뒤 시트 화면을 만든다. A1 은 보일 때(ResizeObserver) · 테마가 바뀔 때(<html data-theme>) 다시 그린다.
     - ITEM 의 검토 판정 = RK.dash.statusOf(i)(대시보드 StatusStore.of). 판정 버튼 · 단축키 = RK.dash.judge / undo / keyAction(같은 기록 · 알림).
       판정을 바꾸면 셸 저장(RK.onSave)이 불리므로 그때 다시 읽는다.
     - [분석에서 보기] = 시트 버튼 클릭 + 항목 검색창(#dq)에 ITEM 이름 입력(대시보드의 input 처리를 그대로 씀).
     - A1 맵 · 값의 분포 = RK.dash.itemRows(i) 원값(대시보드 로더).
   보기 상태(민감도 · 필터 · 정렬 · 선택 ITEM)는 localStorage "rk-sig:<리포트 id>" 에 저장. 시험 · 디버그용 = window.SGS */
(function () {
  "use strict";
  var RK = window.RK = window.RK || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var HAS = Object.prototype.hasOwnProperty;
  /* 두 조건의 화면 이름(2026-12-17 용어 통일) — 여기 두 줄만 바꾸면 판정 칩 · 문장 · Sweet Tile · 요약 · 도움말이 모두 바뀜. TERM_E = 좌우 타일마다 바뀌는 조건 · TERM_F = 상하 */
  var TERM_E = "EEE", TERM_F = "FFF";
  var TERM_X = TERM_E + "×" + TERM_F, TERM_SORT = "유의차 큰 순";
  if (window.RK) window.RK.terms = { E: TERM_E, F: TERM_F };   // 두 조건의 화면 이름을 밖에서 읽게(2026-12-19, 시트 "매뉴얼"의 글이 같은 이름을 쓰도록)
  var ICO = {                                                   // 선 아이콘(24 상자) — 흐름 줄 · 묶음 머리 · 사이드바 칩
    folder: "M3 7h6l2 2h10v10H3z", grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z", db: "M4 6c0 1.7 3.6 3 8 3s8-1.3 8-3-3.6-3-8-3-8 1.3-8 3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
    star: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z", user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6",
    cL: "M4 19h16M12 15V5M8 9l4-4 4 4", cS: "M3 12h18M3 12l4-4M3 12l4 4M21 12l-4-4M21 12l-4 4", cT: "M3 18h10M19 6v.01M19 11v.01",
    cP: "M3 14c2.5-6 5.5-6 9 0s6.5 6 9 0", cF: "M4 20L20 4M14 4h6v6",
    cH: "M3 12h17M14 6l6 6-6 6", cV: "M4 5c2.5 16 13.5 16 16 0", cX: "M5 5l14 14M19 5L5 19",   // 가로 · 세로 인자 반응 판정(2026-12-16): 가로(좌우) · 세로(포물선) · 가로×세로
    sieve: "M3 5h18l-7 8v6l-4 2v-8z", sheet: "M4 4h16v16H4zM4 10h16M10 10v10", chart: "M3 3v18h18M7 15l4-4 3 3 5-6", check: "M4 12l5 5L20 6", pin: "M9 3h6l-1 7 3 3H7l3-3zM12 13v8", flag: "M5 21V4M5 4h11l-2 4 2 4H5", out: "M7 17L17 7M9 7h8v8" };
  function ico(name) { var NS = "http://www.w3.org/2000/svg", g = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); g.setAttribute("viewBox", "0 0 24 24"); g.setAttribute("class", "sg-ico"); g.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICO[name]); g.appendChild(p); return g; }
  /* 반응 판정 칩 = 지도 띠(2026-12-16): E(H) = 가로 세 칸(왼쪽 끝 · 센터 · 오른쪽 끝) · F(V) = 세로 세 칸(위쪽 끝 · 센터 · 아래쪽 끝) — 진할수록 그 자리 값이 높음
     (반응 계수 xy.cf 로 설계 범위 끝 · 센터의 예측값을 구해 가장 낮은 칸 .2 ~ 가장 높은 칸 1 로 칠함, cf 가 없으면 모양 xy.sh 로).
     E×F(X) = 2 × 2 칸, 값이 높은 대각선을 진하게. 칸 색 = 판정(예전과 같음), 띠 색 = 글자색. ITEM 이 없으면(목록 머리) 기본 띠 */
  var XYL = { H: TERM_E.charAt(0), V: TERM_F.charAt(0) }, XY_SH = { 1: [.2, .55, 1], 2: [1, .55, .2], 3: [.3, 1, .3], 4: [.75, .2, .75] };
  function xyLev(c, i) {                                       // 세 칸 진하기 [낮은 단계 끝, 센터, 높은 단계 끝]
    var F = S.xy || {}, cf = F.cf, rg = c === "H" ? F.h : F.v, a = c === "H" ? ["h1", "h2"] : ["v1", "v2"];
    if (i != null && cf && cf[a[0]] && rg) { var b1 = num(cf[a[0]][i]), b2 = num(cf[a[1]][i]);
      if (b1 === b1 && b2 === b2 && (b1 || b2)) { var g = [rg[0], 0, rg[1]].map(function (t) { return b1 * t + b2 * t * t; }), lo = Math.min.apply(null, g), hi = Math.max.apply(null, g);
        if (hi - lo > 1e-9) return g.map(function (v) { return .2 + .8 * (v - lo) / (hi - lo); }); } }
    var sh = i != null ? xyGet("sh", c, i) : 1; return (XY_SH[sh] || [.45, .45, .45]).slice();
  }
  function xyStrip(c, i) {
    var NS = "http://www.w3.org/2000/svg", g = document.createElementNS(NS, "svg"); g.setAttribute("viewBox", "0 0 16 16"); g.setAttribute("class", "sg-xs"); g.setAttribute("aria-hidden", "true");
    function box(x, y, w, h, o) { var r = document.createElementNS(NS, "rect"); r.setAttribute("x", x); r.setAttribute("y", y); r.setAttribute("width", w); r.setAttribute("height", h); r.setAttribute("rx", 1); r.setAttribute("fill", "currentColor"); r.setAttribute("opacity", o.toFixed(2)); g.appendChild(r); }
    if (c === "X") { var d = i != null ? xyGet("sh", "X", i) : 1, A = d === 2 ? .25 : 1, B = d === 2 ? 1 : .25;   // 1 = 오른쪽 위 · 왼쪽 아래 높음, 2 = 오른쪽 아래 · 왼쪽 위 높음
      box(1.5, 1.5, 6, 6, B); box(8.5, 1.5, 6, 6, A); box(1.5, 8.5, 6, 6, A); box(8.5, 8.5, 6, 6, B); return g; }
    var L = xyLev(c, i);
    if (c === "H") L.forEach(function (o, k) { box(1 + k * 5, 4.5, 4, 7, o); });
    else [L[2], L[1], L[0]].forEach(function (o, k) { box(4.5, 1 + k * 5, 7, 4, o); });   // 세로 = 위쪽 끝(높은 단계)부터
    return g;
  }
  function cico(c, cls, title, i) {                            // 지표 아이콘 칸: <i class=cls><svg …></i> (c = L·S·T·P·F, 그 밖은 글자) · i = ITEM(반응 판정 칩의 지도 띠)
    if (isXY() && xyC(c)) { var x = el("i", (cls ? cls + " " : "") + "xw"); if (XYL[c]) x.appendChild(el("b", null, XYL[c])); x.appendChild(xyStrip(c, i)); if (title) x.title = title; return x; }
    var k = el("i", cls); if (ICO["c" + c]) k.appendChild(ico("c" + c)); else k.textContent = c; if (title) k.title = title; return k;
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
  function dark() { return document.documentElement.getAttribute("data-theme") === "dark"; }

  /* ================= 표시 상수 ================= */
  var VI = [                                                    // 판정 숫자 0–4 (데이터의 state 글자)
    { ic: bars(-1), lab: "판정 불가", v: "--sg-v0" }, { ic: bars(0), lab: "차이 없음", v: "--sg-v1" }, { ic: bars(1), lab: "경계", v: "--sg-v2" },
    { ic: bars(2), lab: "차이 있음", v: "--sg-v3" }, { ic: bars(3), lab: "강한 차이", v: "--sg-v4" }];
  /* 2026-12-09 판정 아이콘 = 신호 막대(같은 16 상자 SVG): 채운 막대 수 = 차이 세기(없음 0 · 경계 1 · 차이 있음 2 · 강한 차이 3), 판정 불가 = 빗금.
     예전 글자 기호(○ ◐ ◕ ●)는 글꼴마다 크기가 달라 ◐ 만 크게 보였음. 색은 currentColor(= 판정 색) */
  function bars(n) {
    if (n < 0) return '<svg class="sg-vbar" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 12.5l9-9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    var R = [[2, 9, 5], [6.5, 6, 8], [11, 2, 12]];
    return '<svg class="sg-vbar" viewBox="0 0 16 16" aria-hidden="true">' + R.map(function (r, i) {
      return i < n ? '<rect x="' + r[0] + '" y="' + r[1] + '" width="3" height="' + r[2] + '" rx="1" fill="currentColor"/>'
        : '<rect x="' + (r[0] + .5) + '" y="' + (r[1] + .5) + '" width="2" height="' + (r[2] - 1) + '" rx=".8" fill="none" stroke="currentColor" stroke-width="1" opacity=".55"/>'; }).join("") + "</svg>";
  }
  var CNAME = { L: "수준", S: "산포", T: "꼬리", P: "패턴", F: "인자", H: TERM_E, V: TERM_F, X: TERM_X };
  var CDESC = { L: "전체가 높/낮음", S: "퍼진 정도", T: "튀는 슬롯", P: "Map 모양", F: "인자 기울기", H: TERM_E + "(좌우 타일) 단계에 따른 변화", V: TERM_F + "(상하 타일) 단계에 따른 변화", X: TERM_E + " 에 따라 " + TERM_F + " 반응이 달라짐" };
  var PTYPE = { 1: "x 방향 기울기", 2: "y 방향 기울기", 3: "중심–가장자리", 4: "국소·복합 패턴" };
  var STLAB = { pending: "PENDING", check: "CHECK", pass: "PASS" };
  var VF = ["rec", "sig", "4", "3", "2", "1", "0", "all"], KMORE = false;   // sig = 유의차(강한 차이 + 차이 있음, 2026-12-17) · KMORE = 판정별 타일 · 사유 펼침             // 판정 필터 값(rec = 강함 + 유의)
  var YMAX = 6, LIST_LIM = 300, FAM_LIM = 3;
  var DIST_SPIKES = 3, DIST_JUMP = 2;                            // 값의 분포: 튄 칸 최대 수 · '튐' 기준(앞 칸 / 다음 칸 비율)
  var REC_FAM = 3;                                              // 2026-12-10 제안 = 강한 차이 + 차이 있음 중 묶음(앞 3토큰)마다 상위 3개(2026-12-11: 필수 ITEM 먼저, 그다음 유의차 큰 순) — tools/sig_screen.py REC_FAM 과 같게
  var SKEY = "rk-sig:" + (($('meta[name="rk-report-id"]') || {}).content || "sample");
  /* A1 색: 원값 11단계(대시보드 SEQ 와 같은 쿨-웜) · 결측. 차이 7단계 = 색 변수 --sg-d0…6(sigscreen.css, 라이트 · 다크 — 분석 시트 DIFF 맵과 같음) */
  var A1SEQ = ["#3b4cc0", "#5977e3", "#7b9ff9", "#9ebeff", "#c0d4f5", "#dddcdc", "#f2cbb7", "#f7ac8e", "#ee8468", "#d65244", "#b40426"];
  var A1NUL = "#ecebe6", A1NUL_D = "#33332f", A1BINS = 56;

  /* ================= 모델(파일이 읽힐 때 만듦) ================= */
  var M = null, S = null, NM = 0, NC = 5, KEYS = [], KEYL = [], COMP = [], CI = {}, CN = CNAME, STRONG = 2.5, MIN_N = 30, GA = "gA", GB = "gB";
  var LV = {}, LVIDS = [], L0 = "", CACHE = {}, DWIN = 7;
  var FAMI = null, FAMN = null, FAMTOT = null;
  var MUST = null, NMUST = 0, NREST = 0, SCOPE = null;          // SCOPE = sig.js 판정 범위(없으면 전체) — 밖 = '판정 안 함'
  function inScope(i) { return !SCOPE || !!SCOPE[i]; }
  var OUT_LAB = "판정 안 함", OUT_TIP = "판정 안 함 — T ITEM 이 아니라 SenPIA 판정 범위 밖";                                   // 필수 ITEM(data/must.js, 선택) — 분석 시트의 기본 보기 범위

  /* ================= 수 · 글자 ================= */
  function num(x) { return x == null ? NaN : x; }
  function fmt(x, n) {
    if (x == null || !isFinite(x)) return "–"; if (x === 0) return "0"; n = n || 4; var a = Math.abs(x);
    if (a >= 1e7 || a < 1e-5) return x.toExponential(2);
    var d = Math.max(0, n - 1 - Math.floor(Math.log10(a))); return x.toLocaleString("en-US", { maximumFractionDigits: Math.min(d, 9) });
  }
  function sgn(x, d) { return (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(d == null ? 2 : d); }
  function nIn() { if (!SCOPE) return NM; var c = 0; for (var i = 0; i < NM; i++) c += SCOPE[i]; return c; }   // 판정한 ITEM 수
  function pct(n) { var d = nIn(); return (d ? n / d * 100 : 0).toFixed(1) + "%"; }
  function unit(c, x, d) { if (x == null || !isFinite(x)) return "–"; return c === "S" ? "×" + Math.exp(x).toFixed(d == null ? 3 : d) : c === "T" ? (x * 100).toFixed(d == null ? 2 : d - 1) + "%p" : x.toFixed(d == null ? 3 : d) + "σ"; }
  function fl(x, d) { if (x >= FL_CAP) return FL_CAP + "+"; if (x >= 10) d = 0; var k = Math.pow(10, d); return (Math.floor(x * k + 1e-9) / k).toFixed(d); }   // 2026-12-11: 10배 이상 = 정수 · FL_CAP(100)배 이상 = "100+"(자리수 큰 숫자 방지, 정확한 값은 자세히 표의 크기 · 기준)
  var FL_CAP = 100;   // 기준 배수는 내림(0.996배를 "1.0배"로 보이지 않게)
  function times(x, d) { return x == null || !isFinite(x) ? "–" : fl(x, d == null ? 2 : d) + "배"; }
  function gname(g, alt) { return typeof g === "string" ? g : (g && (g.name || g.id)) || alt; }
  function byKey(a, b) { return KEYS[a] < KEYS[b] ? -1 : KEYS[a] > KEYS[b] ? 1 : a - b; }

  function build() {                                            // → null(성공) 또는 안내 글
    M = window.MX_MANIFEST; S = window.SG_SCREEN;
    if (!M) { var mx = document.getElementById("mx-manifest"); if (mx) M = JSON.parse(mx.textContent); }
    if (!S) return "선별 결과 파일(sig.js)을 불러오지 못했습니다. 데이터 폴더에 sig.js 가 있는지 확인하세요.";
    if (!M || S.schema !== "sig-1") return "선별 결과의 형식이 이 리포트와 다릅니다 (sig.js schema " + (S && S.schema) + ", 기대 sig-1).";
    if (S.created !== M.created || S.n !== M.metrics.length || M.partitions.length !== 1 || (M.groups || []).length !== 2)
      return "선별 결과(sig.js)가 지금 데이터와 짝이 맞지 않습니다 — 데이터를 다시 만든 뒤 선별 도구(tools/sig_screen.py)를 다시 돌리지 않았을 수 있습니다. 도구를 다시 돌리면 리포트를 다시 만들지 않아도 반영됩니다.";
    NM = S.n; SCOPE = null;
    if (S.scope && typeof S.scope.inn === "string" && S.scope.inn.length === S.n) { SCOPE = new Uint8Array(NM); for (var z = 0; z < NM; z++) SCOPE[z] = S.scope.inn.charCodeAt(z) === 49 ? 1 : 0; }   // 판정 범위(필수 목록, 2026-12-10)
    KEYS = M.metrics.map(function (m) { return String(m.key); }); KEYL = KEYS.map(function (k) { return k.toLowerCase(); });
    COMP = S.comp; NC = COMP.length; COMP.forEach(function (c, n) { CI[c] = n; }); CN = Object.assign({}, CNAME, S.name || {}); if (S.design === "xy") { CN.H = TERM_E; CN.V = TERM_F; CN.X = TERM_X; }   // 반응 판정 = 화면 이름은 TERM_* 하나로
    STRONG = S.rule && +S.rule.STRONG > 1 ? +S.rule.STRONG : 2.5; MIN_N = S.rule && S.rule.MIN_N != null ? S.rule.MIN_N : 30;
    GA = gname(M.groups[0], "gA"); GB = gname(M.groups[1], "gB"); DWIN = Math.max(1, +S.window || 7);
    S.levels.forEach(function (l) { LV[l.id] = l; LVIDS.push(l.id); }); L0 = LV[S.level0] ? S.level0 : LVIDS[0];
    if (S.fam && S.fam.names && S.fam.idx) { FAMN = S.fam.names.map(String); FAMI = S.fam.idx; }
    else { FAMN = KEYS.slice(); FAMI = KEYS.map(function (_, i) { return i; }); }
    FAMTOT = FAMN.map(function () { return 0; }); FAMI.forEach(function (f) { FAMTOT[f]++; });
    var MU = window.SG_MUST;                                    // { schema: "must-1", keys: [ITEM 이름 …] } — 리포트에 없는 이름은 무시
    if (MU && MU.schema === "must-1" && Array.isArray(MU.keys)) {
      var at = {}; KEYS.forEach(function (k, n) { at[k] = n; }); MUST = new Uint8Array(NM);
      MU.keys.forEach(function (k) { var n = at[String(k)]; if (n != null && !MUST[n]) { MUST[n] = 1; NMUST++; } });
      if (!NMUST) MUST = null;
    }
    var L00 = level(L0);                                        // 대시보드가 바로 쓰는 표준 단계만 미리(나머지는 시트가 고를 때)
    NREST = 0; if (MUST) for (var r = 0; r < NM; r++) if (!MUST[r] && !L00.rec[r]) NREST++;   // 3 그 외(필수 · 제안 밖)가 비면 단계 3 없음
    return null;
  }

  /* ================= 단계별 표시 값(판정은 데이터 그대로, 배수 · 사유 지표 · 유의차 순서는 정렬 · 그림용) ================= */
  function level(id) {
    if (CACHE[id]) return CACHE[id];
    var T = LV[id].T, s = S.state[id], vd = new Uint8Array(NM), best = new Float64Array(NM), est = new Float64Array(NM), why = new Array(NM), cnt = [0, 0, 0, 0, 0];
    for (var i = 0; i < NM; i++) {
      var m = 0, b = 0, eb = 0, w = COMP[0], wn = COMP[0];
      for (var j = 0; j < COMP.length; j++) {
        var c = COMP[j], d = s.charCodeAt(NC * i + j) - 48, lo = S.lo[c][i], e = S.e[c][i];
        if (d > m) m = d;
        var r = lo == null ? 0 : lo / T[c]; if (r > b) { b = r; w = c; }
        var re = e == null ? 0 : Math.abs(e) / T[c]; if (re > eb) { eb = re; wn = c; }
      }
      vd[i] = m; if (inScope(i)) cnt[m]++;
      if (m) { best[i] = b; est[i] = eb; why[i] = b > 0 ? w : wn; } else why[i] = "";
    }
    var want = LV[id].cnt, keys = ["na", "none", "border", "sig", "strong"];
    if (want && !SCOPE && keys.some(function (k, n) { return want[k] !== cnt[n]; }) && window.console) console.warn("[sigscreen] " + id + " 개수가 데이터 cnt 와 다름", cnt, want);
    // 유의차 큰 순 = 판정(강함 → … → 불가) → 확실한 최소 배수 → 추정 배수 → 이름. rank = 1부터, 판정 불가 = 0
    var o = []; for (i = 0; i < NM; i++) o.push(i);
    o.sort(function (a, b) { return vd[b] - vd[a] || best[b] - best[a] || est[b] - est[a] || byKey(a, b); });
    var ord = Int32Array.from(o), pos = new Int32Array(NM), rank = new Int32Array(NM);
    for (i = 0; i < NM; i++) { pos[ord[i]] = i; rank[ord[i]] = vd[ord[i]] ? i + 1 : 0; }
    var rec = new Uint8Array(NM), per = {}, nrec = 0;               // 제안 = 판정 ≥ 차이 있음 · 묶음마다 REC_FAM 개까지
    for (var pass = MUST ? 0 : 1; pass < 2; pass++)                 // 2026-12-11: 필수 ITEM 먼저(묶음 안에서 유의차 순서와 무관, 필수끼리는 유의차 순) → 남은 자리를 나머지로
      for (i = 0; i < NM; i++) { var k = ord[i]; if (vd[k] < 3) break; if (MUST && (pass === 0) !== !!MUST[k]) continue; var f = FAMI[k]; if ((per[f] || 0) < REC_FAM) { per[f] = (per[f] || 0) + 1; rec[k] = 1; nrec++; } }
    return (CACHE[id] = { id: id, T: T, s: s, vd: vd, best: best, est: est, why: why, cnt: cnt, ord: ord, pos: pos, rank: rank, rec: rec, nrec: nrec });
  }
  function cstate(i, c, L) { return L.s.charCodeAt(NC * i + CI[c]) - 48; }
  function overComps(i, L) {                                    // 기준을 확실히 넘은 지표(크기순)
    return COMP.filter(function (c) { return cstate(i, c, L) >= 3; }).sort(function (a, b) { return num(S.lo[b][i]) / L.T[b] - num(S.lo[a][i]) / L.T[a]; });
  }

  /* ================= 지표 문장 ================= */
  /* 가로 · 세로 인자 반응 판정(2026-12-16, sig.js design "xy" · xy): gA = 센터 타일 기준 좌우 가로 인자 · 상하 세로 인자 단계, gB = 같은 조건.
     지표 H · V · X = 설계 범위 안에서 그 효과가 만드는 변화폭(σ). 모양 xy.sh: 1 증가 · 2 감소 · 3 가운데 높음 · 4 가운데 낮음(H 는 오른쪽 + · V 는 위쪽 +) */
  function isXY() { return !!S && S.design === "xy"; }
  function xyC(c) { return c === "H" || c === "V" || c === "X"; }
  function xyGet(k, c, i) { var F = S.xy, a = F && F[k] && F[k][c]; return a ? a[i] : null; }
  function xyShape(c, i) {
    var sh = xyGet("sh", c, i);
    if (c === "X") return sh === 2 ? "오른쪽 아래 · 왼쪽 위에서 높음" : "오른쪽 위 · 왼쪽 아래에서 높음";
    var pos = c === "H" ? "오른쪽" : "위쪽";
    return sh === 1 ? pos + "으로 갈수록 증가" : sh === 2 ? pos + "으로 갈수록 감소" : sh === 3 ? "가운데가 높음" : sh === 4 ? "가운데가 낮음" : "";
  }
  function xySay(c, i, long) {
    var e = Math.abs(num(S.e[c][i])), nm = c === "X" ? TERM_E + " 에 따라 " + TERM_F + " 반응이 달라짐" : CN[c] + " 반응", shp = xyShape(c, i);
    if (!long) return nm + (c === "X" ? "" : " · " + shp);   // 짧은 문장 = 크기 단위는 배수 하나(σ 는 도움말 · 자세히)(2026-12-17)
    var F = S.xy || {}, rg = c === "H" ? F.h : c === "V" ? F.v : null, t = [];
    t.push(c === "X" ? TERM_E + " 단계에 따라 " + TERM_F + " 반응이 달라짐(" + shp + ")" : CN[c] + " 단계를 바꾸면 값이 달라짐 — " + shp);
    t.push("설계 범위" + (rg ? "(" + sgn(rg[0], 0) + " ~ " + sgn(rg[1], 0) + "칸)" : "") + "에서 " + e.toFixed(2) + "σ 변화");
    var sh = xyGet("sh", c, i), vx = xyGet("vx", c, i);
    if (rg && (sh === 1 || sh === 2) && rg[1] > rg[0]) t.push("한 칸당 약 " + (e / (rg[1] - rg[0])).toFixed(2) + "σ");
    if (vx != null && isFinite(vx) && (sh === 3 || sh === 4)) t.push("꼭짓점 = 센터에서 " + (c === "H" ? (vx >= 0 ? "오른쪽" : "왼쪽") : (vx >= 0 ? "위쪽" : "아래쪽")) + "으로 " + Math.abs(vx).toFixed(1) + "칸");
    var rp = xyGet("rep", c, i); if (rp != null && rp < 1) t.push("행 · 열마다 되풀이되는 정도가 낮아 " + Math.round(rp * 100) + "%만 인정");
    var pb = xyGet("pb", c, i); if (pb != null && pb >= .05) t.push(GB + " 단독에서도 보이는 그룹 고유 무늬 몫 " + (+pb).toFixed(2) + "σ 를 최소 크기에서 뺌");
    return t.join(" · ");
  }
  function cval(c, i) {                                         // [큰 글자, 작은 글자]
    var e = S.e[c][i];
    if (e == null || !isFinite(e)) return ["–", ""];
    if (xyC(c)) return [Math.abs(e).toFixed(2) + "σ", xyShape(c, i)];
    if (c === "L") return [sgn(e) + "σ", GA + (e >= 0 ? " 높음 " : " 낮음 ") + fmt(Math.abs(num(S.dL[i])), 3)];
    if (c === "S") return ["×" + Math.exp(Math.abs(e)).toFixed(2), (e >= 0 ? GA : GB) + " 가 더 퍼짐"];
    if (c === "T") return [sgn(e * 100, 1) + "%p", "튀는 슬롯 " + GA + " " + Math.round(num(S.cA[i])) + " · " + GB + " " + Math.round(num(S.cB[i]))];
    if (c === "P") return [e.toFixed(2) + "σ", PTYPE[S.ptype[i]] || ""];
    var f = frOf(i); return [sgn(e) + "σ", f ? "구분인자 " + f.name + " · 랭크 " + fmtN0(f.rank) + "위" : (S.factor || "인자") + " 범위 전체에서"];
  }
  /* 2026-12-10 상관 랭크(sig.js frank, 선택): 인자 지표가 ITEM 마다 고른 구분인자 — 이름 · 순위 · 점수(부호) · 후보 */
  function frOf(i) {
    var R = S.frank; if (!R || !R.top || !R.top[i]) return null; var j = R.sel[i]; if (!(j >= 0)) return null;
    var q = R.top[i][j]; return { name: R.factors[q[0]], rank: q[1], score: q[2], e: q[3], all: R.top[i], method: R.method || "상관 랭크" };
  }
  function cn(c, i) { var f = c === "F" && i != null ? frOf(i) : null; return CN[c] + (f ? " (구분인자 " + f.name + ")" : ""); }   // 글 속 지표 이름(인자 = 고른 구분인자)
  function cnEl(host, c, i) {                                   // 화면 속 지표 이름 = 두 글자 이름 + (인자면) 회색 꼬리표 [c3](2026-12-10 A안)
    host.appendChild(document.createTextNode(CN[c])); var f = c === "F" && i != null ? frOf(i) : null;
    if (f) { var t = el("span", "sg-ftag", f.name); t.title = "구분인자 " + f.name + " — 상관 랭크로 고른 인자"; host.appendChild(t); }
    return host;
  }
  function frTxt(f) {
    if (!f) return "";
    var dir = f.score > 0 ? "인자가 커질수록 값이 커지는 관계" : f.score < 0 ? "인자가 커질수록 값이 작아지는 관계" : "방향 없음";
    var cands = f.all.map(function (q) { return S.frank.factors[q[0]] + " " + (q[3] == null ? "–" : Math.abs(q[3]).toFixed(2) + "σ") + " (" + fmtN0(q[1]) + "위)"; }).join(" · ");
    return " · " + f.method + " " + fmtN0(f.rank) + "위, 점수 " + (f.score > 0 ? "+" : "") + f.score + "(" + dir + ") · 볼 인자 후보: " + cands;
  }
  function fmtN0(x) { return x == null ? "–" : Math.round(x).toLocaleString("en-US"); }
  function say(c, i, long) {                                    // 판정 문장: 기본 = 짧게(2026-12-11), long = 전체(도움말)
    var e = num(S.e[c][i]);
    if (xyC(c)) return xySay(c, i, long);
    if (!long) {
      if (c === "L") return GA + " 가 더 " + (e >= 0 ? "높음" : "낮음") + " · " + Math.abs(e).toFixed(1) + "σ";
      if (c === "S") return (e >= 0 ? GA : GB) + " 가 더 퍼짐 · " + fl(Math.exp(Math.abs(e)), 1) + "배";
      if (c === "T") return "튀는 슬롯 " + (e >= 0 ? GA : GB) + " 쪽 많음 (" + Math.round(num(S.cA[i])) + " : " + Math.round(num(S.cB[i])) + ")";
      if (c === "P") return "Map 모양 다름 · " + (PTYPE[S.ptype[i]] || "패턴");
      var fs = frOf(i); return (fs ? fs.name : S.factor || "구분인자") + " 기울기 다름 · " + Math.abs(e).toFixed(1) + "σ";
    }
    if (c === "L") return GA + " 가 " + GB + " 보다 전체적으로 " + (e >= 0 ? "높음" : "낮음") + " — " + fmt(Math.abs(num(S.dL[i])), 3) + " (" + Math.abs(e).toFixed(2) + "σ), 슬롯의 " + Math.round(num(S.psup[i]) * 100) + "%에서 " + GA + " > " + GB;
    if (c === "S") return (e >= 0 ? GA : GB) + " 의 산포가 " + (e >= 0 ? GB : GA) + " 의 " + Math.exp(Math.abs(e)).toFixed(2) + "배";
    if (c === "T") return "튀는 슬롯이 " + (e >= 0 ? GA : GB) + " 쪽에 더 많음 — " + GA + " " + Math.round(num(S.cA[i])) + "개 · " + GB + " " + Math.round(num(S.cB[i])) + "개 (" + (Math.abs(e) * 100).toFixed(1) + "%p)";
    if (c === "P") return "두 그룹의 Map 모양이 다름 — " + (PTYPE[S.ptype[i]] || "패턴") + ", 굴곡 크기 " + e.toFixed(2) + "σ";
    var f = frOf(i); return (f ? "구분인자 " + f.name : S.factor || "구분인자") + " 에 대한 기울기가 다름 — 인자 범위 전체에서 " + Math.abs(e).toFixed(2) + "σ 벌어짐" + frTxt(f);
  }
  function whyText(i, L) {                                      // 사유 글(수치 있음) — 시트 목록 · ① 도움말
    var v = L.vd[i]; if (!v) return "데이터 부족 또는 상수";
    var t = overComps(i, L).map(function (c) { return cn(c, i) + " " + cval(c, i)[0]; }).join(" · ");
    return t || (L.est[i] > 0 ? cn(L.why[i], i) + " " + cval(L.why[i], i)[0] : "");
  }
  function badgeRest(i, L) {                                    // ① 글의 판정 뒤 부분(지표 이름만, 수치 없음)
    var v = L.vd[i];
    if (v >= 3) { var o = overComps(i, L); return o.length ? " · " + o.map(function (c) { return CN[c]; }).join(" · ") : ""; }
    if (v === 2) return L.est[i] > 0 || L.best[i] > 0 ? " · " + CN[L.why[i]] : "";
    return "";
  }
  function badgeText(i, L) { return inScope(i) ? VI[L.vd[i]].lab + badgeRest(i, L) : OUT_LAB; }
  function lineText(i, L) { if (!inScope(i)) return OUT_TIP; var w = whyText(i, L); return VI[L.vd[i]].lab + (w ? " · " + w : ""); }
  function icon(v) { var ic = el("span", "sg-ic"); ic.innerHTML = VI[v].ic; ic.style.color = "var(" + VI[v].v + ")"; ic.setAttribute("aria-hidden", "true"); return ic; }
  function vbadge(v) { var b = el("span", "sg-vb"); b.appendChild(icon(v)); b.appendChild(document.createTextNode(VI[v].lab)); return b; }
  function lineEl(i, L) {                                       // ① 판정 한 줄 요소: 아이콘 + 판정(굵게) + 지표 이름
    var f = document.createDocumentFragment(), v = L.vd[i];
    if (!inScope(i)) { var o = el("span", "sg-out", OUT_LAB); o.title = OUT_TIP; f.appendChild(o); return f; }
    f.appendChild(icon(v)); f.appendChild(el("b", null, VI[v].lab)); var r = badgeRest(i, L); if (r) f.appendChild(document.createTextNode(r));
    return f;
  }
  /* 단계 칸 막대(2026-12-16): 칸 5개 = 기준 대비 배수 단계 MSTEP(기준 1 · 강함 STRONG · 5 · 10 · 20). 확실한 최소 배수(lo)가 그 단계 이상이면 칸이 켜짐 —
     예전 이어진 막대는 6배에서 꽉 차 상위 ITEM 이 모두 가득 찬 긴 막대로 보였음. 색 = 판정 색, 추정 크기(est)는 title 로만 */
  function msteps() { return [1, STRONG, 5, 10, 20].filter(function (x, k, a) { return k < 2 || x > a[1]; }); }
  function meter(lo, est, v) {                                  // lo · est = 기준 대비 배수
    var m = el("div", "sg-meter seg"), ST = msteps(), n = 0; m.style.setProperty("--mc", "var(" + VI[v].v + ")");
    ST.forEach(function (x) { var on = lo >= x - 1e-9; if (on) n++; m.appendChild(el("i", on ? "on" : null)); });
    m.title = "기준 대비 " + (isFinite(lo) ? "×" + fl(Math.max(0, lo), 1) : "–") + "(확실한 최소)" + (isFinite(est) && est > 0 ? " · 추정 ×" + fl(est, 1) : "") + " — 칸 = " + ST.map(function (x) { return "×" + x; }).join(" · ") + " 단계 중 " + n + "칸";
    m.setAttribute("role", "img"); m.setAttribute("aria-label", "기준 대비 단계 " + n + " / " + ST.length);
    return m;
  }
  function says(i, L) {                                         // 판정 문장 [{ cls, text }]
    var v = L.vd[i], o = [];
    if (!v && isXY() && S.xy && S.xy.ok === false) o.push({ cls: "main", text: "판정할 수 없음 · 타일 정보 부족", tip: TERM_E + " · " + TERM_F + " 반응은 타일마다 조건이 다른 데이터에서만 잴 수 있음 — 타일 정보가 없거나 타일 · 단계 수가 부족함" });
    else if (!v) o.push({ cls: "main", text: "판정할 수 없음 · 값 부족 또는 상수", tip: "판정할 수 없음 — 한 그룹의 값이 " + MIN_N + "개 미만이거나 값이 모두 같음 (" + GA + " " + S.nA[i] + "개 · " + GB + " " + S.nB[i] + "개)" });
    else {
      var over = overComps(i, L);
      if (over.length) over.forEach(function (c, n) { o.push({ cls: n ? "" : "main", text: say(c, i), tip: say(c, i, true) }); });
      else if (v === 1) o.push(isXY() ? { cls: "main", text: TERM_E + " · " + TERM_F + " 반응 없음", tip: "세 지표 모두 기준 안쪽 — " + TERM_E + " · " + TERM_F + " 를 바꿔도 값이 달라지지 않음(두 그룹 사이의 다른 차이는 판정에 쓰지 않음)" }
        : { cls: "main", text: "다섯 지표 모두 기준 안쪽", tip: "다섯 지표 모두 기준 안쪽 — 두 그룹을 같다고 봐도 됨" });
      else { o.push({ cls: "main", text: "기준 근처 · 확실하지 않음", tip: "기준을 확실히 넘지는 않지만, 넘지 않는다고도 말하기 어려움" }); if (L.est[i] > 0) o.push({ cls: "minor", text: "가장 가까운 지표: " + say(L.why[i], i), tip: say(L.why[i], i, true) }); }
    }
    return o;
  }
  function meterInfo(i, c, L) {                                 // 막대 도움말 [제목, [[이름, 값]…]]
    var cs = cstate(i, c, L), T = L.T[c], lo = num(S.lo[c][i]), hi = num(S.hi[c][i]), e = Math.abs(num(S.e[c][i]));
    return [cn(c, i) + " — " + VI[cs].lab, [["추정 크기", unit(c, e)], ["확실한 최소 크기", unit(c, lo)], ["최대 크기", unit(c, hi)], ["기준", unit(c, T)], ["기준 대비(최소)", times(lo / T)]]];
  }
  function meters(i, L, tip) {                                  // 지표 5개(이름 · 막대 · 값) 요소 — tip(wrap, c) 가 없으면 도움말을 title 글로
    var f = document.createDocumentFragment();
    COMP.forEach(function (c) {
      var cs = cstate(i, c, L), T = L.T[c], lo = num(S.lo[c][i]), e = Math.abs(num(S.e[c][i]));
      var n = el("div", "n"), cb = cico(c, "sg-cb c" + (L.vd[i] ? cs : 0), null, i); cb.setAttribute("aria-hidden", "true");
      n.appendChild(cb); cnEl(n, c, i); n.title = cn(c, i) + " — " + (CDESC[c] || "") + " · " + VI[cs].lab + (c === "F" ? frTxt(frOf(i)) : ""); f.appendChild(n);
      var wrap = el("div", "mwrap"); wrap.appendChild(meter((lo || 0) / T, (e || 0) / T, cs)); f.appendChild(wrap);
      var cv = cval(c, i), lr = lo / T, er = e / T, v = el("div", "f" + (lr >= .05 ? "" : " est"), lr >= .05 && isFinite(lr) ? "×" + fl(lr, 1) : isFinite(er) && er >= .05 ? "≈×" + fl(er, 1) : "–"); v.title = cv[0] + (cv[1] ? " · " + cv[1] : ""); f.appendChild(v);
      if (tip) tip(wrap, c);
      else { var t = meterInfo(i, c, L); wrap.title = t[0] + "\n" + t[1].map(function (r) { return r[0] + " " + r[1]; }).join("\n"); }
    });
    return f;
  }
  function panelEl(i, L) {                                      // ⑥ B 판정 탭 카드 본문: ① 줄은 카드가 따로 — 문장(최대 2) + 막대
    if (!inScope(i)) { var fo = document.createDocumentFragment(); fo.appendChild(el("p", "sg-outp", "T ITEM 이 아니라 SenPIA 판정을 하지 않았습니다.")); return fo; }
    var f = document.createDocumentFragment(), ul = el("ul", "sgb-says");
    var SS = says(i, L), v = L.vd[i];                            // 2026-12-09: 경계 · 차이 없음 = 카드마다 같은 문장 → 한 줄 요약, 긴 문장은 도움말
    if ((v === 1 || v === 2) && SS.length) {
      var li = el("li", "main short"); li.title = SS.map(function (s) { return s.tip || s.text; }).join("\n");
      if (v === 2 && L.est[i] > 0) { li.appendChild(el("span", "k", "가장 가까운 지표 ")); li.appendChild(el("b", null, CN[L.why[i]])); li.appendChild(document.createTextNode(" ≈×" + fl(L.est[i], 1))); }
      else li.appendChild(document.createTextNode(v === 1 ? (isXY() ? TERM_E + " · " + TERM_F + " 반응 없음" : "다섯 지표 모두 기준 안쪽") : "기준 근처"));
      ul.appendChild(li);
    } else SS.slice(0, 2).forEach(function (s) { var li2 = el("li", s.cls || null, s.text); if (s.tip) li2.title = s.tip; ul.appendChild(li2); });
    f.appendChild(ul);
    if (L.vd[i]) { var ml = el("div", "sgb-m"); ml.appendChild(meters(i, L)); f.appendChild(ml); }
    return f;
  }

  var buildErr = null;
  try { buildErr = build(); } catch (e) { buildErr = "선별 결과를 읽지 못했습니다: " + e.message; if (window.console) console.error(e); }
  if (buildErr) { RK.sig = null; RK.sigErr = buildErr; }
  else RK.sig = {
    n: NM, keys: KEYS, comp: COMP, cn: CN, L0: L0, ids: LVIDS, lv: LV, level: level, VI: VI, times: times,
    why: whyText, badgeText: badgeText, lineEl: lineEl, cells: cells, lineText: lineText, says: says, meters: meters, panelEl: panelEl,
    dsmooth: dsmooth, dbin: dbin, dwin: DWIN,                  // 차이 맵(분석 시트 B DIFF 맵도 이것으로 그림)
    xyOn: S.design === "xy" && !!(S.xy && S.xy.ok !== false), xyEl: function (i, L, mini) { return xyEl(i, L, mini); }, xyLabel: TERM_E + " · " + TERM_F + " 반응",   // 분석 시트 X - Item 자리(2026-12-17)
    center: function (i) { return ctrTag(i); },               // 분석 시트 카드 판정 줄: 센터형 칩(2026-12-16)
    star: star, must: function (i) { return !!(MUST && MUST[i]); }, rec: function (i) { return !!level(L0).rec[i]; }   // 분석 시트 카드: ★ = SenPIA 추천 · 필수 여부
  };

  /* ================= 시트 상태 ================= */
  var J = null, SHOWN = [];
  var st = { lv: "", vf: "rec", cf: "", q: "", sort: "size", sel: -1, open: {}, xp: {}, keep: false, sc: "must", rf: "todo", ctr: "" };   // xp = 묶음 펼침(이름 → 참 · 거짓, 없음 = 기본)   // sc · rf = 분석 시트 보기 범위(필수 · 그 외) · 미검토만
  var ready = false, tip = null, pend = false;
  function isRec(i) { return !!J.rec[i]; }
  /* 센터형(2026-12-16): 튀는 슬롯(Map 의 ● 표시와 같은 기준) 2개 이상 중 절반 이상이 센터 원(지름 = 원판 지름 × SW_CTR_D) 안인 ITEM.
     판정(유의차)은 그대로 — 표시 · 목록 거르기 · 순서만. 계산은 ITEM 의 값을 읽을 때(Sweet Tile 모으기 · 오른쪽 패널) 함께 해 둠 */
  var CTR = {}, CTRG = null, CTR_MIN = 2, CTR_FRAC = .5;
  function ctrGeo(R) { if (CTRG) return CTRG; var P = M.partitions[0], W = P.x1 - P.x0 + 1, H = P.y1 - P.y0 + 1, N = W * H, has = new Uint8Array(N);
    for (var r = 0; r < R.sx.length; r++) has[(R.sy[r] - P.y0) * W + (R.sx[r] - P.x0)] = 1;
    var G = { W: W, H: H, N: N, has: has }; G.circ = swCirc(G); return (CTRG = G); }
  function ctrNote(i, R, Q) {                                   // a1Calc 결과(Q.mark)로 센터형 여부를 적어 둠 → 바뀌면 true
    var G = ctrGeo(R), ci = G.circ, n = 0, c0 = 0;
    for (var c = 0; c < G.N; c++) if (Q.mark[c]) { n++; var dx = (c % G.W + .5 - ci.cx) / ci.ax, dy = (((c / G.W) | 0) + .5 - ci.cy) / ci.ay; if (Math.sqrt(dx * dx + dy * dy) <= SW_CTR_D * ci.ru) c0++; }
    var o = CTR[i], v = { n: n, c: c0, on: n >= CTR_MIN && c0 / n >= CTR_FRAC }; CTR[i] = v; return !o || o.on !== v.on; }
  function isCtr(i) { return !isXY() && !!(CTR[i] && CTR[i].on); }   // 센터형 = 튀는 슬롯 방식의 표시 — 반응 판정(xy)에서는 쓰지 않음(2026-12-17)
  function ctrTag(i) { if (!isCtr(i)) return null; var o = CTR[i], t = el("b", "sg-ctr", "센터");
    t.title = "센터형 — 튀는 슬롯 " + o.n + "개 중 " + o.c + "개가 센터 원(원판 지름의 " + Math.round(SW_CTR_D * 100) + "%) 안 · 판정은 그대로, Sweet Tile 은 센터 특이 타점을 덜 봄"; return t; }
  function mustTag(i, L) {                                      // "T" = 필수 검토 ITEM 이라 묶음 안에서 먼저 뽑힌 제안(2026-12-11)
    if (!MUST || !MUST[i] || !(L || level(L0)).rec[i]) return null;
    var t = el("b", "sg-mt", "T"); t.title = "SenPIA 제안 · T ITEM — 묶음 안에서 유의차 순서보다 먼저 뽑음"; return t;
  }
  function star(i, L) {                                         // ★ = SenPIA 제안(강한 차이 + 차이 있음 중 묶음마다 상위 3개) — 분석 시트 카드 · 목록에서 같은 표시
    if (!(L || J || level(L0)).rec[i]) return null;
    var k = el("span", "sg-star"); k.appendChild(ico("star")); k.title = "SenPIA 제안";
    var mt = mustTag(i, L || J || level(L0)); if (mt) { k.appendChild(mt); k.title = mt.title; }
    return k;
  }

  /* ================= 검토 판정(대시보드 StatusStore.of — 대시보드가 없으면 같은 규칙으로 직접) ================= */
  function stOf(i) {
    if (RK.dash && RK.dash.statusOf) return RK.dash.statusOf(i);
    var ds = RK.dstate, sv = ds && ds.st && typeof ds.st === "object" ? ds.st : {}, s0 = M && M.status0 && typeof M.status0 === "object" ? M.status0 : {};
    var key = KEYS[i], s = HAS.call(sv, key) ? sv[key] : HAS.call(s0, key) ? s0[key] : level(L0).rec[i] ? "check" : "pending";   // 제안 = 기본 CHECK(대시보드 StatusStore.defaults 와 같음)
    return s === "check" || s === "pass" ? s : "pending";
  }
  function rowChip(s, i) {                                      // 목록 검토 열 = 누르는 판정 버튼(2026-12-10: 이전엔 표시만 — 단축키로만 바뀜). 판정 전 = '—'
    var b = el("button", "badge " + s + (s === "pending" ? " none" : "")); b.type = "button"; b.dataset.s = s; b.tabIndex = -1;
    b.appendChild(document.createTextNode(s === "pending" ? "—" : STLAB[s]));
    var cv = svg("svg", { viewBox: "0 0 24 24", class: "bc", "aria-hidden": "true" }); cv.appendChild(svg("path", { d: "M7 10l5 5 5-5" })); b.appendChild(cv);
    b.title = "검토: " + STLAB[s] + " — 눌러서 바꾸기(단축키 1 · 2 · 3)"; b.setAttribute("aria-label", KEYS[i] + " 검토 " + STLAB[s] + ", 바꾸기"); b.setAttribute("aria-haspopup", "menu");
    b.addEventListener("click", function (e) { e.stopPropagation(); if (st.sel !== i) select(i); pickOpen(b, i); });
    return b;
  }
  var PICK = null;                                              // 판정 고르기 칸(목록 판정 버튼 아래) — 바깥 클릭 · Esc · 스크롤 = 닫기
  function pickClose() { if (!PICK) return; var p = PICK; PICK = null; var back = p.el.contains(document.activeElement); p.el.remove();
    if (back) { var L = $("#sg-list"); if (L) L.focus({ preventScroll: true }); }   /* 닫은 뒤에도 단축키(1 · 2 · 3)가 이 시트에 가게 */ document.removeEventListener("mousedown", p.out, true); document.removeEventListener("keydown", p.key, true); window.removeEventListener("scroll", p.close, true); }
  function pickOpen(btn, i) {
    if (PICK && PICK.i === i) { pickClose(); return; } pickClose();
    var cur = stOf(i), m = el("div", "sg-pick"); m.setAttribute("role", "menu"); m.setAttribute("aria-label", KEYS[i] + " 검토");
    [["pending", "1"], ["check", "2"], ["pass", "3"]].forEach(function (q) {
      var b = el("button", "sg-pk " + q[0] + (q[0] === cur ? " cur" : "")); b.type = "button"; b.setAttribute("role", "menuitemradio"); b.setAttribute("aria-checked", String(q[0] === cur));
      b.appendChild(el("span", "dot")); b.appendChild(el("span", "lb", STLAB[q[0]])); b.appendChild(el("i", "kk", q[1])); b.title = STLAB[q[0]] + " (단축키 " + q[1] + ")";
      b.addEventListener("click", function (e) { e.stopPropagation(); pickClose(); if (q[0] !== stOf(i)) judge(i, q[0]); });
      m.appendChild(b);
    });
    document.body.appendChild(m);
    var r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight, top = r.bottom + 4;
    if (top + h > window.innerHeight - 8) top = r.top - h - 4;
    m.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + "px"; m.style.top = top + "px";
    var o = { i: i, el: m, close: pickClose,
      out: function (e) { if (!m.contains(e.target) && e.target !== btn && !btn.contains(e.target)) pickClose(); },
      key: function (e) { if (e.key === "Escape") { e.stopPropagation(); pickClose(); } } };
    PICK = o; document.addEventListener("mousedown", o.out, true); document.addEventListener("keydown", o.key, true); window.addEventListener("scroll", o.close, true);
    var f = $(".sg-pk.cur", m) || $(".sg-pk", m); if (f) f.focus();
  }
  function stChip(s) { var b = el("span", "badge " + s, STLAB[s]); b.dataset.s = s; b.title = "검토: " + STLAB[s]; return b; }

  /* ================= 필터 줄 ================= */
  function seg(host, opts, get, set) {
    host.textContent = "";
    opts.forEach(function (o) {
      var b = el("button", null, o[1]); b.type = "button"; b.dataset.v = o[0]; if (o[2]) b.title = o[2];
      b.addEventListener("click", function () { set(o[0]); changed(); }); host.appendChild(b);
    });
    host._sync = function () { $$("button", host).forEach(function (b) { b.setAttribute("aria-pressed", String(String(get()) === b.dataset.v)); }); };
  }
  function match(i) {
    var v = J.vd[i]; if (!inScope(i)) return false;            // 판정 범위 밖 ITEM 은 SenPIA 제안 시트에 없음
    if (st.q) { if (KEYL[i].indexOf(st.q) < 0) return false; }
    else if (st.vf === "rec" ? !J.rec[i] : st.vf === "sig" ? v < 3 : st.vf !== "all" && v !== +st.vf) return false;
    if (st.cf) { if (!v) return false; return v >= 3 ? cstate(i, st.cf, J) >= 3 : J.why[i] === st.cf; }
    return true;
  }

  /* ================= 개요: 개수 타일 · 민감도 버튼 툴팁(적용 기준) ================= */
  function drawKpis() {
    var host = $("#sg-kpis"); host.textContent = "";
    function tile(fv, lab, n, hero, v) {
      var t = el("button", "sg-tile" + (hero ? " hero" : "")); t.type = "button"; t.setAttribute("aria-pressed", String(st.vf === fv && !st.q));
      var l = el("div", "lab"); if (v != null) l.appendChild(icon(v)); l.appendChild(document.createTextNode(lab)); t.appendChild(l);
      t.appendChild(el("div", "val", n.toLocaleString("en-US")));
      t.appendChild(el("div", "pct", pct(n))); t.title = (hero ? "강한 차이 + 차이 있음 중 묶음마다 상위 " + REC_FAM + "개 · " : lab + " · ") + n.toLocaleString("en-US") + "개 = 전체 " + NM.toLocaleString("en-US") + "개 중 " + pct(n);
      t.addEventListener("click", function () { st.vf = fv; st.q = ""; $("#sg-f-q").value = ""; changed(); });
      host.appendChild(t);
    }
    /* 2026-12-17: 기본 = 제안 · 유의차 · 전체 세 개. 판정별 타일 · 사유 메뉴는 [더 보기] 로 펼침(판정별 · 사유로 거르는 중이면 펼친 채) */
    var more = KMORE || /^[0-4]$/.test(st.vf) || !!st.cf;
    tile("rec", "제안", J.nrec, true);
    tile("sig", "유의차", J.cnt[4] + J.cnt[3], false, 4); host.lastChild.title = "강한 차이 + 차이 있음 · " + host.lastChild.title;
    tile("all", SCOPE ? "T 전체" : "전체", nIn(), false);
    if (more) [4, 3, 2, 1, 0].forEach(function (v) { tile(String(v), VI[v].lab, J.cnt[v], false, v); host.lastChild.classList.add("sub"); });
    var mb = el("button", "sg-kmore", more ? "접기" : "더 보기"); mb.type = "button"; mb.setAttribute("aria-expanded", String(more)); mb.title = "판정별 개수 · 사유로 거르기";
    mb.addEventListener("click", function () { if (more) { KMORE = false; if (/^[0-4]$/.test(st.vf)) st.vf = "sig"; st.cf = ""; var cs0 = $("#sg-f-cs"); if (cs0) cs0.value = ""; changed(); } else { KMORE = true; drawKpis(); } });
    host.appendChild(mb); var sn0 = selNote(); if (sn0) host.appendChild(sn0);
    var fc = $("#sg-f-cs"); if (fc && fc.parentNode) fc.parentNode.hidden = !more;
  }
  function basisTip(id) {                                      // 민감도 버튼 툴팁: 그 단계의 기준 · (기본 단계면) 리포트 기본 CHECK
    var lv = LV[id], s = lv.label + " — 실무 기준 ×" + lv.x + "\n";
    s += COMP.map(function (c) { var raised = S.T0 && S.T0[c] != null && lv.T[c] > S.T0[c] * lv.x * (1 + 1e-6); return CN[c] + " " + unit(c, lv.T[c], 2) + (raised ? " (평소 변동 상한)" : ""); }).join(" · ");
    s += "\n평소 변동 상한이 실무 기준보다 크면 그 값이 기준";
    if (id !== L0) return s;
    var s0 = M.status0 && typeof M.status0 === "object" ? M.status0 : {}, J0 = level(L0), nDef = 0, nRec = J0.nrec;
    for (var i = 0; i < NM; i++) if (J0.rec[i] && (HAS.call(s0, KEYS[i]) ? s0[KEYS[i]] : "check") === "check") nDef++;
    return s + "\n기본 단계(대시보드 기준) · 리포트 기본 CHECK " + (nDef ? "= 제안 " + nRec.toLocaleString("en-US") + "개 중 " + nDef.toLocaleString("en-US") + "개 (엔지니어가 바꾼 검토가 우선)" : "없음");
  }

  /* ================= 단계 줄(두 시트 공통): 1 ★ 추천 검토(SenPIA 제안) → 2 필수 분석 → 3 그 외(분석) | 참고 Check + · Pass +
     같은 줄이 두 시트 머리에 같은 자리로 있고, 그 시트의 단계만 펼친다. 다음 단계 칸 = 그 자리에서 버튼(지금 단계를 끝내면 채워짐).
     필수 목록(must.js)이 없으면 2 = 분석(제안 외 ITEM 전체), 3 없음. 진행 = 그 단계 ITEM 중 CHECK · PASS 로 판정한 수(분석 시트 · 대시보드와 같은 기록) */
  function stages() {
    var o = [{ id: "rec", lab: "제안", res: true, ico: "star", n: 0, ck: 0, ps: 0, tip: "SenPIA 제안 = 강한 차이 + 차이 있음 중 묶음마다 상위 " + REC_FAM + "개" },
      { id: MUST ? "must" : "all", lab: MUST ? "T 분석" : "분석", ico: MUST ? "pin" : "chart", n: 0, ck: 0, ps: 0, tip: MUST ? "T ITEM — 분석 시트의 기본 보기" : "제안 외 ITEM 전체 — 분석 시트" }];
    if (MUST && NREST) o.push({ id: "rest", lab: "그 외", ico: "sheet", n: 0, ck: 0, ps: 0, tip: "T 가 아닌 ITEM — 분석 시트에서 전환" });
    var tot = { check: 0, pass: 0 };
    for (var i = 0; i < NM; i++) {
      var s = stOf(i); if (s !== "pending") tot[s]++;
      if (noVerdict(i)) continue;                               // 판정 불가 = 단계 개수에서도 뺌(분석 시트에 안 보임)
      var rc = !!J.rec[i], hit = [rc, !rc && (MUST ? !!MUST[i] : true), !rc && MUST ? !MUST[i] : false];   // 2 · 3 = 제안 밖(2026-12-10: 1 과 겹치지 않게 — 필수 목록이 없으면 2 = 제안 외 전체)
      for (var n = 0; n < o.length; n++) if (hit[n]) { o[n].n++; if (s === "check") o[n].ck++; else if (s === "pass") o[n].ps++; }
    }
    o.forEach(function (g, n) { g.num = n + 1; g.done = g.ck + g.ps; g.left = g.n - g.done; g.fin = !g.res && g.left === 0; });   // 1 추천 = 처음부터 기본 CHECK → 진행 · 완료 없이 결과만
    o.tot = tot; return o;
  }
  function curStage(where) { return where === "sum" ? -1 : where === "sig" ? 0 : MUST && NREST && st.sc === "rest" ? 2 : 1; }
  function fmtN(n) { return n.toLocaleString("en-US"); }
  function drawRail(host, where) {
    if (!host) return; host.textContent = "";
    var G = stages(), cur = curStage(where), nx = cur + 1 < G.length ? cur + 1 : -1;
    if (where === "sum") {                                      // 요약 = 0단계(지금) → 1 SenPIA 제안이 다음(2026-12-10)
      var z = el("div", "sg-rst on sg-r0"); z.dataset.stage = "sum"; z.setAttribute("aria-current", "step");
      z.appendChild(el("span", "num", "0")); var zi = ico("grid"); zi.classList.add("si"); z.appendChild(zi);
      z.appendChild(el("span", "sl", "요약")); z.appendChild(el("span", "sn", "전체 훑어보기"));
      z.title = "0 요약 — 핵심 지표와 이미지로 전체를 훑어보는 단계"; host.appendChild(z);
    }
    G.forEach(function (g, n) {
      if (n || where === "sum") { var ln = el("span", "sg-rln" + (n && G[n - 1].fin ? " dn" : "")); ln.setAttribute("aria-hidden", "true"); host.appendChild(ln); }
      var on = n === cur, isNx = n === nx, hot = isNx && cur >= 0 && G[cur].fin;
      var b = el(on ? "div" : "button", "sg-rst" + (on ? " on" : "") + (g.fin && !on ? " dn" : "") + (isNx ? " nx" + (hot ? " hot" : "") : ""));
      b.dataset.stage = g.id;
      var nm = el("span", "num"); if (g.fin && !on && !isNx) nm.appendChild(ico("check")); else nm.textContent = String(g.num); b.appendChild(nm);
      var ic = ico(g.ico); ic.classList.add("si"); b.appendChild(ic);
      var lab = hot ? g.lab + " 시작 · 미검토 " + fmtN(g.left) : g.lab;
      b.appendChild(el("span", "sl", lab));
      if (g.res) {                                              // 결과만: ★ 23 · ■ CHECK 20 · ■ PASS 3 (· □ PENDING)
        var rs = el("span", "sres"); rs.appendChild(el("b", null, fmtN(g.n)));
        [["check", g.ck], ["pass", g.ps], ["pending", g.n - g.done]].forEach(function (q) { if (q[0] === "pending" && !q[1]) return; var x = el("span", q[0]); x.appendChild(el("i")); x.appendChild(document.createTextNode(fmtN(q[1]))); rs.appendChild(x); });
        b.appendChild(rs);
      } else if (!hot) b.appendChild(el("span", "sn", fmtN(g.done) + "/" + fmtN(g.n)));
      if (on && !g.res) {
        var bar = el("span", "sbar"); bar.setAttribute("aria-hidden", "true");
        [["check", g.ck], ["pass", g.ps]].forEach(function (q) { var k = el("i", q[0]); k.style.width = (g.n ? q[1] / g.n * 100 : 0) + "%"; bar.appendChild(k); });
        b.appendChild(bar);
      }
      if (isNx) { var ar = el("span", "sa", "→"); ar.setAttribute("aria-hidden", "true"); b.appendChild(ar); }
      b.title = g.num + " " + g.lab + " — " + g.tip + (g.res ? "\n" + fmtN(g.n) + "개 · CHECK " + fmtN(g.ck) + " · PASS " + fmtN(g.ps) + (g.n - g.done ? " · PENDING " + fmtN(g.n - g.done) : "") + " (기본 = CHECK, 아니면 PASS 로 바꿈)" + (on ? "" : "\n누르면 이 단계로") : "\n검토 " + fmtN(g.done) + " / " + fmtN(g.n) + " (CHECK " + fmtN(g.ck) + " · PASS " + fmtN(g.ps) + ")" + (on ? "" : "\n누르면 이 단계로"));
      if (!on) { b.type = "button"; b.setAttribute("aria-label", b.title); b.addEventListener("click", function () { goStage(g.id, where); }); }
      else b.setAttribute("aria-current", "step");
      host.appendChild(b);
    });
    if (where === "an") {                                       // 분석 시트: 미검토만 · 전체(PASS 는 원래대로 Pass + 시트에)
      var sg = el("span", "sg-seg sg-rf"); sg.setAttribute("role", "group"); sg.setAttribute("aria-label", "검토 거르기");
      var gc = G[cur];
      [["todo", "미검토 " + fmtN(gc.left), "아직 검토하지 않은 ITEM 만"], ["all", "전체", "CHECK 포함 (PASS 는 Pass + 시트)"]].forEach(function (o) {
        var x = el("button", null, o[1]); x.type = "button"; x.title = o[2]; x.setAttribute("aria-pressed", String(st.rf === o[0]));
        x.addEventListener("click", function () { if (st.rf === o[0]) return; st.rf = o[0]; save(); rescope(); drawRails(); var ar = $("#sg-arrive"); if (ar) ar.hidden = true; });
        sg.appendChild(x);
      });
      host.appendChild(sg);
    }
    var bx = el("span", "sg-fgo");                              // 참고: 판정 끝난 ITEM 의 시트
    [["sec-check", "Check +", "check", "flag"], ["sec-pass", "Pass +", "pass", "check"]].forEach(function (p) {
      var b = el("button", "sg-fgob " + p[2]); b.type = "button";
      b.appendChild(ico(p[3])); b.appendChild(el("span", null, p[1])); b.appendChild(ico("out"));
      b.title = p[1] + " 시트로 이동 (" + fmtN(G.tot[p[2]]) + "개) — 참고"; b.setAttribute("aria-label", b.title);
      b.addEventListener("click", function () { var nb = $('.rk-navbtn[data-page="' + p[0] + '"]'); if (nb) nb.click(); });
      bx.appendChild(b);
    });
    host.appendChild(bx); bx.hidden = !RAIL_GO;                 // 2026-12-17: 왼쪽 메뉴와 같은 버튼이라 숨김(요소는 그대로)
  }
  /* 돌아가기(2026-12-17): 다른 시트에서 ITEM 을 따라 넘어왔을 때 그 시트 머리에 [← 돌아가기]. 왼쪽 메뉴 · 단계 줄로 직접 옮기면 사라짐 */
  var RAIL_GO = false, BACK = null;
  function backSet(from, label, to, item) { BACK = { from: from, label: label, to: to, item: item }; backDraw(); }
  function backDraw() {
    $$(".sg-back").forEach(function (x) { x.remove(); }); if (!BACK) return;
    var sec = document.getElementById(BACK.to), ph = sec && $(".ph", sec); if (!ph) return;
    var b = el("button", "sg-back"), o = BACK; b.type = "button"; b.appendChild(el("span", null, "←")); b.appendChild(document.createTextNode(" " + o.label + "으로 돌아가기"));
    b.title = o.label + " 시트로 돌아가기" + (o.item != null ? " — " + KEYS[o.item] : "");
    b.addEventListener("click", function () { BACK = null; backDraw(); var nb = $('.rk-navbtn[data-page="' + o.from + '"]'); if (nb) nb.click(); if (o.from === "sec-sig" && o.item != null) setTimeout(function () { select(o.item, true); }, 0); });
    ph.insertBefore(b, ph.firstChild);
  }
  document.addEventListener("click", function (ev) { if (BACK && ev.target.closest && ev.target.closest(".rk-navbtn")) { BACK = null; backDraw(); } }, true);   // 메뉴로 직접 옮김 = 돌아갈 곳 없음(우리가 부르는 click 도 여기서 지워지고, 그 뒤에 다시 정함)
  function drawFlow() { sumKpi(); drawRail($("#sg-rail-sum"), "sum"); drawRail($("#sg-flow"), "sig"); drawRail($("#sg-rail-an"), "an"); anPill(); nextCard(); }
  function anPillVal() { var G = stages(), g = G[curStage("an")]; return ["미검토 " + fmtN(g.left), "USER 분석 — " + g.lab + " 미검토 " + fmtN(g.left) + " / " + fmtN(g.n), g.left > 0]; }
  function anPill() {                                           // 사이드바 USER 분석 알약 = 지금 단계 남은 일(2026-12-09)
    var t = $('.rk-navbtn[data-page="sec-analysis"] .rk-npill'); if (!t) return; var r = anPillVal();
    t.textContent = r[0]; t.title = r[1]; t.classList.toggle("todo", r[2]);
  }
  function nextCard() {                                         // 요약(0단계) 맨 아래: 다음 = 1 SenPIA 제안(2026-12-09)
    var host = $("#sec-summary .rk-blocks"); if (!host) return;
    var c = $("#sg-next", host);
    if (!c) { c = el("div", "sg-nextcard"); c.id = "sg-next"; host.appendChild(c);
      c.addEventListener("click", function (e) { if (e.target.closest("button")) goStage("rec", "sum"); });
      new MutationObserver(function () { if (c.parentNode === host && host.lastElementChild !== c) host.appendChild(c); }).observe(host, { childList: true });   // 나중에 붙는 요약 블록이 있어도 늘 맨 아래(2026-12-10)
    }
    if (host.lastElementChild !== c) host.appendChild(c);
    var G = stages(), g = G[0], cnt = J.cnt;
    c.innerHTML = ""; var t = el("div", "t");
    t.appendChild(el("span", "k", "다음 단계")); var b = el("b"); b.appendChild(el("span", "num", "1")); b.appendChild(document.createTextNode(" SenPIA 제안")); t.appendChild(b);
    t.appendChild(el("span", "d", g.n ? "제안 " + fmtN(g.n) + "개 — 차이 있음 이상 " + fmtN(cnt[4] + cnt[3]) + "개 중 묶음마다 상위 " + REC_FAM + "개 · 자동 선별 결과를 먼저 확인"
      : "제안된 ITEM 이 없습니다 — 2단계부터 직접 봅니다"));
    c.appendChild(t);
    var go = el("button", "go", "SenPIA 제안 보기 →"); go.type = "button"; c.appendChild(go);
  }
  function drawRails() { drawFlow(); }

  /* ================= 요약 시트 본문(2026-12-10, A안): 1줄 = 지도 □ □ + 대표 분류케이스 표(summary.js, 선택) · 2줄 = 대표 유의차 ITEM 표 + ECDF □ □(자동)
     칸이 없으면 그 칸만 빠지고 나머지가 자리를 채움. '다음 단계' 카드는 늘 맨 아래 */
  var SUMMAX = 40, SUME = 6;                                   // ITEM 후보 최대 · ECDF 칸 수(3 × 2)
  function sumTok(name) { var t = String(name).split("_"); return t.length < 2 ? String(name) : t[0] + "_" + t[1]; }   // 이름 앞 두 토큰(없으면 이름 전체)
  function sumCard(cls, title, sub) {
    var c = el("section", "sg-scard " + cls), h = el("div", "sg-sh"); h.appendChild(el("b", null, title)); if (sub) h.appendChild(el("span", null, sub)); c.appendChild(h); return c;
  }
  function sumCell(v, col) {                                    // pages.js 표 칸과 같은 뜻: num + format(0.0% · #,##0 · 0.00)
    if (v == null || v === "") return "–";
    if (col.type !== "num" || typeof v !== "number" || !isFinite(v)) return String(v);
    var f = String(col.format || ""), dec = (f.split(".")[1] || "").replace(/[^0]/g, "").length;
    if (f.indexOf("%") >= 0) return (v * 100).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + "%";
    if (f) return v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: f.indexOf(",") >= 0 });
    return fmt(v);
  }
  function sumTable(cols, rows, num) {
    var t = el("table", "sg-stab"), hr = el("tr"); var th = el("thead"); th.appendChild(hr); t.appendChild(th);
    cols.forEach(function (c) { var x = el("th", num(c) ? "n" : null, c.label + (c.unit ? " (" + c.unit + ")" : "")); hr.appendChild(x); });
    var tb = el("tbody"); rows.forEach(function (r) { var tr = el("tr"); r.forEach(function (v, n) { var td = el("td", num(cols[n]) ? "n" : null); if (v && v.nodeType) td.appendChild(v); else td.textContent = sumCell(v, cols[n]); tr.appendChild(td); }); tb.appendChild(tr); });
    t.appendChild(tb); return t;
  }
  function sumGo(i) { peekOff(); goStage("rec", "sum"); backSet("sec-summary", "요약", "sec-sig"); setTimeout(function () { select(i, true); }, 0); }
  /* 요약 시트 ITEM 미리보기(2026-12-16): 대표 유의차 ITEM 행에 마우스를 올리면 오른쪽 ECDF 칸 자리에 그 ITEM 의 SenPIA 제안 오른쪽 패널(#sg-card)을 그대로 보여 줌.
     이미지로 바꾸지 않고 패널 자체를 잠시 옮겨 와 같은 함수(drawCard)로 그림 — 래스터화 · 비트맵 메모리 없음. 행에서 마우스가 벗어나면 바로 원래 자리 · 원래 ITEM 으로.
     선택(st.sel)은 저장하지 않고 미리보기 동안만 바꿈 — 제안 시트의 선택 · 목록 표시는 그대로. 행을 누르면 지금처럼 제안 시트로 이동 */
  var PEEK = null, peekT = 0;
  function peekOn(k, cg) {
    clearTimeout(peekT); peekT = setTimeout(function () {
      var c = $("#sg-card"); if (!c || !cg.isConnected) return;
      if (!PEEK) {
        var host = el("div", "sg-page sg-peek"); host.setAttribute("aria-hidden", "true"); var ph = document.createComment("sg-card");
        c.parentNode.insertBefore(ph, c); host.appendChild(c); cg.appendChild(host); cg.classList.add("sg-peeking");
        PEEK = { host: host, ph: ph, cg: cg, prev: st.sel };
      }
      if (st.sel !== k) { st.sel = k; drawCard(); }
    }, 80);                                                      // 행 위를 빠르게 훑을 때 매번 그리지 않게
  }
  function peekOff() {
    clearTimeout(peekT); if (!PEEK) return;
    var P = PEEK, c = $("#sg-card"); PEEK = null;
    if (st.sel !== P.prev) { st.sel = P.prev; drawCard(); }
    if (c && P.ph.parentNode) P.ph.parentNode.insertBefore(c, P.ph);
    P.ph.remove(); P.host.remove(); P.cg.classList.remove("sg-peeking"); stick();
  }
  var SUM_TOP = false;                                          // 요약 시트 '대표 유의차 ITEM' 표 + 분포 그림 줄을 그릴지(2026-12-17: 뺌 — 묶음별 반응과 겹침. Excel 요약 시트에서도 빠짐)
  var SUM_DATA = false;                                         // 요약 시트 데이터 칸(summary.js maps · cases = Map 2장 + 대표 분류케이스 표)을 그릴지(2026-12-16: 뺌 — 화면 · Excel 모두. summary.js 에 있어도 무시)
  function sumPanel() {
    var host = $("#sec-summary .rk-blocks"); if (!host || $("#sg-sum")) return;
    var box = el("div", "sg-sum"); box.id = "sg-sum";
    var D = window.SG_SUMMARY, maps = SUM_DATA && D && D.schema === "summary-1" && Array.isArray(D.maps) ? D.maps.slice(0, 2) : [], cs = SUM_DATA && D && D.cases && Array.isArray(D.cases.columns) ? D.cases : null;
    if (maps.length || cs) {                                    // 1줄: 데이터 칸
      var r1 = el("div", "sg-srow"); r1.style.gridTemplateColumns = maps.map(function () { return "minmax(0, 1fr)"; }).concat(cs ? ["minmax(0, 2fr)"] : []).join(" ");
      maps.forEach(function (m) {
        var c = sumCard("sg-smap", m.title), a = el("a", "sg-simg"); a.href = m.src; a.target = "_blank"; a.rel = "noopener"; a.title = m.title + " — 새 탭에서 원본";
        var im = el("img"); im.src = m.src; im.alt = m.alt || m.title; im.loading = "lazy"; a.appendChild(im); c.appendChild(a);
        if (m.caption) c.appendChild(el("div", "sg-scap", m.caption));
        r1.appendChild(c);
      });
      if (cs) {
        var cc = sumCard("sg-scase", cs.title || "대표 분류케이스", (cs.rows || []).length + "건");
        var w = el("div", "sg-stw"); w.appendChild(sumTable(cs.columns, cs.rows || [], function (c) { return c.type === "num"; })); cc.appendChild(w); r1.appendChild(cc);
      }
      box.appendChild(r1);
    }
    var J = level(L0), top = [], seen = {}, r2 = null;
    if (SUM_TOP) {                     // 2줄: 자동 칸(제안 순서 = 유의차 큰 순). 이름 앞 두 토큰(_ 로 나눔)이 이미 고른 ITEM 과 같으면 건너뜀(2026-12-10)
    for (var n = 0; n < NM && top.length < SUMMAX; n++) { var k = J.ord[n]; if (J.vd[k] < 3) break; if (!J.rec[k]) continue; var tk = sumTok(KEYS[k]); if (seen[tk]) continue; seen[tk] = 1; top.push(k); }
    r2 = el("div", "sg-srow sg-srow2"); var ne = Math.min(SUME, top.length);
    r2.style.gridTemplateColumns = ne ? "minmax(0, 1fr) minmax(0, 1fr)" : "minmax(0, 1fr)";
    var ic = sumCard("sg-sitem", "대표 유의차 ITEM", "");
    if (top.length) {
      var rows = top.map(function (k, n) {
        var b = el("button", "sg-sname", KEYS[k]); b.type = "button"; b.title = KEYS[k] + " — SenPIA 제안에서 근거 보기"; b.addEventListener("click", function () { sumGo(k); });
        var w = J.why[k], cv = w ? cval(w, k) : ["–", ""], why = el("span", "sg-swhy"); var wb = el("b"); if (w) cnEl(wb, w, k); wb.appendChild(document.createTextNode(" " + cv[0])); why.appendChild(wb); why.title = w ? say(w, k, true) : "";
        var vb = vbadge(J.vd[k]); vb.style.color = "var(" + VI[J.vd[k]].v + ")";
        var no = el("span", n < ne ? "sg-sno c" : "sg-sno", String(n + 1)); if (n < ne) no.title = "오른쪽 차트 " + (n + 1);
        return [no, b, vb, why];
      });
      var tw = el("div", "sg-stw" + (ne ? " sg-sfill" : "")); tw.appendChild(sumTable([{ label: "#" }, { label: "ITEM" }, { label: "판정" }, { label: "주요 근거" }], rows, function (c) { return c.label === "#"; }));
      if (ne) { var fb = el("div", "sg-sfillbox"); fb.appendChild(tw); ic.appendChild(fb); } else ic.appendChild(tw);
      var sub = $(".sg-sh", ic).appendChild(el("span"));
      var fit = function () {                                   // 표 = 차트 칸 높이까지 채우는 만큼의 순위(넘치는 줄은 숨김)
        var trs = $$("tbody tr", tw), lim = tw.getBoundingClientRect().bottom, shown = 0;
        trs.forEach(function (tr) { tr.hidden = false; });
        if (ne) trs.forEach(function (tr, n) { if (n >= ne && tr.getBoundingClientRect().bottom > lim + .5) tr.hidden = true; else shown++; });
        else shown = trs.length;
        trs.forEach(function (tr, n) { if (n >= shown) tr.hidden = true; });
        sub.textContent = "SenPIA 제안 상위 " + shown + (shown < top.length ? " / " + top.length : "");
      };
      if (window.ResizeObserver) new ResizeObserver(function () { requestAnimationFrame(fit); }).observe(r2);
      requestAnimationFrame(fit);
    } else ic.appendChild(el("div", "sg-sempty", "SenPIA 가 제안한 ITEM 이 없습니다."));
    r2.appendChild(ic);
    if (ne) { var cg = el("div", "sg-scharts"); top.slice(0, ne).forEach(function (k, n) { cg.appendChild(sumEcdf(k, n + 1)); }); r2.appendChild(cg);
      $$("tbody tr", ic).forEach(function (tr, n) { var k = top[n]; tr.addEventListener("mouseenter", function () { peekOn(k, cg); }); tr.addEventListener("mouseleave", peekOff); });   // 미리보기(2026-12-16)
    }
    box.appendChild(r2);
    }
    var recs = []; for (var q3 = 0; q3 < NM; q3++) if (J.rec[q3]) recs.push(q3);   // 3줄: Sweet Tile 제안(2026-12-11)
    var r3 = el("div", "sg-srow sg-srow3"); r3.appendChild(sideImg(D && D.schema === "summary-1" ? D.side_img : null)); r3.appendChild(sweetCard(recs)); box.insertBefore(r3, box.firstChild);   // 맨 위 블록(2026-12-11): 정사각 이미지 칸 + Sweet Tile
    var kp = el("div", "sg-skpi"); kp.id = "sg-skpi"; box.insertBefore(kp, box.firstChild);   // 맨 위: 한눈 결과 줄(2026-12-16)
    var r4 = el("div", "sg-srow sg-srow4"), fc = famCard(); if (fc) r4.appendChild(fc);     // Sweet Tile 아래: 묶음별 반응 + 조건에 가장 민감한 ITEM(2026-12-16)
    var sc = sumCard("sg-ssens", TERM_E + "/" + TERM_F + " 조건에 가장 민감한 ITEM", "★ 제안 위치에서 한 타일 벗어날 때 가장 크게 변하는 ITEM"); sc.id = "sg-ssens"; sc.hidden = true; r4.appendChild(sc);
    box.insertBefore(r4, r2);                                   // r2 가 없으면 맨 끝
    var st0 = $("#stats"), sb = st0 && st0.closest(".rk-block"); if (sb) sb.classList.add("sg-off");   // 핵심 지표 = 화면에서만 숨김(#stats · 통계 갱신 그대로)
    var nx = $("#sg-next", host); host.insertBefore(box, nx || null); sumKpi();
  }
  /* 판정 영역 안내(2026-12-17): sig.js sel = 선별 도구가 frame 의 us(1 = 쓰는 슬롯)만으로 판정했다는 표시. 데이터에 us 가 있는데 sel 이 없으면 = 판정이 전체 슬롯 기준(선별 도구를 다시 돌려야 함) */
  function selNote() {
    var has = !!(M.chunks && M.chunks.frame && M.chunks.frame.buffers && M.chunks.frame.buffers.us), q = S.sel;
    if (q && q.of > 0 && q.n < q.of) { var e = el("span", "sg-selnote", "판정 영역 " + fmtN(q.n) + " / " + fmtN(q.of) + " 슬롯(" + Math.round(q.n / q.of * 100) + "%)" + (q.tilesOf ? " · 타일 " + q.tiles + " / " + q.tilesOf : ""));
      e.title = "user_select = 1 인 슬롯만으로 판정했습니다(같은 슬롯 짝은 두 그룹 모두 1 일 때만). 영역 밖 슬롯은 판정 · 통계 · Sweet Tile 에서 빼고 Map · 그림에서는 흐리게 보입니다"; return e; }
    if (has && !q) { var w = el("span", "sg-selnote warn", "판정 영역(user_select)이 판정에 반영되지 않음"); w.title = "데이터에 user_select 가 있지만 sig.js 는 전체 슬롯으로 판정한 결과입니다 — 선별 도구(tools/sig_screen.py)를 다시 실행하세요"; return w; }
    return null;
  }
  /* 한눈 결과 줄(2026-12-16): 전체 · 유의차(강한 차이 + 차이 있음) · SenPIA 제안 · 검토 남음 + 검토 진행 막대(CHECK · PASS). 판정 불가 ITEM 은 검토 개수에서 뺌. 검토 상태가 바뀌면 다시 그림(drawFlow) */
  function sumKpi() {
    var h = $("#sg-skpi"); if (!h) return; var J0 = level(L0), n = 0, sig = 0, ck = 0, ps = 0, i;
    for (i = 0; i < NM; i++) { if (J0.vd[i] >= 3) sig++; if (noVerdict(i)) continue; n++; var s = stOf(i); if (s === "check") ck++; else if (s === "pass") ps++; }
    var left = Math.max(0, n - ck - ps); h.textContent = "";
    var tl = el("div", "sg-skt");
    [["전체 ITEM", NM, ""], ["유의차", sig, "강한 차이 + 차이 있음"], ["SenPIA 제안", J0.nrec, "유의차 중 묶음마다 상위"], ["미검토", left, "아직 CHECK · PASS 를 정하지 않은 ITEM"]].forEach(function (q, k) {
      var d = el("div", "sg-sk" + (k === 3 && left > 0 ? " hot" : "")); d.appendChild(el("span", null, q[0])); d.appendChild(el("b", null, fmtN(q[1]))); if (q[2]) d.title = q[2]; tl.appendChild(d); });
    h.appendChild(tl);
    var pr = el("div", "sg-skp"), pb = el("div", "pb"), a = el("i", "check"), b = el("i", "pass"); a.style.width = (n ? ck / n * 100 : 0) + "%"; b.style.width = (n ? ps / n * 100 : 0) + "%"; pb.appendChild(a); pb.appendChild(b);
    pr.appendChild(el("span", "l", "검토 진행 " + (n ? Math.round((ck + ps) / n * 100) : 0) + "%")); pr.appendChild(pb); pr.appendChild(el("span", "r", "Check + " + fmtN(ck) + " · Pass + " + fmtN(ps) + " · 미검토 " + fmtN(left))); h.appendChild(pr);
    var sn = selNote(); if (sn) { sn.classList.add("row"); h.appendChild(sn); }
  }
  /* 묶음별 반응(2026-12-16): 묶음(sig.js fam) × 지표 — 칸 = 그 묶음에서 기준을 확실히 넘은 ITEM 수, 진하기 = 가장 큰 배수(확실한 최소 ÷ 기준, STRONG 의 두 배에서 가장 진함).
     유의차가 있는 묶음만 · 큰 순 · 최대 SUM_FAM 줄. 칸을 누르면 그 묶음 · 지표에서 가장 큰 ITEM 으로 */
  var SUM_FAM = 12;
  function famCard() {
    var F = S.fam; if (!F || !F.names || !F.idx) return null; var J0 = level(L0), R = F.names.map(function (nm) { return { nm: nm, c: {}, best: 0, n: 0 }; }), i;
    for (i = 0; i < NM; i++) { var r = R[F.idx[i]]; if (!r || !J0.vd[i]) continue; COMP.forEach(function (c) { if (cstate(i, c, J0) < 3) return; var x = num(S.lo[c][i]) / J0.T[c], q = r.c[c] || (r.c[c] = { n: 0, x: 0, k: i }); q.n++; if (x > q.x) { q.x = x; q.k = i; } if (x > r.best) r.best = x; r.n++; }); }
    R = R.filter(function (r) { return r.n; }).sort(function (a, b) { return b.best - a.best; }); if (!R.length) return null;
    // 한 줄 = 묶음 이름 · 지표 칸(작게: 유의차 ITEM 수, 진하기 = 가장 큰 배수) · 그 묶음에서 가장 큰 ITEM 의 차이 Map(작게) + 이름 + 판정 문장 + 배수(2026-12-16)
    var c = sumCard("sg-sfam", "묶음별 반응", "유의차 있는 묶음 " + R.length + "개 · 칸 숫자 = 유의차 ITEM 수 · 오른쪽 = 그 묶음에서 가장 큰 ITEM"), t = el("div", "sg-sfaml"), hr = el("div", "r hd"); hr.appendChild(el("span"));
    var hc = el("span", "cs"); COMP.forEach(function (cc) { var th = el("i", null, isXY() && xyC(cc) ? (XYL[cc] || XYL.H + "×" + XYL.V) : CN[cc]); th.title = CN[cc] + (CDESC[cc] ? " — " + CDESC[cc] : ""); hc.appendChild(th); }); hr.appendChild(hc); hr.appendChild(el("span", "tt", "가장 큰 ITEM")); t.appendChild(hr);
    FAMTOP = [];
    /* 2026-12-17: 묶음 이름도 누르면 그 묶음의 가장 큰 ITEM 자세히 보기(좁은 화면에선 이름만 보여서 눌러도 반응이 없었음) */
    R.slice(0, SUM_FAM).forEach(function (r) { var tr = el("div", "r"), nm = el("button", "f", r.nm); nm.type = "button"; tr.appendChild(nm); var cs = el("span", "cs"), top = null, tc = null;
      COMP.forEach(function (cc) { var q = r.c[cc];
        if (q) { if (!top || q.x > top.x) { top = q; tc = cc; } var o = Math.min(1, q.x / (2 * STRONG)), bb = el("button", "h" + (o > .55 ? " d" : ""), String(q.n)); bb.type = "button"; bb.style.background = "color-mix(in srgb, var(--sg-v4) " + Math.round(18 + 82 * o) + "%, transparent)";
          bb.title = r.nm + " · " + CN[cc] + " — 유의차 ITEM " + q.n + "개 · 가장 큰 것 " + KEYS[q.k] + " " + times(q.x, 1) + " — 눌러서 보기"; bb.addEventListener("click", function () { dtOpen(q.k, R.slice(0, SUM_FAM).map(function (r2) { return r2.c[cc] ? r2.c[cc].k : -1; }).filter(function (x) { return x >= 0; }), "sum"); }); cs.appendChild(bb); }
        else cs.appendChild(el("i", "z")); });
      tr.appendChild(cs);
      var tp = el("button", "tp"), cv = el("canvas", "mp"), tx = el("span", "tx"), k = top.k; tp.type = "button"; cv.width = cv.height = 1; cv.setAttribute("aria-hidden", "true");
      tx.appendChild(el("b", null, KEYS[k].indexOf(r.nm) === 0 ? KEYS[k].slice(r.nm.length).replace(/^_/, "") || KEYS[k] : KEYS[k])); tx.appendChild(el("em", null, say(tc, k)));
      tp.appendChild(cv); tp.appendChild(tx); var mw = el("span", "mt"); mw.appendChild(meter(top.x, Math.abs(num(S.e[tc][k])) / J0.T[tc], cstate(k, tc, J0))); tp.appendChild(mw); tp.appendChild(el("span", "x", "×" + fl(top.x, 1))); tp.title = KEYS[k] + " — " + say(tc, k, true) + " — 눌러서 자세히 보기"; tp.addEventListener("click", function () { dtOpen(k, FAMTOP.map(function (f0) { return f0.k; }), "sum"); });   // 막대 = 제안 목록과 같은 단계 칸
      nm.title = r.nm + " — 가장 큰 ITEM " + KEYS[k] + " 자세히 보기"; nm.addEventListener("click", function () { dtOpen(k, FAMTOP.map(function (f0) { return f0.k; }), "sum"); });
      tr.appendChild(tp); t.appendChild(tr); FAMTOP.push({ k: k, cv: cv }); });
    c.appendChild(t); if (R.length > SUM_FAM) c.appendChild(el("div", "sg-scap", "큰 순 " + SUM_FAM + "개 묶음만 표시")); return c;
  }
  var FAMTOP = [];
  function famMaps() {                                          // 묶음 줄의 작은 차이 Map(gA − gB, 오른쪽 패널 차이 Map 과 같은 값 · 같은 7색) — Sweet Tile 모으기가 끝난 뒤 차례로
    var q = FAMTOP.slice(), P = M.partitions[0], W = P.x1 - P.x0 + 1, H = P.y1 - P.y0 + 1;
    (function next() { var o = q.shift(); if (!o) return;
      a1Rows(o.k).then(function (R) { var Q = a1Calc(o.k, R), DV = dcols(), g = o.cv.getContext("2d"); o.cv.width = W; o.cv.height = H; g.clearRect(0, 0, W, H);
        for (var n = 0; n < W * H; n++) { var z = Q.Z[n]; if (z !== z) continue; g.fillStyle = DV[dbin(z)]; g.fillRect(n % W, (n / W) | 0, 1, 1); } })
        .catch(function () { }).then(function () { setTimeout(next, 0); }); })();
  }
  /* 조건에 가장 민감한 ITEM(2026-12-16, Sweet Tile 이 반응 모형일 때): ★ 위치에서 한 타일 벗어날 때의 예측 변화(σ) = 반응 곡면의 기울기 — 가로 · 세로 중 큰 쪽, 큰 순 · 옆 칸 높이를 채우는 만큼(최소 SUM_SENS 개) */
  var SUM_SENS = 6;
  function sumSens() {
    var c = $("#sg-ssens"), L = SWT; if (!c) return; $$(".sg-ssl, .sg-sempty", c).forEach(function (x) { x.remove(); });
    if (!L || !L.xy || !L.xyA || !L.xyA.length) { c.hidden = true; return; } c.hidden = false;
    var h = L.xyP[0], v = L.xyP[1], rows = L.xyA.map(function (a) { var dh = Math.abs(a[0] + 2 * a[1] * h + a[4] * v), dv = Math.abs(a[2] + 2 * a[3] * v + a[4] * h); return { k: a.k, m: Math.max(dh, dv), e: dh >= dv }; })
      .sort(function (a, b) { return b.m - a.m; }), mx = Math.max(rows[0].m, 1e-9), ul = el("div", "sg-ssl");
    rows.forEach(function (r) { var li = el("div", "r"), b = el("button", "sg-sname", KEYS[r.k]); b.type = "button"; b.title = KEYS[r.k] + " — 눌러서 자세히 보기"; b.addEventListener("click", function () { dtOpen(r.k, rows.map(function (q) { return q.k; }), "sum"); });
      var bar = el("span", "b"), f = el("i"); f.style.width = Math.max(4, r.m / mx * 100) + "%"; bar.appendChild(f);
      li.appendChild(b); li.appendChild(bar); li.appendChild(el("span", "v", (r.e ? SW_E : SW_F) + " 한 타일 = 기준의 " + Math.round(r.m / L.xyT * 100) + "%")); li.title = "★ 제안 위치에서 " + (r.e ? SW_E : SW_F) + " 를 한 타일 바꾸면 값이 약 " + r.m.toFixed(2) + "σ 변함(선별 기준 " + swF(L.xyT, 2) + "σ)"; ul.appendChild(li); });
    c.appendChild(ul);
    // 줄 수 = 옆 칸(묶음별 반응) 높이를 채우는 만큼(최소 SUM_SENS 개) — 넘치는 줄은 숨김. 옆 칸 높이가 바뀌면 다시 맞춤
    var fam = $(".sg-sfam", c.parentNode), fit = function () { var li = $$(".r", ul), n = SUM_SENS; li.forEach(function (x) { x.hidden = false; });
      if (fam && li.length && getComputedStyle(c.parentNode).gridTemplateColumns.split(" ").length > 1) { var h = li[0].getBoundingClientRect().height || 32, av = fam.getBoundingClientRect().bottom - ul.getBoundingClientRect().top - 12; n = Math.max(SUM_SENS, Math.floor(av / h)); }
      li.forEach(function (x, k) { x.hidden = k >= n; }); };
    fit(); if (fam && window.ResizeObserver && !c._ro) { c._ro = new ResizeObserver(function () { requestAnimationFrame(function () { var u = $(".sg-ssl", c); if (u) { ul = u; fit(); } }); }); c._ro.observe(fam); }
  }
  /* ================= Sweet Tile 제안(2026-12-11, 요약 시트 3줄) =================
     지도 = gA 슬롯 배치(값 색 없음) + 타일 구분선. 사용자가 기준 타일 1개를 누르고 EEE · FFF · EEE_diff · FFF_diff 를 넣으면
     최적 타일 ①(+ 후보 ② ③)을 지도에 표시하고 그 타일의 EEE · FFF 를 보여줌.
     위험 = SenPIA 제안 ITEM 의 튀는 슬롯(분석 시트 맵의 점과 같은 정의, a1Calc mark) + 지도 가장자리 바깥.
     타일 점수 = 그 타일 슬롯 중 가장 가까운 위험까지 거리(슬롯 단위)의 최솟값(= 마진) 큰 순 → 같으면 타일 안 σ 합 평균(gA − gB 평활 차, |Z|) 낮은 순.
     EEE = EEE + (오른쪽으로 타일 칸 수) × EEE_diff · FFF = FFF + (위쪽으로 타일 칸 수) × FFF_diff. 타일 칸 = 타일 격자(피치 = 가장 큰 타일 폭) */
  var SWT = null, SWQ = null, SWKEY = null, SW_MAPW = 280, SW_SUB = 5, SW_TIE = .15;
  /* 센터 예외(2026-12-16): 원판 중심 원(지름 = 원판 지름 × SW_CTR_D) 안의 튀는 슬롯은 제안 ITEM 의 SW_CTR_Q 이상(최소 2개)이 함께 튈 때만 위험.
     센터는 보통 안정 — 특이 사유로 한두 ITEM 이 센터에서 튀어도 ★ 이 엉뚱하게 밀리지 않게. ITEM 은 빼지 않음(그 ITEM 의 엣지 타점은 그대로 위험) */
  var SW_CTR_D = .2, SW_CTR_Q = .25;
  /* 제안 창 위치(2026-12-19): true = ★ 을 중심으로 타일 크기(가로 · 세로 슬롯 수)만큼 — ★ 은 타일 사이 소수 위치라 창도 타일 경계와 어긋날 수 있음(슬롯 칸에 맞춤).
     false = 이전처럼 ★ 이 든 타일 칸 그대로 */
  var SW_WIN_CTR = true;
  function swCtr(L, c) { var ci = L.circ || (L.circ = swCirc(L)), dx = (c % L.W + .5 - ci.cx) / ci.ax, dy = (((c / L.W) | 0) + .5 - ci.cy) / ci.ay; return Math.sqrt(dx * dx + dy * dy) <= SW_CTR_D * ci.ru; }
  function swHotMin(L) { return Math.max(2, Math.ceil(SW_CTR_Q * Math.max(1, L.tot || 0))); }
  RK.sweetState = function () { return { L: SWT, score: swScore, ctr: function (c) { return swCtr(SWT, c); }, CTR: CTR }; };   // 점검용(콘솔 · 자동 시험) — 화면 동작과 무관
  function swRisky(L, c) { return L.hot[c] > 0 && (!swCtr(L, c) || L.hot[c] >= swHotMin(L)); }   // 위험으로 보는 튀는 슬롯   // 지도 최대 폭(px) · 최적점 칸 나눔 수 · 같은 높이로 볼 거리 차(슬롯)
  function swLoad() { try { return JSON.parse(localStorage.getItem(SWKEY) || "{}") || {}; } catch (e) { return {}; } }
  function swSave() { try { localStorage.setItem(SWKEY, JSON.stringify(SWQ)); } catch (e) { } }
  function swAxis(list, k0, k1) {                              // 한 축의 타일 격자(2026-12-16, 선별 도구 tile_axis 와 같은 규칙): 폭 w · 간격 q(온전한 타일 시작 위치 차 중 최소, 폭 이상) · 원점 o · 칸 번호 g(시작, 끝)
    var w = 1, st = [], i; list.forEach(function (o) { w = Math.max(w, o[k1] - o[k0] + 1); });
    list.forEach(function (o) { if (o[k1] - o[k0] + 1 === w && st.indexOf(o[k0]) < 0) st.push(o[k0]); }); st.sort(function (a, b) { return a - b; });
    var q = Infinity; for (i = 1; i < st.length; i++) q = Math.min(q, st[i] - st[i - 1]); if (!isFinite(q) || q < w) q = w;
    var o0 = st.length ? ((st[0] % q) + q) % q : 0, al = function (v) { return (((v - o0) % q) + q) % q === 0; };
    return { w: w, q: q, o: o0, g: function (a0, a1) { var s = al(a0) ? a0 : al(a1 - w + 1) ? a1 - w + 1 : a0; return Math.floor((s - o0) / q + 1e-9); } };
  }
  function swTc(L, bx, by) { var qx = L.qx || L.px, qy = L.qy || L.py; return [L.ox + bx * qx + L.px / 2, L.oy + by * qy + L.py / 2]; }   // 타일 칸(소수 가능) → 칸 중심(셀 단위)
  function swLayout(R) {                                       // gA 슬롯 · 타일 → 격자
    var P = M.partitions[0], W = P.x1 - P.x0 + 1, H = P.y1 - P.y0 + 1, N = W * H, has = new Uint8Array(N), tile = new Int32Array(N).fill(-1), T = {}, r, c;
    var outc = R.out ? new Uint8Array(N) : null;                 // 판정 영역 밖 칸(2026-12-17)
    for (r = 0; r < R.g.length; r++) if (R.g[r] === 0) { c = (R.sy[r] - P.y0) * W + (R.sx[r] - P.x0); has[c] = 1; if (outc && R.out[r]) outc[c] = 1; var t = R.t ? R.t[r] : 65535; if (t != null && t < 65535) tile[c] = t; }
    for (c = 0; c < N; c++) { var q = tile[c]; if (q < 0) continue; var x = c % W, y = (c / W) | 0, o = T[q] || (T[q] = { code: q, cells: [], x0: x, x1: x, y0: y, y1: y });
      o.cells.push(c); if (x < o.x0) o.x0 = x; if (x > o.x1) o.x1 = x; if (y < o.y0) o.y0 = y; if (y > o.y1) o.y1 = y; }
    var list = Object.keys(T).map(function (k) { return T[k]; });
    var AX = swAxis(list, "x0", "x1"), AY = swAxis(list, "y0", "y1"), px = AX.w, py = AY.w, ox = AX.o, oy = AY.o;   // 폭 · 간격(타일 사이 빈 줄 포함) · 원점(2026-12-16)
    list.forEach(function (o) { o.bx = AX.g(o.x0, o.x1); o.by = AY.g(o.y0, o.y1);
      var mx = 0, my = 0; o.cells.forEach(function (cc) { mx += cc % W; my += (cc / W) | 0; }); mx /= o.cells.length; my /= o.cells.length;
      var best = o.cells[0], bd = Infinity; o.cells.forEach(function (cc) { var d = (cc % W - mx) * (cc % W - mx) + (((cc / W) | 0) - my) * (((cc / W) | 0) - my); if (d < bd) { bd = d; best = cc; } });
      o.mid = best; o.name = M.tiles && M.tiles[o.code] != null ? String(M.tiles[o.code]) : "T" + o.code;
      if (outc) { var ns = 0; o.cells.forEach(function (cc) { if (!outc[cc]) ns++; }); o.off = ns * 2 < o.cells.length; } });   // off = 판정 영역 슬롯이 절반 미만인 타일 → Sweet Tile 후보에서 빼고 경계로
    return { W: W, H: H, x0: P.x0, y0: P.y0, N: N, has: has, outc: outc, tile: tile, T: T, list: list, px: px, py: py, qx: AX.q, qy: AY.q, ox: ox, oy: oy, hot: new Uint16Array(N), sig: new Float64Array(N), done: 0, tot: 0, ready: false };
  }
  /* 안전 범위 중심(2026-12-16, sig.js design "xy" · xy.cf 가 있을 때): 후보 지점에서 조건을 바꿔 갈 때 제안 ITEM 의 반응 모형 예측 변화
     |g(p) − g(후보)| 가 모두 T(선별 기준 중 가장 작은 값, σ) 안에 머무는 범위 = 안전 범위. 그 반경(타일 단계, 타일이 없는 칸은 경계)이 가장 큰 지점이 ★.
     gB 수준에 맞추는 것이 아니라 '조건이 흔들려도 값이 덜 변하는 곳'. 센터 조건 차이(b0) · 방사 몫은 계수에서 이미 빠짐. 튀는 점은 참고 표시만 */
  var SW_XY_TIE = .05;
  function swXY(L) {
    var F = S && S.design === "xy" && S.xy, cf = F && F.cf; L.xy = false;
    if (!cf || F.ok === false || F.cc == null || !L.items || !L.items.length) return false;
    var ct = L.T[F.cc], lv = level(L0), Tm = Math.min(num(lv.T.H), num(lv.T.V), num(lv.T.X)); if (!ct || !(Tm > 0)) return false;
    var A = []; L.items.forEach(function (k) { var a = ["h1", "h2", "v1", "v2", "x"].map(function (f) { var v = num(cf[f] && cf[f][k]); return v === v ? v : 0; }); if (a.some(function (v) { return v !== 0; })) { a.k = k; A.push(a); } });
    var nK = A.length, hmin = Infinity, hmax = -Infinity, vmin = Infinity, vmax = -Infinity, at = {};
    function g(a, h, v) { return a[0] * h + a[1] * h * h + a[2] * v + a[3] * v * v + a[4] * h * v; }
    L.list.forEach(function (o) { o.h = o.bx - ct.bx; o.v = ct.by - o.by; if (!o.off) at[o.h + "," + o.v] = o; hmin = Math.min(hmin, o.h); hmax = Math.max(hmax, o.h); vmin = Math.min(vmin, o.v); vmax = Math.max(vmax, o.v); });
    var P = [], E = [], SUB = SW_SUB, h, v, i, j, k;                 // 표본 점(타일 안 SUB × SUB) · 경계 점(타일이 없는 칸)
    for (h = hmin - 1; h <= hmax + 1; h++) for (v = vmin - 1; v <= vmax + 1; v++) { var e = !at[h + "," + v];
      for (i = 0; i < SUB; i++) for (j = 0; j < SUB; j++) { P.push(h + (i + .5) / SUB - .5, v + (j + .5) / SUB - .5); E.push(e ? 1 : 0); } }
    var nP = E.length, G = new Float64Array(nP * nK);
    for (var p = 0; p < nP; p++) if (!E[p]) for (k = 0; k < nK; k++) G[p * nK + k] = g(A[k], P[2 * p], P[2 * p + 1]);
    var gc = new Float64Array(nK);
    function margin(hh, vv) {                                     // 안전 반경(타일 단계)
      for (k = 0; k < nK; k++) gc[k] = g(A[k], hh, vv); var m = Infinity;
      for (var q = 0; q < nP; q++) { var dx = P[2 * q] - hh, dy = P[2 * q + 1] - vv, d = dx * dx + dy * dy; if (d >= m) continue;
        var bad = !!E[q]; if (!bad) for (k = 0; k < nK; k++) if (Math.abs(G[q * nK + k] - gc[k]) > Tm) { bad = true; break; } if (bad) m = d; }
      return Math.sqrt(m);
    }
    function flat(hh, vv) { var s = 0; for (k = 0; k < nK; k++) s += Math.abs(g(A[k], hh + .5, vv) - g(A[k], hh - .5, vv)) + Math.abs(g(A[k], hh, vv + .5) - g(A[k], hh, vv - .5)); return s; }   // 기울기 합(σ / 타일)
    var bt = null, mx = 0, CL = L.list.filter(function (o) { if (o.off) { o.margin = 0; o.sig = Infinity; } return !o.off; }); if (!CL.length) return false;   // 후보 = 판정 영역 안 타일
    CL.forEach(function (o) { o.margin = margin(o.h, o.v); o.sig = flat(o.h, o.v); mx = Math.max(mx, o.margin);
      var d0 = o.h * o.h + o.v * o.v; if (!bt || o.margin > bt.margin + 1e-9 || (Math.abs(o.margin - bt.margin) <= 1e-9 && (o.sig < bt.sig - 1e-9 || (Math.abs(o.sig - bt.sig) <= 1e-9 && d0 < bt.h * bt.h + bt.v * bt.v)))) bt = o; });
    var pts = [], best = -1;                                      // 연속 ★: 마진 상위 타일 안을 SUB × SUB 로 나눠 안전 반경 최대인 점들의 무게중심(기울기 작은 점을 더 무겁게)
    CL.forEach(function (o) { if (o.margin < mx - 1) return; for (i = 0; i < SUB; i++) for (j = 0; j < SUB; j++) { var fh = o.h + (i + .5) / SUB - .5, fv = o.v + (j + .5) / SUB - .5, d = margin(fh, fv); pts.push(fh, fv, d, flat(fh, fv)); if (d > best) best = d; } });
    var sh = 0, sv = 0, sw = 0;
    for (k = 0; k < pts.length; k += 4) if (pts[k + 2] >= best - SW_XY_TIE) { var w = 1 / (1 + pts[k + 3] / Math.max(1, nK)); sh += pts[k] * w; sv += pts[k + 1] * w; sw += w; }
    var bh = sw ? sh / sw : bt.h, bv = sw ? sv / sw : bt.v, st = at[Math.round(bh) + "," + Math.round(bv)];
    if (st && Math.abs(st.margin - bt.margin) <= 1e-9) bt = st;   // ★ 이 든 타일이 최고 마진과 같으면 그 타일을 창으로
    for (k = 0; k < nK; k++) gc[k] = g(A[k], bh, bv); L.xyBad = {};   // 지도 음영: ★ 기준으로 안전 범위 밖(T 넘게 변하는) 타일
    L.list.forEach(function (o) { if (o.off) { L.xyBad[o.code] = 1; return; } for (k = 0; k < nK; k++) if (Math.abs(g(A[k], o.h, o.v) - gc[k]) > Tm) { L.xyBad[o.code] = 1; break; } });
    var sp = swTc(L, ct.bx + bh, ct.by - bv); L.best = { x0: L.ox + bt.bx * (L.qx || L.px), y0: L.oy + bt.by * (L.qy || L.py), x: sp[0], y: sp[1], margin: Math.max(0, best), tile: bt.code };
    L.xy = true; L.xyT = Tm; L.xyK = nK; L.xyA = A; L.xyP = [bh, bv]; L.ctrIgn = 0; return true;
  }
  function swScore() {                                         // 마진(위험까지 최소 거리) → 연속 최적점(2026-12-11: 타일 칸이 아니라 기하 위치) + 타일 마진(눈금자 색)
    if (swXY(SWT)) return;
    var L = SWT, W = L.W, H = L.H, risk = [], c, x, y, k;
    for (y = -1; y <= H; y++) for (x = -1; x <= W; x++) { var inn = x >= 0 && y >= 0 && x < W && y < H; c = y * W + x;
      if (!inn || !L.has[c] || swRisky(L, c)) risk.push(x + .5, y + .5); }   // 엣지(지도 밖 · 슬롯 없음) + 이상 타점(센터는 여럿이 함께 튈 때만), 칸 중심(셀 단위)
    L.ctrIgn = 0; for (c = 0; c < L.N; c++) if (L.has[c] && L.hot[c] > 0 && !swRisky(L, c)) L.ctrIgn++;
    function near(px, py) { var m = Infinity; for (var q = 0; q < risk.length; q += 2) { var dx = risk[q] - px, dy = risk[q + 1] - py, d = dx * dx + dy * dy; if (d < m) m = d; } return Math.sqrt(m); }
    var dist = new Float64Array(L.N), mx = 0;
    for (c = 0; c < L.N; c++) { if (!L.has[c]) continue; dist[c] = near(c % W + .5, ((c / W) | 0) + .5); if (dist[c] > mx) mx = dist[c]; }
    L.dist = dist; L.dmax = mx;
    L.list.forEach(function (o) { var mg = Infinity, sg = 0; o.cells.forEach(function (cc) { if (dist[cc] < mg) mg = dist[cc]; sg += L.sig[cc]; }); o.margin = mg; o.sig = sg / o.cells.length; });
    // 최적점: 마진 상위 칸 안을 SW_SUB × SW_SUB 로 나눠 거리 최대인 점들 → 그 무게중심(같은 높이의 넓은 마루면 가운데). σ 합이 낮은 칸을 조금 더 무겁게
    var best = -1, pts = [], SUB = SW_SUB;
    for (c = 0; c < L.N; c++) { if (!L.has[c] || dist[c] < mx - 1) continue;
      for (var i = 0; i < SUB; i++) for (var j = 0; j < SUB; j++) { var fx = c % W + (i + .5) / SUB, fy = ((c / W) | 0) + (j + .5) / SUB, d = near(fx, fy); pts.push(fx, fy, d, c); if (d > best) best = d; } }
    var sx = 0, sy = 0, sw = 0;
    for (k = 0; k < pts.length; k += 4) if (pts[k + 2] >= best - SW_TIE) { var w = 1 / (1 + L.sig[pts[k + 3]] / Math.max(1, L.tot)); sx += pts[k] * w; sy += pts[k + 1] * w; sw += w; }
    var cb = sw ? { x: sx / sw, y: sy / sw } : null;            // 연속 최적점(창 고르기 동점 풀이용)
    // 최적 창(2026-12-11): 타일 크기(px × py 슬롯) 창을 슬롯 단위로 옮겨 가며 — 창 안 슬롯이 모두 있고, 창 안 가장 위험에 가까운 슬롯의 거리(마진)가 가장 큰 자리.
    // 같으면 창 안 σ 합 평균 낮은 쪽 → 연속 최적점에 가까운 쪽. ★ = 창 중심, EEE · FFF = 창 중심 기준
    var bw = null;
    for (var wy = 0; wy + L.py <= H; wy++) for (var wx = 0; wx + L.px <= W; wx++) {
      var mg = Infinity, sg = 0, ok = true;
      for (var yy = wy; yy < wy + L.py && ok; yy++) for (var xx = wx; xx < wx + L.px; xx++) { var q = yy * W + xx; if (!L.has[q]) { ok = false; break; } if (dist[q] < mg) mg = dist[q]; sg += L.sig[q]; }
      if (!ok) continue; var cx = wx + L.px / 2, cy = wy + L.py / 2, dd = cb ? (cx - cb.x) * (cx - cb.x) + (cy - cb.y) * (cy - cb.y) : 0;
      if (!bw || mg > bw.margin + 1e-9 || (Math.abs(mg - bw.margin) <= 1e-9 && (sg < bw.sig - 1e-9 || (Math.abs(sg - bw.sig) <= 1e-9 && dd < bw.dd)))) bw = { x0: wx, y0: wy, x: cx, y: cy, margin: mg, sig: sg, dd: dd };
    }
    L.best = bw || (cb ? { x: cb.x, y: cb.y, margin: best } : null);   // 셀 단위(칸 왼쪽 위 = 정수)
  }
  function swGather(items, box) {                              // 제안 ITEM 의 튀는 슬롯 · σ 를 차례로 모음(묶음 읽기는 대시보드가 함)
    var L = SWT; L.tot = items.length; L.items = items; var n = 0;
    function next() {
      if (n >= items.length) { L.ready = true; swScore(); swDraw(box); sumSens(); famMaps(); if (ready) { drawList(); markSel(false); } return; }   // 센터형 표시 · 거르기 반영
      var k = items[n++];
      a1Rows(k).then(function (R) { var Q = a1Calc(k, R); ctrNote(k, R, Q); for (var c = 0; c < L.N; c++) { if (Q.mark[c]) L.hot[c]++; var z = Q.Z[c]; if (z === z) L.sig[c] += Math.abs(z); } })
        .catch(function (e) { if (window.console) console.warn("[sweet] " + KEYS[k], e); })
        .then(function () { L.done = n; if (n % 4 === 0 || n === items.length) swDraw(box); setTimeout(next, 0); });
    }
    next();
  }
  function swCirc(L) {                                         // 원판 원: 슬롯 범위 중심(셀) · 범위(ax · ay) · 정규 반지름 ru(가로 · 세로를 따로 1 로 늘린 좌표의 가장 먼 슬롯 모서리 + 여유)
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, c;
    for (c = 0; c < L.N; c++) if (L.has[c]) { var x = c % L.W, y = (c / L.W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    var cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2, ax = x1 - x0 + 1, ay = y1 - y0 + 1, r2 = 0;
    for (c = 0; c < L.N; c++) if (L.has[c]) { var px = c % L.W, py = (c / L.W) | 0, dx = Math.max(Math.abs(px - cx), Math.abs(px + 1 - cx)) / ax, dy = Math.max(Math.abs(py - cy), Math.abs(py + 1 - cy)) / ay; r2 = Math.max(r2, dx * dx + dy * dy); }
    return { cx: cx, cy: cy, ax: ax, ay: ay, ru: Math.sqrt(r2) + .35 / Math.max(ax, ay) };
  }
  function swBlk(L, px, py) { return { fx: (px - L.ox - L.px / 2) / (L.qx || L.px), fy: (py - L.oy - L.py / 2) / (L.qy || L.py) }; }   // 셀 단위 점 → 소수 타일 칸(타일 중심 = 정수)
  function swDefRef(L) {                                       // 기본 기준 타일: 타일 칸 중심이 원판 중심에 가장 가까운 타일 — 같으면(타일 수 짝수) 위쪽 → 오른쪽
    if (!L.list.length) return -1; var ci = L.circ || (L.circ = swCirc(L)), best = null, bd = Infinity;
    L.list.forEach(function (o) { var tc = swTc(L, o.bx, o.by), tx = tc[0], ty = tc[1], d = (tx - ci.cx) * (tx - ci.cx) + (ty - ci.cy) * (ty - ci.cy);
      if (d < bd - 1e-6 || (Math.abs(d - bd) <= 1e-6 && (o.by < best.by || (o.by === best.by && o.bx > best.bx)))) { bd = Math.min(bd, d); best = o; } });
    return best ? best.code : -1;
  }
  function swNum(v) { var x = parseFloat(v); return isFinite(x) ? x : null; }
  function swVals(o) {                                         // 기준 타일 · 입력 → 그 타일의 EEE · FFF (입력이 덜 차면 null)
    var r = SWT.T[SWQ.ref], E = swNum(SWQ.E), F = swNum(SWQ.F), dE = swNum(SWQ.dE), dF = swNum(SWQ.dF);
    if (!r || E == null || F == null || dE == null || dF == null) return null;
    var bx = o.fx != null ? o.fx : o.bx, by = o.fy != null ? o.fy : o.by;   // fx · fy = 소수 타일 칸(최적점)
    return { E: E + (bx - r.bx) * dE, F: F + (r.by - by) * dF, nx: bx - r.bx, ny: r.by - by };   // 오른쪽 + · 위쪽 +
  }
  function swDec(a, b) { function d(v) { var m = /\.(\d+)/.exec(String(v == null ? "" : v).trim()); return m ? m[1].length : 0; } return Math.min(6, Math.max(d(a), d(b))); }   // 입력 소수 자리 = 표시 자리(1.10 · 1.15)
  function swMove(n, p, m) { var a = Math.round(Math.abs(n) * 100) / 100; return a ? (n > 0 ? p : m) + " " + a : ""; }   // 기준에서 몇 타일(소수)
  function swF(x, dc) { return isFinite(x) ? x.toFixed(dc) : "–"; }
  function swFmt(x) { return Math.abs(x) >= 1e5 || (x !== 0 && Math.abs(x) < 1e-3) ? x.toPrecision(4) : String(Math.round(x * 1e6) / 1e6); }
  function swDraw(box) {
    var L = SWT, cv = $(".sg-swmap", box), w = cv.parentNode.clientWidth || 300, dpr = window.devicePixelRatio || 1;
    var ci = L.circ || (L.circ = swCirc(L));                   // 원판 원(2026-12-11): 슬롯 범위를 가로 · 세로 따로 늘려 원 안에 둥글게(칸 = 직사각형 가능)
    var CW = Math.max(120, Math.floor(Math.min(w, SW_MAPW))), CH = CW, Dd = CW - 6, kk = Dd / (2 * ci.ru), cw = kk / ci.ax, ch = kk / ci.ay, mn = Math.min(cw, ch), cs = mn;
    cv.width = CW * dpr; cv.height = CH * dpr; cv.style.width = CW + "px"; cv.style.height = CH + "px";
    var g = cv.getContext("2d"), tx = CW / 2 - ci.cx * cw, ty = CH / 2 - ci.cy * ch; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, CW, CH); g.translate(tx, ty); cv._tf = { tx: tx, ty: ty, cw: cw, ch: ch };
    g.beginPath(); g.arc(ci.cx * cw, ci.cy * ch, Dd / 2, 0, 6.2832); g.lineWidth = 1.5; g.strokeStyle = css("--muted") || "#999"; g.globalAlpha = .8; g.stroke(); g.globalAlpha = 1;
    var ref = SWT.T[SWQ.ref], vals = ref ? swVals(ref) : null, done = !!vals && L.ready && !!L.best, B = L.ready && L.best ? L.best : null;   // ★ · 제안 창은 EEE · FFF 입력 전에도 늘 표시(2026-12-16)
    var BW = B && B.x0 != null ? (SW_WIN_CTR ? { x0: Math.round(B.x - L.px / 2), y0: Math.round(B.y - L.py / 2) } : { x0: B.x0, y0: B.y0 }) : null;   // 제안 창(2026-12-19): ★ 중심 · 타일 크기 · 슬롯 칸에 맞춤
    var cSlot = css("--line") || "#ddd", cRef = css("--sg-gb") || "#5f8fd0", cBest = css("--brand") || css("--accent") || "#d65c2e", fg = css("--fg") || "#222";
    for (var c = 0; c < L.N; c++) { if (!L.has[c]) continue; var t = L.tile[c], x = (c % L.W) * cw, y = ((c / L.W) | 0) * ch;
      g.fillStyle = cSlot; g.globalAlpha = 1; if (L.xy && B && L.xyBad && L.xyBad[t]) { g.fillStyle = css("--muted") || "#999"; g.globalAlpha = .28; }   // 안전 범위 밖 타일
      if (ref && t === ref.code) { g.fillStyle = cRef; g.globalAlpha = .45; } if (BW && (c % L.W) >= BW.x0 && (c % L.W) < BW.x0 + L.px && ((c / L.W) | 0) >= BW.y0 && ((c / L.W) | 0) < BW.y0 + L.py) { g.fillStyle = cBest; g.globalAlpha = .7; }   // 제안 위치 = 타일 크기 창
      g.fillRect(x + .5, y + .5, cw - 1, ch - 1); }
    g.globalAlpha = 1;
    if (L.ready && !L.xy) { g.fillStyle = fg; for (c = 0; c < L.N; c++) if (L.has[c] && L.hot[c]) { var rk = !L.xy && swRisky(L, c), hx = (c % L.W + .5) * cw, hy = (((c / L.W) | 0) + .5) * ch, hr = Math.max(1.2, mn * .16); g.beginPath(); g.arc(hx, hy, hr, 0, 6.2832);
      if (rk) { g.globalAlpha = .35; g.fill(); } else { g.globalAlpha = .45; g.strokeStyle = fg; g.lineWidth = .8; g.stroke(); } } g.globalAlpha = 1; }   // 튀는 타점: 위험 = 옅은 점 · 센터 예외로 무시 = 빈 원
    if (!L.xy) { g.save(); g.setLineDash([3, 3]); g.lineWidth = 1; g.strokeStyle = css("--muted") || "#999"; g.globalAlpha = .9; g.beginPath(); g.arc(ci.cx * cw, ci.cy * ch, Dd / 2 * SW_CTR_D, 0, 6.2832); g.stroke(); g.restore(); }   // 센터 예외 영역(점선) — 반응 모형일 때는 튀는 점을 위험으로 세지 않아 숨김
    g.strokeStyle = fg; g.globalAlpha = .6; g.lineWidth = Math.max(1, cs * .12); g.beginPath();   // 타일 구분선: 이웃 슬롯의 타일이 다르거나 슬롯이 없으면 그 변
    for (c = 0; c < L.N; c++) { if (!L.has[c]) continue; var cx = c % L.W, cy = (c / L.W) | 0, tt = L.tile[c];
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var nx = cx + d[0], ny = cy + d[1], nc = ny * L.W + nx, out = nx < 0 || ny < 0 || nx >= L.W || ny >= L.H || !L.has[nc];
        if (!out && L.tile[nc] === tt) return; if (!out && d[0] + d[1] < 0) return;   // 안쪽 변은 한 번만
        var X = cx * cw, Y = cy * ch; if (d[0] === 1) { g.moveTo(X + cw, Y); g.lineTo(X + cw, Y + ch); } else if (d[0] === -1) { g.moveTo(X, Y); g.lineTo(X, Y + ch); } else if (d[1] === 1) { g.moveTo(X, Y + ch); g.lineTo(X + cw, Y + ch); } else { g.moveTo(X, Y); g.lineTo(X + cw, Y); } }); }
    g.stroke(); g.globalAlpha = 1;
    if (BW) { g.strokeStyle = cBest; g.lineWidth = Math.max(2, cs * .2); g.strokeRect(BW.x0 * cw + 1, BW.y0 * ch + 1, L.px * cw - 2, L.py * ch - 2); }   // 제안 창 테두리
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 " + Math.max(10, Math.min(20, Math.round(cs * 1.4))) + "px sans-serif";
    var halo = css("--card") || "#fff", rc0 = ref ? (function (t) { return [t[0] * cw, t[1] * ch]; })(swTc(L, ref.bx, ref.by)) : null;   // 기준 = 그 타일 칸의 중심
    if (rc0) { g.lineWidth = 3; g.strokeStyle = halo; g.strokeText("기준", rc0[0], rc0[1]); g.fillStyle = cRef; g.fillText("기준", rc0[0], rc0[1]); }
    if (ref) cv.setAttribute("aria-label", GA + " 슬롯 배치 · 파란 칸 = 기준 타일" + (SWQ.auto ? "(기본 = 가운데)" : "") + " — 눌러서 기준 타일 바꾸기");
    if (B) { var p1 = [B.x * cw, B.y * ch];
      if (rc0) { var dx = p1[0] - rc0[0], dy = p1[1] - rc0[1], dl = Math.sqrt(dx * dx + dy * dy);   // 기준 → ★ 화살표(어느 쪽으로 얼마나)
        if (dl > cs * 1.2) { var ux = dx / dl, uy = dy / dl, ah = Math.max(6, cs * .7), s0 = Math.min(dl * .35, cs * 1.3), s1 = Math.min(dl * .3, cs * .9), ax = p1[0] - ux * s1, ay = p1[1] - uy * s1;
          g.strokeStyle = fg; g.fillStyle = fg; g.lineWidth = Math.max(1.6, cs * .16); g.beginPath(); g.moveTo(rc0[0] + ux * s0, rc0[1] + uy * s0); g.lineTo(ax - ux * ah * .6, ay - uy * ah * .6); g.stroke();
          g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax - ux * ah - uy * ah * .5, ay - uy * ah + ux * ah * .5); g.lineTo(ax - ux * ah + uy * ah * .5, ay - uy * ah - ux * ah * .5); g.closePath(); g.fill(); } }
      var rr = Math.max(7, cs * .55); g.beginPath(); g.arc(p1[0], p1[1], rr, 0, 6.2832); g.fillStyle = cBest; g.fill(); g.lineWidth = 2; g.strokeStyle = halo; g.stroke();   // ★ = 최적점(정확한 위치)
      g.fillStyle = "#fff"; g.font = "700 " + Math.round(rr * 1.3) + "px sans-serif"; g.fillText("★", p1[0], p1[1] + .5); }
    cv._cs = cs; cv._pad = 0;
    // 안내 · 결과(2026-12-11 C 안): 덜 찼으면 할 일 한 줄 · 다 차면 추천 한 줄 + EEE · FFF 눈금자
    // 결과(2026-12-16 문장 강조형): 문장 한 줄 + 제안 값 칩(입력 전 = Map 의 제안 위치 칩) · 기준에서 몇 타일 · 입력 묶음 머리 = 기준 타일 안내 · 값이 다 차면 눈금자
    var msg = $(".sg-swmsg", box), res = $(".sg-swres", box), inh = $(".sg-swinh", box); res.textContent = ""; msg.textContent = ""; msg.classList.remove("wait"); SWRW = res.clientWidth;
    if (!L.list.length) { msg.classList.add("wait"); msg.textContent = "타일 정보가 없습니다"; return; }
    if (inh) { inh.textContent = ""; inh.appendChild(el("b", null, "기준 타일")); inh.appendChild(document.createTextNode(ref ? " Map의 파란 칸" + (SWQ.auto ? "(가운데)" : "") + " · Map에서 눌러 변경" + (vals ? "" : " · 값을 넣으면 " + SW_E + ", " + SW_F + " 값으로 보여 드려요") : " Map에서 기준 타일을 누르세요")); }
    if (!L.ready) { msg.classList.add("wait"); msg.textContent = "계산 중… " + L.done + " / " + L.tot; return; }
    if (!B) { msg.classList.add("wait"); msg.textContent = "제안 위치를 찾지 못했습니다"; return; }
    var fb = swBlk(L, B.x, B.y), bv = vals ? swVals(fb) : null, sn = el("p", "sg-sws"); sn.appendChild(el("b", null, SW_E + ", " + SW_F + " 평가")); sn.appendChild(document.createTextNode("의 All Item 분석결과 "));
    var rc = el("span", "sg-swreco"), dE = Math.min(6, swDec(SWQ.E, SWQ.dE) + 1), dF = Math.min(6, swDec(SWQ.F, SWQ.dF) + 1);   // 타일 사이 값이라 입력보다 한 자리 더
    if (bv) [[SW_E, swF(bv.E, dE)], [SW_F, swF(bv.F, dF)]].forEach(function (q) { var k = el("span", "sg-swv"); k.appendChild(el("small", null, q[0])); k.appendChild(document.createTextNode(q[1])); rc.appendChild(k); });
    else rc.appendChild(el("span", "sg-swv loc", "★ Map의 제안 위치"));
    rc.title = (L.xy ? "안전 범위(제안 ITEM " + L.xyK + "개의 예측 변화가 모두 " + swF(L.xyT, 2) + "σ 안)가 가장 넓은 지점 · 반경 " + swF(B.margin, 2) + " 타일 · 회색 = 이 지점 기준 범위 밖 타일" : "이상 타점 · 엣지에서 가장 먼 지점") + " · slot " + swF(L.x0 + B.x - .5, 1) + ", " + swF(L.y0 + B.y - .5, 1);
    sn.appendChild(rc); sn.appendChild(document.createTextNode(" 를 제안드립니다.")); msg.appendChild(sn);
    if (ref) { var mv = (swMove(fb.fx - ref.bx, "←→".charAt(1), "←") + " " + swMove(ref.by - fb.fy, "↑", "↓")).trim().replace(/ (?=[←→↑↓])/, " · "); msg.appendChild(el("div", "sg-swmv", mv ? "기준에서 " + mv + " 타일" : "기준 타일과 같은 위치")); }
    if (!bv) return;
    res.appendChild(swRuler(SW_E, L, fb.fx, ref, function (o) { return o.bx; }, function (k) { return swVals({ bx: k, by: ref.by }).E; }, dE - 1, bv.E, dE));
    res.appendChild(swRuler(SW_F, L, fb.fy, ref, function (o) { return o.by; }, function (k) { return swVals({ bx: ref.bx, by: k }).F; }, dF - 1, bv.F, dF));
  }
  var SW_E = TERM_E, SW_F = TERM_F;                            // 두 조건 이름(문장 · 입력 · 눈금자) = TERM_*
  var SWRW = 0;                                                 // 눈금자 폭 = 결과 칸 폭(그릴 때 잼)
  function swRuler(name, L, fk, ref, key, val, dc, bvv, bdc) {  // 눈금자: 타일 칸마다 값 · 색 띠 = 그 칸 타일의 가장 큰 마진 · ▼ SWEET(타일 사이 소수 위치 + 값) · ▽ 기준. 작은 값 → 큰 값
    var ks = {}; L.list.forEach(function (o) { var q = key(o); ks[q] = Math.max(ks[q] || 0, o.margin); });
    var arr = Object.keys(ks).map(Number).sort(function (a, b) { return val(a) - val(b) || a - b; }), mx = 1e-9; arr.forEach(function (q) { mx = Math.max(mx, ks[q]); });
    var host = el("div", "sg-swrul"), w = Math.min(560, Math.max(160, (SWRW || 480) - 48)), H = 52, x0 = 4, n = arr.length, st = (w - 8) / n, every = st < 34 ? Math.ceil(34 / st) : 1;
    var at = function (k) { return n > 1 ? x0 + (.5 + (k - arr[0]) / (arr[n - 1] - arr[0]) * (n - 1)) * st : x0 + st / 2; };   // 타일 칸(소수) → x
    host.appendChild(el("b", null, name));
    var sv = svg("svg", { width: w, height: H, viewBox: "0 0 " + w + " " + H, role: "img", "aria-label": name + " 눈금자" }), lo = css("--line") || "#e2ddd4", hi = css("--accent") || "#d6602f";
    arr.forEach(function (q, i) {
      sv.appendChild(svg("rect", { x: (x0 + i * st + 1).toFixed(1), y: 20, width: Math.max(1, st - 2).toFixed(1), height: 10, rx: 3, fill: swMix(lo, hi, ks[q] / mx * .55) }));
      if (i % every === 0 || q === key(ref)) { var tx = svg("text", { x: (x0 + (i + .5) * st).toFixed(1), y: 45, "text-anchor": "middle", class: "tk" }); tx.textContent = swF(val(q), Math.max(0, dc)); sv.appendChild(tx); }
    });
    var rx = at(key(ref)); sv.appendChild(svg("path", { d: "M" + (rx - 5) + " 6h10l-5 9z", class: "mr" }));
    var bx = Math.max(x0, Math.min(w - x0, at(fk)));
    sv.appendChild(svg("line", { x1: bx.toFixed(1), x2: bx.toFixed(1), y1: 16, y2: 34, class: "ml" }));
    sv.appendChild(svg("path", { d: "M" + (bx - 6) + " 3h12l-6 11z", class: "mb" }));
    var bt = svg("text", { x: (bx + 9).toFixed(1), y: 12, class: "tk b" }); bt.textContent = swF(bvv, bdc); sv.appendChild(bt);
    host.appendChild(sv); return host;
  }
  function swMix(a, b, t) {                                    // 두 색(#rgb · #rrggbb · rgb()) 사이
    function rgb(c) { var m = /^#([0-9a-f]{3,6})$/i.exec(c.trim()); if (m) { var h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1]; return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
      var n = c.match(/\d+(\.\d+)?/g); return n ? n.slice(0, 3).map(Number) : [200, 200, 200]; }
    var A = rgb(a), B = rgb(b); return "rgb(" + A.map(function (v, i) { return Math.round(v + (B[i] - v) * t); }).join(",") + ")";
  }
  var SQ_ZOOM = 1.08;                                           // 이미지 칸: 칸 비율과 다른 이미지를 최대 8% 더 키움(잘리는 가장자리 = 긴 쪽 양끝 약 3.7% — 보통 원판 이미지의 여백 안 · 원본은 눌러서 새 탭)
  function sideImg(m) {                                        // Sweet Tile 왼쪽 정사각 이미지 칸(summary.js side_img = {src, title?, alt?, caption?}, 2026-12-11). 없으면 빈 자리 안내
    var ok = m && typeof m.src === "string" && m.src, c = sumCard("sg-sside", ok && m.title ? m.title : "이미지"), bx = el(ok ? "a" : "div", "sg-sqimg" + (ok ? "" : " empty"));
    if (ok) { bx.href = m.src; bx.target = "_blank"; bx.rel = "noopener"; bx.title = (m.title || "이미지") + " — 새 탭에서 원본"; var im = el("img"); im.alt = m.alt || m.title || ""; im.loading = "lazy";
      im.onload = function () { var bw = bx.clientWidth, bh = bx.clientHeight, a = im.naturalWidth / (im.naturalHeight || 1); if (!bw || !bh || !(a > 0)) return;   /* 2026-12-14: 칸을 최대한 채우되 과하지 않게 = 다 보이는 크기(contain)에서 칸을 꽉 채우는 크기(cover)까지 키우되 최대 SQ_ZOOM 배 */
        var r = bw / bh, z = Math.min(a > r ? a / r : r / a, SQ_ZOOM); im.style.transform = z > 1.001 ? "scale(" + z.toFixed(3) + ")" : ""; };
      im.src = m.src; bx.appendChild(im); }
    else bx.appendChild(el("span", null, "이미지 연결 위치 · summary.js side_img"));
    c.appendChild(bx); if (ok && m.caption) c.appendChild(el("div", "sg-scap", m.caption)); return c;
  }
  function sweetCard(items) {
    var c = sumCard("sg-sweet", "Sweet Tile 제안", "SenPIA 제안 ITEM " + fmtN(items.length) + "개를 종합해, " + (isXY() && S.xy && S.xy.cf ? TERM_E + " · " + TERM_F + " 조건이 흔들려도 값이 가장 덜 변하는 위치를 찾습니다" : "이상 타점과 엣지에서 가장 멀리 떨어진 가장 안정적인 위치를 찾습니다"));
    SWKEY = SKEY + ":sweet"; SWQ = swLoad(); if (typeof SWQ.ref !== "number") SWQ.ref = -1;
    var body = el("div", "sg-swbody"), mw = el("div", "sg-swmw"), cv = el("canvas", "sg-swmap"); cv.setAttribute("role", "img"); cv.setAttribute("aria-label", GA + " 슬롯 배치 · 타일 구분선 — 눌러서 기준 타일 선택");
    mw.appendChild(cv);
    var side = el("div", "sg-swside"), msg = el("div", "sg-swmsg"), form = el("div", "sg-swform"), inb = el("div", "sg-swin");
    inb.appendChild(el("div", "sg-swinh")); inb.appendChild(form);   // 입력 묶음(2026-12-16): 머리 = 기준 타일 안내 · 조건마다 한 줄(기준 값 · 타일당 +)
    [[SW_E, [["E", "EEE", "기준 값", "기준 타일의 값"], ["dE", "EEE_diff", "타일당 +", "오른쪽 타일마다 더해지는 값"]]], [SW_F, [["F", "FFF", "기준 값", "기준 타일의 값"], ["dF", "FFF_diff", "타일당 +", "위쪽 타일마다 더해지는 값"]]]].forEach(function (row) {
      var r = el("div", "sg-swrow"); r.appendChild(el("b", null, row[0]));
      row[1].forEach(function (f) { var lb = el("label", "sg-swf"), inp = el("input"); inp.type = "number"; inp.step = "any"; inp.value = SWQ[f[0]] != null ? SWQ[f[0]] : ""; inp.setAttribute("aria-label", f[1]);
        inp.addEventListener("input", function () { SWQ[f[0]] = inp.value; swSave(); swDraw(c); });
        lb.title = row[0] + " " + f[3]; lb.appendChild(el("span", null, f[2])); lb.appendChild(inp); r.appendChild(lb); });
      form.appendChild(r); });
    side.appendChild(msg); side.appendChild(inb);
    body.appendChild(mw); body.appendChild(side); body.appendChild(el("div", "sg-swres")); c.appendChild(body);   // 결과 문장 → 입력 묶음 → 눈금자(좁은 화면은 지도 · 입력 아래 전체 폭)
    cv.addEventListener("click", function (ev) { if (!SWT || !cv._tf) return; var b = cv.getBoundingClientRect(), T = cv._tf, x = Math.floor((ev.clientX - b.left - T.tx) / T.cw), y = Math.floor((ev.clientY - b.top - T.ty) / T.ch);
      if (x < 0 || y < 0 || x >= SWT.W || y >= SWT.H) return; var t = SWT.tile[y * SWT.W + x]; if (t < 0) return; SWQ.ref = t; SWQ.auto = false; swSave(); swDraw(c); });
    cv.addEventListener("mousemove", function (ev) { if (!SWT || !cv._tf) return; var b = cv.getBoundingClientRect(), T = cv._tf, x = Math.floor((ev.clientX - b.left - T.tx) / T.cw), y = Math.floor((ev.clientY - b.top - T.ty) / T.ch), t = x >= 0 && y >= 0 && x < SWT.W && y < SWT.H ? SWT.tile[y * SWT.W + x] : -1, o = SWT.T[t];
      cv.title = o ? "slot " + (SWT.x0 + x) + ", " + (SWT.y0 + y) + (SWT.ready ? (SWT.xy ? " · 안전 반경 " + Math.round(o.margin * 100) / 100 + " 타일" : " · 마진 " + Math.round(o.margin * 10) / 10 + " 슬롯") : "") + " — 눌러서 기준 타일로" : ""; cv.style.cursor = o ? "pointer" : "default"; });
    var started = false;
    function start() { if (started) return; started = true;
      a1Rows(items.length ? items[0] : 0).then(function (R) { SWT = swLayout(R); if (SWQ.ref >= 0 && !SWT.T[SWQ.ref]) SWQ.ref = -1;
        if (SWQ.ref < 0) { SWQ.ref = swDefRef(SWT); SWQ.auto = SWQ.ref >= 0; }   /* 기본 기준 타일 = 원판 중심에 가장 가까운 타일(2026-12-13) */ swDraw(c); swGather(items, c); })
        .catch(function (e) { msg.textContent = "Map을 그리지 못했습니다: " + (e && e.message || e); }); }
    if (window.IntersectionObserver) { var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); start(); } }); io.observe(c); } else start();
    msg.classList.add("wait"); msg.textContent = "계산 준비 중…";
    if (window.ResizeObserver) new ResizeObserver(function () { if (SWT) requestAnimationFrame(function () { swDraw(c); }); }).observe(mw);
    return c;
  }
  function sumEcdf(k, no) {                                     // ECDF: 두 그룹 원값의 누적 비율(계단), 범위 = p0.5 ~ p99.5
    var c = sumCard("sg-secdf", KEYS[k]); if (no) $(".sg-sh", c).insertBefore(el("span", "sg-sno c", String(no)), $(".sg-sh b", c)); var vb = vbadge(J0vd(k)); vb.style.color = "var(" + VI[J0vd(k)].v + ")"; $(".sg-sh", c).appendChild(vb);
    $(".sg-sh b", c).title = KEYS[k];
    var pl = el("div", "sg-splot"); pl.appendChild(el("div", "sg-sempty", "불러오는 중…")); c.appendChild(pl);
    var lg = el("div", "sg-dist-k"); [[GA, "ka"], [GB, "kb"]].forEach(function (q) { var x = el("span"); x.appendChild(el("i", q[1])); x.appendChild(document.createTextNode(q[0])); lg.appendChild(x); }); c.appendChild(lg);
    var V = null;
    function draw() {
      var w = pl.clientWidth; if (!V || !w) return; pl.textContent = "";
      var h = w, L = 34, R = 8, T = 6, B = 18, pw = w - L - R, ph = h - T - B, lo = V.lo, hi = V.hi;
      var X = function (x) { return L + (x - lo) / (hi - lo) * pw; }, Y = function (f) { return T + ph - f * ph; };
      var g = svg("svg", { width: w, height: h, viewBox: "0 0 " + w + " " + h, role: "img", "aria-label": KEYS[k] + " ECDF " + GA + " · " + GB });
      [0, .25, .5, .75, 1].forEach(function (t) {
        g.appendChild(svg("line", { x1: L, x2: L + pw, y1: Y(t), y2: Y(t), class: t ? "gl" : "ax" }));
        if (t * 4 % 2 === 0) { var tx = svg("text", { x: L - 4, y: Y(t) + 3, "text-anchor": "end", class: "tk" }); tx.textContent = Math.round(t * 100) + "%"; g.appendChild(tx); }
      });
      for (var q = 0; q < 3; q++) { var xv = lo + (hi - lo) * (q + .5) / 3, t2 = svg("text", { x: X(xv), y: h - 4, "text-anchor": "middle", class: "tk" }); t2.textContent = fmt(xv, 3); g.appendChild(t2); }
      [[V.b, "eb"], [V.a, "ea"]].forEach(function (p) {
        var v = p[0], n = v.length; if (!n) return; var d = "M" + L + " " + Y(0), y0 = 0;
        for (var j = 0; j < n; j++) { var x = Math.max(lo, Math.min(hi, v[j])), y1 = (j + 1) / n; d += "H" + X(x).toFixed(1) + "V" + Y(y1).toFixed(1); y0 = y1; }
        d += "H" + (L + pw); g.appendChild(svg("path", { d: d, class: p[1] }));
      });
      pl.appendChild(g);
    }
    if (RK.dash && RK.dash.itemRows) RK.dash.itemRows(k).then(function (Rw) {
      var a = [], b = [], y = Rw.y, gg = Rw.g; for (var r = 0; r < y.length; r++) { if (!isFinite(y[r])) continue; if (gg[r] === 0) a.push(y[r]); else if (gg[r] === 1) b.push(y[r]); }
      a = Float64Array.from(a).sort(); b = Float64Array.from(b).sort(); var all = Float64Array.from(Array.prototype.concat.call([], Array.from(a), Array.from(b))).sort();
      var lo = qs(all, .005), hi = qs(all, .995); if (!(hi > lo)) { lo = all[0]; hi = all[all.length - 1]; } if (!(hi > lo)) { lo = (isFinite(lo) ? lo : 0) - 1; hi = lo + 2; }
      var sp = hi - lo; V = { a: a, b: b, lo: lo - sp * .03, hi: hi + sp * .03 }; draw();
      lg.title = GA + " " + a.length + " · " + GB + " " + b.length + " 값 — 선 = 그 값 이하의 비율";
    }).catch(function (e) { pl.textContent = ""; pl.appendChild(el("div", "sg-sempty", "그리지 못했습니다: " + (e && e.message || e))); });
    else { pl.textContent = ""; pl.appendChild(el("div", "sg-sempty", "대시보드 데이터를 읽을 수 없습니다.")); }
    if (window.ResizeObserver) new ResizeObserver(function () { draw(); }).observe(pl);
    return c;
  }
  function J0vd(k) { return level(L0).vd[k]; }
  /* ================= Excel 추출 (2026-12-15) — 버튼 · 고르기 창 · xlsx 만들기(아래 xlRun) =================
     기본 시트 = 요약 · 지도. 추가 = ITEM 그룹 4개(SenPIA 제안 · T 분석 대상 · Check + · Pass +) — 그룹마다 시트 1개, 겹치는 ITEM 은 시트마다 넣음.
     고른 값은 localStorage(SKEY + ":xl") 에 기억 */
  var XL_G = [{ id: "rec", lab: "SenPIA 제안", tip: "SenPIA 제안 시트의 ITEM" }, { id: "must", lab: "T 분석 대상", tip: "T 분석 단계의 ITEM(제안 · 판정 불가 제외 — 분석 시트와 같음)" },
    { id: "check", lab: "Check +", tip: "CHECK ITEM" }, { id: "pass", lab: "Pass +", tip: "PASS ITEM" }];
  /* 저장 위치: 브라우저는 보안상 폴더 창을 열거나 저장 경로를 알 수 없음 → 크롬 기본 다운로드 폴더 · 여는 법 안내 */
  var XL_WHERE = "저장 위치 = 크롬 다운로드 폴더(보통 내 PC › 다운로드) · 폴더 열기: Ctrl+J → 파일 아래 '폴더에 표시'";
  function xlCounts() { var G = stages(), o = { rec: G[0].n, must: MUST ? G[1].n : 0, check: G.tot.check, pass: G.tot.pass }; return o; }
  function xlLoad() { try { var v = JSON.parse(localStorage.getItem(SKEY + ":xl") || "null"); if (Array.isArray(v)) return v; } catch (e) { } return ["rec"]; }
  function xlSave(v) { try { localStorage.setItem(SKEY + ":xl", JSON.stringify(v)); } catch (e) { } }
  function xlName() { var d = new Date(), z = function (n) { return ("0" + n).slice(-2); }, id = (($('meta[name="rk-report-id"]') || {}).content || "report").replace(/[^\w.-]+/g, "_");
    return "SenPIA_" + id + "_" + String(d.getFullYear()).slice(2) + z(d.getMonth() + 1) + z(d.getDate()) + "-" + z(d.getHours()) + z(d.getMinutes()) + ".xlsx"; }
  /* 저장 위치 고르기(2026-12-18): [추출] 을 누르면 먼저 저장 창(위치 · 파일 이름)을 띄우고, 다 만든 뒤 그 파일에 씀.
     - 만들기는 몇 초 ~ 몇 분이라 끝난 뒤에는 브라우저가 저장 창을 허락하지 않음(누른 직후에만 됨) → 창을 먼저 띄움
     - 저장 창을 지원하지 않는 브라우저 · 막아 둔 환경 · 쓰기 실패 = 이전처럼 다운로드 폴더로 저장. 저장 창에서 취소 = 추출하지 않음
     - 고르기를 끄면(창의 '저장 위치 고르기' 체크 해제) 이전 동작. 켬 / 끔은 브라우저에 기억 */
  var XL_ASK_OK = typeof window.showSaveFilePicker === "function";
  function xlAskLoad() { try { return localStorage.getItem(SKEY + ":xlask") !== "0"; } catch (e) { return true; } }
  function xlAskSave(on) { try { localStorage.setItem(SKEY + ":xlask", on ? "1" : "0"); } catch (e) { } }
  function xlAsk(name) {                                        // → Promise<handle | null(= 다운로드 폴더로) > · 취소하면 reject("cancel")
    if (!XL_ASK_OK) return Promise.resolve(null);
    var o = { suggestedName: name, id: "senpia-xlsx", startIn: "downloads", types: [{ description: "Excel 통합 문서", accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] } }] };
    return window.showSaveFilePicker(o).then(null, function (e) { if (e && e.name === "AbortError") throw "cancel"; if (window.console) console.warn(e); return false; });   // false = 저장 창을 열 수 없었음
  }
  function xlWrite(h, blob) { return h.createWritable().then(function (w) { return w.write(blob).then(function () { return w.close(); }); }); }
  function xlDownload(o) { var a = document.createElement("a"); a.href = URL.createObjectURL(o.blob); a.download = o.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 8000); }
  function xlBind() { var b = document.getElementById("rk-xl"); if (!b || b._xl) return; b._xl = 1; b.hidden = false; b.addEventListener("click", xlOpen); cuiXlSync(); }
  function xlOpen() {
    var d = document.getElementById("sg-xl"); if (d) d.remove();
    d = el("dialog", "sg-xl"); d.id = "sg-xl"; d.setAttribute("aria-labelledby", "sg-xl-h");
    var f = el("form"); f.method = "dialog"; d.appendChild(f);
    var h = el("h3", null, "Excel 추출"); h.id = "sg-xl-h"; f.appendChild(h);
    f.appendChild(el("p", "sg-xl-sub", "늘 들어가는 시트와, 넣을 ITEM 그룹을 고르세요"));
    var base = el("div", "sg-xl-sec"); base.appendChild(el("div", "sg-xl-h", "기본 시트"));
    ["요약", "Map"].forEach(function (t) { var r = el("label", "sg-xl-row on fixed"); var c = el("input"); c.type = "checkbox"; c.checked = true; c.disabled = true; r.appendChild(c); r.appendChild(el("span", "nm", t)); r.appendChild(el("span", "ct", "항상")); base.appendChild(r); });
    f.appendChild(base);
    var sec = el("div", "sg-xl-sec"), N = xlCounts(), pick = xlLoad(); sec.appendChild(el("div", "sg-xl-h", "ITEM 그룹 (그룹마다 시트 1개)"));
    var boxes = XL_G.map(function (g) { var n = N[g.id], r = el("label", "sg-xl-row"), c = el("input"); c.type = "checkbox"; c.value = g.id; c.checked = pick.indexOf(g.id) >= 0 && n > 0; c.disabled = !n;
      r.title = g.tip; r.appendChild(c); r.appendChild(el("span", "nm", g.lab)); r.appendChild(el("span", "ct", fmtN(n) + "개")); if (!n) r.classList.add("off"); sec.appendChild(r); return c; });
    f.appendChild(sec);
    var tot = el("p", "sg-xl-tot"); f.appendChild(tot);
    f.appendChild(el("p", "sg-xl-note", XL_DEDUP ? "같은 ITEM 이 여러 그룹에 있으면 위쪽 그룹 시트에만 넣습니다" : "같은 ITEM 이 여러 그룹에 있으면 그룹 시트마다 넣습니다"));
    var askRow = el("label", "sg-xl-row sg-xl-ask"), ask = el("input"); ask.type = "checkbox"; ask.checked = XL_ASK_OK && xlAskLoad(); ask.disabled = !XL_ASK_OK;
    askRow.appendChild(ask); askRow.appendChild(el("span", "nm", "저장 위치 고르기")); askRow.appendChild(el("span", "ct", XL_ASK_OK ? "추출을 누르면 저장 창이 뜹니다" : "이 브라우저는 지원하지 않음 — 다운로드 폴더에 저장"));
    askRow.title = "켜면 [추출] 을 누를 때 저장할 폴더 · 파일 이름을 먼저 고릅니다. 끄면 다운로드 폴더에 바로 저장"; if (!XL_ASK_OK) askRow.classList.add("off");
    var askSec = el("div", "sg-xl-sec"); askSec.appendChild(el("div", "sg-xl-h", "저장")); askSec.appendChild(askRow); f.appendChild(askSec);
    var askUpd = function () { askRow.classList.toggle("on", ask.checked); }; ask.addEventListener("change", function () { xlAskSave(ask.checked); askUpd(); }); askUpd();
    var act = el("div", "sg-xl-act"), cancel = el("button", "sg-xl-btn", "취소"), go = el("button", "sg-xl-btn pri", "추출"), where = el("button", "sg-xl-btn sg-xl-where");
    where.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';   // 저장 위치 안내(2026-12-16)
    where.title = XL_WHERE; where.setAttribute("aria-label", "저장 위치 안내"); where.type = "button";
    cancel.type = "button"; go.type = "button"; act.appendChild(where); act.appendChild(cancel); act.appendChild(go); f.appendChild(act);
    where.addEventListener("click", function () { tot.textContent = ask.checked ? "저장 위치 = [추출] 을 누르면 뜨는 저장 창에서 고른 폴더" : XL_WHERE; tot.classList.add("wip"); });
    function upd() { var on = boxes.filter(function (c) { return c.checked; }), n = 0, sh = 0, P = {};
      xlPlan(on.map(function (c) { return c.value; })).forEach(function (g) { P[g.id] = g; n += g.ks.length; if (g.ks.length) sh++; });
      d.querySelectorAll(".sg-xl-row:not(.fixed):not(.sg-xl-ask)").forEach(function (r) { var c = r.querySelector("input"), g = P[c.value], ct = r.querySelector(".ct"); r.classList.toggle("on", c.checked);
        ct.textContent = g && g.cut ? fmtN(g.ks.length) + "개 · 겹침 " + fmtN(g.cut) + "개 제외" : fmtN(N[c.value]) + "개"; ct.classList.toggle("cut", !!(g && g.cut)); });
      tot.textContent = "시트 " + (2 + sh) + "개 · ITEM " + fmtN(n) + "개" + (XL_DEDUP ? "" : "(중복 포함)"); }
    boxes.forEach(function (c) { c.addEventListener("change", upd); }); upd();
    cancel.addEventListener("click", function () { d.close(); });
    var busy = false;
    go.addEventListener("click", function () { if (busy) return; var v = boxes.filter(function (c) { return c.checked; }).map(function (c) { return c.value; }); xlSave(v);
      busy = true; go.disabled = cancel.disabled = true;
      (ask.checked ? xlAsk(xlName()) : Promise.resolve(null)).then(function (h) {            // 저장 창 먼저(누른 직후에만 뜸) → 만들기 → 쓰기
        boxes.forEach(function (c) { c.disabled = true; }); ask.disabled = true; go.textContent = "만드는 중"; tot.classList.add("wip");
        var t0 = Date.now(), prog = function (t) { tot.textContent = t + " · " + Math.round((Date.now() - t0) / 1000) + "초"; };
        return xlRun(v, prog).then(function (o) {
          var info = function (w) { return "완료 · " + o.name + " (" + (o.blob.size / 1048576).toFixed(1) + "MB · 그림 " + o.n + "개 · " + Math.round((Date.now() - t0) / 1000) + "초) — " + w; }, DL = "다운로드 폴더에 저장 · Ctrl+J → '폴더에 표시'";
          RK.lastXl = o; if (!h) { xlDownload(o); tot.textContent = info((h === false ? "저장 창을 열 수 없어 " : "") + DL); return; }
          prog("고른 위치에 쓰는 중");
          return xlWrite(h, o.blob).then(function () { o.name = h.name || o.name; tot.textContent = info("고른 위치에 저장"); },
            function (e) { if (window.console) console.warn(e); xlDownload(o); tot.textContent = info("고른 위치에 쓰지 못해 " + DL); });
        }).then(null, function (e) { tot.textContent = "만들지 못했습니다: " + (e && e.message || e); if (window.console) console.error(e); })
          .then(function () { busy = false; cancel.disabled = false; cancel.textContent = "닫기"; go.hidden = true; });
      }, function () { busy = false; go.disabled = cancel.disabled = false; });                // 저장 창에서 취소 = 추출하지 않음(고르기 창은 그대로)
    });
    d.addEventListener("cancel", function (e) { if (busy) e.preventDefault(); });   // 만드는 중에는 Esc 로 닫지 않음
    d.addEventListener("close", function () { d.remove(); });
    document.body.appendChild(d); d.showModal(); go.focus();
  }

  /* ---------- Excel 추출 2단계(2026-12-15): xlsx 작성기 — 외부 라이브러리 없음(오프라인). zip(deflate-raw · 이미지는 저장만) + OOXML ---------- */
  var XL_ROW = 20, XL_EMU = 9525;                               // 기본 행 높이(px, 15pt) · px → EMU
  var XL_CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function xlCrc(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = XL_CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function xlDeflate(u) { var cs; try { cs = new CompressionStream("deflate-raw"); } catch (e) { return Promise.resolve(null); }
    return new Response(new Blob([u]).stream().pipeThrough(cs)).arrayBuffer().then(function (b) { return new Uint8Array(b); }, function () { return null; }); }
  function xlZip(files) {                                       // [{ name, data: Uint8Array, store }] → Blob
    var te = new TextEncoder();
    return Promise.all(files.map(function (f) { return (f.store ? Promise.resolve(null) : xlDeflate(f.data)).then(function (z) { var use = z && z.length < f.data.length; return { nm: te.encode(f.name), raw: f.data, body: use ? z : f.data, m: use ? 8 : 0, crc: xlCrc(f.data) }; }); }))
      .then(function (E) { var parts = [], cen = [], off = 0, csz = 0;
        E.forEach(function (e) {
          var h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, e.m, true); h.setUint16(12, 0x21, true);
          h.setUint32(14, e.crc, true); h.setUint32(18, e.body.length, true); h.setUint32(22, e.raw.length, true); h.setUint16(26, e.nm.length, true); parts.push(h.buffer, e.nm, e.body);
          var c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, e.m, true); c.setUint16(14, 0x21, true);
          c.setUint32(16, e.crc, true); c.setUint32(20, e.body.length, true); c.setUint32(24, e.raw.length, true); c.setUint16(28, e.nm.length, true); c.setUint32(42, off, true); cen.push(c.buffer, e.nm);
          off += 30 + e.nm.length + e.body.length; csz += 46 + e.nm.length; });
        var end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, E.length, true); end.setUint16(10, E.length, true); end.setUint32(12, csz, true); end.setUint32(16, off, true);
        return new Blob(parts.concat(cen, [end.buffer]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }); });
  }
  function xlEsc(t) { return String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function xlCol(c) { var s = ""; c++; while (c) { var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = (c - 1 - m) / 26; } return s; }
  function xlRef(r, c) { return xlCol(c) + (r + 1); }
  function xlSheetRef(name) { return "'" + name.replace(/'/g, "''") + "'"; }
  /* 시트: cols = 열 폭(px). put(행, 열, 값, 서식) · band(행, 서식) = 그 행 전체 칸에 서식 · pic(행, x px, 그림, 폭, 높이) → 차지한 행 수 · link(행, 열, 시트!칸) */
  function XSheet(book, name, cols) { this.book = book; this.name = name; this.cols = cols; this.cells = {}; this.ht = {}; this.pics = []; this.links = []; this.filter = null; this.end = 0; }
  XSheet.prototype.put = function (r, c, v, s) { var R = this.cells[r] || (this.cells[r] = {}); R[c] = { v: v, s: s || 0 }; if (r >= this.end) this.end = r + 1; return this; };
  XSheet.prototype.band = function (r, s) { var R = this.cells[r] || (this.cells[r] = {}); for (var c = 0; c < this.cols.length; c++) { if (R[c]) R[c].s = s; else R[c] = { v: null, s: s }; } if (r >= this.end) this.end = r + 1; };
  XSheet.prototype.pic = function (r, x, p, w, h, name) { if (!p) return 0; this.pics.push({ r: r, x: x, p: p, w: Math.round(w), h: Math.round(h), name: name || "" }); var n = Math.ceil(h / XL_ROW); if (r + n > this.end) this.end = r + n; return n; };
  XSheet.prototype.link = function (r, c, loc) { this.links.push({ r: r, c: c, loc: loc }); };
  XSheet.prototype.x = function (c) { var a = 0; for (var i = 0; i < c && i < this.cols.length; i++) a += this.cols[i]; return a; };   // 열 c 의 왼쪽 px
  XSheet.prototype.colAt = function (x) { var c = 0, a = 0; while (c < this.cols.length - 1 && a < x - .5) { a += this.cols[c]; c++; } return c; };   // x 이상에서 시작하는 첫 열(그림 · 이름 칸을 열 왼쪽에 맞춤)
  XSheet.prototype.anchor = function (x) { var c = 0, a = 0; while (c < this.cols.length - 1 && a + this.cols[c] <= x) { a += this.cols[c]; c++; } return [c, x - a]; };
  XSheet.prototype.xml = function (drawRid) {
    var self = this, o = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" zoomScale="90" zoomScaleNormal="90"/></sheetViews><sheetFormatPr defaultRowHeight="15" customHeight="1"/><cols>'];
    this.cols.forEach(function (px, c) { o.push('<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + Math.max(1, (px - 5) / 7).toFixed(2) + '" customWidth="1"/>'); });
    o.push('</cols><sheetData>');
    Object.keys(this.cells).map(Number).sort(function (a, b) { return a - b; }).forEach(function (r) {
      var R = self.cells[r], ht = self.ht[r]; o.push('<row r="' + (r + 1) + '" ht="' + ((ht || XL_ROW) * .75).toFixed(2) + '" customHeight="1">');   // 모든 행 높이 고정 → 그림 위치(행 기준)가 프로그램마다 같게
      Object.keys(R).map(Number).sort(function (a, b) { return a - b; }).forEach(function (c) { var e = R[c], at = ' r="' + xlRef(r, c) + '"' + (e.s ? ' s="' + e.s + '"' : "");
        if (e.v == null || e.v === "") o.push('<c' + at + '/>');
        else if (typeof e.v === "number" && isFinite(e.v)) o.push('<c' + at + '><v>' + e.v + '</v></c>');
        else o.push('<c' + at + ' t="inlineStr"><is><t xml:space="preserve">' + xlEsc(e.v) + '</t></is></c>'); });
      o.push('</row>'); });
    o.push('</sheetData>');
    if (this.filter) o.push('<autoFilter ref="' + this.filter + '"/>');
    if (this.links.length) { o.push('<hyperlinks>'); this.links.forEach(function (l) { o.push('<hyperlink ref="' + xlRef(l.r, l.c) + '" location="' + xlEsc(l.loc) + '" display="' + xlEsc(String((self.cells[l.r] || {})[l.c] ? self.cells[l.r][l.c].v : "")) + '"/>'); }); o.push('</hyperlinks>'); }
    o.push('<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>');   // 인쇄 = 가로 A4 · 폭 1쪽
    if (drawRid) o.push('<drawing r:id="' + drawRid + '"/>');
    o.push('</worksheet>'); return o.join("");
  };
  XSheet.prototype.drawing = function () {                     // 그림 = oneCellAnchor(왼쪽 위 칸 + 크기) · 이름(descr) = ITEM 이름
    var self = this, o = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'], rels = [];
    this.pics.forEach(function (q, n) { var A = self.anchor(q.x), rid = "rId" + (n + 1), cx = q.w * XL_EMU, cy = q.h * XL_EMU;
      rels.push('<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/' + q.p.file + '"/>');
      o.push('<xdr:oneCellAnchor><xdr:from><xdr:col>' + A[0] + '</xdr:col><xdr:colOff>' + Math.round(A[1] * XL_EMU) + '</xdr:colOff><xdr:row>' + q.r + '</xdr:row><xdr:rowOff>' + XL_EMU * 2 + '</xdr:rowOff></xdr:from><xdr:ext cx="' + cx + '" cy="' + cy + '"/>' +
        '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="' + (n + 2) + '" name="' + xlEsc(q.name || "그림 " + (n + 1)) + '" descr="' + xlEsc(q.name) + '"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>' +
        '<xdr:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>'); });
    o.push('</xdr:wsDr>');
    return { xml: o.join(""), rels: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels.join("") + '</Relationships>' };
  };
  /* 통합 문서: 서식(styles) · 그림(media) · 시트 */
  function XBook() { this.sheets = []; this.media = []; this.fmts = {}; this.fmtN = 164;
    this.XF = [[0, 0, 0, 0], [1, 0, 0, 0], [2, 0, 0, 0], [3, 2, 0, 0], [4, 3, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0, 1], [6, 0, 1, 0], [5, 0, 1, 0], [6, 0, 0, 0], [2, 0, 0, 0]];   // [글꼴, 채움, 테두리, 숫자 형식, 줄바꿈]
    this.S = { title: 1, sub: 2, sec: 3, th: 4, td: 5, tdw: 6, name: 7, link: 8, nm: 9, note: 10 }; }
  XBook.prototype.sheet = function (name, cols) { var s = new XSheet(this, name, cols); this.sheets.push(s); return s; };
  XBook.prototype.num = function (fmt) {                        // 숫자 칸 서식(표시 형식 fmt, 테두리)
    if (!fmt) return this.S.td; var k = "n:" + fmt; if (this.fmts[k]) return this.fmts[k];
    var id = { "0": 1, "0.00": 2, "#,##0": 3, "#,##0.00": 4, "0%": 9, "0.00%": 10 }[fmt] || (this.custom = this.custom || {}, this.custom[fmt] || (this.custom[fmt] = this.fmtN++));
    this.XF.push([0, 0, 1, id]); return (this.fmts[k] = this.XF.length - 1); };
  XBook.prototype.addPic = function (bytes, ext, w, h) { var p = { file: "image" + (this.media.length + 1) + "." + ext, bytes: bytes, ext: ext, w: w, h: h }; this.media.push(p); return p; };
  XBook.prototype.styles = function () {
    var font = function (b, sz, col, u) { return '<font>' + (b ? '<b/>' : '') + (u ? '<u/>' : '') + '<sz val="' + sz + '"/>' + (col ? '<color rgb="FF' + col + '"/>' : '<color theme="1"/>') + '<name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>'; };
    var fonts = [font(0, 10), font(1, 14), font(0, 9, "6B6A64"), font(1, 11, "A4482B"), font(1, 10), font(0, 10, "0563C1", 1), font(1, 10, "1F3D17")];
    var fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', '<fill><patternFill patternType="solid"><fgColor rgb="FFF6EFE9"/><bgColor indexed="64"/></patternFill></fill>', '<fill><patternFill patternType="solid"><fgColor rgb="FFE9F1E5"/><bgColor indexed="64"/></patternFill></fill>'];
    var bd = function (c) { return '<' + c + ' style="thin"><color rgb="FFD9D9D9"/></' + c + '>'; };
    var borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>', '<border>' + bd("left") + bd("right") + bd("top") + bd("bottom") + '<diagonal/></border>'];
    var nf = this.custom ? Object.keys(this.custom).map(function (f) { return '<numFmt numFmtId="' + this.custom[f] + '" formatCode="' + xlEsc(f) + '"/>'; }, this) : [];
    var xfs = this.XF.map(function (x) { return '<xf numFmtId="' + x[3] + '" fontId="' + x[0] + '" fillId="' + x[1] + '" borderId="' + x[2] + '" xfId="0"' + (x[3] ? ' applyNumberFormat="1"' : "") + (x[0] ? ' applyFont="1"' : "") + (x[1] ? ' applyFill="1"' : "") + (x[2] ? ' applyBorder="1"' : "") +
      ' applyAlignment="1"><alignment vertical="' + (x[4] ? "top" : "center") + '"' + (x[4] ? ' wrapText="1"' : "") + '/></xf>'; });
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + (nf.length ? '<numFmts count="' + nf.length + '">' + nf.join("") + '</numFmts>' : "") +
      '<fonts count="' + fonts.length + '">' + fonts.join("") + '</fonts><fills count="' + fills.length + '">' + fills.join("") + '</fills><borders count="' + borders.length + '">' + borders.join("") + '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + xfs.length + '">' + xfs.join("") + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  };
  /* 뒤에서 채우는 그림(xlCanvasPicSoon)이 다 끝난 뒤 파일로 묶음(2026-12-18) */
  XBook.prototype.blob = function () { var self = this; return Promise.all(this.jobs || []).then(function () { return self.blobNow(); }); };
  XBook.prototype.blobNow = function () {
    var te = new TextEncoder(), F = [], self = this, S = this.sheets, ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'];
    var put = function (n, t) { F.push({ name: n, data: te.encode(t) }); }, wbr = [], sh = [], dn = [];
    S.forEach(function (s, i) { var n = i + 1, d = s.pics.length ? s.drawing() : null;
      ct.push('<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
      put("xl/worksheets/sheet" + n + ".xml", s.xml(d ? "rId1" : null));
      if (d) { ct.push('<Override PartName="/xl/drawings/drawing' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>');
        put("xl/worksheets/_rels/sheet" + n + ".xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing' + n + '.xml"/></Relationships>');
        put("xl/drawings/drawing" + n + ".xml", d.xml); put("xl/drawings/_rels/drawing" + n + ".xml.rels", d.rels); }
      wbr.push('<Relationship Id="rId' + n + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + n + '.xml"/>');
      sh.push('<sheet name="' + xlEsc(s.name) + '" sheetId="' + n + '" r:id="rId' + n + '"/>');
      if (s.filter) dn.push('<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">' + xlEsc(xlSheetRef(s.name) + "!" + s.filter.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")) + '</definedName>'); });
    wbr.push('<Relationship Id="rId' + (S.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>');
    put("xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>' + sh.join("") + '</sheets>' + (dn.length ? '<definedNames>' + dn.join("") + '</definedNames>' : "") + '</workbook>');
    put("xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + wbr.join("") + '</Relationships>');
    put("xl/styles.xml", this.styles());
    put("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    ct.push('</Types>'); F.unshift({ name: "[Content_Types].xml", data: te.encode(ct.join("")) });
    this.media.forEach(function (p) { F.push({ name: "xl/media/" + p.file, data: p.bytes || xlBlank(p.ext), store: true }); });
    return xlZip(F);
  };

  /* ---------- 그림 모으기: 캔버스 · DOM(foreignObject) · 이미지 파일(곁파일 xlimg.js 의 data URL) ---------- */
  function xlCanvasPic(B, cv, type, q) {                       // 캔버스 → 그림(바이트 · 크기)
    return new Promise(function (res) { if (!cv || !cv.width || !cv.height) return res(null);
      try { cv.toBlob(function (b) { if (!b) return res(null); b.arrayBuffer().then(function (a) { res(B.addPic(new Uint8Array(a), type === "image/jpeg" ? "jpeg" : "png", cv.width, cv.height)); }, function () { res(null); }); }, type || "image/png", q || .9); }
      catch (e) { res(null); } });
  }
  /* 캔버스 → 그림, 인코딩을 기다리지 않음(2026-12-18): 자리(p · 크기)는 바로 잡고 바이트는 뒤에서 채움 → 다음 그림을 그리는 동안 앞 그림이 압축됨.
     밀린 인코딩이 XL_PEND 개 이상이면 그때만 기다림(캔버스 메모리). 묶기 전에 XBook.blob 이 모두 기다림 */
  var XL_PEND = 3;
  function xlBlank(ext) { try { var c = document.createElement("canvas"); c.width = c.height = 1; var d = c.toDataURL(ext === "jpeg" ? "image/jpeg" : "image/png"), b = atob(d.slice(d.indexOf(",") + 1)), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; } catch (e) { return new Uint8Array(0); } }
  function xlCanvasPicSoon(B, cv, type, q) {
    if (!cv || !cv.width || !cv.height) return Promise.resolve(null);
    var ext = type === "image/jpeg" ? "jpeg" : "png", p = B.addPic(null, ext, cv.width, cv.height); B.jobs = B.jobs || []; B.pn = (B.pn || 0) + 1;
    var job = new Promise(function (res) {
      var done = function () { B.pn--; res(); }, slow = function () { try { var d = cv.toDataURL(type || "image/png", q || .9), b = atob(d.slice(d.indexOf(",") + 1)), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); p.bytes = u; } catch (e) { } done(); };
      try { cv.toBlob(function (b) { if (!b) return slow(); b.arrayBuffer().then(function (a) { p.bytes = new Uint8Array(a); done(); }, slow); }, type || "image/png", q || .9); } catch (e) { slow(); } });
    B.jobs.push(job); return B.pn >= XL_PEND ? job.then(function () { return p; }) : Promise.resolve(p);
  }
  /* 화면 요소 → 캔버스, 빠른 길(2026-12-18). 요소마다 계산된 스타일 수백 개를 박는 대신 문서의 스타일 규칙을 한 번 싣고, 요소는 class 그대로 복제한다.
     규칙이 화면과 똑같이 걸리도록: 조상 줄기(태그 · class · id 만, 배치는 무력화) · 형제 자리(빈 껍데기, 숨김) · 뿌리 속성(테마 · class) · 그림 크기 = 창 크기(@media 가 화면과 같게).
     안의 캔버스만 예전처럼 계산된 스타일을 박은 그림으로 바꾼다. 실패하면 null → 느린 길(xlDomSlow). XL_FAST = false 면 늘 느린 길 */
  var XL_FAST = true, XL_CSS = null;
  function xlCss() {
    if (XL_CSS != null) return XL_CSS; var t = "";
    Array.prototype.forEach.call(document.styleSheets, function (sh) { var R; try { R = sh.cssRules; } catch (e) { return; }
      for (var i = 0; i < R.length; i++) { var r = R[i]; if (r.type === 5 || r.type === 7) continue; t += r.cssText + "\n"; } });   // @font-face · @keyframes 는 뺌(그림 안에서는 시스템 글꼴 — 느린 길과 같음)
    return XL_CSS = t.replace(/]]>/g, "]] >");
  }
  function xlInline(o) { var cs = getComputedStyle(o), t = ""; for (var j = 0; j < cs.length; j++) { var p = cs[j]; if (p.charAt(0) !== "-" || p.charAt(1) !== "-") t += p + ":" + cs.getPropertyValue(p) + ";"; } return t; }
  function xlDomFast(src, S) {
    var R = src.getBoundingClientRect(), W = Math.ceil(R.width), H = Math.ceil(R.height); if (!W || !H) return Promise.resolve(null);
    var css = xlCss(); if (!css) return Promise.resolve(null);
    var cl = src.cloneNode(true), sc = src.querySelectorAll("canvas"), cc = cl.querySelectorAll("canvas");
    for (var i = 0; i < sc.length; i++) { var im = document.createElement("img"); try { im.src = sc[i].toDataURL(); } catch (e) { return Promise.resolve(null); }
      im.setAttribute("style", xlInline(sc[i])); if (sc[i].className) im.className = sc[i].className; cc[i].parentNode.replaceChild(im, cc[i]); }
    cl.style.margin = "0"; cl.style.position = "static"; cl.style.left = cl.style.top = "auto"; cl.style.transform = "none"; cl.style.width = W + "px"; cl.style.height = H + "px"; cl.style.boxSizing = "border-box";
    var FLAT = "display:block!important;position:static!important;float:none!important;margin:0!important;padding:0!important;border:0!important;width:auto!important;height:auto!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;overflow:visible!important;transform:none!important;filter:none!important;background:none!important;box-shadow:none!important;opacity:1!important;visibility:visible!important;contain:none!important;columns:auto!important;";
    var node = cl, cur = src;
    while (cur.parentElement) { var par = cur.parentElement, sh = par.cloneNode(false); sh.removeAttribute("hidden"); sh.setAttribute("style", FLAT); if (sh.tagName === "DETAILS") sh.setAttribute("open", "");
      for (var k = par.firstElementChild; k; k = k.nextElementSibling) {            // 형제 = 빈 껍데기(:nth-child · + · ~ 가 화면과 같게)
        if (k === cur) sh.appendChild(node); else if (k.tagName !== "SCRIPT" && k.tagName !== "STYLE") { var e = k.cloneNode(false); e.setAttribute("style", "display:none!important"); sh.appendChild(e); } }
      node = sh; cur = par; }
    var VW = Math.max(W, window.innerWidth || W), VH = Math.max(H, window.innerHeight || H), de = document.documentElement, at = "";
    ["class", "data-theme", "lang", "dir"].forEach(function (n) { var v = de.getAttribute(n); if (v != null) at += " " + n + '="' + String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;") + '"'; });
    var xml; try { xml = new XMLSerializer().serializeToString(node); } catch (e2) { return Promise.resolve(null); }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + VW + '" height="' + VH + '"' + at + '><style><![CDATA[' + css + ']]></style><foreignObject x="0" y="0" width="' + VW + '" height="' + VH + '">' + xml + '</foreignObject></svg>';
    return new Promise(function (res) { var img = new Image();
      img.onload = function () { try { var cv = document.createElement("canvas"); cv.width = Math.round(W * S); cv.height = Math.round(H * S); var g = cv.getContext("2d"); g.fillStyle = css0("--card") || "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.scale(S, S); g.drawImage(img, 0, 0); res(cv); } catch (e3) { res(null); } };
      img.onerror = function () { res(null); }; img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
  }
  function css0(n) { return css(n); }
  function xlDomCanvas(src, S) { if (!XL_FAST || !src) return xlDomSlow(src, S); return xlDomFast(src, S).then(function (cv) { return cv || xlDomSlow(src, S); }, function () { return xlDomSlow(src, S); }); }
  RK.xlDom = function () { return { fast: xlDomFast, slow: xlDomSlow }; };   // 점검용(자동 시험: 두 길의 그림 비교) — 화면 동작과 무관
  function xlDomSlow(src, S) {                                  // 느린 길(이전 방식): 계산된 스타일을 박아 SVG foreignObject 로 그림 · 안의 캔버스는 그림으로
    var R = src.getBoundingClientRect(), W = Math.ceil(R.width), H = Math.ceil(R.height); if (!W || !H) return Promise.resolve(null);
    var cl = src.cloneNode(true), so = [src].concat(Array.prototype.slice.call(src.querySelectorAll("*"))), co = [cl].concat(Array.prototype.slice.call(cl.querySelectorAll("*")));
    for (var i = 0; i < so.length; i++) { var o = so[i], c = co[i], cs = getComputedStyle(o), t = "";
      for (var j = 0; j < cs.length; j++) { var p = cs[j]; if (p.charAt(0) !== "-" || p.charAt(1) !== "-") t += p + ":" + cs.getPropertyValue(p) + ";"; }
      if (o.tagName === "CANVAS") { var im = document.createElement("img"); try { im.src = o.toDataURL(); } catch (e) { } im.setAttribute("style", t); c.parentNode.replaceChild(im, c); }
      else c.setAttribute("style", t); }
    cl.style.margin = "0"; cl.style.position = "static"; cl.style.left = cl.style.top = "auto"; cl.style.transform = "none"; cl.style.width = W + "px"; cl.style.height = H + "px";
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"><foreignObject x="0" y="0" width="100%" height="100%">' + new XMLSerializer().serializeToString(cl) + '</foreignObject></svg>';
    return new Promise(function (res) { var img = new Image();
      img.onload = function () { var cv = document.createElement("canvas"); cv.width = Math.round(W * S); cv.height = Math.round(H * S); var g = cv.getContext("2d"); g.fillStyle = css("--card") || "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.scale(S, S); g.drawImage(img, 0, 0); res(cv); };
      img.onerror = function () { res(null); }; img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
  }
  var XLIMG = null, XLIMG_AT = "", XLIMG_TRY = [];
  function xlSide() {                                           // 곁파일(데이터 폴더 xlimg.js) — Excel 추출을 누를 때만 읽음
    if (XLIMG && XLIMG_AT) return Promise.resolve(XLIMG); if (window.RK_XLIMG) { XLIMG_AT = "(이미 읽음)"; return Promise.resolve(XLIMG = window.RK_XLIMG); }
    /* 2026-12-16: 데이터 폴더를 여러 단서로 찾음 — manifest · sig.js · summary.js · pages.js 의 <script> 경로(물음표 · # 뒤는 버림), 마지막에 data/ */
    var dirs = [];
    $$("script[src]").forEach(function (sc) { var u = (sc.getAttribute("src") || "").split(/[?#]/)[0].replace(/\\/g, "/"), m = /^(.*\/)?(manifest|sig|must|summary|tables)\.js$/.exec(u); if (m) { var d = m[1] || ""; if (dirs.indexOf(d) < 0) dirs.push(d); } });
    if (window.PG_SRC) { var d0 = (String(window.PG_SRC).split(/[?#]/)[0].replace(/\\/g, "/").match(/^(.*\/)?/) || [""])[0]; if (dirs.indexOf(d0) < 0) dirs.push(d0); }
    if (dirs.indexOf("data/") < 0) dirs.push("data/");
    XLIMG_TRY = dirs.map(function (d) { return d + "xlimg.js"; });
    return XLIMG_TRY.reduce(function (pr, url) { return pr.then(function (ok) { if (ok) return ok;
      return new Promise(function (res) { var s = document.createElement("script"); s.src = url;
        s.onload = function () { s.remove(); if (window.RK_XLIMG) { XLIMG_AT = url; res(window.RK_XLIMG); } else res(null); }; s.onerror = function () { s.remove(); res(null); }; document.head.appendChild(s); }); }); }, Promise.resolve(null))
      .then(function (o) { XLIMG = o || {}; if (!o && window.console) console.warn("[Excel] xlimg.js 를 읽지 못함 — 찾은 위치:", XLIMG_TRY); return XLIMG; });
  }
  function xlNoPic(src) {                                       // 그림을 못 넣은 까닭(엑셀 칸 · 콘솔에 남김)
    var why = !XLIMG_AT ? "xlimg.js 를 읽지 못함(찾은 위치: " + XLIMG_TRY.join(", ") + ")" : !(src in XLIMG) ? "xlimg.js 에 이 경로가 없음(빌드 때 파일을 못 찾았거나 형식 · 용량 제외 — 빌드 경고 확인)" : "그림을 열지 못함";
    if (window.console) console.warn("[Excel] 이미지를 넣지 못함:", src, "—", why);
    return "이미지를 넣지 못함: " + src + " — " + why;
  }
  function xlSrcPic(B, src, cache) {                            // 이미지 파일(html 기준 경로) → 그림. 곁파일 data URL 이 먼저 · 없으면 <img> 를 캔버스로(http 에서만 됨) · 안 되면 null
    if (cache[src] !== undefined) return Promise.resolve(cache[src]);
    var d = XLIMG && XLIMG[src];
    return new Promise(function (res) { var im = new Image();
      im.onload = function () { var w = im.naturalWidth, h = im.naturalHeight, m = d && /^data:image\/(png|jpeg);base64,(.*)$/.exec(d);
        if (m) { var bin = atob(m[2]), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return res(B.addPic(u, m[1], w, h)); }
        var cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d").drawImage(im, 0, 0); xlCanvasPic(B, cv, "image/png").then(res); };
      im.onerror = function () { res(null); }; im.src = d || src; }).then(function (p) { cache[src] = p; return p; });
  }
  function xlFrames(n) { return new Promise(function (res) { var k = 0; (function f() { if (++k > (n || 2)) return res(); requestAnimationFrame(f); })(); }); }
  function xlWait(test, ms) { var t0 = Date.now(); return new Promise(function (res) { (function f() { if (test() || Date.now() - t0 > (ms || 8000)) return res(); setTimeout(f, XL_POLL); })(); }); }
  var XL_POLL = 10;                                            // 기다림 확인 간격(ms) — 2026-12-18: 60 → 10(그림마다 평균 30ms 를 그냥 기다렸음)
  function xlGo(page) { var b = $('.rk-navbtn[data-page="' + page + '"]'); if (b && !b.closest('[aria-current="page"]')) b.click(); return xlFrames(3); }
  function xlFit(p, w, maxH) { if (!p) return [0, 0]; var k = Math.min(1, w / p.w, maxH ? maxH / p.h : 1); return [p.w * k, p.h * k]; }

  /* ---------- 시트 채우기 ---------- */
  function xlHead(B, s, title, sub) { s.put(0, 0, title, B.S.title); s.ht[0] = 26; s.put(1, 0, sub, B.S.sub); return 3; }
  function xlSec(B, s, r, t) { s.band(r, B.S.sec); s.put(r, 0, t, B.S.sec); return r + 1; }
  /* 열 너비 자동 맞춤(2026-12-21): 표를 넣을 때 머리글 · 값의 글자 길이로 열 너비를 넓힘(줄이지는 않음). 글자 폭 어림 = 한글 등 15 · 영문 대문자 · 숫자 8.6 · 그 밖 7.2 px,
     여백 16(머리글은 필터 단추 자리 22 더). 상한 XL_AUTO_MAX(긴 글 칸) — 머리글에 ITEM 이 든 칸은 XL_AUTO_ITEM 까지(이름이 잘리지 않게). XL_AUTO = false 면 이전(고정 너비) */
  var XL_AUTO = true, XL_AUTO_MAX = 440, XL_AUTO_ITEM = 900;
  function xlTextW(v) { if (v == null || v === "") return 0; var t = typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v), w = 0;
    for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); w += c > 0x2e7f ? 15 : (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95 ? 8.6 : 7.2; } return w; }
  function xlAuto(s, c0, heads, rows) {
    heads.forEach(function (h, j) { var w = xlTextW(h) + 38, cap = /ITEM/.test(h) ? XL_AUTO_ITEM : XL_AUTO_MAX;
      for (var n = 0; n < rows.length; n++) { var x = xlTextW(rows[n][j]) + 16; if (x > w) w = x; }
      while (s.cols.length <= c0 + j) s.cols.push(91);
      s.cols[c0 + j] = Math.max(s.cols[c0 + j], Math.min(cap, Math.ceil(w))); });
  }
  function xlTable(B, s, r, c0, heads, rows, styles, fixed) {   // 표 → 다음 행. styles[j] = 열 j 서식(없으면 td) · fixed = 열 너비를 건드리지 않음
    if (XL_AUTO && !fixed) xlAuto(s, c0, heads, rows);
    heads.forEach(function (h, j) { s.put(r, c0 + j, h, B.S.th); });
    rows.forEach(function (row, n) { row.forEach(function (v, j) { s.put(r + 1 + n, c0 + j, v, styles && styles[j] || B.S.td); }); });
    return r + 1 + rows.length;
  }
  function xlMeta() { var D = window.SG_SUMMARY || {}, id = (($('meta[name="rk-report-id"]') || {}).content || ""), g = M && M.groups ? GA + " vs " + GB : "";
    return { id: id, line: [document.title !== id ? document.title : "", g].filter(Boolean).join(" · ") }; }
  var XL_SUM_MORE = true;                                      // 요약 시트에 묶음별 반응 · 가장 민감한 ITEM 표를 넣을지(2026-12-21)
  function xlSummary(B, prog) {
    var s = B.sheet("요약", [91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91]), D = window.SG_SUMMARY && window.SG_SUMMARY.schema === "summary-1" ? window.SG_SUMMARY : {}, cache = {}, mt = xlMeta(), now = new Date();
    var r = xlHead(B, s, "SenPIA 리포트 · " + mt.line, "리포트 " + mt.id + " · 추출 " + now.toLocaleString("ko-KR") + " · 포함 시트: " + XL_PICK.map(function (g) { return g.lab; }).join(" · "));
    prog("요약");
    return xlGo("sec-summary").then(function () { return xlWait(function () { return SWT && SWT.ready; }, 6000); }).then(function () {
      r = xlSec(B, s, r, "■ 원판 대표 이미지 · Sweet Tile");
      var side = D.side_img && D.side_img.src, cv = $("#sg-sum .sg-swmap");
      return Promise.all([side ? xlSrcPic(B, side, cache) : null, xlCanvasPic(B, cv)]).then(function (P) {
        var h0 = 0, f;
        if (P[0]) { f = xlFit(P[0], 330, 330); h0 = Math.max(h0, s.pic(r, 4, P[0], f[0], f[1], D.side_img.title || "원판 대표 이미지")); } else if (side) s.put(r, 0, xlNoPic(side), B.S.note);
        if (P[1]) { f = xlFit(P[1], 330, 330); h0 = Math.max(h0, s.pic(r, P[0] || side ? s.x(4) : 4, P[1], f[0], f[1], "Sweet Tile Map")); }   // 대표 이미지가 없으면 왼쪽부터
        var rows = [], ref = SWT && SWT.T[SWQ.ref], vals = ref ? swVals(ref) : null;
        if (SWT && SWT.ready && SWT.best && vals) { var fb = swBlk(SWT, SWT.best.x, SWT.best.y), bv = swVals(fb), dE = Math.min(6, swDec(SWQ.E, SWQ.dE) + 1), dF = Math.min(6, swDec(SWQ.F, SWQ.dF) + 1);
          rows = [["SWEET EEE", +bv.E.toFixed(dE)], ["SWEET FFF", +bv.F.toFixed(dF)], ["기준 타일", SWQ.auto ? "가운데 타일(기본)" : "직접 고른 타일"], ["입력 EEE / EEE_diff", SWQ.E + " / " + SWQ.dE], ["입력 FFF / FFF_diff", SWQ.F + " / " + SWQ.dF],
            ["기준에서 이동(타일)", (swMove(bv.nx, "→", "←") + " " + swMove(bv.ny, "↑", "↓")).trim() || "0"], ["SWEET 위치(slot)", swF(SWT.x0 + SWT.best.x - .5, 1) + ", " + swF(SWT.y0 + SWT.best.y - .5, 1)]]; }
        else rows = [["상태", !SWT ? "Sweet Tile 을 계산하지 못함" : !SWT.ready ? "계산 중이었음" : !ref ? "기준 타일 없음" : "EEE · FFF · diff 값을 넣지 않음"]];
        rows.push(["종합 ITEM", Object.keys(J.rec).filter(function (k) { return J.rec[k]; }).length + "개"]);
        var r1 = xlTable(B, s, r, 8, ["Sweet Tile", "값"], rows); s.cols[8] = 150; s.cols[9] = 150;
        r = Math.max(r + h0, r1) + 2;
        var maps = SUM_DATA && Array.isArray(D.maps) ? D.maps.slice(0, 2) : [];
        if (!maps.length) return;
        r = xlSec(B, s, r, "■ " + maps.map(function (m) { return m.title || "Map"; }).join(" · "));
        return Promise.all(maps.map(function (m) { return xlSrcPic(B, m.src, cache); })).then(function (Q) { var h = 0;
          Q.forEach(function (p, n) { var x = n * 6 * 91; if (p) { var f2 = xlFit(p, 6 * 91 - 12, 420); h = Math.max(h, s.pic(r, x, p, f2[0], f2[1], maps[n].title || "Map")); } else s.put(r, n * 6, xlNoPic(maps[n].src), B.S.note); });
          r += Math.max(1, h); maps.forEach(function (m, n) { if (m.caption) s.put(r, n * 6, m.caption, B.S.note); }); r += 2; });
      });
    }).then(function () {
      /* 묶음별 반응 · 조건에 가장 민감한 ITEM(2026-12-21): 화면 요약 시트의 두 칸을 표로 — 화면에 그려진 줄을 그대로 읽음(가려진 줄 포함). XL_SUM_MORE = false 면 넣지 않음(이전) */
      if (!XL_SUM_MORE) return;
      var fam = $("#sg-sum .sg-sfam"), sens = $("#sg-ssens"), r1 = r, r2 = r;
      var fr = fam ? $$(".sg-sfaml .r", fam).filter(function (x) { return !x.classList.contains("hd"); }) : [], sr = sens && !sens.hidden ? $$(".sg-ssl .r", sens) : [];
      if (!fr.length && !sr.length) return;
      if (fr.length) {
        var hd = $$(".sg-sfaml .r.hd .cs i", fam).map(function (x) { return x.textContent.trim(); });
        var rows = fr.map(function (tr, n) { var k = FAMTOP[n] ? FAMTOP[n].k : -1, x = parseFloat((($(".tp .x", tr) || {}).textContent || "").replace("×", ""));
          return [($(".f", tr) || {}).textContent || ""].concat($$(".cs > *", tr).map(function (c) { var v = c.textContent.trim(); return /^\d+$/.test(v) ? +v : ""; }))
            .concat([k >= 0 ? KEYS[k] : ($(".tp .tx b", tr) || {}).textContent || "", ($(".tp .tx em", tr) || {}).textContent || "", x === x ? x : ""]); });
        s.put(r, 0, "■ 묶음별 반응 — 칸 숫자 = 유의차 ITEM 수", B.S.sec); for (var c1 = 1; c1 < 4 + hd.length; c1++) s.put(r, c1, null, B.S.sec);
        r1 = xlTable(B, s, r + 1, 0, ["묶음"].concat(hd).concat(["가장 큰 ITEM", "반응", "배수(최소)"]), rows, [B.S.td].concat(hd.map(function () { return B.S.td; })).concat([B.S.td, B.S.td, B.num("0.0")]));
        s.cols[0] = Math.max(s.cols[0], 130); s.cols[1 + hd.length] = Math.max(s.cols[1 + hd.length], 180); s.cols[2 + hd.length] = Math.max(s.cols[2 + hd.length], 220);
      }
      if (sr.length) {
        var rows2 = sr.map(function (li) { var m = /^(.*?) 한 .* = 기준의 (\d+)%/.exec((($(".v", li) || {}).textContent || "").trim()); return [($(".sg-sname", li) || {}).textContent || "", m ? m[1] : "", m ? +m[2] : ""]; });
        s.put(r, 8, "■ " + (($(".sg-sh b", sens) || $("h3, b", sens) || {}).textContent || "조건에 가장 민감한 ITEM"), B.S.sec); s.put(r, 9, null, B.S.sec); s.put(r, 10, null, B.S.sec);
        r2 = xlTable(B, s, r + 1, 8, ["ITEM", "조건", "한 칸 벗어날 때(기준의 %)"], rows2, [B.S.td, B.S.td, B.S.td]);
        s.cols[8] = Math.max(s.cols[8], 190); s.cols[10] = Math.max(s.cols[10], 170);
      }
      r = Math.max(r1, r2) + 2;
    }).then(function () {
      var tb = $("#sg-sum .sg-sitem table"); if (!tb) return;
      r = xlSec(B, s, r, "■ 대표 유의차 ITEM");
      var heads = $$("th", tb).map(function (t) { return t.textContent.trim(); }), rows = $$("tbody tr", tb).map(function (tr) { return $$("td", tr).map(function (td, j) { var t = td.textContent.trim(); return j === 0 && /^\d+$/.test(t) ? +t : t; }); });
      var r1 = xlTable(B, s, r, 0, heads.length ? heads : ["#", "ITEM", "판정", "주요 근거"], rows); s.cols[1] = Math.max(s.cols[1], 120); s.cols[3] = Math.max(s.cols[3], 180);
      var cards = $$("#sg-sum .sg-scharts .sg-secdf"), x0 = s.x(6), r2 = r;
      return cards.reduce(function (pr, c, n) { return pr.then(function () { return xlDomCanvas(c, 1.5).then(function (cv) { return xlCanvasPic(B, cv); }).then(function (p) {
        var nm = ($(".sg-sh b", c) || {}).textContent || ""; var col = s.colAt(x0 + (n % 3) * 262); if (n && n % 3 === 0) r2 += 14;
        s.put(r2, col, nm + " · Dist.", B.S.name); if (p) { var f = xlFit(p, 240, 240); s.pic(r2 + 1, s.x(col), p, f[0], f[1], nm + " Dist."); } }); }); }, Promise.resolve())
        .then(function () { r = Math.max(r1, r2 + 14) + 1; });
    });
  }
  function xlBlocks(bl, path, out) {                            // pages.js 블록 → Map 시트 조각(그림 · 표). tabs 는 안으로
    (bl || []).forEach(function (b) { var t = path.concat(b.title ? [b.title] : []);
      if (b.kind === "tabs") (b.tabs || []).forEach(function (tb) { xlBlocks(tb.blocks, t.concat(tb.title ? [tb.title] : []), out); });
      else if (b.kind === "figure" || b.kind === "gallery") out.push({ kind: "img", path: t, cols: b.kind === "gallery" ? Math.max(1, Math.min(6, b.columns || 4)) : 1, figs: b.kind === "gallery" ? b.figures || [] : [b] });
      else if (b.kind === "table") out.push({ kind: "table", path: t, b: b }); });
  }
  function xlMapSheet(B, prog) {
    var s = B.sheet("Map", [91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91, 91]), P = window.PG_PAGES && window.PG_PAGES.pages || [], cache = {}, parts = [];
    P.forEach(function (pg) { if (!pg.blocks) return; var o = []; xlBlocks(pg.blocks, [pg.title || pg.id], o); if (o.some(function (x) { return x.kind === "img"; })) parts = parts.concat(o); });   // 그림이 있는 페이지만 = Map 페이지
    var r = xlHead(B, s, "Map", "리포트의 Map 페이지(그림이 있는 페이지) — 블록 순서 그대로 · 그림마다 위 칸에 이름(텍스트)");
    if (!parts.length) { s.put(r, 0, "Map 페이지가 없습니다(pages.js 에 그림 블록 없음)", B.S.note); return Promise.resolve(); }
    var W = 14 * 91, nImg = 0, done = 0; parts.forEach(function (x) { if (x.kind === "img") nImg += x.figs.length; });
    return parts.reduce(function (pr, x) { return pr.then(function () {
      r = xlSec(B, s, r, "■ " + x.path.join(" › "));
      if (x.kind === "table") { var b = x.b, cols = b.columns || [], rows = Array.isArray(b.rows) ? b.rows : [];
        if (!rows.length) { s.put(r, 0, "표 데이터가 이 블록 안에 없어 넣지 않음", B.S.note); r += 2; return; }
        r = xlTable(B, s, r, 0, cols.map(function (c) { return c.label || c.key; }), rows.map(function (row) { return cols.map(function (c, j) { var v = Array.isArray(row) ? row[j] : row[c.key]; return v == null ? "" : v; }); }),
          cols.map(function (c) { return c.type === "num" ? B.num(c.format) : B.S.td; }), true) + 1; return; }   // 그림을 열 폭에 맞춰 놓는 시트라 열 너비는 그대로
      var cw = Math.floor(W / x.cols), rowH = 0;
      return x.figs.reduce(function (p2, f, n) { return p2.then(function () { return xlSrcPic(B, f.src, cache); }).then(function (p) { done++; prog("Map " + done + "/" + nImg);
        var c = n % x.cols; if (c === 0 && n) { r += rowH + 2; rowH = 0; }
        var col = s.anchor(c * cw)[0], nm = f.title || f.id || ""; s.put(r, col, nm, B.S.name);
        if (p) { var ff = xlFit(p, cw - 12, x.cols === 1 ? 520 : 0); rowH = Math.max(rowH, s.pic(r + 1, c * cw, p, ff[0], ff[1], nm)); }
        else { s.put(r + 1, col, xlNoPic(f.src), B.S.note); rowH = Math.max(rowH, 1); }
        if (f.caption) s.put(r + 1 + rowH, col, f.caption, B.S.note); }); }, Promise.resolve()).then(function () { r += rowH + 3; });
    }); }, Promise.resolve());
  }
  var XL_S_REC = 1.25;                                        // 제안 시트 그림 배율(2026-12-18: 1.5 → 1.25 — 시트에 놓이는 폭의 약 1.8배, 파일 크기 · 인코딩 약 30% 줄임)
  function xlRecSheet(B, ks, prog) {                            // SenPIA 제안: 왼쪽 목록 표 · 오른쪽 ITEM 별 분석 그림(시트 오른쪽 패널) + 근거 글
    var FL = XL_FLAT, C0 = FL ? 8 : 9;                           // C0 = 오른쪽 그림이 시작하는 칸(목록 표 바로 옆 빈 칸 다음)
    var s = B.sheet("SenPIA 제안", (FL ? [] : [130]).concat([34, 150, 28, 80, 64, 280, 70, 16, 91, 91, 91, 91, 91, 91, 91])), X0 = s.x(C0), W = 7 * 91 - 8;
    var r = xlHead(B, s, "SenPIA 제안 · " + ks.length + "개", "왼쪽 = 목록 표(필터) · 오른쪽 = ITEM 별 분석 그림 — 표의 ITEM 을 누르면 그 그림으로 이동 · 그림마다 위 칸에 ITEM 이름(텍스트)");
    var fam = {}; ks.forEach(function (i) { (fam[FAMI[i]] = fam[FAMI[i]] || []).push(i); });
    var bySize = function (a, b) { return J.best[b] - J.best[a] || J.est[b] - J.est[a] || (KEYS[a] < KEYS[b] ? -1 : 1); }, ord = [];
    if (FL) ord = ks.slice().sort(bySize);                      // 묶음 구분 없이 유의차 큰 순
    else Object.keys(fam).map(Number).sort(function (a, b) { return FAMN[a] < FAMN[b] ? -1 : FAMN[a] > FAMN[b] ? 1 : 0; }).forEach(function (f) { fam[f].sort(bySize).forEach(function (i) { ord.push(i); }); });
    var t0 = r, rows = ord.map(function (i, n) { return (FL ? [] : [FAMTOT[FAMI[i]] > 1 ? FAMN[FAMI[i]] : "(단독)"]).concat([n + 1, KEYS[i], MUST && MUST[i] ? "T" : "", VI[J.vd[i]].lab, J.vd[i] ? +(+J.best[i]).toFixed(2) : "", whyText(i, J) || "", stOf(i).toUpperCase()]); });
    var tEnd = xlTable(B, s, r, 0, (FL ? [] : ["묶음"]).concat(["#", "ITEM", "T", "판정", "배수(최소)", "근거", "검토"]), rows, (FL ? [] : [B.S.td]).concat([B.S.td, B.S.link, B.S.td, B.S.td, B.num("0.00"), B.S.td, B.S.td]));
    s.filter = "A" + (t0 + 1) + ":" + (FL ? "G" : "H") + tEnd;
    X0 = s.x(C0);                                                // 표가 열 너비를 넓혔을 수 있으니 그림 시작 위치를 다시
    var rr = r, prev = st.sel;
    return xlGo("sec-sig").then(function () { return ord.reduce(function (pr, i, n) { return pr.then(function () {
      prog("SenPIA 제안 " + (n + 1) + "/" + ord.length); select(i, false);
      return xlWait(function () { var b = $("#sg-a1"); return !b || b.hidden || (A1 && A1.i === i) || b.classList.contains("err"); }, 8000).then(function () { return xlFrames(1); })
        .then(function () { return xlDomCanvas($("#sg-card"), XL_S_REC); }).then(function (cv) { return xlCanvasPicSoon(B, cv, "image/jpeg", .9); }).then(function (p) {
          for (var c = C0; c < s.cols.length; c++) s.put(rr, c, null, B.S.sec);   // 머리 띠 = 오른쪽 칸만(왼쪽 표는 그대로)
          s.put(rr, C0, "▶ #" + (n + 1) + " " + KEYS[i] + " · " + VI[J.vd[i]].lab, B.S.sec); s.link(t0 + 1 + n, C0 - 7, xlSheetRef(s.name) + "!" + xlRef(rr, C0));
          var h = 0; if (p) { var f = xlFit(p, W, 0); h = s.pic(rr + 1, X0, p, f[0], f[1], KEYS[i] + " 분석"); } else s.put(rr + 1, C0, "그림을 만들지 못함", B.S.note);
          var said = says(i, J).map(function (q) { return q.tip || q.text; }).join(" / "); s.put(rr + 1 + h, C0, said, B.S.note);
          rr += h + 3; }); }); }, Promise.resolve()); }).then(function () { if (prev !== st.sel) select(prev, false); });
  }
  /* 목록을 묶음 구분 없이(2026-12-21): Excel 의 목록 표를 ITEM 이름 한 줄씩으로 — 제안 시트는 [묶음] 칸을 빼고, 그룹 시트는 묶음 목록 대신 ITEM 목록.
     순서 = 유의차 큰 순(같으면 이름순), 카드도 같은 순서. 화면의 목록은 그대로. XL_FLAT = false 면 이전(묶음별) 그대로 */
  var XL_FLAT = true;
  function xlFlatSheet(B, name, ks, prog, cut) {                     // T 분석 · Check + · Pass +: ITEM 목록 표 · ITEM 서머리 카드(3열, 목록 순서)
    var s = B.sheet(name + (cut ? " (겹침 제외)" : ""), [44, 250, 28, 80, 70, 300, 70, 91, 91, 91, 91, 91, 91, 91]), X = RK.dash.xl;
    var ord = ks.slice().sort(function (a, b) { return J.best[b] - J.best[a] || J.est[b] - J.est[a] || (KEYS[a] < KEYS[b] ? -1 : 1); });
    var r = xlHead(B, s, name + " · " + ks.length + "개" + (cut ? " (앞 시트에 이미 있는 " + cut + "개 제외)" : ""), "위 = ITEM 목록(유의차 큰 순 · 필터) · 아래 = ITEM 서머리 카드(목록 순서) — 카드마다 위 칸에 ITEM 이름(텍스트) · 목록의 ITEM 을 누르면 그 카드로 이동");
    prog(name + " · 값 받는 중");
    return X.load(ks).then(function () {
      r = xlSec(B, s, r, "■ ITEM 목록");
      var t0 = r, rows = ord.map(function (i, n) { return [n + 1, KEYS[i], MUST && MUST[i] ? "T" : "", VI[J.vd[i]] ? VI[J.vd[i]].lab : "", J.vd[i] ? +(+J.best[i]).toFixed(2) : "", whyText(i, J) || "", stOf(i).toUpperCase()]; });
      r = xlTable(B, s, r, 0, ["#", "ITEM", "T", "판정", "배수(최소)", "근거", "검토"], rows, [B.S.td, B.S.link, B.S.td, B.S.td, B.num("0.00"), B.S.td, B.S.td]);
      s.filter = "A" + (t0 + 1) + ":G" + r;
      r += 1; r = xlSec(B, s, r, "■ ITEM 서머리 카드 (" + ord.length + "개)");
      var CW = 460, rowH = 0, W = 448, endX = 0;
      return ord.reduce(function (pr, k, n) { return pr.then(function () {
        prog(name + " 카드 " + (n + 1) + "/" + ord.length);
        var c = n % 3; if (c === 0 && n) { r += rowH + 2; rowH = 0; }
        var col = c ? s.colAt(endX + 16) : 0, x = s.x(col), st0 = stOf(k); endX = x + W;   // 앞 카드 끝 다음 열(열 너비가 제각각이어도 겹치지 않게)
        s.put(r, col, KEYS[k] + " · " + st0.toUpperCase() + (J.vd[k] ? " · " + VI[J.vd[k]].lab : ""), B.S.name); s.link(t0 + 1 + n, 1, xlSheetRef(s.name) + "!" + xlRef(r, col));
        var cv = X.card(k, CW, 1.5);
        return xlCanvasPicSoon(B, cv, "image/jpeg", .88).then(function (p) { if (p) { var f = xlFit(p, W, 0); rowH = Math.max(rowH, s.pic(r + 1, x, p, f[0], f[1], KEYS[k])); } else { s.put(r + 1, col, "카드를 만들지 못함", B.S.note); rowH = Math.max(rowH, 1); } });
      }); }, Promise.resolve());
    });
  }
  function xlGroupSheet(B, name, ks, prog, cut) {
    if (XL_FLAT) return xlFlatSheet(B, name, ks, prog, cut);                    // T 분석 · Check + · Pass +: 묶음 목록(텍스트 + DIFF 막대) · ITEM 서머리 카드(3열, 묶음 순서)
    var s = B.sheet(name + (cut ? " (겹침 제외)" : ""), [260, 54, 54, 60, 54, 80, 140, 170, 91, 91, 91, 91, 91, 91]), X = RK.dash.xl, T = X.tree(ks, name), ord = T.order;
    var r = xlHead(B, s, name + " · " + ks.length + "개" + (cut ? " (앞 시트에 이미 있는 " + cut + "개 제외)" : ""), "위 = 묶음 목록(분석 시트 A 패널 [묶음] · 텍스트 + DIFF 막대) · 아래 = ITEM 서머리 카드(묶음 순서) — 카드마다 위 칸에 ITEM 이름(텍스트) · 대표 ITEM 을 누르면 그 카드로 이동");
    prog(name + " · 값 받는 중");
    return X.load(ks).then(function () {
      r = xlSec(B, s, r, "■ 묶음 목록");
      var t0 = r, rows = T.rows.map(function (q) { return [new Array(Math.max(0, q.depth - 1) * 2 + 1).join(" ") + q.name, q.n, q.rec, q.chk, q.pass, VI[q.vmax] ? VI[q.vmax].lab : "", q.rep >= 0 ? KEYS[q.rep] : "", ""]; });
      r = xlTable(B, s, r, 0, ["묶음", "ITEM", "제안", "CHECK", "PASS", "최강 판정", "대표 ITEM", "DIFF (상위 10% 평균)"], rows, [B.S.td, B.S.td, B.S.td, B.S.td, B.S.td, B.S.td, B.S.link, B.S.td]);
      s.filter = "A" + (t0 + 1) + ":H" + r;
      return T.rows.reduce(function (pr, q, n) { return pr.then(function () { s.ht[t0 + 1 + n] = 30; return xlCanvasPic(B, X.diff(q, 160, 26)); }).then(function (p) { if (p) s.pic(t0 + 1 + n, s.x(7) + 4, p, 160, 26, q.name + " DIFF"); }); }, Promise.resolve())
        .then(function () { return { t0: t0 }; });
    }).then(function (L) {
      r += 1; r = xlSec(B, s, r, "■ ITEM 서머리 카드 (" + ord.length + "개)");
      var where = {}, CW = 460, rowH = 0, W = 448;
      return ord.reduce(function (pr, k, n) { return pr.then(function () {
        prog(name + " 카드 " + (n + 1) + "/" + ord.length);
        var c = n % 3; if (c === 0 && n) { r += rowH + 2; rowH = 0; }
        var col = s.colAt(c * (W + 16)), x = s.x(col), st0 = stOf(k);
        s.put(r, col, KEYS[k] + " · " + st0.toUpperCase() + (J.vd[k] ? " · " + VI[J.vd[k]].lab : ""), B.S.name); where[k] = xlRef(r, col);
        var cv = X.card(k, CW, 1.5);
        return xlCanvasPicSoon(B, cv, "image/jpeg", .88).then(function (p) { if (p) { var f = xlFit(p, W, 0); rowH = Math.max(rowH, s.pic(r + 1, x, p, f[0], f[1], KEYS[k])); } else { s.put(r + 1, col, "카드를 만들지 못함", B.S.note); rowH = Math.max(rowH, 1); } });
      }); }, Promise.resolve()).then(function () { r += rowH + 2;
        T.rows.forEach(function (q, n) { if (q.rep >= 0 && where[q.rep]) s.link(L.t0 + 1 + n, 6, xlSheetRef(s.name) + "!" + where[q.rep]); }); });
    });
  }
  var XL_PICK = [];
  function xlItems(id) { var a = []; for (var i = 0; i < NM; i++) {
      if (id === "rec" ? J.rec[i] : id === "must" ? !J.rec[i] && MUST && MUST[i] && !noVerdict(i) : stOf(i) === id) a.push(i); }
    return a; }
  /* 겹침 빼기(2026-12-17): 같은 ITEM 은 고른 그룹 중 앞 그룹(XL_G 순서) 시트에만 넣음 — 제안 ITEM 이 기본 CHECK 라 제안 + Check + 를 함께 고르면 제안 전체가 두 번 들어가던 것.
     그룹 하나만 고르면 그 그룹 전체가 그대로. XL_DEDUP = false 면 이전(시트마다 넣음) */
  var XL_DEDUP = true;
  function xlPlan(ids) { var seen = new Uint8Array(NM), out = [];
    XL_G.forEach(function (g) { if (ids.indexOf(g.id) < 0) return; var all = xlItems(g.id), ks = XL_DEDUP ? all.filter(function (i) { return !seen[i]; }) : all;
      all.forEach(function (i) { seen[i] = 1; }); out.push({ id: g.id, ks: ks, cut: all.length - ks.length }); });
    return out; }
  function xlRun(ids, prog) {                                   // → Promise<{ blob, name }>
    XL_CSS = null;                                              // 스타일 규칙 글은 추출 한 번에 한 번만 모음
    XL_PICK = [{ lab: "요약" }, { lab: "Map" }].concat(XL_G.filter(function (g) { return ids.indexOf(g.id) >= 0; }));
    var B = new XBook(), page = RK.state && RK.state.page, dark = RK.state && RK.state.theme === "dark", tb = $('[data-global="theme"]');
    if (dark && tb) tb.click();                                   // 엑셀은 흰 바탕 — 추출하는 동안만 라이트 테마
    var steps = [function () { return xlSummary(B, prog); }, function () { return xlMapSheet(B, prog); }];
    xlPlan(ids).forEach(function (g) { var ks = g.ks; if (!ks.length) return;
      steps.push(g.id === "rec" ? function () { return xlRecSheet(B, ks, prog); } : function () { return xlGroupSheet(B, { must: "T 분석", check: "Check +", pass: "Pass +" }[g.id], ks, prog, g.cut); }); });
    var fin = function () { if (dark && tb && RK.state.theme !== "dark") tb.click(); if (page) xlGo(page); };
    return xlSide().then(function () { return steps.reduce(function (pr, f) { return pr.then(f); }, Promise.resolve()); })
      .then(function () { prog("파일로 묶는 중"); return B.blob(); })
      .then(function (blob) { fin(); return { blob: blob, name: xlName(), n: B.media.length }; },
        function (e) { fin(); throw e; });
  }

  function noVerdict(k) { return inScope(k) && !level(L0).vd[k]; }   // 판정 불가(데이터 부족 · 상수) — 2026-12-14: USER 분석 시트에서 카드째 뺌
  function scopeOk(k) {                                         // 분석 시트 뷰 필터(대시보드 ViewRegistry 가 PASS 제외와 함께 부름)
    if (noVerdict(k)) return false;
    if (level(L0).rec[k] && stOf(k) !== "pending") return false;   // 제안 ITEM = 1단계(SenPIA 제안 · Check +) — 2 · 3 단계는 제안 밖만. 제안을 PENDING 으로 돌리면 그 ITEM 의 단계(T · 그 외)에 보임(2026-12-16)
    if (MUST && (st.sc === "rest" && NREST ? MUST[k] : !MUST[k])) return false;
    return st.rf !== "todo" || stOf(k) === "pending";
  }
  function rescope() { RK.viewScopeVer = (RK.viewScopeVer || 0) + 1; if (RK.dash && RK.dash.rescope) RK.dash.rescope(); }   // 버전 = 대시보드 묶음 집계 캐시 키(2026-12-11)
  function goStage(id, from) {
    if (id === "rec") {
      st.vf = "rec"; st.q = ""; var q = $("#sg-f-q"); if (q) q.value = ""; changed();
      var nb = $('.rk-navbtn[data-page="sec-sig"]'); if (nb) nb.click(); return;
    }
    st.sc = id === "rest" ? "rest" : "must"; save(); rescope(); drawRails();
    var na = $('.rk-navbtn[data-page="sec-analysis"]'); if (na) na.click();
    if (from === "sig") arrive(); else { var ar = $("#sg-arrive"); if (ar) ar.hidden = true; }
  }
  function arrive() {                                           // SenPIA 제안 → 분석: 한 줄 안내(8초 · ✕)
    var a = $("#sg-arrive"); if (!a) return;
    var G = stages(), g = G[curStage("an")];
    a.textContent = ""; a.appendChild(ico("out"));
    a.appendChild(el("span", null, "SenPIA 제안에서 넘어왔습니다 · " + (g.id === "all" ? "" : g.lab.replace(" 분석", "") + " ") + (st.rf === "todo" ? "미검토 " + fmtN(g.left) + "개부터" : fmtN(g.n - g.ps) + "개를") + " 보여 드려요"));
    var x = el("button", "x", "✕"); x.type = "button"; x.title = "닫기"; x.setAttribute("aria-label", "안내 닫기"); x.addEventListener("click", function () { a.hidden = true; }); a.appendChild(x);
    a.hidden = false; clearTimeout(arrive.tm); arrive.tm = setTimeout(function () { a.hidden = true; }, 8000);
  }
  function endCard() {                                          // 추천 목록 끝: 다음 단계 안내(추천은 기본 CHECK 라 완료 조건 없음 — 늘 보임)
    var G = stages(); if (!G[0].n) return null;
    var g = G[1], c = el("div", "sg-endcard"); c.appendChild(ico(g.ico));
    var t = el("div", "t"); t.appendChild(el("b", null, "다음: 2 " + g.lab)); t.appendChild(el("span", null, MUST ? "제안 확인을 마쳤으면, 제안되지 않은 T ITEM 을 직접 봅니다" : "제안 확인을 마쳤으면, 제안되지 않은 ITEM 을 USER 분석에서 직접 봅니다")); c.appendChild(t);
    var b = el("button", "go", (MUST ? "T 미검토 " : "미검토 ") + fmtN(g.left) + "개 보기 →"); b.type = "button"; b.addEventListener("click", function () { goStage(g.id, "sig"); }); c.appendChild(b);
    return c;
  }

  /* ================= 도움말 상자 ================= */
  function tipShow(title, rows, ev) {
    tip.textContent = ""; tip.appendChild(el("div", "t", title));
    rows.forEach(function (r) { var d = el("div", "r"); d.appendChild(el("span", null, r[0])); d.appendChild(el("span", null, r[1])); tip.appendChild(d); });
    tip.style.display = "block"; var w = tip.offsetWidth, h = tip.offsetHeight, x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + w > innerWidth - 8) x = ev.clientX - w - 14; if (y + h > innerHeight - 8) y = ev.clientY - h - 14;
    tip.style.left = Math.max(8, x) + "px"; tip.style.top = Math.max(8, y) + "px";
  }
  function tipHide() { if (tip) tip.style.display = "none"; }
  /* ================= 목록 ================= */
  /* 묶음 표식(2026-12-17): 이름 앞부분(묶음) = 고정 폭 알약, 색 = 묶음 이름에서 정한 색상(같은 묶음 = 늘 같은 색). 마우스를 올리면 같은 묶음 줄이 함께 밝아짐 */
  var FOLD = false;                                             // true = 이전처럼 묶음 접기(C안)
  function famPre(i) { var n = FAMN[FAMI[i]], k = KEYS[i]; if (n && n !== k && k.indexOf(n + "_") === 0) return n;
    var t = k.split("_"); return t.length > 3 ? t.slice(0, 3).join("_") : "";                // 고침(2026-12-17): 묶음 이름이 ITEM 이름의 앞부분이 아니거나 혼자인 묶음 → 앞 토큰 3개를 표식으로(표식 없이 나오던 것)
  }
  function famHue(f) { var n = FAMN[f] || "", h = 0; for (var q = 0; q < n.length; q++) h = (h * 31 + n.charCodeAt(q)) % 360; return (h * 137) % 360; }
  function famHover(r, f, on) { $$('#sg-list .sg-row[data-f="' + f + '"]').forEach(function (x) { x.classList.toggle("sg-famhot", on); }); }
  function rowOf(i, f, flat) {                                        // f = 묶음 번호(묶음 안 행 — 이름 앞 묶음 부분을 빼고 보임, 2026-12-16 C안)
    var v = J.vd[i], r = el("div", "sg-row"); r.setAttribute("role", "option"); r.dataset.i = i; r.setAttribute("aria-selected", String(i === st.sel));
    var why = whyText(i, J), dot = el("span", "sg-dot"); dot.style.setProperty("--mc", "var(" + VI[v].v + ")"); dot.title = VI[v].lab; r.appendChild(dot);
    r.title = KEYS[i] + " — " + VI[v].lab + (why ? " · " + why : ""); r.setAttribute("aria-label", r.title);
    var fp = f != null ? FAMN[f] + "_" : "", nm = el("div", "nm", fp && KEYS[i].indexOf(fp) === 0 ? KEYS[i].slice(fp.length) : KEYS[i]), mt = mustTag(i, J), ct = ctrTag(i); if (mt) nm.appendChild(mt); if (ct) nm.appendChild(ct); r.appendChild(nm);
    var pre = flat ? famPre(i) : "";
    if (pre) { nm.textContent = ""; var fpe = el("span", "sg-fp", pre); fpe.style.setProperty("--fh", famHue(FAMI[i])); fpe.title = "묶음 " + pre + " — 마우스를 올리면 같은 묶음이 함께 표시됨"; nm.appendChild(fpe); nm.appendChild(el("span", "sg-fr", KEYS[i].slice(pre.length + 1))); if (mt) nm.appendChild(mt); if (ct) nm.appendChild(ct);
      r.dataset.f = FAMI[i]; r.classList.add("sg-hasf"); r.style.setProperty("--fh", famHue(FAMI[i])); r.addEventListener("mouseenter", function () { famHover(r, FAMI[i], true); }); r.addEventListener("mouseleave", function () { famHover(r, FAMI[i], false); }); }
    r.appendChild(cells(i, J));
    var mx = el("div", "mx"); mx.appendChild(v ? meter(J.best[i], J.est[i], v) : el("div")); var xx = el("span", "x", v ? XPRE + times(J.best[i], 1).replace(/배$/, "") : ""); if (v) xx.title = "기준 대비 " + times(J.best[i], 1) + "(확실한 최소)"; mx.appendChild(xx); r.appendChild(mx);
    var sc = el("div", "st"); sc.appendChild(rowChip(stOf(i), i)); r.appendChild(sc);
    r.addEventListener("click", function () { select(i); });
    return r;
  }
  function cells(i, L) {                                        // 지표 5칸(L S T P F) — 칸 색 = 그 지표 판정(0–4), 글자 = 지표 머리글자
    var w = el("span", "sg-cells"); w.setAttribute("aria-hidden", "true"); if (!inScope(i)) return w;   // 판정 범위 밖 = 칸 없음
    COMP.forEach(function (c) { var d = L.vd[i] ? cstate(i, c, L) : 0, k = cico(c, "c" + d, null, i); k.title = CN[c] + (isXY() && xyC(c) && c !== "X" && xyShape(c, i) ? " · " + xyShape(c, i) : "") + " · " + VI[d].lab; w.appendChild(k); });
    return w;
  }
  function drawList() {
    var host = $("#sg-list"); host.textContent = ""; SHOWN = []; foldState(0);
    var ids = [], nCtr = 0; for (var i = 0; i < NM; i++) if (match(i)) { if (isCtr(i)) { nCtr++; if (st.ctr === "hide") continue; } ids.push(i); }
    var back = st.ctr === "back", cb = function (a, b) { return back ? (isCtr(a) ? 1 : 0) - (isCtr(b) ? 1 : 0) : 0; };   // 센터형 뒤로(2026-12-16)
    var bySize = function (a, b) { return cb(a, b) || J.best[b] - J.best[a] || J.est[b] - J.est[a] || (KEYS[a] < KEYS[b] ? -1 : 1); };
    var byName = function (a, b) { return cb(a, b) || (KEYS[a] < KEYS[b] ? -1 : KEYS[a] > KEYS[b] ? 1 : 0); };
    var grouped = st.vf === "rec" && !st.q, cf = (st.cf ? " · " + CN[st.cf] : "") + (nCtr ? " · 센터형 " + nCtr + (st.ctr === "hide" ? " 뺌" : st.ctr === "back" ? " 뒤로" : "") : "");
    $("#sg-list-title").textContent = st.q ? "검색 결과" : st.vf === "rec" ? "제안 목록" : st.vf === "all" ? "전체 ITEM" : st.vf === "sig" ? "유의차 ITEM" : VI[+st.vf].lab;
    if (!ids.length) { host.appendChild(el("div", "sg-empty", "해당 ITEM 없음")); $("#sg-list-sub").textContent = cf.slice(3); return; }
    var lpf = host.closest(".sg-listpane"); if (lpf) lpf.classList.toggle("sg-flat", grouped && !FOLD);
    if (grouped && !FOLD) {                                     // 2026-12-17: 제안 = 펼친 한 줄 목록(접기 없음) · 이름 앞 묶음 표식(같은 묶음 = 같은 색 · 같은 폭)
      if (lpf) lpf.classList.add("sg-grouped");
      /* 묶음끼리 뭉쳐서(2026-12-17): 묶음 순서 = 그 묶음 제안 ITEM 들의 평균 유의차 큰 순(이름순이면 묶음 이름순), 묶음 안 = 고른 정렬. 같은 묶음이 목록 여기저기 흩어지지 않음 */
      var fs = {}; ids.forEach(function (i) { var q = fs[FAMI[i]] || (fs[FAMI[i]] = { s: 0, n: 0 }); q.s += J.best[i] || 0; q.n++; });
      var inF = st.sort === "size" ? bySize : byName, fn = function (f) { return FAMN[f] || ""; };
      ids.sort(function (a, b) { var fa = FAMI[a], fb = FAMI[b]; if (fa === fb) return inF(a, b);
        if (st.sort === "size") { var d = fs[fb].s / fs[fb].n - fs[fa].s / fs[fa].n; if (d) return d; }
        return fn(fa) < fn(fb) ? -1 : fn(fa) > fn(fb) ? 1 : fa - fb; });
      var nf = {}; ids.forEach(function (i) { nf[FAMI[i]] = 1; });
      $("#sg-list-sub").textContent = ids.length.toLocaleString("en-US") + " · 묶음 " + Object.keys(nf).length + cf;
      host.style.setProperty("--fpw", Math.max.apply(null, ids.map(function (i) { return famPre(i).length; }).concat([4])) + "ch");
      var prev = -1, pr = null; ids.forEach(function (i) { var r = rowOf(i, null, true); if (FAMI[i] === prev && r.dataset.f != null) { r.classList.add("sg-same"); if (pr) pr.classList.add("sg-cont"); } prev = FAMI[i]; pr = r; host.appendChild(r); SHOWN.push(i); });   // 이어지는 같은 묶음 = 왼쪽 색 줄로 묶음
      var ec0 = endCard(); if (ec0) host.appendChild(ec0);
    } else if (grouped) {
      var lp = host.closest(".sg-listpane"); if (lp) lp.classList.add("sg-grouped");   // 묶음 묶음 보기: 열 머리 숨김 · 행 간결(css)
      var fam = {}; ids.forEach(function (i) { var f = FAMI[i]; (fam[f] = fam[f] || []).push(i); });
      var names = Object.keys(fam).map(Number); names.forEach(function (f) { fam[f].sort(bySize); });
      var allC = function (f) { return back && fam[f].every(isCtr) ? 1 : 0; };   // 센터형 뒤로: 모두 센터형인 묶음는 뒤로
      names.sort(st.sort === "size" ? function (a, b) { return allC(a) - allC(b) || J.best[fam[b][0]] - J.best[fam[a][0]] || (FAMN[a] < FAMN[b] ? -1 : 1); } : function (a, b) { return allC(a) - allC(b) || (FAMN[a] < FAMN[b] ? -1 : FAMN[a] > FAMN[b] ? 1 : 0); });
      $("#sg-list-sub").textContent = ids.length.toLocaleString("en-US") + " · 묶음 " + names.length + cf;
      var nOpen = 0, first = true;                              // 2026-12-16 C안: 묶음 = 접히는 한 줄(가장 큰 ITEM 의 막대 · 배수 + ITEM 별 검토 점), 펼치면 ITEM 행
      names.forEach(function (f) {
        var list = fam[f], nmF = FAMN[f];
        if (FAMTOT[f] <= 1) { list.forEach(function (i) { var r = rowOf(i); r.classList.add("sg-solo"); host.appendChild(r); SHOWN.push(i); }); first = false; return; }   // 단독 = 머리 없이 행만
        var open = HAS.call(st.xp, nmF) ? !!st.xp[nmF] : st.sel >= 0 ? list.indexOf(st.sel) >= 0 : first; first = false;
        if (HAS.call(st.xp, nmF) && st.xp[nmF]) nOpen++;
        host.appendChild(famRow(f, list, open));
        var lim = st.open[nmF] ? list.length : FAM_LIM; if (open && st.open[nmF] && list.length > FAM_LIM) nOpen++;
        list.forEach(function (i, n) { SHOWN.push(i); if (open && n < lim) { var r = rowOf(i, f); r.classList.add("sg-sub"); host.appendChild(r); } });   // 접힌 묶음의 ITEM 도 ↑↓ 이동 순서에 넣음(가면 펼침)
        if (open && list.length > lim) {
          var b = el("button", "sg-more", "나머지 " + (list.length - lim) + "개 펼치기"); b.type = "button";
          b.addEventListener("click", function () { st.open[nmF] = true; drawList(); markSel(false); });
          host.appendChild(b);
        }
      });
      foldState(nOpen);
      var ec = endCard(); if (ec) host.appendChild(ec);
    } else {
      var lp0 = host.closest(".sg-listpane"); if (lp0) lp0.classList.remove("sg-grouped");
      ids.sort(st.sort === "size" ? bySize : byName);
      $("#sg-list-sub").textContent = ids.length.toLocaleString("en-US") + (ids.length > LIST_LIM ? " · 앞 " + LIST_LIM : "") + cf;
      ids.slice(0, LIST_LIM).forEach(function (i) { host.appendChild(rowOf(i)); SHOWN.push(i); });
    }
  }
  /* 제안 목록 초기화(2026-12-16): 제안 ITEM 의 검토 판정을 모두 기본(CHECK)으로 + 펼침 · 선택을 처음으로. 두 번 눌러 확인(3초), 한 ITEM 씩 Z 로 되돌릴 수 있음 */
  function rstState() {
    var b = $("#sg-rst"); if (!b) return; var J0 = level(L0), n = 0;
    for (var i = 0; i < NM; i++) if (J0.rec[i] && stOf(i) !== "check") n++;
    b.hidden = st.vf !== "rec" || !!st.q; b.disabled = !n && !Object.keys(st.xp).length && !Object.keys(st.open).length;
    b.title = "제안 목록 초기화 — " + (n ? "검토를 바꾼 제안 ITEM " + n + "개를 기본(CHECK)으로, " : "") + "펼친 묶음을 처음처럼 · 두 번 눌러 실행";
  }
  function rstClick() {
    var b = $("#sg-rst");
    if (!b.classList.contains("arm")) { b.classList.add("arm"); b.textContent = "한 번 더 누르면 초기화"; clearTimeout(rstClick.tm);
      rstClick.tm = setTimeout(function () { b.classList.remove("arm"); b.textContent = "제안 초기화"; }, 3000); return; }
    clearTimeout(rstClick.tm); b.classList.remove("arm"); b.textContent = "제안 초기화";
    var J0 = level(L0), n = 0;
    for (var i = 0; i < NM; i++) if (J0.rec[i] && stOf(i) !== "check" && RK.dash && RK.dash.judge && RK.dash.judge(i, "check")) n++;
    var dt = $(".rk-toast"); if (dt) dt.hidden = true;
    st.open = {}; st.xp = {}; st.sel = -1; st.keep = false; refreshStatus(); refresh(); save();
    var t = $("#sg-toast"); if (!t) { t = el("div", "sg-toast"); t.id = "sg-toast"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite"); $(".sg-page").appendChild(t); }
    t.textContent = ""; t.className = "sg-toast go-check"; t.appendChild(ico("star")); t.appendChild(el("b", null, "제안 목록 초기화"));
    t.appendChild(el("span", null, n ? "검토 " + n + "개를 CHECK 로 · Z 로 하나씩 되돌리기" : "검토는 그대로 · 펼침만 처음으로"));
    t.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(function () { t.hidden = true; }, 4500);
  }
  function foldState(n) {                                       // [접기 초기화]: 이 목록에 펼친 묶음이 있을 때만
    rstState(); var b = $("#sg-fold"); b.hidden = !FOLD; b.disabled = !n;   // 펼친 한 줄 목록(FOLD = false)에선 접을 것이 없어 숨김 b.title = n ? "펼친 묶음 " + n + "개를 처음처럼 접기(고른 ITEM 의 묶음만 펼침)" : "펼친 묶음이 없습니다";
  }
  function foldReset() {                                       // 펼침을 모두 처음으로. 고른 ITEM(숨었으면 그 묶음 제목)이 보이게
    var had = document.activeElement === $("#sg-fold");
    st.open = {}; st.xp = {}; drawList(); markSel(false);
    var r = $('#sg-list .sg-row[aria-selected="true"]') || (st.sel >= 0 ? $('#sg-list .sg-fam[data-f="' + FAMI[st.sel] + '"]') : null);
    if (r) r.scrollIntoView({ block: "nearest" });
    if (had) $("#sg-list").focus({ preventScroll: true });   // 버튼이 비활성이 되므로 키 초점을 목록으로
  }
  function markSel(scroll) {
    $$("#sg-list .sg-row").forEach(function (r) { var on = +r.dataset.i === st.sel; r.setAttribute("aria-selected", String(on)); if (on && scroll) r.scrollIntoView({ block: "nearest" }); });
  }

  /* ================= ITEM 판정 카드 ================= */
  function drawStatus() {
    var host = $("#sg-d-status"); host.textContent = "";
    var picks = $$("#sg-judge [data-sgpick]");
    if (st.sel < 0) { picks.forEach(function (b) { b.disabled = true; b.setAttribute("aria-pressed", "false"); }); return; }
    var s = stOf(st.sel); host.appendChild(stChip(s));
    picks.forEach(function (b) {                                  // 글자 = 상태 이름 그대로, 고른 것 = 색 채움 + ✓ · 도움말로 구분
      var on = b.dataset.sgpick === s, nk = { pending: 1, check: 2, pass: 3 }[b.dataset.sgpick];
      b.disabled = false; b.setAttribute("aria-pressed", String(on));
      b.title = on ? "현재 검토: " + STLAB[s] : STLAB[b.dataset.sgpick] + " 로 검토 (" + nk + ")";
    });
    var go = $("#sg-go");                                      // 2026-12-17: 시트 이동 버튼 → [자세히 보기](dtOpen)
    go.title = "이 ITEM 을 크게 보기 — Map · 반응 · M - Item · Dist. (시트를 옮기지 않음)"; go.classList.remove("go-check", "go-pass", "go-an"); go.classList.add("go-dt");
    var gi = $("#sg-go-ic"); if (gi) { gi.textContent = ""; gi.appendChild(ico("chart")); }
    var to = $("#sg-go-to"); if (to) { to.className = "sg-go-to dt"; $("b", to).textContent = "자세히 보기"; }
    if (st.sel >= 0) go.disabled = false;
    $("#sg-go").setAttribute("aria-label", $("#sg-go").title);
  }
  function meterTip(i, L) {                                     // 시트: 막대 도움말 = 도움말 상자(포커스로도)
    return function (wrap, c) {
      wrap.tabIndex = 0;
      var info = function (ev) {
        var bb = wrap.getBoundingClientRect(), at = ev && ev.clientX ? ev : { clientX: bb.left + 40, clientY: bb.bottom }, t = meterInfo(i, c, L);
        tipShow(t[0], t[1], at);
      };
      wrap.addEventListener("pointermove", info); wrap.addEventListener("pointerleave", tipHide); wrap.addEventListener("focus", info); wrap.addEventListener("blur", tipHide);
    };
  }
  function drawCard() {
    var i = st.sel, sl = $("#sg-d-says"), ml = $("#sg-d-meters"), vd = $("#sg-d-verdict");
    sl.textContent = ""; ml.textContent = ""; vd.textContent = ""; $("#sg-d-table").textContent = ""; $("#sg-d-mult").textContent = ""; $("#sg-d-why").textContent = "";
    if (i < 0) { $("#sg-d-key").textContent = "–"; $("#sg-go").disabled = true; drawStatus(); $("#sg-go").title = "목록에서 ITEM 을 고르세요"; a1Show(-1); return; }
    var v = J.vd[i];
    $("#sg-d-key").textContent = KEYS[i];
    vd.style.setProperty("--mc", "var(" + VI[v].v + ")"); vd.appendChild(icon(v)); vd.appendChild(document.createTextNode(VI[v].lab + (st.lv !== L0 ? " (" + LV[st.lv].label + ")" : "")));
    $("#sg-go").disabled = false; drawStatus();
    says(i, J).forEach(function (s) { var li = el("li", s.cls || null, s.text); if (s.tip) li.title = s.tip; sl.appendChild(li); });   // 짧은 문장 · 마우스 = 전체 설명
    var xc = $("#sg-xyc"), a1b = $("#sg-a1"); if (a1b) a1b.classList.toggle("xy", isXY()); if (xc) xc.hidden = true; ml.hidden = false;
    if (v && isXY()) { ml.hidden = true; xyPanel(i); }           // 반응 판정 = 지표 막대 줄 대신 반응 곡선(2026-12-17)
    if (v) {
      if (!isXY()) { ml.appendChild(meters(i, J, meterTip(i, J)));
      var sc = el("div", "mscale"); sc.setAttribute("aria-hidden", "true");
      msteps().forEach(function (t, k, a) { var x = el("span", null, "×" + t); x.style.left = (k + .5) / a.length * 100 + "%"; sc.appendChild(x); });   // 칸마다 그 단계 배수
      ml.appendChild(el("div")); ml.appendChild(sc); ml.appendChild(el("div")); }
      var mu = $("#sg-d-mult"); mu.textContent = LHD ? "기준 대비 " + fl(J.best[i], 1) + "배" : "×" + fl(J.best[i], 1); mu.style.setProperty("--mc", "var(" + VI[v].v + ")"); mu.title = "기준 대비 배수(확실한 최소) " + times(J.best[i]);
      var wy = $("#sg-d-why"); (v >= 3 ? overComps(i, J) : J.why[i] ? [J.why[i]] : []).forEach(function (c) { var k = el("span", "sg-wchip"); k.appendChild(cico(c, "sg-cb c" + cstate(i, c, J), null, i)); cnEl(k, c, i); wy.appendChild(k); });
    }
    drawTable(i, v);
    a1Show(i);
  }
  /* 반응 곡선(2026-12-17, 반응 판정의 근거 그림): 칸 둘(TERM_E · TERM_F) — 머리 = 지도 띠 칩 · 이름 · 단계 칸 막대 · 배수 · 모양,
     그림 = 조건 단계(타일 칸, 센터 = 0)마다의 gA − gB(점, ITEM 단위) + 판정에 쓴 반응 곡선(선, xy.cf × σ, 점의 평균 높이에 맞춤).
     점 = 다른 조건이 센터 줄(±XY_BAND 칸)인 타일만 씀(전부 쓰면 다른 조건의 반응이 섞임 — 원판이 둥글어 단계마다 섞이는 정도가 다름), 타일 대표값 = 판정과 같은 20% 절사 평균.
     아래 한 줄 = TERM_X. 값은 Map 과 같은 로더(a1Rows)가 오면 그림 */
  var XYG = null, XY_BAND = 1, XYC = {}, XYCN = 0;              // XY_BAND: 반응 곡선 점에 쓰는 타일 = 다른 조건이 센터에서 이 칸 수 안(한 조건은 고정하고 다른 조건만 바꾼 결과) · XYC = ITEM 별 계산 캐시
  function xyVal(i, c, L) { var T = L.T[c], lo = num(S.lo[c][i]) / T, e = Math.abs(num(S.e[c][i])) / T; return lo >= .05 && isFinite(lo) ? "×" + fl(lo, 1) : isFinite(e) && e >= .05 ? "≈×" + fl(e, 1) : "–"; }
  function xyHead(i, c, L, mini) {                             // 칸 머리: 지도 띠 칩 · 이름 · (단계 칸 막대) · 배수 · (모양). mini = 분석 시트 A 카드
    var h = el("div", "hd"), cs = L.vd[i] ? cstate(i, c, L) : 0, T = L.T[c]; h.appendChild(cico(c, "sg-cb c" + cs, null, i)); h.appendChild(el("b", null, mini ? CN[c] : CN[c] + " 반응"));
    if (!mini) { var w = el("span", "mw"); w.appendChild(meter(num(S.lo[c][i]) / T || 0, Math.abs(num(S.e[c][i])) / T || 0, cs)); h.appendChild(w); }
    var x = el("span", "x" + (cs >= 3 ? " on" : ""), xyVal(i, c, L)); x.style.setProperty("--mc", "var(" + VI[cs].v + ")"); h.appendChild(x);
    if (!mini) h.appendChild(el("span", "sh", cs >= 3 ? xyShape(c, i) : cs === 2 ? "경계" : "반응 없음"));
    return h;
  }
  /* 그래프 아래 범례(2026-12-17, 설명 줄 대신): [원판 그림 — 점에 쓴 타일 줄을 색 띠로] ● 다른 조건은 센터 고정 · 이 조건만 바꾼 타일 ─ 추세. 긴 설명은 도움말(title) */
  function xyTip(c) { var me = c === "H" ? TERM_E : TERM_F, ot = c === "H" ? TERM_F : TERM_E;
    return "점 = " + ot + " 가 센터 줄(센터와 그 양옆 " + XY_BAND + "줄)인 타일만 골라, " + me + " 단계마다 " + GA + " − " + GB + " 를 모은 값(튀는 값은 잘라 낸 평균)\n선 = 판정에 쓴 반응 곡선(추세)\n세로 점선 = 센터 조건 · 두 그래프의 세로축 범위는 같음"; }
  function xyLegend(i, c, L) {
    var NS = "http://www.w3.org/2000/svg", me = c === "H" ? TERM_E : TERM_F, ot = c === "H" ? TERM_F : TERM_E, cs = L.vd[i] ? cstate(i, c, L) : 0, col = cs >= 3 ? "var(" + VI[cs].v + ")" : "var(--muted)", d = el("div", "lg");
    function sv(vb, cls, kids) { var g = document.createElementNS(NS, "svg"); g.setAttribute("viewBox", vb); g.setAttribute("class", cls); g.setAttribute("aria-hidden", "true"); kids.forEach(function (q) { var e = document.createElementNS(NS, q[0]); for (var k in q[1]) e.setAttribute(k, q[1][k]); if (q[2]) e.style[q[2]] = col; g.appendChild(e); }); return g; }
    d.appendChild(sv("0 0 22 22", "ic", [["circle", { cx: 11, cy: 11, r: 10, class: "wf" }], ["rect", c === "H" ? { x: 1.6, y: 8, width: 18.8, height: 6, rx: 1, class: "bd" } : { x: 8, y: 1.6, width: 6, height: 18.8, rx: 1, class: "bd" }, "fill"]]));
    d.appendChild(sv("0 0 10 10", "dt2", [["circle", { cx: 5, cy: 5, r: 3.2 }, "fill"]])); d.appendChild(el("span", null, ot + " 센터 고정 · " + me + "만 바꾼 타일"));
    d.appendChild(sv("0 0 18 10", "ln2", [["line", { x1: 1, y1: 5, x2: 17, y2: 5, class: "l" }, "stroke"]])); d.appendChild(el("span", null, "추세"));
    d.title = xyTip(c); return d;
  }
  function xyPanel(i) {
    var xc = $("#sg-xyc"); if (!xc) { xc = el("div", "sg-xyc"); xc.id = "sg-xyc"; var ml = $("#sg-d-meters"); ml.parentNode.insertBefore(xc, ml); }
    xc.hidden = false; xc.textContent = ""; var g = el("div", "g"), tipf = meterTip(i, J);
    ["H", "V"].forEach(function (c) { var p = el("div", "p"); p.dataset.c = c; var hd = xyHead(i, c, J); tipf(hd, c); p.appendChild(hd); var pl = el("div", "pl wait"); pl.textContent = "값을 불러오는 중…"; p.appendChild(pl); p.appendChild(xyLegend(i, c, J)); g.appendChild(p); });
    xc.appendChild(g);
    if (CI.X != null) { var r = el("div", "p x"), hx = xyHead(i, "X", J); tipf(hx, "X"); r.appendChild(hx); xc.appendChild(r); }
    if (A1 && A1.i === i && A1._R) xyCurves(i, A1._R, A1);
  }
  function xyCurves(i, R, Q) {
    Q._R = R; var xc = $("#sg-xyc"); if (!xc || xc.hidden || st.sel !== i) return;
    var pls = {}; $$(".p[data-c]", xc).forEach(function (p) { pls[p.dataset.c] = $(".pl", p); }); xyDraw(i, R, pls, J, false);
  }
  /* 반응 곡선 값(ITEM 하나, 캐시): 조건마다 단계별 점 [단계, 값, 슬롯 수, 타일 수] · 판정 곡선 gf(+ c0) · 두 칸 공통 세로 범위 lo ~ hi */
  function xyPts(i, R) {
    if (XYC[i]) return XYC[i]; if (XYCN > 800) { XYC = {}; XYCN = 0; } XYCN++;
    var F = S.xy || {}, cf = F.cf, P = M.partitions[0], r, t;
    if (!XYG) { XYG = swLayout(R); var ct0 = XYG.T[F.cc]; XYG.ok = !!ct0; if (ct0) XYG.list.forEach(function (o) { o.h = o.bx - ct0.bx; o.v = ct0.by - o.by; }); }
    if (!XYG.ok) return (XYC[i] = { err: "타일 정보가 없어 그리지 못했습니다" });
    var W = XYG.W, A = new Float64Array(XYG.N).fill(NaN), B = new Float64Array(XYG.N).fill(NaN);
    for (r = 0; r < R.y.length; r++) { var yv = R.y[r]; if (!isFinite(yv)) continue; var cc0 = (R.sy[r] - P.y0) * W + (R.sx[r] - P.x0); if (R.g[r] === 0) A[cc0] = yv; else if (R.g[r] === 1) B[cc0] = yv; }
    var sw = num(S.sw[i]), few = !!(S.gq && S.gq.few && S.gq.few[i]), T = level(L0).T, O = { lo: Infinity, hi: -Infinity }, need = 0;
    ["H", "V"].forEach(function (c) {
      var by = {}, pts = [], k;
      XYG.list.forEach(function (o) {                             // 다른 조건이 센터 줄(±XY_BAND)인 타일만 · 타일 대표값 = 판정과 같은 20% 절사 평균(값 수준이 적은 ITEM 은 평균)
        if (Math.abs(c === "H" ? o.v : o.h) > XY_BAND) return; var ds = []; o.cells.forEach(function (cc) { var d = A[cc] - B[cc]; if (d === d) ds.push(d); }); if (ds.length < 3) return;
        var a0 = 0, a1 = ds.length, m = 0; if (!few) { ds.sort(function (x, y) { return x - y; }); a0 = Math.floor(ds.length * .2); a1 = ds.length - a0; } for (var n = a0; n < a1; n++) m += ds[n]; m /= (a1 - a0);
        var tt = c === "H" ? o.h : o.v, q = by[tt] || (by[tt] = [0, 0, 0]); q[0] += m * ds.length; q[1] += ds.length; q[2]++; });
      for (k in by) pts.push([+k, by[k][0] / by[k][1], by[k][1], by[k][2]]); pts.sort(function (a, b) { return a[0] - b[0]; });
      if (pts.length < 2) { O[c] = { err: "그릴 값이 부족합니다" }; return; }
      var b1 = cf ? num(cf[c === "H" ? "h1" : "v1"][i]) * sw : NaN, b2 = cf ? num(cf[c === "H" ? "h2" : "v2"][i]) * sw : NaN, has = b1 === b1 && b2 === b2 && sw > 0;
      var gf = function (x) { return b1 * x + b2 * x * x; }, c0 = 0, wn = 0; if (has) { pts.forEach(function (q) { c0 += (q[1] - gf(q[0])) * q[2]; wn += q[2]; }); c0 /= wn; }
      var x0 = pts[0][0], x1 = pts[pts.length - 1][0]; pts.forEach(function (q) { O.lo = Math.min(O.lo, q[1]); O.hi = Math.max(O.hi, q[1]); });
      if (has) for (t = 0; t <= 40; t++) { var gv = gf(x0 + (x1 - x0) * t / 40) + c0; O.lo = Math.min(O.lo, gv); O.hi = Math.max(O.hi, gv); }
      need = Math.max(need, 2.4 * T[c] * (sw > 0 ? sw : 0)); O[c] = { pts: pts, gf: gf, c0: c0, has: has, x0: x0, x1: x1 };
    });
    if (O.hi >= O.lo) { var mid = (O.lo + O.hi) / 2; if (O.hi - O.lo < need) { O.lo = mid - need / 2; O.hi = mid + need / 2; } O.pad = (O.hi - O.lo) * .12 || 1; O.lo -= O.pad; O.hi += O.pad; }   // 두 칸의 세로축 범위는 같게 — 어느 조건에 더 반응하는지 바로 비교
    return (XYC[i] = O);
  }
  function xyDraw(i, R, pls, L, mini) {                        // pls = { H: 그림 칸, V: 그림 칸 } · mini = 눈금 글자 없는 작은 그림(분석 시트 A 카드)
    var O = xyPts(i, R), NS = "http://www.w3.org/2000/svg", t;
    function sv(tag, a, txt) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; }
    ["H", "V"].forEach(function (c) {
      var pl = pls[c]; if (!pl) return; pl.classList.remove("wait"); pl.textContent = ""; var D = O.err ? O : O[c]; if (!D || D.err) { pl.textContent = (D && D.err) || "그릴 값이 부족합니다"; return; }
      var pts = D.pts, x0 = D.x0, x1 = D.x1, lo = O.lo, hi = O.hi, pad = O.pad;
      var W = mini ? 170 : 320, H = mini ? 84 : 104, Lm = mini ? 5 : 46, Rr = mini ? 5 : 8, T0 = mini ? 5 : 6, Bm = mini ? 5 : 18, X = function (v) { return Lm + (v - x0) / (x1 - x0) * (W - Lm - Rr); }, Y = function (v) { return T0 + (hi - v) / (hi - lo) * (H - T0 - Bm); };
      var g = sv("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": CN[c] + " 단계별 " + GA + " − " + GB + " 과 반응 곡선" }), cs = L.vd[i] ? cstate(i, c, L) : 0, col = cs >= 3 ? "var(" + VI[cs].v + ")" : "var(--muted)";
      if (mini) g.setAttribute("preserveAspectRatio", "none");
      else { g.appendChild(sv("line", { x1: Lm, x2: W - Rr, y1: H - Bm, y2: H - Bm, class: "ax" })); g.appendChild(sv("line", { x1: Lm, x2: Lm, y1: T0, y2: H - Bm, class: "ax" })); }
      if (lo < 0 && hi > 0) g.appendChild(sv("line", { x1: Lm, x2: W - Rr, y1: Y(0), y2: Y(0), class: "z" }));
      if (x0 < 0 && x1 > 0) g.appendChild(sv("line", { x1: X(0), x2: X(0), y1: T0, y2: H - Bm, class: "ct" }));
      if (!mini) { [hi - pad, lo + pad].forEach(function (v) { g.appendChild(sv("text", { x: Lm - 5, y: Y(v) + 3.5, "text-anchor": "end", class: "tk" }, fmt(v, 3))); });
        [[x0, c === "H" ? "← 왼쪽" : "↓ 아래", "start"], [0, "센터", "middle"], [x1, c === "H" ? "오른쪽 →" : "위 ↑", "end"]].forEach(function (q) { if (q[0] < x0 || q[0] > x1) return; g.appendChild(sv("text", { x: X(q[0]), y: H - 5, "text-anchor": q[2], class: "tk" }, q[1])); }); }
      if (D.has) { var d = ""; for (t = 0; t <= 40; t++) { var xv = x0 + (x1 - x0) * t / 40; d += (t ? "L" : "M") + X(xv).toFixed(1) + " " + Y(D.gf(xv) + D.c0).toFixed(1); } var ln = sv("path", { d: d, class: "ln" }); ln.style.stroke = col; if (mini) ln.setAttribute("vector-effect", "non-scaling-stroke"); g.appendChild(ln); }
      if (mini) { var dd = ""; pts.forEach(function (q) { dd += "M" + X(q[0]).toFixed(1) + " " + Y(q[1]).toFixed(1) + "h0"; }); var dp = sv("path", { d: dd, class: "dp", "vector-effect": "non-scaling-stroke" }); dp.style.stroke = col; g.appendChild(dp); }   // 늘어나도 둥근 점(선 끝 모양)
      else pts.forEach(function (q) { var dot = sv("circle", { cx: X(q[0]).toFixed(1), cy: Y(q[1]).toFixed(1), r: 2.6, class: "dt" }); dot.style.fill = col; dot.appendChild(sv("title", {}, CN[c] + " " + (q[0] > 0 ? "+" : "") + q[0] + "칸 · " + GA + " − " + GB + " " + fmt(q[1], 3) + " · 타일 " + q[3] + "개(슬롯 " + q[2] + "개)")); g.appendChild(dot); });
      pl.appendChild(g); pl.title = (mini ? CN[c] + " 반응\n" : "") + xyTip(c) + (mini ? "\n세로축 " + fmt(lo + pad, 3) + " ~ " + fmt(hi - pad, 3) : "");
    });
  }
  /* 분석 시트 카드용(2026-12-17): X - Item 자리에 TERM_E · TERM_F 반응 한 쌍. mini = A 서머리 카드(작게 · 눈금 글자 없음) */
  function xyEl(i, L, mini) {
    var w = el("div", "sg-xyd" + (mini ? " mini" : "")), pls = {};
    ["H", "V"].forEach(function (c) { var p = el("div", "p"), hd = xyHead(i, c, L, mini), pl = el("div", "pl wait"); if (!mini) { var mi = meterInfo(i, c, L); hd.title = mi[0] + "\n" + mi[1].map(function (r) { return r[0] + " " + r[1]; }).join("\n"); }
      p.appendChild(hd); p.appendChild(pl); if (!mini) p.appendChild(xyLegend(i, c, L)); pls[c] = pl; w.appendChild(p); });
    var Rn = RK.dash && RK.dash.itemRowsNow ? RK.dash.itemRowsNow(i) : null;   // 값이 이미 있으면 바로 그림(자세히 보기 · 그림 복사가 한 번에 찍을 수 있게)
    if (Rn) { try { xyDraw(i, Rn, pls, L, mini); return w; } catch (e0) { if (window.console) console.warn("[xy] " + KEYS[i], e0); } }
    a1Rows(i).then(function (R) { xyDraw(i, R, pls, L, mini); }).catch(function (e) { pls.H.classList.remove("wait"); pls.V.classList.remove("wait"); pls.H.textContent = "그리지 못했습니다"; if (window.console) console.warn("[xy] " + KEYS[i], e); });
    return w;
  }
  function drawTable(i, v) {
    var host = $("#sg-d-table");
    function table(heads, rows) {
      var t = el("table"), tr = el("tr"); heads.forEach(function (x) { tr.appendChild(el("th", null, x)); }); t.appendChild(tr);
      rows.forEach(function (r) { var q = el("tr"); r.forEach(function (x) { q.appendChild(el("td", null, x)); }); t.appendChild(q); }); host.appendChild(t);
    }
    table(["그룹", "값 개수", "중앙값", "σ(강건)"], [[GA + " 비교군", String(S.nA[i]), fmt(S.medA[i]), fmt(S.sA[i])], [GB + " 대조군", String(S.nB[i]), fmt(S.medB[i]), fmt(S.sB[i])],
      ["같은 슬롯 짝", String(S.nP[i]), "", (isXY() ? "기준 σ(" + GB + ") " : "공통 σ ") + fmt(S.sw[i])]]);
    if (!v) return;
    var lv = LV[L0], bs = el("p", "sg-basis");                  // 선별 기준(지표별) — 민감도 버튼을 없애며 도움말에서 옮겨 옴
    bs.appendChild(el("b", null, "선별 기준 ")); bs.appendChild(document.createTextNode(COMP.map(function (c) { var raised = S.T0 && S.T0[c] != null && lv.T[c] > S.T0[c] * lv.x * (1 + 1e-6); return CN[c] + " " + unit(c, lv.T[c], 2) + (raised ? "*" : ""); }).join(" · ")));
    bs.title = "기준을 넘으면 차이 있음, " + STRONG + "배를 넘으면 강한 차이 · * = 평소 변동 상한이 실무 기준보다 커서 그 값이 기준"; host.appendChild(bs);
    table(["지표", "추정 크기", "최소", "최대", "기준", "기준 대비(최소)", "판정"], COMP.map(function (c) {
      var lo = num(S.lo[c][i]); return [cn(c, i), unit(c, Math.abs(num(S.e[c][i]))), unit(c, lo), unit(c, num(S.hi[c][i])), unit(c, J.T[c]), times(lo / J.T[c]), VI[cstate(i, c, J)].lab];
    }));
  }

  /* ================= A1 맵 · 값의 분포 (선택 ITEM 의 원값, 대시보드 로더) ================= */
  var a1seq = 0, A1 = null;
  function qs(sorted, p) {                                      // 선형 보간 분위수(정렬된 배열, 위치 p × (n − 1)) — 선별 도구 rowq 와 같음
    var n = sorted.length; if (!n) return NaN; var pos = p * (n - 1), lo = Math.floor(pos), hi = Math.min(lo + 1, n - 1), w = pos - lo;
    return sorted[lo] * (1 - w) + sorted[hi] * w;
  }
  /* 차이 맵 — SenPIA 판정 카드(A1)와 분석 시트 B DIFF 맵이 함께 쓰는 한 곳의 계산:
     같은 슬롯 짝 d = gA − gB(gA 행 기준) → 중앙값 ± K_TAIL × σq(사분위 σ) 밖은 잘라서 → 주변 h×h(sig.js window) 평균(창 안 유효 칸 max(3, ⌊h²/4⌋) 이상) ÷ sw(σ).
     색 = −1σ ~ +1σ 7단계(dbin → 색 변수 --sg-d0…6). y = 행 값(결측 NaN), g · sx · sy = frame, pair = 같은 슬롯 짝 행(없음 −1) */
  /* 분해능 하한(2026-12-16, Map 표시만 — SenPIA 판정 · sig.js 는 그대로): 값이 측정 눈금(분해능) 단위로만 찍히는 ITEM 은
     산포 σ 가 0 에 가까우면 눈금 하나 차이도 극단 색이 됨 → Map 의 σ · 튀는 슬롯 울타리 척도를 '분해능 × RES_K' 아래로 내리지 않음.
     분해능 = 그 ITEM 값들을 정렬했을 때 0 이 아닌 가장 작은 간격(아주 작은 부동소수 잡음 간격은 무시). 연속값 ITEM 은 간격이 작아 사실상 영향 없음 */
  var RES_K = 2, RES = {};
  function resOf(i, y) { if (RES[i] !== undefined) return RES[i];
    var a = []; for (var r = 0; r < y.length; r++) if (isFinite(y[r])) a.push(y[r]); if (a.length < 3) return (RES[i] = 0);
    var v = Float64Array.from(a).sort(), span = v[v.length - 1] - v[0], tol = Math.max(Math.abs(v[0]), Math.abs(v[v.length - 1]), span) * 1e-9, m = Infinity;
    for (r = 1; r < v.length; r++) { var d = v[r] - v[r - 1]; if (d > tol && d < m) m = d; }
    return (RES[i] = m < Infinity ? m : 0); }
  function dsmooth(i, y, g, sx, sy, pair) {
    var P = M.partitions[0], W = P.x1 - P.x0 + 1, H = P.y1 - P.y0 + 1, N = W * H, D = new Float64Array(N).fill(NaN), cells = [], ds = [], r, n;
    for (r = 0; r < y.length; r++) if (g[r] === 0 && pair[r] >= 0 && isFinite(y[r]) && isFinite(y[pair[r]])) { var cc = (sy[r] - P.y0) * W + (sx[r] - P.x0); D[cc] = y[r] - y[pair[r]]; cells.push(cc); ds.push(D[cc]); }
    var sd = Float64Array.from(ds).sort(), med = qs(sd, .5), sq = (qs(sd, .75) - qs(sd, .25)) / 1.349, res = resOf(i, y), flo = RES_K * res;
    if (!(sq > 0)) sq = 0; if (flo > 0 && sq < flo) sq = flo;   // 울타리 척도도 분해능 하한
    var K = S.rule && +S.rule.K_TAIL > 0 ? +S.rule.K_TAIL : 4, fence = K * sq;
    var h = DWIN, hr = h >> 1, need = Math.max(3, Math.floor(h * h / 4)), sw0 = num(S.sw[i]), sw = flo > 0 && !(sw0 >= flo) ? flo : sw0, Z = new Float64Array(N).fill(NaN), Dc = new Float64Array(N).fill(NaN);
    for (n = 0; n < cells.length; n++) { var x = D[cells[n]]; Dc[cells[n]] = sq > 0 ? Math.max(med - fence, Math.min(med + fence, x)) : x; }   // 울타리 밖은 잘라서 평균
    if (sw > 0) for (n = 0; n < cells.length; n++) {
      var c0 = cells[n], cx = c0 % W, cy = (c0 / W) | 0, s = 0, k = 0;
      for (var yy = Math.max(0, cy - hr); yy <= Math.min(H - 1, cy + hr); yy++) for (var xx = Math.max(0, cx - hr); xx <= Math.min(W - 1, cx + hr); xx++) { var q = Dc[yy * W + xx]; if (q === q) { s += q; k++; } }
      if (k >= need) Z[c0] = s / k / sw;
    }
    return { W: W, H: H, x0: P.x0, y0: P.y0, D: D, Z: Z, cells: cells, med: med, sq: sq, K: K, fence: fence, h: h, sw: sw, sw0: sw0, res: res, floored: sw !== sw0 };
  }
  function dbin(z) { return Math.max(0, Math.min(6, Math.floor((z + 1) / 2 * 7))); }   // 차이(σ) → 7단계 칸(−1σ ~ +1σ, 밖은 끝 칸)
  function dcols() { var o = []; for (var n = 0; n < 7; n++) o.push(css("--sg-d" + n)); return o; }   // 지금 테마의 차이 7색
  function a1Calc(i, R) {
    var P = M.partitions[0], W = P.x1 - P.x0 + 1, H = P.y1 - P.y0 + 1, N = W * H, y = R.y, g = R.g, sx = R.sx, sy = R.sy, pair = R.pair;
    var A = new Float64Array(N).fill(NaN), B = new Float64Array(N).fill(NaN), vA = [], vB = [], r;
    for (r = 0; r < y.length; r++) {
      var v = y[r]; if (!isFinite(v)) continue; var c = (sy[r] - P.y0) * W + (sx[r] - P.x0);
      if (g[r] === 0) { A[c] = v; vA.push(v); } else if (g[r] === 1) { B[c] = v; vB.push(v); }
    }
    var AU = null, BU = null;                                    // 판정 영역 밖 슬롯의 원래 값(흐리게 그리기용, 계산에는 안 씀)
    if (R.u) { AU = new Float64Array(N).fill(NaN); BU = new Float64Array(N).fill(NaN); for (r = 0; r < y.length; r++) { var uv = R.u[r]; if (uv === uv) (g[r] === 0 ? AU : BU)[(sy[r] - P.y0) * W + (sx[r] - P.x0)] = uv; } }
    var Q = dsmooth(i, y, g, sx, sy, pair), D = Q.D, cells = Q.cells, med = Q.med, sq = Q.sq, K = Q.K, fence = Q.fence, h = Q.h, sw = Q.sw, Z = Q.Z, swInfo = { sw0: Q.sw0, res: Q.res, floored: Q.floored };
    var mA = num(S.medA[i]), mB = num(S.medB[i]);
    var mark = new Uint8Array(N), cntA = 0, cntB = 0, n;      // mark: 1 = gA 점, 2 = gB 점, 3 = 둘 다
    if (sq > 0) for (n = 0; n < cells.length; n++) {
      var cl = cells[n]; if (!(Math.abs(D[cl] - med) > fence)) continue;
      var dA = Math.abs(A[cl] - mA), dB = Math.abs(B[cl] - mB);
      if (dA > dB) { cntA++; mark[cl] = 1; } else if (dB > dA) { cntB++; mark[cl] = 2; } else { cntA += .5; cntB += .5; mark[cl] = 3; }
    }
    // 값의 분포: 범위 = 두 그룹 값 p0.5 ~ p99.5 + 양쪽 4%, 56 구간, 그룹별 비율
    var all = Float64Array.from(vA.concat(vB)).sort(), lo = qs(all, .005), hi = qs(all, .995);
    if (!(hi > lo)) { lo = all[0]; hi = all[all.length - 1]; }
    if (!(hi > lo)) { lo = (isFinite(lo) ? lo : 0) - 1; hi = lo + 2; }
    var sp = hi - lo; lo -= sp * .04; hi += sp * .04;
    function hist(vals) {
      var c = new Float64Array(A1BINS), out = 0;
      vals.forEach(function (x) { if (x < lo || x > hi) { out++; return; } c[Math.min(A1BINS - 1, Math.floor((x - lo) / (hi - lo) * A1BINS))]++; });
      return { cnt: c, out: out, n: vals.length };
    }
    var hA = hist(vA), hB = hist(vB);
    return { i: i, W: W, H: H, x0: P.x0, y0: P.y0, A: A, B: B, AU: AU, BU: BU, D: D, Z: Z, mark: mark, cntA: cntA, cntB: cntB, med: med, sq: sq, fence: fence, K: K, h: h, sw: sw, sw0: swInfo.sw0, res: swInfo.res, floored: swInfo.floored,
      lo: lo, hi: hi, hA: hA, hB: hB, nA: vA.length, nB: vB.length, inA: vA.length - hA.out, inB: vB.length - hB.out, outA: hA.out, outB: hB.out, dlo: num(M.metrics[i].dlo), dhi: num(M.metrics[i].dhi) };
  }
  function a1Rows(i) {
    if (!RK.dash || !RK.dash.itemRows) return Promise.reject(new Error("대시보드가 없습니다"));
    return RK.dash.itemRows(i);
  }
  function a1Msg(t) { var m = $("#sg-a1-msg"); m.textContent = t; m.hidden = !t; if (t) { $("#sg-a1-sv").textContent = ""; $("#sg-a1-note").textContent = ""; } }
  function a1Show(i) {
    var box = $("#sg-a1"); if (!box) return;
    if (i < 0) { a1seq++; A1 = null; box.hidden = true; return; }
    box.hidden = false;
    if (A1 && A1.i === i) return;                               // 같은 ITEM = 그대로(필터 · 단계가 바뀌어도 값은 같음)
    var my = ++a1seq; A1 = null; box.classList.remove("err"); box.classList.add("wait"); a1Msg("값을 불러오는 중…");
    a1Rows(i).then(function (R) {
      if (my !== a1seq) return;
      A1 = a1Calc(i, R); box.classList.remove("wait"); a1Msg(""); a1Draw(); if (isXY()) xyCurves(i, R, A1);
      if (ctrNote(i, R, A1)) { var rw = $('#sg-list .sg-row[data-i="' + i + '"] .nm'); if (rw && !$(".sg-ctr", rw) && isCtr(i)) rw.appendChild(ctrTag(i)); }
    }).catch(function (e) {
      if (my !== a1seq) return;
      box.classList.remove("wait"); box.classList.add("err");   // 이전 ITEM 의 그림이 남지 않게 숨기고 오류 문장만
      a1Msg("Map · 값의 분포를 그리지 못했습니다: " + (e && e.message || e)); if (window.console) console.error(e);
    });
  }
  function a1Grid(cv, kind) {                                   // kind = "a" | "b" | "d"
    var o = A1, W = o.W, H = o.H, box = cv.parentNode.clientWidth || 200, dpr = window.devicePixelRatio || 1;
    var CI = o.circ || (o.circ = a1Circ(o));                   // 원판 원(2026-12-11): 슬롯 범위를 가로 · 세로 따로 늘려 원 안에 둥글게(칸 = 직사각형 가능)
    var c, cw, ch, tx, ty;
    if (CI) { var Dp = Math.max(60, Math.floor(box * dpr)), Dd = Dp - 4, kk = Dd / (2 * CI.ru); cw = kk / CI.ax; ch = kk / CI.ay; c = Math.min(cw, ch); cv.width = Dp; cv.height = Dp; tx = Dp / 2 - CI.cx * cw; ty = Dp / 2 - CI.cy * ch; }
    else { c = cw = ch = Math.max(2, Math.floor(box * dpr / Math.max(W, H))); cv.width = W * c; cv.height = H * c; tx = ty = 0; }
    cv.style.aspectRatio = cv.width + " / " + cv.height; cv._tf = { tx: tx, ty: ty, cw: cw, ch: ch };
    var g = cv.getContext("2d"); g.translate(tx, ty); var dk = dark(), nul = dk ? A1NUL_D : A1NUL, DV = dcols(), span = (o.dhi - o.dlo) || 1;
    var V = kind === "a" ? o.A : kind === "b" ? o.B : o.Z, VU = kind === "a" ? o.AU : kind === "b" ? o.BU : null, mutc = css("--muted");
    for (var n = 0; n < W * H; n++) {
      var x = V[n], col, uo = !!o.AU && (o.AU[n] === o.AU[n] || o.BU[n] === o.BU[n]);   // uo = 판정 영역 밖 슬롯
      if (x !== x && CI && o.A[n] !== o.A[n] && o.B[n] !== o.B[n] && !uo) continue;   // 슬롯 없는 자리 = 비움(원판 원 밖 모서리, 2026-12-11)
      if (x !== x && uo) { var ux = VU ? VU[n] : NaN;                                 // 판정 영역 밖 = 흐리게(원값 Map 은 그 값 색, 차이 Map 은 옅은 회색)
        g.globalAlpha = ux === ux ? .3 : .13; g.fillStyle = ux === ux ? A1SEQ[Math.max(0, Math.min(10, Math.floor((ux - o.dlo) / span * 11)))] : mutc;
        g.fillRect((n % W) * cw, ((n / W) | 0) * ch, cw + .5, ch + .5); g.globalAlpha = 1; continue; }
      if (x !== x) col = nul;
      else if (kind === "d") col = DV[dbin(x)];
      else col = A1SEQ[Math.max(0, Math.min(10, Math.floor((x - o.dlo) / span * 11)))];
      g.fillStyle = col; g.fillRect((n % W) * cw, ((n / W) | 0) * ch, cw + .5, ch + .5);   // +.5 = 칸 사이 틈 방지
    }
    if (kind !== "d" && o.sq > 0) {                             // 튀는 슬롯 점(그 그룹 맵)
      var bit = kind === "a" ? 1 : 2, rr = Math.max(2, c * .6);   // 칸보다 조금 큰 점 + 바탕색 테(어느 색 칸 위에서도 보이게)
      g.beginPath();
      for (n = 0; n < W * H; n++) if (o.mark[n] & bit) { var px = (n % W) * cw + cw / 2, py = ((n / W) | 0) * ch + ch / 2; g.moveTo(px + rr, py); g.arc(px, py, rr, 0, 6.2832); }
      g.lineWidth = Math.max(1, c * .35); g.strokeStyle = css("--bg"); g.stroke(); g.fillStyle = css("--fg"); g.fill();
    }
    if (CI) { g.beginPath(); g.arc(CI.cx * cw, CI.cy * ch, (cv.width - 4) / 2, 0, 6.2832); g.lineWidth = Math.max(1, c * .12); g.strokeStyle = css("--muted"); g.globalAlpha = .8; g.stroke(); g.globalAlpha = 1; }   // 원판 원
  }
  function a1Circ(o) {                                         // 원판 원: 두 그룹 슬롯(값 있음) 범위 중심 · 범위 · 정규 반지름(가로 · 세로 따로 1 로 늘린 좌표)
    var W = o.W, H = o.H, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n, has = function (q) { return o.A[q] === o.A[q] || o.B[q] === o.B[q] || (!!o.AU && (o.AU[q] === o.AU[q] || o.BU[q] === o.BU[q])); };
    for (n = 0; n < W * H; n++) if (has(n)) { var x = n % W, y = (n / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (!(x1 >= x0)) return null; var cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2, ax = x1 - x0 + 1, ay = y1 - y0 + 1, r2 = 0;
    for (n = 0; n < W * H; n++) if (has(n)) { var px = n % W, py = (n / W) | 0, dx = Math.max(Math.abs(px - cx), Math.abs(px + 1 - cx)) / ax, dy = Math.max(Math.abs(py - cy), Math.abs(py + 1 - cy)) / ay; r2 = Math.max(r2, dx * dx + dy * dy); }
    return { cx: cx, cy: cy, ax: ax, ay: ay, ru: Math.sqrt(r2) + .35 / Math.max(ax, ay) };
  }

  function a1Scale(host, cols, left, right, mid) {
    host.textContent = "";
    host.appendChild(el("span", "l", left));
    var bar = el("i", "bar"); bar.style.background = "linear-gradient(to right," + cols.map(function (c, n) { return c + " " + (n / cols.length * 100) + "%," + c + " " + ((n + 1) / cols.length * 100) + "%"; }).join(",") + ")"; host.appendChild(bar);
    host.appendChild(el("span", "r", right)); if (mid) host.appendChild(el("span", "m", mid));
  }
  function a1Draw() {
    var o = A1, box = $("#sg-a1"); if (!o || !box || box.hidden || !box.clientWidth) return;
    $("#sg-a1-ca").textContent = GA + " 원값"; $("#sg-a1-cb").textContent = GB + " 원값"; $("#sg-a1-cd").textContent = GA + " − " + GB + " (" + o.h + "×" + o.h + ")"; $("#sg-a1-cd").title = "같은 슬롯 짝 차이, 튀는 값을 자른 뒤 주변 " + o.h + "×" + o.h + " 평균 ÷ σ";
    a1Grid($("#sg-a1-a"), "a"); a1Grid($("#sg-a1-b"), "b"); a1Grid($("#sg-a1-d"), "d");
    a1Scale($("#sg-a1-sv"), A1SEQ, fmt(o.dlo), fmt(o.dhi), GA + " · " + GB + " 공통 범위 (원값 p1–p99)"); $("#sg-a1-sv").title = GA + " · " + GB + " 원값 Map이 함께 쓰는 색 범위 — 두 그룹 값의 p1–p99";
    a1Scale($("#sg-a1-sd"), dcols(), "−1σ " + GB + "↑", GA + "↑ +1σ", "1σ " + (o.sw > 0 ? fmt(o.sw) : "–") + (o.floored ? "*" : ""));   // * = 분해능 하한(설명은 title)
    $("#sg-a1-sd").title = "diff Map 색 범위: 왼쪽 " + GB + " 높음(−1σ) · 가운데 0 · 오른쪽 " + GA + " 높음(+1σ), 차이 ÷ σ · 1σ = " + (o.sw > 0 ? fmt(o.sw) : "–") + (o.floored ? " — 실제 σ " + fmt(o.sw0) + " 가 분해능 " + fmt(o.res) + " × " + RES_K + " 보다 작아 하한을 씀(Map 표시만, 판정은 그대로)" : "");
    $("#sg-a1-note").textContent = o.sq > 0 ? "● 튀는 슬롯 " + GA + " " + Math.round(o.cntA) + " · " + GB + " " + Math.round(o.cntB) : "튀는 슬롯 표시 없음 (사분위 폭 0)";
    $("#sg-a1-note").title = o.sq > 0 ? "짝 차이가 중앙값에서 사분위 σ × " + o.K + " 넘게 벗어난 슬롯 — 자기 그룹 중앙값에서 더 먼 쪽 Map에 점" : "";
    a1Dist();
  }
  function svg(tag, at) { var e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (var k in at) e.setAttribute(k, at[k]); return e; }
  function smooth(c, n) {
    var p = Float64Array.from(c);
    for (var t = 0; t < 2; t++) { var q = new Float64Array(p.length); for (var j = 0; j < p.length; j++) { var a = p[j - 1], b = p[j + 1], w = 2, s = 2 * p[j]; if (j > 0) { s += a; w++; } if (j < p.length - 1) { s += b; w++; } q[j] = s / w; } p = q; }
    return p.map(function (x) { return n ? x / n : 0; });
  }
  function distCap(fA, fB) {                                   // 튄 칸(최대 3칸) 아래 축 상한 — 칸별 큰 쪽 비율을 큰 순으로, 앞 칸이 다음 칸의 2배를 넘는 첫 자리 = 튄 칸 끝. 없으면 0(지금처럼)
    var m = []; for (var j = 0; j < fA.length; j++) { var v = Math.max(fA[j], fB[j]); if (v > 0) m.push(v); }
    m.sort(function (a, b) { return b - a; });
    for (var k = 1; k <= Math.min(DIST_SPIKES, m.length - 1); k++) if (m[k - 1] > DIST_JUMP * m[k]) return m[k] * 1.3;
    return 0;
  }
  function a1Dist() {
    var o = A1, host = $("#sg-dist"); host.textContent = ""; var w = host.clientWidth; if (!o || !w) return;
    var dm = $("#sg-a1-d"), h = Math.max(110, Math.round((dm && dm.clientHeight) || 120)), L = 34, R = 8, T = 8, B = 20, pw = w - L - R, ph = h - T - B;   // 높이 = diff 맵 높이(4칸 같은 크기)
    var fA = Array.prototype.map.call(o.hA.cnt, function (c) { return o.nA ? c / o.nA : 0; }), fB = Array.prototype.map.call(o.hB.cnt, function (c) { return o.nB ? c / o.nB : 0; }), ym = 1e-9;
    for (var j = 0; j < A1BINS; j++) ym = Math.max(ym, fA[j], fB[j]);
    var cap = distCap(fA, fB); if (cap) { ym = cap; T = 18; ph = h - T - B; }   // 2026-12-11: 몇 칸만 튀면 축 = 나머지에 맞추고 튄 막대는 잘라 실제 % 표기
    var step = [.001, .002, .005, .01, .02, .05, .1, .2, .5].filter(function (s) { return ym / s <= 4; })[0] || 1; ym = Math.ceil(ym / step) * step;
    var X = function (x) { return L + (x - o.lo) / (o.hi - o.lo) * pw; }, Y = function (f) { return T + ph - f / ym * ph; }, bx = function (j) { return L + (j + .5) / A1BINS * pw; };
    var s = svg("svg", { width: w, height: h, viewBox: "0 0 " + w + " " + h, role: "img", "aria-label": "값의 분포 " + GA + " · " + GB });
    for (var t = 0; t <= ym + 1e-12; t += step) {
      s.appendChild(svg("line", { x1: L, x2: L + pw, y1: Y(t), y2: Y(t), class: t ? "gl" : "ax" }));
      var tx = svg("text", { x: L - 4, y: Y(t) + 3, "text-anchor": "end", class: "tk" }); tx.textContent = Math.round(t * 1000) / 10 + "%"; s.appendChild(tx);
    }
    var KX = w < 260 ? 3 : 5;
    for (var k = 0; k < KX; k++) { var xv = o.lo + (o.hi - o.lo) * (k + .5) / KX, tx2 = svg("text", { x: X(xv), y: h - 5, "text-anchor": "middle", class: "tk" }); tx2.textContent = fmt(xv, 3); s.appendChild(tx2); }
    var bw = Math.max(1, pw / A1BINS - 1);                       // 겹친 막대: gB 먼저(뒤) · gA 위(반투명)
    [[fB, "bb"], [fA, "ba"]].forEach(function (q) { for (var j = 0; j < A1BINS; j++) if (q[0][j] > 0) { var v = Math.min(q[0][j], ym); s.appendChild(svg("rect", { x: (L + j / A1BINS * pw + .5).toFixed(1), y: Y(v).toFixed(1), width: bw.toFixed(1), height: (Y(0) - Y(v)).toFixed(1), class: q[1] })); } });
    if (cap) for (j = 0; j < A1BINS; j++) {                     // 잘린 막대: 끊김 표시(⫽) + 위에 실제 %(gA 왼쪽 · gB 오른쪽, 하나만 넘치면 가운데)
      var oa = fA[j] > ym, ob = fB[j] > ym; if (!oa && !ob) continue;
      var x0 = L + j / A1BINS * pw + .5, cx = x0 + bw / 2, yb = Y(ym) + 7;
      [0, 4].forEach(function (d) { s.appendChild(svg("line", { x1: (x0 - 1).toFixed(1), x2: (x0 + bw + 1).toFixed(1), y1: (yb + d + 2).toFixed(1), y2: (yb + d - 2).toFixed(1), class: "brk" })); });
      [[oa, fA[j], "pa", ob ? "end" : "middle", ob ? cx - 2 : cx], [ob, fB[j], "pb", oa ? "start" : "middle", oa ? cx + 2 : cx]].forEach(function (q) {
        if (!q[0]) return; var tp = svg("text", { x: q[4].toFixed(1), y: (Y(ym) - 4).toFixed(1), "text-anchor": q[3], class: "pv " + q[2] }); tp.textContent = Math.round(q[1] * 100) + "%"; s.appendChild(tp); });
    }
    [[num(S.medA[o.i]), "ma"], [num(S.medB[o.i]), "mb"]].forEach(function (m) {
      if (!(m[0] >= o.lo && m[0] <= o.hi)) return; var x = X(m[0]);
      s.appendChild(svg("path", { d: "M" + x + " " + (T + ph) + "l-4 7h8z", class: m[1] }));
    });
    var vl = svg("line", { x1: 0, x2: 0, y1: T, y2: T + ph, class: "vl", visibility: "hidden" }); s.appendChild(vl);
    var hit = svg("rect", { x: L, y: T, width: pw, height: ph, fill: "transparent" }); s.appendChild(hit);
    hit.addEventListener("pointermove", function (ev) {
      var b = hit.getBoundingClientRect(), j = Math.max(0, Math.min(A1BINS - 1, Math.floor((ev.clientX - b.left) / b.width * A1BINS))), a = o.lo + (o.hi - o.lo) * j / A1BINS, z = o.lo + (o.hi - o.lo) * (j + 1) / A1BINS;
      vl.setAttribute("x1", bx(j)); vl.setAttribute("x2", bx(j)); vl.setAttribute("visibility", "visible");
      function pc(c, n) { return (n ? c / n * 100 : 0).toFixed(1) + "% (" + c + ")"; }
      tipShow(fmt(a, 4) + " ~ " + fmt(z, 4), [[GA, pc(o.hA.cnt[j], o.nA)], [GB, pc(o.hB.cnt[j], o.nB)]], ev);
    });
    hit.addEventListener("pointerleave", function () { vl.setAttribute("visibility", "hidden"); tipHide(); });
    host.appendChild(s);
    var lg = el("div", "sg-dist-k");
    var a = el("span"); a.appendChild(el("i", "ka")); a.appendChild(document.createTextNode(GA)); lg.appendChild(a); lg.title = "막대 = 구간별 비율 · " + GA + " · " + GB + " 겹침 · ▲ 중앙값";
    var b = el("span"); b.appendChild(el("i", "kb")); b.appendChild(document.createTextNode(GB)); lg.appendChild(b);
    lg.appendChild(el("span", "out", "범위 밖 " + GA + " " + o.outA + " · " + GB + " " + o.outB));
    host.appendChild(lg);
  }
  function a1Cell(ev, cv, kind) {                               // 칸 도움말
    var o = A1; if (!o) return tipHide(); var b = cv.getBoundingClientRect(), tf = cv._tf || { tx: 0, ty: 0, cw: cv.width / o.W, ch: cv.height / o.H }, cx = Math.floor(((ev.clientX - b.left) / b.width * cv.width - tf.tx) / tf.cw), cy = Math.floor(((ev.clientY - b.top) / b.height * cv.height - tf.ty) / tf.ch);   // 원판 원 여백 보정
    if (cx < 0 || cy < 0 || cx >= o.W || cy >= o.H) return tipHide();
    var n = cy * o.W + cx, d = o.D[n], rows = [[GA, fmt(o.A[n])], [GB, fmt(o.B[n])], ["차이", d === d ? fmt(d) + (o.sw > 0 ? " (" + sgn(d / o.sw) + "σ)" : "") : "–"]];
    if (kind === "d") rows.push(["주변 평균 차이", o.Z[n] === o.Z[n] ? sgn(o.Z[n]) + "σ" : "–"]);
    if (o.sw > 0) rows.push(["1σ", fmt(o.sw) + (o.floored ? " — 분해능 " + fmt(o.res) + " × " + RES_K + " 하한(실제 σ " + fmt(o.sw0) + ")" : "")]);   // 2026-12-16
    if (o.mark[n]) rows.push(["튀는 슬롯", o.mark[n] === 3 ? GA + " · " + GB : o.mark[n] === 1 ? GA : GB]);
    tipShow("슬롯 " + (o.x0 + cx) + " · " + (o.y0 + cy), rows, ev);
  }

  /* ================= 판정 카드 높이 보정(카드가 화면보다 길면 아래가 보이게) ================= */
  function stick() {
    var c = $("#sg-card"), mn = document.getElementById("rk-main"); if (!c) return;
    if (getComputedStyle(c).position !== "sticky" || !mn) { c.style.top = ""; return; }
    c.style.top = Math.min(4, mn.clientHeight - c.offsetHeight - 8) + "px";
  }

  /* ================= 선택 · 다시 그리기 · 저장 ================= */
  function select(i, scroll) { st.sel = i; reveal(i); markSel(scroll); drawCard(); save(); }
  function reveal(i) {                                          // 고른 ITEM 이 접힌 묶음 안이면 그 묶음을 펼침(2026-12-16 C안)
    if (i < 0 || $('#sg-list .sg-row[data-i="' + i + '"]') || SHOWN.indexOf(i) < 0) return;
    var nmF = FAMN[FAMI[i]]; st.xp[nmF] = true; drawList(); if (!$('#sg-list .sg-row[data-i="' + i + '"]')) { st.open[nmF] = true; drawList(); }
  }
  function famRow(f, list, open) {                              // 묶음 한 줄: ▸/▾ · 이름 · 개수 · 가장 큰 ITEM 의 막대 · 배수 · ITEM 별 검토 점(누르면 펼침/접힘)
    var top = list[0], v = J.vd[top], nmF = FAMN[f], r = el("div", "sg-famrow" + (open ? " open" : "")); r.dataset.f = f;
    r.setAttribute("role", "button"); r.setAttribute("aria-expanded", String(open)); r.title = nmF + " — 제안 " + list.length + "개" + (FAMTOT[f] > list.length ? " (묶음 " + FAMTOT[f] + "개 중)" : "") + " · 누르면 " + (open ? "접기" : "펼치기");
    r.appendChild(el("span", "cr", open ? "▾" : "▸"));
    var nm = el("div", "nm"); nm.appendChild(el("b", null, nmF)); nm.appendChild(el("span", "n", list.length + "개")); r.appendChild(nm);
    r.appendChild(el("span"));
    var mx = el("div", "mx"); mx.appendChild(v ? meter(J.best[top], J.est[top], v) : el("div")); mx.appendChild(el("span", "x", v ? XPRE + times(J.best[top], 1).replace(/배$/, "") : "")); r.appendChild(mx);
    var ds = el("div", "dots"); list.forEach(function (i) { var s = stOf(i), d = el("i", "d " + s); d.dataset.i = i; d.title = KEYS[i] + " · " + STLAB[s]; ds.appendChild(d); }); r.appendChild(ds);
    r.addEventListener("click", function () { st.xp[nmF] = !open; drawList(); markSel(false); });
    return r;
  }
  function refresh() {
    ["#sg-f-lv", "#sg-f-v", "#sg-f-c", "#sg-f-sort"].forEach(function (s) { var h = $(s); if (h._sync) h._sync(); });
    var cs = $("#sg-f-cs"); if (cs) cs.value = st.cf;
    drawFlow(); drawKpis(); drawList();
    if (!st.keep && SHOWN.indexOf(st.sel) < 0 && SHOWN.length) st.sel = SHOWN[0];
    st.keep = false; markSel(false); drawCard();
  }
  function changed() { J = level(st.lv); refresh(); save(); }
  function save() {
    try { localStorage.setItem(SKEY, JSON.stringify({ lv: st.lv, vf: st.vf, cf: st.cf, q: st.q, sort: st.sort, sel: st.sel >= 0 ? KEYS[st.sel] : "", sc: st.sc, rf: st.rf, ctr: st.ctr })); } catch (e) { }
  }
  function restore() {
    var o = {}; try { o = JSON.parse(localStorage.getItem(SKEY) || "{}") || {}; } catch (e) { }
    st.lv = L0;                                                 // 선별 기준 = 데이터의 기본 단계 하나(화면에서 고르지 않음 — 2026-12-09)
    st.vf = VF.indexOf(o.vf) >= 0 ? o.vf : "rec"; st.ctr = o.ctr === "back" || o.ctr === "hide" ? o.ctr : "";
    st.cf = o.cf && HAS.call(CI, o.cf) ? o.cf : "";
    st.q = typeof o.q === "string" ? o.q.slice(0, 200).toLowerCase() : "";
    st.sort = o.sort === "name" ? "name" : "size";
    st.sc = o.sc === "rest" ? "rest" : "must"; st.rf = o.rf === "all" ? "all" : "todo";
    var k = typeof o.sel === "string" ? KEYS.indexOf(o.sel) : -1; st.sel = k; st.keep = k >= 0;
  }
  function refreshStatus() {                                    // 검토 판정만 다시(대시보드 · 판정 버튼에서 바꾼 뒤)
    $$("#sg-list .sg-row").forEach(function (r) {
      var s = stOf(+r.dataset.i), b = $(".st .badge", r);
      if (b && b.dataset.s !== s) b.replaceWith(rowChip(s, +r.dataset.i));
    });
    $$("#sg-list .sg-famrow .d").forEach(function (d) { var i = +d.dataset.i, s = stOf(i); d.className = "d " + s; d.title = KEYS[i] + " · " + STLAB[s]; });   // 묶음 줄 검토 점
    rstState(); drawFlow(); drawStatus();
  }

  /* ================= ⑧ 판정(버튼 · 단축키 — 대시보드와 같은 저장 · 기록 · 알림) ================= */
  function judge(i, s) {                                        // CHECK · PASS = 이 시트 알림 하나(대시보드 알림은 같은 순간에 닫음 — 그림 전에, 깜빡임 없음). PENDING = 대시보드 알림 그대로
    if (i < 0 || !RK.dash || !RK.dash.judge) return false; var r = RK.dash.judge(i, s); refreshStatus();
    if (stOf(i) === s && s !== "pending") { toast(i, s); var dt = $(".rk-toast"); if (dt) dt.hidden = true; }
    return r;
  }
  function undo() { if (!RK.dash || !RK.dash.undo) return null; var t = $("#sg-toast"); if (t) t.hidden = true; var r = RK.dash.undo(); refreshStatus(); return r; }
  function onKey(e) {
    var t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (!RK.dash || !RK.dash.keyAction) return;
    var a = RK.dash.keyAction(e); if (!a) return;
    e.preventDefault(); e.stopPropagation();                    // 스크롤 모드에서 대시보드 키 처리가 또 받지 않게
    if (a === "undo") { var r = undo(); if (r && SHOWN.indexOf(r.k) >= 0) select(r.k, true); return; }
    if (st.sel < 0) return;
    var i = st.sel; judge(i, a);
    var n = SHOWN.indexOf(i); if (n >= 0 && n + 1 < SHOWN.length) select(SHOWN[n + 1], true);   // 키 판정 = 다음 ITEM(분석 시트와 같음)
  }

  /* ================= [분석에서 보기] ================= */
  var DEST = {                                                  // 판정 → 그 ITEM 이 있는 시트(이동 버튼 · 알림)
    pending: { page: "sec-analysis", lab: "USER 분석", cls: "go-an", ico: "chart" },
    check: { page: "sec-check", lab: "Check +", cls: "go-check", ico: "flag" },
    pass: { page: "sec-pass", lab: "Pass +", cls: "go-pass", ico: "check" } };
  function openSheet(i, from) {                                 // from = 돌아갈 곳 {page, label}(기본 = SenPIA 제안)
    var key = KEYS[i], page = (DEST[stOf(i)] || DEST.pending).page; from = from || { page: "sec-sig", label: "SenPIA 제안" };
    if (page === "sec-analysis") { var sc = MUST && NREST && !MUST[i] ? "rest" : "must"; if (st.sc !== sc || st.rf === "todo" && stOf(i) !== "pending") { st.sc = sc; save(); rescope(); drawRails(); } }   // PENDING = 그 ITEM 의 단계(T 분석 · 그 외)로(2026-12-16)
    var btn = $('.rk-navbtn[data-page="' + page + '"]'); if (btn) btn.click();
    backSet(from.page, from.label, page, i);
    if (RK.dash && RK.dash.goItem) { RK.dash.goItem(page, i); return; }   // 2026-12-16: 검색어로 거르지 않고 전체 목록에서 그 ITEM 으로 찾아감
    var dq = document.getElementById("dq");
    if (dq) { dq.value = key; dq.dispatchEvent(new Event("input", { bubbles: true })); }
  }
  function toast(i, s) {                                        // 판정 뒤 알림: "m0313 → Check + [되돌리기]" (CHECK · PASS 만, 4.5초) — 2026-12-17: [가서 보기] 뺌(다른 시트로 나가라는 유도)
    var D = DEST[s]; if (!D || s === "pending") return;
    var t = $("#sg-toast"); if (!t) { t = el("div", "sg-toast"); t.id = "sg-toast"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite"); $(".sg-page").appendChild(t); }
    t.textContent = ""; t.className = "sg-toast " + D.cls;
    t.appendChild(ico(D.ico)); t.appendChild(el("b", null, KEYS[i])); t.appendChild(el("span", "s", STLAB[s])); t.appendChild(el("span", null, "→ " + D.lab));
    var z = el("button", "z"); z.type = "button"; z.title = "검토 되돌리기 (Z · Ctrl+Z)"; z.appendChild(el("kbd", null, "Z")); z.appendChild(document.createTextNode("되돌리기"));
    z.addEventListener("click", function () { undo(); }); t.appendChild(z);
    t.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(function () { t.hidden = true; }, 4500);
  }
  function openInDash() { if (st.sel >= 0) dtOpen(st.sel, SHOWN, "sig"); }   // 2026-12-17: [… 에서 보기] → [자세히 보기](시트를 옮기지 않고 이 자리에서 크게)

  /* ================= 화면 정리(2026-12-17) =================
     조작부를 쓰이는 곳 옆으로: ① 위 = 얇은 바 하나(단계 · ITEM 검색 · Excel 추출) ② 목록 머리 = 제목 · 정렬 · [⋮](가끔 쓰는 초기화 · 더 거르기), 바로 아래 = 보기 탭(제안 · 유의차 · 전체)
     ③ 근거 패널 머리띠. 기존 요소는 그대로 두고 자리만 옮김(id · 동작 그대로) — CUI = false 면 이전 배치 */
  var CUI = true, CMENU = null;
  function cuiMenu(open) {
    var mb = $("#sg-lmore"), mn = $("#sg-lmenu"); if (!mb || !mn) return;
    if (open === undefined) open = mn.hidden;
    if (!open) { mn.hidden = true; mb.setAttribute("aria-expanded", "false"); if (CMENU) { document.removeEventListener("mousedown", CMENU.out, true); document.removeEventListener("keydown", CMENU.key, true); CMENU = null; } return; }
    var km = $("#sg-lkm"), k0 = $(".sg-kmore"), ex = !!k0 && k0.getAttribute("aria-expanded") === "true";
    if (km) { km.textContent = ex ? "판정별 · 사유 거르기 접기" : "판정별 · 사유로 거르기"; km.hidden = !k0; }
    mn.hidden = false; mb.setAttribute("aria-expanded", "true");
    CMENU = { out: function (e) { if (!mn.contains(e.target) && !mb.contains(e.target)) cuiMenu(false); }, key: function (e) { if (e.key === "Escape") { e.stopPropagation(); cuiMenu(false); mb.focus(); } } };
    document.addEventListener("mousedown", CMENU.out, true); document.addEventListener("keydown", CMENU.key, true);
  }
  /* 위 바의 [Excel 추출] — 왼쪽 메뉴의 #rk-xl 을 대신 누름. 위 바에 이 버튼이 있는 시트를 보는 동안 왼쪽 메뉴의 같은 버튼은 숨김(css .sg-xl-top) */
  var LHD = true, XPRE = LHD ? "×" : "";                     // 2026-12-17 제안 목록 열 머리 · 배수 표기(×5.9 · 기준의 5.9배). false 면 이전
  /* 위 바가 없는 시트(상세 데이터 묶음)에도 같은 자리(오른쪽 위)에 [Excel 추출] — 시트 머리(.ph) 오른쪽 끝(2026-12-17). 이전: 이 시트들에서만 왼쪽 메뉴 아래 */
  function cuiXlRest() { $$(".rk-page").forEach(function (pg) { if ($(".sg-tbx", pg)) return; var ph = $(".ph", pg); if (!ph || ph.parentNode !== pg) return; pg.classList.add("sg-cui"); ph.classList.add("sg-phx"); cuiXl(ph, pg); }); }
  function cuiXl(bar, sec) {
    var x0 = document.getElementById("rk-xl"); if (!x0) return;
    var xb = el("button", "sg-tbtn sg-tbx"); xb.type = "button"; var xi = $("svg", x0); if (xi) xb.appendChild(xi.cloneNode(true)); xb.appendChild(document.createTextNode("Excel 추출")); xb.title = x0.title;
    xb.addEventListener("click", function () { x0.click(); }); bar.appendChild(xb);
    if (sec && "MutationObserver" in window) new MutationObserver(cuiXlSync).observe(sec, { attributes: true, attributeFilter: ["hidden"] });
    cuiXlSync();
  }
  function cuiXlSync() {
    var x0 = document.getElementById("rk-xl"), on = false; if (!x0) return;
    $$(".sg-tbx").forEach(function (b) { b.hidden = !x0._xl; var pg = b.closest(".rk-page"); if (!b.hidden && pg && !pg.hidden) on = true; });
    document.documentElement.classList.toggle("sg-xl-top", on);
  }
  /* 요약 · 분석 · Check + · Pass + 도 같은 틀: 위 얇은 바(단계 · 검색 · Excel 추출) + 패널 머리띠. 분석 묶음은 ITEM 검색(A · B 모두에 걸림)을 위 바로 올리고, A 머리를 B 처럼 두 줄(1줄 = 이름 · 개수, 2줄 = 보기 · 정렬)로 맞춤 */
  function cuiBars() {
    if (!CUI) return;
    var sm = $("#sec-summary"), sb = $("#sg-sumbar");
    if (sm && sb && !sb.classList.contains("sg-topbar")) { sm.classList.add("sg-cui"); sb.classList.add("sg-topbar"); var cp = $(".sg-railcap", sb); if (cp) sb.title = cp.textContent; sb.appendChild(el("span", "sp")); cuiXl(sb, sm); }
    [["sec-analysis", ""], ["sec-check", "CHECK 로 검토한 ITEM 모음"], ["sec-pass", "PASS 로 검토한 ITEM 모음"]].forEach(function (q) {
      var sec = document.getElementById(q[0]), dr = sec && $(".dash-root", sec); if (!sec || !dr || $(".sg-qslot", sec)) return;
      var bar = q[0] === "sec-analysis" ? $("#sg-anbar") : null;
      if (!bar) { bar = el("div", "sg-anbar"); bar.appendChild(el("span", "sg-tnote", q[1])); sec.insertBefore(bar, dr); }
      sec.classList.add("sg-cui"); bar.classList.add("sg-topbar"); bar.setAttribute("role", "toolbar"); bar.appendChild(el("span", "sp"));
      var slot = el("span", "sg-qslot"); bar.appendChild(slot); cuiXl(bar, sec);
      var mo = null, dock = function () {
        var oa = $(".pane-head .odock-a", sec); if (!oa) return false;
        var hd = oa.parentNode, oq = $(".oq", oa); if (oq) slot.appendChild(oq);
        if (!hd.classList.contains("ah2")) { hd.classList.add("ah2"); var br = el("span", "ah-break"); br.setAttribute("aria-hidden", "true"); hd.appendChild(br); }
        if (mo) { mo.disconnect(); mo = null; } return true;
      };
      if (!dock() && "MutationObserver" in window) { mo = new MutationObserver(dock); mo.observe(sec, { childList: true, subtree: true }); }   // 화면은 처음 볼 때 만들어짐 → 생기면 한 번 옮기고 끝
    });
  }
  function cuiInit() {
    if (!CUI) return;
    var sec = $("#sec-sig"), flow = $("#sg-flow"), fr = $(".sg-filters"), q0 = $(".sg-fq"), lp = $(".sg-listpane"), lh = $(".sg-lhead"), card = $("#sg-card"), rst = $("#sg-rst"), fold = $("#sg-fold");
    if (!sec || !flow || !fr || !q0 || !lp || !lh || !card || !rst || !fold) return;
    sec.classList.add("sg-cui");
    var bar = el("div", "sg-topbar"); bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "단계 · 찾기 · 내보내기");
    flow.parentNode.insertBefore(bar, flow); bar.appendChild(flow); bar.appendChild(el("span", "sp")); bar.appendChild(q0);
    cuiXl(bar, sec);
    var mb = el("button", "sg-lmore", "⋮"); mb.type = "button"; mb.id = "sg-lmore"; mb.title = "목록 옵션 — 초기화 · 더 거르기"; mb.setAttribute("aria-label", "목록 옵션"); mb.setAttribute("aria-haspopup", "menu"); mb.setAttribute("aria-expanded", "false");
    var mn = el("div", "sg-lmenu"); mn.id = "sg-lmenu"; mn.setAttribute("role", "menu"); mn.hidden = true;
    mn.appendChild(el("div", "h", "목록")); mn.appendChild(rst); mn.appendChild(fold); mn.appendChild(el("div", "h", "더 거르기"));
    var km = el("button", "sg-lmi", "판정별 · 사유로 거르기"); km.type = "button"; km.id = "sg-lkm"; km.title = "판정별 개수 탭 · 사유 메뉴를 보기 탭 줄에 펼침";
    km.addEventListener("click", function () { var k = $(".sg-kmore"); cuiMenu(false); if (k) k.click(); }); mn.appendChild(km);
    mb.addEventListener("click", function () { cuiMenu(); });
    fold.addEventListener("click", function () { cuiMenu(false); });
    rst.addEventListener("click", function () { setTimeout(function () { if (!rst.classList.contains("arm")) cuiMenu(false); }, 0); });   // 첫 누름(확인 대기)엔 열어 둠
    lh.appendChild(mb); lh.appendChild(mn);
    var tabs = el("div", "sg-ltabs"); tabs.appendChild(fr); lp.insertBefore(tabs, lh.nextSibling);
    var b0 = $("#sg-blocks > .sg-blk"); if (b0 && !$(".sg-filters", b0)) b0.classList.add("sg-cui-empty");
    var ch = el("div", "sg-chead"); ch.appendChild(el("b", null, "근거")); ch.appendChild(el("span", null, "고른 ITEM 의 판정 근거")); card.insertBefore(ch, card.firstChild);
  }

  /* ================= 자세히 보기(2026-12-17) =================
     다른 시트로 옮기지 않고, 분석 시트 서머리 카드와 같은 그림(RK.dash.xl.card — Map · 차이 Map · 두 조건 반응 · M - Item · Dist.)을 화면 위에 크게 띄움(보기 전용 그림).
     안에서 판정(버튼 · 1 2 3 키, 키 판정 = 다음 ITEM) · 이전 / 다음(← → · ↑ ↓) · 닫기(Esc · 바깥 누름). SenPIA 제안에서 열면 뒤의 목록 선택도 같이 따라감.
     도구(타점 제외 · 박스 · auto-filter)가 필요하면 아래 작은 링크로 분석 시트에 */
  var DT = null, DT_W = 640, DT_ZMAX = 1.9;
  function dtOpen(i, order, from) {
    if (i == null || i < 0 || !RK.dash || !RK.dash.xl || !RK.dash.xl.card) return;
    if (!DT) { var o = el("div", "sg-dt"); o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", "ITEM 자세히 보기"); o.tabIndex = -1;
      var bx = el("div", "bx"), hd = el("div", "hd"), bd = el("div", "bd"), ft = el("div", "ft"); bx.appendChild(hd); bx.appendChild(bd); bx.appendChild(ft); o.appendChild(bx);
      o.addEventListener("mousedown", function (e) { if (e.target === o) dtClose(); });
      document.body.appendChild(o); DT = { el: o, hd: hd, bd: bd, ft: ft, last: document.activeElement, seq: 0 };
      document.addEventListener("keydown", dtKey, true); window.addEventListener("resize", dtResize); }
    DT.i = i; DT.order = (order && order.length ? order : [i]).slice(); if (DT.order.indexOf(i) < 0) DT.order.unshift(i); DT.from = from || "sig"; dtDraw(); DT.el.focus();
  }
  function dtClose() { if (!DT) return; document.removeEventListener("keydown", dtKey, true); window.removeEventListener("resize", dtResize); var l = DT.last; DT.el.remove(); DT = null; try { if (l && l.focus) l.focus(); } catch (e) { } }
  function dtStep(d) { if (!DT) return; var n = DT.order.indexOf(DT.i) + d; if (n < 0 || n >= DT.order.length) return; DT.i = DT.order[n]; if (DT.from === "sig" && SHOWN.indexOf(DT.i) >= 0) select(DT.i, true); dtDraw(); }
  function dtResize() { clearTimeout(dtResize.t); dtResize.t = setTimeout(function () { if (DT) dtDraw(); }, 150); }
  function dtKey(e) {
    if (!DT) return; var t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); dtClose(); return; }
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); dtStep(1); return; }
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); dtStep(-1); return; }
    var a = RK.dash.keyAction ? RK.dash.keyAction(e) : null; e.stopPropagation(); if (!a) return; e.preventDefault();   // 뒤의 시트가 키를 또 받지 않게
    if (a === "undo") { var r = undo(); if (r && DT.order.indexOf(r.k) >= 0) { DT.i = r.k; if (DT.from === "sig" && SHOWN.indexOf(r.k) >= 0) select(r.k, true); } dtDraw(); return; }   // 되돌린 ITEM 으로 돌아감
    if (a === "pending" || a === "check" || a === "pass") { dtJudge(a); if (DT.order.indexOf(DT.i) + 1 < DT.order.length) dtStep(1); }
  }
  function dtJudge(s) { if (!DT || !RK.dash.judge) return; RK.dash.judge(DT.i, s); refreshStatus(); var dt0 = $(".rk-toast"); if (dt0) dt0.hidden = true; dtFoot(); }
  function dtFoot() {
    var i = DT.i, ft = DT.ft, cur = stOf(i); ft.textContent = ""; var jg = el("span", "jg"); jg.setAttribute("role", "group"); jg.setAttribute("aria-label", "검토");
    [["pending", "1"], ["check", "2"], ["pass", "3"]].forEach(function (q) { var b = el("button", "st " + q[0] + (cur === q[0] ? " on" : "")); b.type = "button"; b.setAttribute("aria-pressed", String(cur === q[0])); b.appendChild(el("kbd", null, q[1])); b.appendChild(document.createTextNode(STLAB[q[0]])); b.title = STLAB[q[0]] + " 로 검토 (단축키 " + q[1] + " — 키로 검토하면 다음 ITEM 으로)";
      b.addEventListener("click", function () { dtJudge(q[0]); }); jg.appendChild(b); });
    ft.appendChild(jg); var lk = el("span", "lk");
    if (DT.from !== "sig") { var a1 = el("button", null, "SenPIA 제안에서 보기"); a1.type = "button"; a1.title = "제안 목록에서 이 ITEM 의 근거 보기"; a1.addEventListener("click", function () { dtClose(); sumGo(i); }); lk.appendChild(a1); }
    var a2 = el("button", null, "분석 시트에서 도구로 보기 ↗"); a2.type = "button"; a2.title = "타점 제외 · 박스 선택 · auto-filter 같은 도구는 분석 시트에 있습니다 — " + (DEST[cur] || DEST.pending).lab + " 시트의 이 ITEM 으로 이동";
    a2.addEventListener("click", function () { var fr = DT.from === "sig" ? null : { page: "sec-summary", label: "요약" }; dtClose(); openSheet(i, fr); }); lk.appendChild(a2); ft.appendChild(lk);
  }
  function dtDraw() {
    var i = DT.i, J0 = level(L0), v = J0.vd[i], n = DT.order.indexOf(i), hd = DT.hd, bd = DT.bd, seq = ++DT.seq; hd.textContent = "";
    hd.appendChild(el("b", "k", KEYS[i])); var vc = el("span", "vd"); vc.style.setProperty("--vc", "var(" + VI[v].v + ")"); vc.textContent = VI[v].lab + (v >= 3 ? " " + times(J0.best[i], 1) : ""); hd.appendChild(vc);
    var nv = el("span", "nv"), pv = el("button", null, "‹"), nx = el("button", null, "›"), cl = el("button", "x", "×"); pv.type = nx.type = cl.type = "button";
    pv.title = "이전 ITEM (←)"; nx.title = "다음 ITEM (→)"; cl.title = "닫기 (Esc)"; pv.setAttribute("aria-label", "이전 ITEM"); nx.setAttribute("aria-label", "다음 ITEM"); cl.setAttribute("aria-label", "닫기");
    pv.disabled = n <= 0; nx.disabled = n >= DT.order.length - 1; pv.addEventListener("click", function () { dtStep(-1); }); nx.addEventListener("click", function () { dtStep(1); }); cl.addEventListener("click", dtClose);
    nv.appendChild(el("span", "ps", (n + 1) + " / " + DT.order.length)); nv.appendChild(pv); nv.appendChild(nx); nv.appendChild(cl); hd.appendChild(nv);
    dtFoot();
    var H0 = 0, W0 = 0, old = $(".fr", bd); if (old) { var or0 = old.getBoundingClientRect(); H0 = or0.height; W0 = or0.width; } bd.textContent = ""; var wait = el("div", "wait", "그리는 중…"); if (H0) { wait.style.height = H0 + "px"; wait.style.width = W0 + "px"; } bd.appendChild(wait);
    RK.dash.xl.load([i]).then(function () {
      if (!DT || DT.seq !== seq) return;
      var nw = window.innerWidth < 700, z0 = Math.min(DT_ZMAX, (window.innerWidth * .96 - (nw ? 24 : 52)) / DT_W, (window.innerHeight - 190) / 520), z = Math.max(nw ? .5 : .8, z0), dpr = window.devicePixelRatio || 1, S = Math.min(4, Math.max(2, Math.ceil(Math.max(z, nw ? 1 : 0) * dpr)));   // 좁은 화면(휴대폰): 폭에 맞춰 줄임(손가락으로 확대해도 선명하게 배율은 유지)
      var cv = RK.dash.xl.card(i, DT_W, S, "boxed"); if (!cv) { wait.textContent = "그리지 못했습니다"; return; }
      cv.style.width = Math.round(cv.width / S * z) + "px"; cv.style.height = "auto"; cv.setAttribute("role", "img"); cv.setAttribute("aria-label", KEYS[i] + " — Map · 차이 Map · 반응 · M - Item · Dist.");
      var pad = Math.max(0, (cv.width / S - DT_W) / 2), fr = el("div", "fr");   // 복사 그림용 흰 액자는 잘라 냄(다크에서 흰 띠가 됨) — 카드만 보이게
      fr.style.width = Math.round(DT_W * z) + "px"; fr.style.height = Math.round((cv.height / S - 2 * pad) * z) + "px"; fr.style.borderRadius = Math.round(12 * z) + "px";
      cv.style.margin = "-" + (pad * z).toFixed(1) + "px 0 0 -" + (pad * z).toFixed(1) + "px"; fr.appendChild(cv);
      bd.textContent = ""; bd.appendChild(fr);
    }).catch(function (e) { if (DT && DT.seq === seq) wait.textContent = "그리지 못했습니다"; if (window.console) console.warn("[자세히 보기] " + KEYS[i], e); });
  }

  /* ================= 시작 ================= */
  function fail(msg) {
    var m = $("#sg-msg"); if (m) { m.textContent = msg; m.hidden = false; }
    var b = $("#sg-blocks"); if (b) b.hidden = true;
    var fw = $("#sg-flow"); if (fw) fw.hidden = true;
    RK.viewScope = null;
    var t = $("#sg-meta"); if (t) t.textContent = "";
    if (window.console) console.warn("[sigscreen] " + msg);
  }
  function init() {
    try { xlBind(); } catch (e) { if (window.console) console.error(e); }   // Excel 추출 버튼은 맨 먼저 — 아래 화면 준비 중 하나가 실패해도 버튼은 보임(2026-12-15)
    restore(); J = level(st.lv);
    seg($("#sg-f-lv"), LVIDS.map(function (id) { return [id, LV[id].label, basisTip(id)]; }), function () { return st.lv; }, function (v) { st.lv = v; });
    $$("#sg-f-lv button").forEach(function (b, n) {             // 민감도 = 막대 3개 중 켜진 수(엄격 1 · 표준 2 · 민감 3)
      var ic = el("span", "sg-lvic"); ic.setAttribute("aria-hidden", "true");
      for (var k = 0; k < LVIDS.length; k++) { var bar = el("i", k <= n ? "on" : null); bar.style.height = (4 + 8 * k / Math.max(1, LVIDS.length - 1)) + "px"; ic.appendChild(bar); }
      b.insertBefore(ic, b.firstChild);
    });
    seg($("#sg-f-v"), [["rec", "제안", "강한 차이 + 차이 있음 중 묶음마다 상위 " + REC_FAM + "개"], ["4", "강함", VI[4].lab], ["3", "유의", VI[3].lab], ["2", "경계", VI[2].lab], ["1", "없음", VI[1].lab], ["0", "불가", VI[0].lab], ["all", "전체", "모든 ITEM"]],
      function () { return st.q ? "" : st.vf; }, function (v) { st.vf = v; st.q = ""; $("#sg-f-q").value = ""; });
    var lvf = $("#sg-f-lv"); if (lvf && lvf.parentNode) lvf.parentNode.hidden = true;   // 민감도 버튼 숨김(기준 = 판정 카드 [자세히] 표)
    (function () {                                               // 한 줄 배치: 판정 알약 | 사유(작은 메뉴) | 검색
      var fr = $(".sg-filters"), kp = $("#sg-kpis"), cfl = $("#sg-f-c").parentNode, q0 = $(".sg-fq");
      if (fr && kp && q0) fr.insertBefore(kp, q0);
      cfl.hidden = true;
      var sl = el("select", "sg-csel"); sl.id = "sg-f-cs"; sl.setAttribute("aria-label", "사유(걸린 지표)로 거르기");
      [["", "사유 전체"]].concat(COMP.map(function (c) { return [c, c + " " + CN[c]]; })).forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; sl.appendChild(op); });
      sl.addEventListener("change", function () { st.cf = sl.value; changed(); });
      var w = el("label", "sg-fl sg-fc"); w.appendChild(ico("sieve")); w.appendChild(sl); fr.insertBefore(w, q0);
      var cs = el("select", "sg-csel"); cs.id = "sg-f-ctr"; cs.setAttribute("aria-label", "센터형 ITEM 보기 방식");   // 센터형(2026-12-16): 판정은 그대로, 보는 순서만
      cs.title = "센터형 = 튀는 슬롯의 절반 이상이 센터 원(원판 지름의 " + Math.round(SW_CTR_D * 100) + "%) 안인 ITEM — 판정은 그대로";
      [["", "센터형 보기"], ["back", "센터형 뒤로"], ["hide", "센터형 빼기"]].forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; cs.appendChild(op); });
      cs.value = st.ctr || ""; cs.addEventListener("change", function () { st.ctr = cs.value; changed(); });
      var w2 = el("label", "sg-fl sg-fc"); w2.appendChild(cs); fr.insertBefore(w2, q0); if (isXY()) { w2.hidden = true; st.ctr = ""; }
    })();
    seg($("#sg-f-c"), [["", "전체"]].concat(COMP.map(function (c) { return [c, CN[c], CDESC[c]]; })), function () { return st.cf; }, function (v) { st.cf = v; });
    seg($("#sg-f-sort"), [["size", TERM_SORT], ["name", "이름순"]], function () { return st.sort; }, function (v) { st.sort = v; });
    var q = $("#sg-f-q"); q.value = st.q;
    var qt = 0; q.addEventListener("input", function () { clearTimeout(qt); qt = setTimeout(function () { st.q = q.value.trim().toLowerCase(); changed(); }, 150); });
    $("#sg-tk2-lab").textContent = "강함 " + STRONG + "배";
    var sm0 = $(".sg-num > summary"); if (sm0) sm0.textContent = "판정 수치";   // [자세히 보기] 버튼과 헷갈리지 않게(2026-12-17)
    [["sec-check", "모음", "Check + — CHECK 로 검토한 ITEM 이 모이는 곳(검토 흐름에서 꼭 들르지 않아도 됩니다)"], ["sec-pass", "모음", "Pass + — PASS 로 검토한 ITEM 이 모이는 곳(검토 흐름에서 꼭 들르지 않아도 됩니다)"]].forEach(function (q) {   // 왼쪽 메뉴: 모아 보는 곳이라는 설명(2026-12-17)
      var nb = $('.rk-navbtn[data-page="' + q[0] + '"]'), lb = nb && $(".lbl", nb); if (!lb || $(".sg-navsub", lb)) return; lb.appendChild(el("small", "sg-navsub", q[1])); nb.title = q[2]; });
    var mk = $(".sg-mkey"); if (mk) { mk.title = "막대 칸 = 기준 대비 배수 단계(확실한 최소 크기 기준) — 그 배수 이상이면 칸이 켜짐"; $$(":scope > span", mk).forEach(function (x) { x.hidden = true; }); mk.appendChild(el("span", "sg-mkt", "막대 칸 = 기준 대비 " + msteps().map(function (x) { return "×" + x; }).join(" · ") + " 단계")); }
    var lci = $("#sg-lci"); if (lci) { COMP.forEach(function (c) { lci.appendChild(cico(c, null, CN[c] + (CDESC[c] ? " — " + CDESC[c] : ""))); });
      lci.title = "지표 " + NC + "개: " + COMP.map(function (c) { return CN[c]; }).join(" · "); }   // 목록 머리: 지표 아이콘 5개
    if (LHD && lci && lci.parentNode) { var lh0 = lci.parentNode.children; lci.parentNode.classList.add("sg-lhd");   // 2026-12-17 열 머리(펼친 목록에서도 보임): 무엇의 칸인지 글자로
      if (lh0[0]) { lh0[0].textContent = "ITEM"; lh0[0].appendChild(el("small", null, "묶음 · 이름")); } if (S.design === "xy") { var e0 = TERM_E.charAt(0), f0 = TERM_F.charAt(0); lci.classList.add("sg-lhd-t"); lci.insertBefore(el("small", null, COMP.map(function (c) { return c === "H" ? e0 : c === "V" ? f0 : e0 + "×" + f0; }).join(" · ")), lci.firstChild); lci.insertBefore(el("b", null, "반응"), lci.firstChild); }
      if (lh0[2]) { lh0[2].textContent = "크기"; lh0[2].appendChild(el("small", null, "기준 대비 배수")); } if (lh0[3]) lh0[3].textContent = "검토"; }
    tip = el("div", "sg-tip"); tip.setAttribute("role", "tooltip"); document.body.appendChild(tip);
    document.addEventListener("scroll", tipHide, true);         // 본문이 움직이면 도움말 상자 닫기
    $("#sg-list").addEventListener("keydown", function (ev) {
      if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return; ev.preventDefault();
      var n = SHOWN.indexOf(st.sel), m = Math.max(0, Math.min(SHOWN.length - 1, n + (ev.key === "ArrowDown" ? 1 : -1)));
      if (SHOWN.length) select(SHOWN[m], true);
    });
    $("#sg-go").addEventListener("click", openInDash);
    $("#sg-fold").addEventListener("click", foldReset); $("#sg-rst").addEventListener("click", rstClick);
    try { cuiInit(); } catch (e) { if (window.console) console.error(e); }
    $$("#sg-judge [data-sgpick]").forEach(function (b) { b.addEventListener("click", function () { judge(st.sel, b.dataset.sgpick); }); });
    $("#sec-sig").addEventListener("keydown", onKey);
    [["#sg-a1-a", "a"], ["#sg-a1-b", "b"], ["#sg-a1-d", "d"]].forEach(function (a) {
      var cv = $(a[0]); cv.addEventListener("pointermove", function (ev) { a1Cell(ev, cv, a[1]); }); cv.addEventListener("pointerleave", tipHide);
    });
    if ("ResizeObserver" in window) {
      var aw = -1; new ResizeObserver(function () { var w = $("#sg-a1").clientWidth; if (w !== aw) { aw = w; a1Draw(); } }).observe($("#sg-a1"));
      new ResizeObserver(stick).observe($("#sg-card"));
    }
    window.addEventListener("resize", stick);
    new MutationObserver(function () { a1Draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    RK.onSave(function () { if (!pend) { pend = true; requestAnimationFrame(function () { pend = false; refreshStatus(); }); } });

    (function () {                                               // 분석 시트 머리: 같은 단계 줄 + 도착 안내. 뷰 필터 = 보기 범위
      var an = $("#sec-analysis"), dr = $("#dash-root"); if (!an || !dr || $("#sg-anbar")) return;
      var bar = el("div", "sg-anbar"); bar.id = "sg-anbar";
      var r = el("div", "sg-flow sg-rail"); r.id = "sg-rail-an"; r.setAttribute("role", "group"); r.setAttribute("aria-label", "단계: 1 제안 → 2 " + (MUST ? "T 분석 → 3 그 외" : "분석")); bar.appendChild(r);
      var a = el("div", "sg-arrive"); a.id = "sg-arrive"; a.setAttribute("role", "status"); a.hidden = true; bar.appendChild(a);
      an.insertBefore(bar, dr);
    })();
    ["sec-analysis", "sec-check", "sec-pass"].forEach(function (id) {   // 분석 · Check + · Pass + 머리 = SenPIA 제안과 같은 줄(이름 + 아이콘 · ITEM 수 · gA vs gB, 2026-12-10)
      var sec = document.getElementById(id), nb = $('.rk-navbtn[data-page="' + id + '"]'); if (!sec || $(".sg-hd", sec)) return;
      var hd = el("div", "ph sg-hd"), h = el("h2", null, sec.dataset.title || ""); h.setAttribute("aria-hidden", "true");   // 읽기 머리글은 기존 숨김 h2 가 맡음
      var ic = nb && $("svg.ico", nb); if (ic) { var c = ic.cloneNode(true); c.setAttribute("class", "sgchip"); c.removeAttribute("id"); h.appendChild(c); }
      hd.appendChild(h);
      var mp = el("p", "sg-meta sg-mpills"); mp.appendChild(el("span", null, "ITEM " + fmtN(NM))); mp.title = $("#sg-meta") ? $("#sg-meta").title : ""; hd.appendChild(mp);
      var g = el("span", "sg-grp"); g.title = GA + " · " + GB + " — Map 제목 · 분포 색";
      var ga = el("span"); ga.appendChild(el("i", "ga")); ga.appendChild(document.createTextNode(GA)); g.appendChild(ga);
      g.appendChild(el("span", "vs", "vs"));
      var gb = el("span"); gb.appendChild(el("i", "gb")); gb.appendChild(document.createTextNode(GB)); g.appendChild(gb); hd.appendChild(g);
      sec.insertBefore(hd, sec.firstChild);
    });
    (function () {                                               // 요약 시트 머리: 0단계 안내 + 같은 단계 줄(2026-12-10)
      var sm = $("#sec-summary"), bl = sm && $(".rk-blocks", sm); if (!bl || $("#sg-sumbar")) return;
      var bar = el("div", "sg-anbar sg-sumbar"); bar.id = "sg-sumbar";
      var cap = el("div", "sg-railcap"); cap.appendChild(el("span", "k", "지금 0단계"));
      cap.appendChild(el("span", null, "Sweet Tile 제안 · 묶음별 반응으로 전체를 훑어봅니다. 다음은 "));
      cap.appendChild(el("b", null, "① SenPIA 제안"));
      cap.appendChild(el("span", null, " — 자동 선별이 고른 ITEM 을 확인합니다."));
      bar.appendChild(cap);
      var r = el("div", "sg-flow sg-rail"); r.id = "sg-rail-sum"; r.setAttribute("role", "group"); r.setAttribute("aria-label", "단계: 0 요약 → 1 제안 → 2 " + (MUST ? "T 분석 → 3 그 외" : "분석")); bar.appendChild(r);
      sm.insertBefore(bar, bl);
    })();
    try { sumPanel(); } catch (e) { if (window.console) console.error(e); }
    $("#sg-flow").classList.add("sg-rail");
    try { cuiBars(); cuiXlRest(); } catch (e) { if (window.console) console.error(e); }
    RK.sigStage = function () { return MUST && NREST && st.sc === "rest" ? "rest" : "must"; };   // 분석 시트 단계(2026-12-16: 단계별 기본 정렬용)
    RK.viewScope = scopeOk; RK.viewScopeNote = function () {   // 분석 시트 개수 줄 안내(2026-12-14): 지금 단계에서 판정 불가로 뺀 개수
      var n = 0, rest = MUST && NREST && st.sc === "rest"; for (var i = 0; i < NM; i++) if (noVerdict(i) && !J.rec[i] && (!MUST || (rest ? !MUST[i] : !!MUST[i]))) n++;
      return n ? " · 판정 불가 " + fmtN(n) + "개 제외" : ""; };
    rescope(); RK.analysisPill = anPillVal;
    var J0 = level(L0), badge = $(".rk-navbtn .sg-ckn"); if (badge) badge.textContent = String(J0.nrec);
    var made = S.made ? String(S.made).replace("T", " ").slice(0, 16) : "", meta = $("#sg-meta");
    meta.textContent = ""; meta.classList.add("sg-mpills");
    meta.appendChild(el("span", null, "ITEM " + NM.toLocaleString("en-US")));
    if (SCOPE) { var sp = el("span", "sg-scope", "판정 = T " + nIn().toLocaleString("en-US")); sp.title = "must.js T ITEM 만 판정 — 나머지 " + (NM - nIn()).toLocaleString("en-US") + "개는 '판정 안 함'(선별 도구를 --must-only 없이 돌리면 전체 판정)"; meta.appendChild(sp); }
    // 짝(같은 슬롯 짝 수) 알약은 2026-12-10 뺌 — 수는 머리 도움말(meta.title)에만
    if (!$("#sg-grp")) {
      var gp = el("span", "sg-grp"); gp.id = "sg-grp"; gp.title = GA + " 비교군 · " + GB + " 대조군 — 이 시트의 Map 제목 · 분포 색";
      var ga = el("span"); ga.appendChild(el("i", "ga")); ga.appendChild(document.createTextNode(GA)); gp.appendChild(ga);
      gp.appendChild(el("span", "vs", "vs"));
      var gb = el("span"); gb.appendChild(el("i", "gb")); gb.appendChild(document.createTextNode(GB)); gp.appendChild(gb);
      meta.after(gp);
    }
    meta.title = "유의차 자동 선별 · " + GA + " 비교군 / " + GB + " 대조군" + (S.pairs != null ? " · 같은 슬롯 짝 " + S.pairs.toLocaleString("en-US") + "개" : "") + (made ? " · 계산 " + made : "");
    ready = true; if (RK.dash && RK.dash.stageSort) RK.dash.stageSort();
    refresh();
  }
  function sideChip(ok, msg) {                                  // 사이드바 아래: sig.js + 점(초록 = 데이터와 짝 맞음 · 빨강 = 못 읽음/안 맞음)
    var side = document.getElementById("rk-side"); if (!side || $(".sg-sidechip", side)) return;
    var c = el("button", "sg-sidechip" + (ok ? " ok" : " bad")); c.type = "button";
    c.appendChild(ico("sheet")); c.appendChild(el("span", "n", "sig.js")); c.appendChild(el("i", "d"));
    c.title = ok ? "선별 결과(sig.js) — 지금 데이터와 짝 맞음 · 누르면 SenPIA 제안" : msg;
    c.setAttribute("aria-label", c.title);
    c.addEventListener("click", function () { var b = $('.rk-navbtn[data-page="sec-sig"]'); if (b) b.click(); });
    var anchor = document.getElementById("rk-diag"); (anchor && anchor.parentNode || side).insertBefore(c, anchor || null);   // 폭 진단이 [⚙ 더보기] 안으로 옮겨졌으면 그 옆
  }
  var start = RK.start;
  function renameSheets() {                                     // 선별 결과가 있을 때 짝 이름: SenPIA 제안 → USER 분석(기존 body.html 은 그대로 "분석")
    var sec = document.getElementById("sec-analysis"), nb = $('.rk-navbtn[data-page="sec-analysis"]');
    if (sec) sec.dataset.title = "USER 분석";
    if (nb) { var ic = $("svg.ico", nb); if (ic) ic.innerHTML = '<circle cx="9" cy="7.5" r="3.5"/><path d="M2.5 20c.7-3.6 3.3-5.8 6.5-5.8 1.2 0 2.3.3 3.2.8"/><circle cx="17" cy="15.5" r="3"/><path d="M19.2 17.7L21.5 20"/>';   // 사람 + 돋보기 = 사용자가 직접 분석(SenPIA 제안 = 반짝임)
      var lb = $(".lbl", nb); if (lb) lb.textContent = "USER 분석"; nb.title = "USER 분석 (SenPIA가 제안하지 않은 ITEM 을 직접 검토)"; }
  }
  RK.start = function () {
    if (RK.sig) try { renameSheets(); } catch (e) { }
    var r = start.apply(this, arguments);
    try { sideChip(!!RK.sig, RK.sigErr || "선별 결과가 없습니다."); } catch (e) { }
    if (!RK.sig) fail(RK.sigErr || "선별 결과가 없습니다.");
    else try { init(); } catch (e) { fail("선별 결과를 보여 주지 못했습니다: " + e.message); if (window.console) console.error(e); }
    return r;
  };
  function idx(key) { return KEYS.indexOf(key); }
  window.SGS = {                                                // 시험 · 디버그용(계산 없음 — 읽기 · 화면 조작만. a1 은 그림과 같은 계산)
    state: st, ready: function () { return ready; },
    counts: function (id) { return level(id || st.lv).cnt.slice(); },
    shown: function () { return SHOWN.map(function (i) { return KEYS[i]; }); },
    select: function (key) { var i = idx(key); if (i >= 0) select(i, true); return i; },
    statusOf: function (key) { var i = idx(key); return i >= 0 ? stOf(i) : null; }, open: openInDash,
    judge: function (key, s) { return judge(idx(key), s); }, undo: undo,
    line: function (key) { var i = idx(key); return i >= 0 ? badgeText(i, level(L0)) : null; },
    a1: function (key) { var i = idx(key); return a1Rows(i).then(function (R) { var o = a1Calc(i, R); return { cntA: o.cntA, cntB: o.cntB, nA: o.nA, nB: o.nB, inA: o.inA, inB: o.inB, outA: o.outA, outB: o.outB, sq: o.sq, fence: o.fence }; }); }
  };
})();
