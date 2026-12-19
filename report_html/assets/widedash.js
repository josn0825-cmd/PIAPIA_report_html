/* widedash.js — 대규모(metric 수천 개) 분석 대시보드. 카드 = partition × metric(예: 16 × 2,188 = 35,008장), A·B 가상 스크롤.
   데이터: #mx-manifest(목차·스칼라 통계만) + frame 청크(슬롯 공통 열 + 구분인자별 S02 x) + metric 묶음 청크(필요할 때만 로드, LRU).
   행 = 슬롯(partition·group·slot_x·slot_y). 구분인자 반복 행은 빌드에서 1행으로 합쳐짐(평가항목 값 동일).
   청크 위치: 파일(<script src>) 또는 HTML 인라인(<script type="application/octet-stream" id="mxc-…">).
   셸 계약(window.RK)은 최종 가이드 4.2 와 같다. shell.js 다음, RK.start() 앞에 로드. */
(function () {
  "use strict";
  var RK = window.RK, $ = RK.$, $$ = RK.$$;
  var M = window.MX_MANIFEST || JSON.parse($("#mx-manifest").textContent), C = M.chunks;   // 외부 data/manifest.js 우선, 없으면 내장
  var NP = M.partitions.length, NM = M.metrics.length, NULL16 = 65535, GR = M.groups;
  /* ITEM 모드: partition 이 1개 = 모든 ITEM 이 같은 슬롯 좌표계(사내 구조: 사내 partition 1개 = 평가 ITEM 1개 → 여기선 metric 이 ITEM).
     카드 = ITEM. partition 표시(카드 머리 · 필터 · 정렬 · 간략 막대 · 산점 문구)는 숨김. partition 이 여러 개면 기존 동작 그대로 */
  var ONEP = NP === 1;
  /* 선별 결과(sig.js → sigscreen.js 가 시작 전에 만든 RK.sig, ITEM 모드만): 있으면 패턴차 대신 유의차(판정 · 순서)를 쓴다. 없으면 모두 지금 식.
     SL = 표준 단계 결과(vd 판정 0–4 · best · est · ord · pos · rank) */
  var SIG = ONEP && RK.sig && RK.sig.n === NM ? RK.sig : null, SL = SIG ? SIG.level(SIG.L0) : null;
  var XYR = !!(SIG && SIG.xyOn && SIG.xyEl);                    // 반응 판정(2026-12-17): X - Item(sc1) 자리에 두 조건의 반응 곡선 한 쌍(SIG.xyEl) — 탭 id · 저장값은 그대로 sc1
  var SG_CHIP = '<svg class="sgchip" viewBox="0 0 20 20" aria-hidden="true"><path class="r" d="M5.8 5.8h2.8v8.4H5.8z"/><path class="g" d="M8.6 5.8h2.8v8.4H8.6z"/><path class="b" d="M11.4 5.8h2.8v8.4h-2.8z"/><rect x="5" y="5" width="10" height="10" rx="2"/><path d="M7.5 1.5V5M10 1.5V5M12.5 1.5V5M7.5 15v3.5M10 15v3.5M12.5 15v3.5M1.5 7.5H5M1.5 10H5M1.5 12.5H5M15 7.5h3.5M15 10h3.5M15 12.5h3.5"/></svg>';   // SenPIA 아이콘(칩, 변마다 다리 3개, 가운데 R · G · B 세 줄) — 트리의 추천 수 앞
  function sigIc(v) { return '<span class="sg-ic" style="color:var(' + SIG.VI[v].v + ')" aria-hidden="true">' + SIG.VI[v].ic + "</span>"; }
  function pLab(p, sep) { return ONEP ? "" : M.partitions[p].id + (sep || ""); }   // 문구용 partition 이름(ITEM 모드면 빈 문자열)
  var esc = RK.esc;
  function fmt(v) { return v === null || v === undefined || isNaN(v) ? "—" : (Math.abs(v) >= 1000 ? v.toFixed(0) : String(+(+v).toPrecision(4))); }

  /* ================= 이벤트 · 상태 저장소 =================
     상태를 바꾸는 곳은 저장소 메서드뿐. 저장소는 "바뀌었다"만 알리고(Emitter), 화면 갱신은 Refresher(갱신 표)가 맡는다 */
  function Emitter() { this.h = {}; this.tags = {}; }          // tags = 이벤트별 리스너 꼬리표(등록 순서 계측 · debug().listeners)
  Emitter.prototype.on = function (type, fn, tag) { (this.h[type] = this.h[type] || []).push(fn); (this.tags[type] = this.tags[type] || []).push(tag || "?"); return this; };
  Emitter.prototype.emit = function (type, ev) { var a = this.h[type]; if (a) for (var i = 0; i < a.length; i++) a[i](ev || {}); };   // 등록 순서대로 동기 실행

  /* 대시보드 저장 상태(localStorage "rk-wdash:<id>"). 읽기 = data(별칭 dstate), 쓰기 = set(patch) → 바뀐 키만 저장 + "change" { keys } 알림 */
  function DashStore(key, bus) { this.key = key; this.bus = bus; this.data = DashStore.defaults(); this.load(); }
  DashStore.KEY = "rk-wdash:" + ((document.querySelector('meta[name="rk-report-id"]') || {}).content || "sample");   // 리포트별 저장 키
  DashStore.defaults = function () {
    return { tab: "grids", sort: "pm", sortS: {}, q: "", part: "", fac: "", st: {}, af: true, exS: {}, exG: [], aWidth: "", scale: "clamp", mode: "raw", dmap: true, dplot: true,
      amode: "full", fsub: "cards", bsub: "tree", node: "", topen: [], tchk: false, tfold: false, tclu: false, tsort: "score", tq: "" };   // A 보기: 전수/간략 · 전수 하위(서머리카드/리스트) · 간략 하위(트리/서머리카드) · 선택 노드 · 펼친 노드 · 칩 · 정렬 · 검색
  };
  DashStore.ONE_OF = { sort: ["pm", "mp", "drank", "status"], tab: ["grids", "sc1", "sc2", "ec3"].concat(SIG ? ["sig"] : []), scale: ["clamp", "quantile", "z"], mode: ["raw", "tile"],
    amode: ["full", "brief"], fsub: ["cards", "list"], bsub: ["tree", "cards"], tsort: ["score", "name"] };   // 허용값 밖 → 기본값
  DashStore.TYPES = { dmap: "boolean", dplot: "boolean", tchk: "boolean", tfold: "boolean", tclu: "boolean", node: "string", tq: "string" };   // 타입이 다르면 기본값
  /* 2026-12-18 하위 보기는 늘 기본에서 시작: 전체 = 카드 · 묶음 = 트리 — 리포트를 열 때와 전체 ↔ 묶음을 누를 때(AViewBar.setMode). 보는 동안 고른 것은 다음 전환까지 유지.
     DashStore.SUB0 = null 이면 이전(고른 하위 보기를 기억) */
  DashStore.SUB0 = { fsub: "cards", bsub: "tree" };
  /* 2026-12-19 A 패널 보기 통합: [전체 | 묶음] 을 없애고 [카드 | 목록] 만 — 목록이 묶음(이름 앞 토큰)끼리 모아 보여 줌(ListView · Fam).
     amode 는 늘 "full" · dstate.node = 고른 묶음(이름 앞 토큰, 트리 경로 아님) = A(카드 · 목록) · B 필터. 리포트를 열 때는 고른 묶음 없이 시작.
     트리(TreeView) · 묶음 전용 도구는 그대로 두되 화면에 나오지 않음. DashStore.UNI = false 면 이전([전체 | 묶음]) */
  DashStore.UNI = true;
  DashStore.FAM_FIT = true;   // 시트를 옮겼을 때 고른 묶음에 그 시트 ITEM 이 없으면 묶음 선택을 풂(2026-12-19)
  DashStore.prototype.load = function () { try { Object.assign(this.data, JSON.parse(localStorage.getItem(this.key) || "{}")); } catch (e) { } if (DashStore.SUB0) Object.assign(this.data, DashStore.SUB0); if (DashStore.UNI) { this.data.amode = "full"; this.data.node = ""; } this.validate(); };
  DashStore.prototype.validate = function () {
    var d = this.data, def = DashStore.defaults();
    Object.keys(DashStore.ONE_OF).forEach(function (k) { if (DashStore.ONE_OF[k].indexOf(d[k]) < 0) d[k] = def[k]; });
    Object.keys(DashStore.TYPES).forEach(function (k) { if (typeof d[k] !== DashStore.TYPES[k]) d[k] = def[k]; });
    if (!d.st || typeof d.st !== "object") d.st = {};
    if (!d.exS || typeof d.exS !== "object" || Array.isArray(d.exS)) d.exS = {};
    if (!Array.isArray(d.exG)) d.exG = [];
    if (!Array.isArray(d.topen)) d.topen = [];
    if (!d.sortS || typeof d.sortS !== "object" || Array.isArray(d.sortS)) d.sortS = {};
  };
  /* 분석 시트 단계별 정렬(2026-12-16): 기본 = T 분석(단계가 하나면 그 단계) 유의차 큰 순 · 그 외 이름순. 사용자가 정렬을 바꾸면 그 단계 값으로 기억(sortS[단계]).
     단계가 바뀌면 그 단계 정렬로 맞춤. 선별 결과(sig.js)가 없으면 예전과 같음 */
  DashStore.stage = function () { return RK.sigStage ? RK.sigStage() : "must"; };
  DashStore.prototype.stageSort = function () {
    if (!SIG) return false; var sg = DashStore.stage(), v = this.data.sortS[sg] || (sg === "rest" ? "pm" : "drank"); if (DashStore.ONE_OF.sort.indexOf(v) < 0) v = "pm";
    var a = document.getElementById("dsort"), b = document.querySelector(".osort"); if (a) a.value = v; if (b) b.value = v;
    return this.set({ sort: v });
  };
  DashStore.prototype.pickSort = function (v) { var o = {}; for (var k in this.data.sortS) o[k] = this.data.sortS[k]; o[DashStore.stage()] = v; this.set({ sort: v, sortS: o }); };
  DashStore.prototype.forItemMode = function () { this.data.part = ""; if (this.data.sort === "mp") this.data.sort = "pm"; };   // ITEM 모드: partition 필터 · metric→partition 정렬 없음
  DashStore.prototype.dropMissingNode = function (tree) { if (DashStore.UNI) return; if (this.data.node && !tree.get(this.data.node)) this.data.node = ""; };   // 재빌드로 없어진 노드
  DashStore.prototype.set = function (patch) {
    var keys = {}, n = 0;
    for (var k in patch) if (this.data[k] !== patch[k]) { this.data[k] = patch[k]; keys[k] = true; n++; }
    if (n) { this.save(); this.bus.emit("change", { keys: keys }); }
    return n > 0;
  };
  DashStore.prototype.quiet = function (k, v) { this.data[k] = v; };   // 저장·알림 없이(드래그 중 너비 — 끝날 때 save)
  DashStore.prototype.save = function () { RK.save(); RK.syncOpts(); };   // 셸 저장(모든 모듈 상태) + 옵션 표시 점

  /* 판정(metric 단위): 저장값(dstate.st) 우선, 없으면 빌드 초기값(M.status0), 그 외 pending. ver = 판정 버전(간략 집계 캐시는 StatusVersions 가 노드 · 뷰 소속 단위로 따로 셈). 변경 알림 = "status" { k, prev, next }
     set 은 같은 판정이면 저장 · 알림 없이 false, 바뀌면 true */
  function StatusStore(store, bus) { this.s = store; this.bus = bus; this.S0 = StatusStore.defaults(); this.ver = 0; }
  /* 빌드 초기 판정(2026-12-16): manifest status0 + SenPIA 제안(기본 기준) ITEM 은 기본 CHECK — 선별 도구를 --default-check 없이 돌려도
     제안 목록 · Check + 가 비지 않게. status0 에 이미 있는 check · pass(데이터 쪽 초기 판정)가 우선(status0 의 pending 은 덮음), 엔지니어가 저장한 판정이 늘 우선 */
  StatusStore.defaults = function () {
    var o = {}, s0 = M.status0 && typeof M.status0 === "object" ? M.status0 : {}, k;
    for (k in s0) if (s0.hasOwnProperty(k)) o[k] = s0[k];
    /* 2026-12-17: status0 이 모든 ITEM 을 "pending" 으로 채워 오는 데이터에서도 제안 ITEM 이 CHECK 로 시작하게 — status0 의 pending 은 덮고, check · pass 만 그대로 둠 */
    var key; if (SL && SL.rec) for (k = 0; k < NM; k++) { key = M.metrics[k].key; if (SL.rec[k] && (!o.hasOwnProperty(key) || o[key] === "pending")) o[key] = "check"; }
    return o;
  };
  StatusStore.LABEL = { pending: "PENDING", check: "CHECK", pass: "PASS" };
  /* 2026-12-09 판정 버튼 = 누를 수 있는 모양(Atlassian lozenge dropdown trigger 방식): 아이콘 + 이름 + ▾. 선택기 세 칸도 같은 아이콘 */
  StatusStore.ICO = { pending: '<circle cx="12" cy="12" r="7.5" stroke-dasharray="3.2 2.6"/>', check: '<path d="M6 21V4M6 4h11l-2 4 2 4H6"/>', pass: '<path d="M5 12l5 5L20 7"/>' };
  StatusStore.icon = function (st) { return '<svg class="bi" viewBox="0 0 24 24" aria-hidden="true">' + StatusStore.ICO[st] + "</svg>"; };
  StatusStore.btnIn = function (st) { return StatusStore.icon(st) + '<span class="bl">' + StatusStore.LABEL[st] + '</span><svg class="bc" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>'; };
  StatusStore.RANK = { pending: 0, check: 1, pass: 2 };
  StatusStore.prototype.of = function (k) { var key = M.metrics[k].key, st = this.s.data.st, s = st.hasOwnProperty(key) ? st[key] : this.S0[key]; return StatusStore.RANK.hasOwnProperty(s) ? s : "pending"; };
  StatusStore.prototype.set = function (k, s) {
    var key = M.metrics[k].key, st = this.s.data.st, prev = this.of(k); if (prev === s) return false;
    if (s === (this.S0[key] || "pending")) delete st[key]; else st[key] = s;   // 빌드 초기값과 같으면 저장 안 함
    this.ver++; this.s.save(); this.bus.emit("status", { k: k, prev: prev, next: s }); return true;
  };
  /* 여러 ITEM 을 한 번에(2026-12-19 목록의 여러 개 선택 · 묶음 전체 적용 · 그 되돌리기): 저장 1번, 알림은 ITEM 마다 내되 마지막만 more = false
     → 기록(StatusHistory) · 버전(StatusVersions)은 ITEM 마다, 화면 재구성(Refresher)은 마지막에 1번. g = 한 번의 적용을 묶는 번호(되돌리기 단위) */
  StatusStore.prototype.setPairs = function (pairs, g) {
    var st = this.s.data.st, ch = [], i;
    for (i = 0; i < pairs.length; i++) { var k = pairs[i][0], s = pairs[i][1], key = M.metrics[k].key, prev = this.of(k); if (prev === s || !StatusStore.RANK.hasOwnProperty(s)) continue;
      if (s === (this.S0[key] || "pending")) delete st[key]; else st[key] = s; ch.push({ k: k, prev: prev, next: s, g: g || 0, more: true }); }
    if (!ch.length) return 0; this.ver++; this.s.save(); ch[ch.length - 1].more = false;
    for (i = 0; i < ch.length; i++) this.bus.emit("status", ch[i]);
    return ch.length;
  };
  StatusStore.prototype.counts = function () { var c = { pass: 0, check: 0, pending: 0 }; for (var k = 0; k < NM; k++) c[this.of(k)]++; return c; };


  /* ================= 색 ================= */
  /* 팔레트: SEQ = 원값 맵(고정 도메인·분위 등급) 쿨-웜(Moreland): 낮음 파랑 → 가운데 밝은 회색 → 높음 빨강 · DIV = 발산(0 중심): diff map · z 스케일.
     색 LUT: 팔레트별 256단계 [r,g,b] 를 한 번 만들어 공유(슬롯마다 배열을 만들지 않음 → GC 부담 없음). 점마다 읽을 때는 루프 밖에서 lut() 로 꺼내 lutAt() */
  function hex(c) { if (c.charAt(0) === "#") return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; var m = c.match(/[\d.]+/g) || [0, 0, 0]; return [+m[0], +m[1], +m[2]]; }
  function rampOf(P, t) { t = Math.max(0, Math.min(1, t)); var n = P.length - 1, f = t * n, i = Math.min(n - 1, Math.floor(f)), k = f - i, a = P[i], b = P[i + 1]; return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }
  function lutAt(L, t) { return L[t > 0 ? (t < 1 ? Math.round(t * 255) : 255) : 0]; }   // LUT 에서 t(0~1) 색
  function Palette() { this.seq = Palette.SEQ.map(hex); this.div = Palette.DIV.map(hex); this.luts = new Map(); }
  Palette.SEQ = ["#3b4cc0", "#5977e3", "#7b9ff9", "#9ebeff", "#c0d4f5", "#dddcdc", "#f2cbb7", "#f7ac8e", "#ee8468", "#d65244", "#b40426"];
  Palette.DIV = ["#5e3c99", "#8e7cc3", "#cdc5e4", "#f7f7f7", "#fdd49e", "#fdae61", "#e66101"];
  Palette.prototype.lut = function (P) { var L = this.luts.get(P); if (!L) { L = []; for (var i = 0; i < 256; i++) L.push(rampOf(P, i / 255)); this.luts.set(P, L); } return L; };
  /* 테마 색 캐시: getComputedStyle 은 테마가 바뀔 때만(카드마다 부르면 문서 전체 스타일 재계산을 강제함). ver = 이미지 캐시 키의 테마 버전 */
  function ThemeColors() { this.probe = document.createElement("i"); this.probe.style.display = "none"; document.body.appendChild(this.probe); this.col = {}; this.hexc = {}; this.ver = 0; this.theme = null; }
  ThemeColors.prototype.css = function (n) { var c = this.col[n]; if (c === undefined) { this.probe.style.color = "var(" + n + ")"; c = this.col[n] = getComputedStyle(this.probe).color; } return c; };
  ThemeColors.prototype.hex = function (n) { return this.hexc[n] || (this.hexc[n] = hex(this.css(n))); };
  ThemeColors.prototype.sync = function () { var t = document.documentElement.dataset.theme || ""; if (t !== this.theme) { this.theme = t; this.col = {}; this.hexc = {}; this.ver++; } };
  // 작은 LRU: Map 의 삽입 순서 = 오래된 순. maxN(개수) 또는 maxBytes(바이트) 넘으면 오래된 것부터 버림
  function Lru(maxN, maxBytes) { this.m = new Map(); this.maxN = maxN || 1e9; this.maxB = maxBytes || 1e15; this.bytes = 0; }
  Lru.prototype.get = function (k) { var e = this.m.get(k); if (e === undefined) return undefined; this.m.delete(k); this.m.set(k, e); return e.v; };
  Lru.prototype.set = function (k, v, b) {
    var old = this.m.get(k); if (old) { this.bytes -= old.b; this.m.delete(k); }
    this.m.set(k, { v: v, b: b || 0 }); this.bytes += b || 0;
    while (this.m.size > this.maxN || this.bytes > this.maxB) { var f = this.m.keys().next().value, e = this.m.get(f); this.bytes -= e.b; this.m.delete(f); }
    return v;
  };
  Lru.prototype.clear = function () { this.m.clear(); this.bytes = 0; };
  Lru.prototype.has = function (k) { return this.m.has(k); };                              // 순서를 바꾸지 않는 확인

  /* ================= 청크 로드: MX.chunk(id, b64) — file:// 에서 <script src> 로 ================= */
  /* 일괄 로드(사내 방식): 페이지가 부트스트랩으로 window.MX = { _raw: {이미 받은 청크}, _pending: {받는 중인 청크 id: 1} } 를 먼저 만들 수 있다.
     _pending 청크는 페이지의 로더가 <script src> 로 넣으므로 여기서 다시 요청하지 않고 도착(MX.chunk)을 기다린다. */
  var MXG = window.MX = window.MX || {}, waiters = {}, raw = MXG._raw || (MXG._raw = {}), PEND = MXG._pending || null, PEND_N = PEND ? Object.keys(PEND).length : 0;
  /* 청크 로더: 내장(inline) · 미리 받은 것(MX._raw) · 받는 중(MX._pending, 페이지 로더가 넣음) · <script src>(필요할 때). base64 → gzip 해제 → 형식별 배열.
     MX.chunk(id, b64) 콜백은 생성 때 등록(외부 청크 스크립트가 부름). 받는 중 청크가 모두 오면 onAll() */
  function ChunkLoader(C, mxg, waiters, raw, pend, pendN) {
    var self = this; this.C = C; this.waiters = waiters; this.raw = raw; this.pend = pend; this.pendN = pendN; this.onAll = function () { };
    mxg.chunk = function (id, b64) {
      raw[id] = b64; (waiters[id] || []).forEach(function (f) { f(); }); delete waiters[id];
      if (pend && pend[id]) { delete pend[id]; var left = Object.keys(pend).length; self.status(left ? "데이터 수신 " + (pendN - left) + "/" + pendN : ""); if (!left) { performance.mark("data-end"); self.onAll(); } }
    };
    if (pendN) setTimeout(function () { if (Object.keys(pend).length) self.status("데이터 수신 " + (pendN - Object.keys(pend).length) + "/" + pendN); }, 0);
  }
  // 조각 디코드: base64 를 1M 글자(4의 배수) 조각으로 나눠 조각마다 한 작업(setTimeout)씩 해독 → gzip 스트림에 흘려 넣음.
  // 묶음 하나(수 MB)를 한 번에 풀 때 생기던 50~90ms 멈춤을 수 ms 단위로 쪼갬(그 사이 화면 그리기·스크롤 처리)
  ChunkLoader.SEG = 1 << 20;
  ChunkLoader.CTOR = { uint8: Uint8Array, uint16: Uint16Array, int16: Int16Array, uint32: Uint32Array };
  ChunkLoader.prototype.status = function (t) { $$(".vstat").forEach(function (s) { if (!s.classList.contains("bad")) s.textContent = t; }); };
  ChunkLoader.prototype.error = function (e) { $$(".vstat").forEach(function (s) { s.textContent = "⚠ " + e.message; s.classList.add("bad"); }); };
  ChunkLoader.prototype.inflate = function (b64) {
    var pos = 0, SEG = ChunkLoader.SEG;
    var rs = new ReadableStream({ pull: function (ctl) {
      return new Promise(function (res) { setTimeout(function () {
        if (pos >= b64.length) { ctl.close(); return res(); }
        var s = atob(b64.slice(pos, pos + SEG)), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
        pos += SEG; ctl.enqueue(u); res();
      }, 0); });
    } });
    return new Response(rs.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  };
  ChunkLoader.prototype.load = function (id) {
    var self = this, C = this.C, raw = this.raw, waiters = this.waiters, PEND = this.pend;
    return new Promise(function (res, rej) {
      var c = C[id]; if (!c) return rej(new Error("매니페스트에 청크 없음: " + id));
      var done = function () { var b = raw[id]; delete raw[id]; self.inflate(b).then(function (buf) {     // base64 문자열은 디코드 후 바로 버림(메모리)
        var a = {}; Object.keys(c.buffers).forEach(function (k) { var d = c.buffers[k]; a[k] = new ChunkLoader.CTOR[d[0]](buf, d[1], d[2]); }); res(a); }, rej); };
      if (raw[id]) return done();
      if (c.inline) { var el = document.getElementById(c.inline); if (!el) return rej(new Error("인라인 데이터 없음: " + c.inline)); raw[id] = el.textContent.trim(); return done(); }   // 소용량: HTML 안
      (waiters[id] = waiters[id] || []).push(done);
      if (PEND && PEND[id]) return;                          // 일괄 로드 중: 페이지 로더가 이미 넣음 → 도착하면 MX.chunk 가 done 호출
      var sc = document.createElement("script"); sc.src = c.src;
      sc.onerror = function () { rej(new Error("데이터 파일을 찾을 수 없음: " + c.src + " (HTML 과 assets 폴더를 함께 두세요)")); };
      sc.onload = function () { sc.remove(); };
      document.head.appendChild(sc);
    });
  };

  /* 데이터 저장소: frame(F: p g sx sy f0 f1 …, 구분인자별 S02 x) + metric 묶음(bun) · 로드 중(pend) · LRU.
     모든 청크가 페이지에 있으면(인라인 · 미리 받음 · 받는 중) = 일괄 로드(ALL) → 묶음을 버리지 않음(버리면 수 MB 스크립트를 다시 읽어야 함). 레이지 로드일 때만 묶음 캐시 12개.
     화면 카드의 묶음은 버리지 않음 — isPinned(b) 는 화면을 아는 쪽이 주입. 묶음이 오면 bus "bundle" */
  function DataStore(loader, bus) {
    var self = this, raw = loader.raw, PEND = loader.pend;
    this.loader = loader; this.bus = bus; this.F = null; this.ready = null; this.onFrame = function () { };
    this.ALL = Object.keys(C).every(function (id) { return !!(raw[id] || C[id].inline || (PEND && PEND[id])); });
    this.bun = {}; this.pend = {}; this.lru = []; this.lruMax = this.ALL ? Infinity : 12; this.nb = Math.ceil(NM / M.bundleSize); this.preT = 0;
    this.isPinned = function () { return false; };
    loader.onAll = function () { self.preload(); };
  }
  DataStore.prototype.dropApply = function (a) { var D = this.drop; if (!D || !D.length || !a || a._dropped) return; a._dropped = 1;   // gA 에 없는 슬롯의 gB 행 = NULL16(2026-12-11, FrameIndex.buildDrop)
    for (var k in a) if (/^m\d+$/.test(k)) { var v = a[k]; for (var i = 0; i < D.length; i++) v[D[i]] = NULL16; } };
  /* 판정 영역(2026-12-17, frame 버퍼 us: 1 = 쓰는 슬롯 · 0 = 판정 영역 밖, 없으면 전부): 영역 밖 행(FrameIndex.buildSel — 같은 슬롯 짝은 두 그룹 모두 1 일 때만 안)의 값은
     묶음을 풀 때 NULL16 으로 바꿔 모든 계산 · 그림에서 빠지게 하고, 원래 값은 묶음 옆(_us)에 따로 둬 Map · 타점 그림에서 흐리게만 그림 */
  DataStore.prototype.usApply = function (a) { var O = this.usO; if (!O || !O.length || !a || a._us) return; var S = a._us = {};
    for (var k in a) if (/^m\d+$/.test(k)) { var v = a[k], q = new Uint16Array(O.length); for (var i = 0; i < O.length; i++) { q[i] = v[O[i]]; v[O[i]] = NULL16; } S[k] = q; } };
  DataStore.prototype.usQ = function (k) { var b = this.bun[bundleOf(k)]; return b && b._us ? b._us["m" + k] || null : null; };   // 영역 밖 행의 원래 값(usO 순서) | null
  DataStore.bid = function (b) { return "b" + ("000" + b).slice(-4); };
  /* 선디코드: 일괄 로드면 데이터 도착 + frame 준비 후, 남은 묶음을 한 개씩(사이에 쉼) 미리 풀어 둔다 → 스크롤 중 디코드 멈춤 없음.
     화면에 필요한 묶음은 metric() 이 먼저 요청하므로 순서와 무관하게 먼저 풀림 */
  DataStore.prototype.preload = function () {
    var self = this, BUN = this.bun, BUNP = this.pend, NB = this.nb, PEND = this.loader.pend;
    if (!this.ALL || this.preT || !this.F || (PEND && Object.keys(PEND).length)) return; this.preT = 1;
    var b = 0;
    (function next() {
      while (b < NB && BUN[b]) b++;
      var n = 0; for (var i = 0; i < NB; i++) if (BUN[i]) n++;
      if (b >= NB) { self.loader.status(""); performance.mark("decode-end"); return; }
      self.loader.status("데이터 준비 " + n + "/" + NB);
      self.metric(b * M.bundleSize); var pr = BUNP[b];
      (pr || Promise.resolve()).then(function () { setTimeout(next, 0); }, function () { });
    })();
  };
  DataStore.prototype.metric = function (k) {                // 있으면 Uint16Array, 없으면 null + 로드 시작(완료되면 그 metric 카드 다시 그림)
    var self = this, b = bundleOf(k), BUN = this.bun, BUNP = this.pend, LRU = this.lru;
    if (BUN[b]) { var i = LRU.indexOf(b); if (i >= 0) LRU.splice(i, 1); LRU.push(b); return BUN[b]["m" + k]; }
    if (!BUNP[b]) BUNP[b] = this.loader.load(DataStore.bid(b)).then(function (a) {
      BUN[b] = a; self.dropApply(a); self.usApply(a); delete BUNP[b]; LRU.push(b);
      for (var n = LRU.length; LRU.length > self.lruMax && n > 0; n--) { var old = LRU.shift(); if (!self.isPinned(old)) delete BUN[old]; else LRU.push(old); }   // 한 바퀴만 돎: 남은 묶음이 전부 화면 고정이면 상한 초과를 허용(고정 묶음을 돌려 넣기만 하면 끝나지 않으므로)
      self.bus.emit("bundle", { b: b });                                // 그 묶음 카드 다시 그림 · 간략 점수·맵 갱신(Refresher)
    }, function (e) { delete BUNP[b]; self.loader.error(e); });
    return null;
  };
  DataStore.prototype.loadFrame = function () {              // frame 1번 로드 → onFrame(짝 표) → dash-ready → 300ms 뒤 선디코드(첫 화면을 먼저 그림)
    var self = this;
    if (!this.ready) this.ready = this.loader.load("frame").then(function (a) { self.F = a; self.onFrame(); document.documentElement.classList.add("dash-ready"); performance.mark("frame-ready"); setTimeout(function () { self.preload(); }, 300); }, function (e) { self.loader.error(e); });
    return this.ready;
  };
  function bundleOf(k) { return Math.floor(k / M.bundleSize); }
  function deq(q, k) { var m = M.metrics[k]; return q === NULL16 ? NaN : m.lo + q / (NULL16 - 1) * (m.hi - m.lo); }
  var FAC = M.factors;

  /* frame 색인: PAIR[r] = 다른 그룹의 같은 슬롯 행(없으면 -1, frame 로드 후 1번) · 구분인자(저장값 = 구분인자 이름, 재빌드에도 유지) */
  function FrameIndex(data, deps) { this.deps = deps; var self = this; this.data = data; this.PAIR = null; data.onFrame = function () { self.fillTiles(); self.buildDrop(); self.cleanFactors(); self.buildPairs(); self.buildSel(); }; }
  /* 타일 빈칸 채우기(2026-12-10, 방어): tile 값이 없는 행을 같은 partition 의 타일 격자로 채움 — 짝 · 타일 경계 · Tile 중앙값 이 쓰기 전에 1번.
     ① 같은 슬롯(sx, sy)의 다른 행(다른 그룹 포함)에 타일이 있으면 그 값
     ② 타일 격자: 피치(px, py) = 알려진 타일의 가장 큰 가로 · 세로 폭, 시작점(ox, oy) = 블록마다 타일 하나 · 타일마다 블록 하나(어긋남 0)가 되는 자리.
        빈 칸의 블록에 알려진 타일이 있으면 그 값. 블록 전체가 비면 이름 규칙(예 T{열}_{행} — 알려진 블록에서 숫자 = 블록 좌표 + 상수로 맞는 경우만)으로 이름을 만들어
        M.tiles 에 있으면 그 번호, 없으면 목록 끝에 붙임. 규칙을 못 찾으면 그 칸은 비워 둠. 타일 목록(M.tiles)이 비면 아무것도 하지 않음 */
  FrameIndex.prototype.fillTiles = function () {
    var F = this.data.F; if (!HAS_T || !F || !F.t) return;
    var miss = 0, r; for (r = 0; r < M.rows; r++) if (F.t[r] === NULL16) miss++;
    if (!miss) return;
    var by1 = 0, by2 = 0, byName = 0, added = 0;
    M.partitions.forEach(function (P) {
      var W = P.x1 - P.x0 + 1, H = P.y1 - P.y0 + 1, G = new Int32Array(W * H).fill(-1), i, x, y;
      for (r = P.r0; r < P.r1; r++) if (F.t[r] !== NULL16) { i = (F.sy[r] - P.y0) * W + (F.sx[r] - P.x0); if (G[i] < 0) G[i] = F.t[r]; }
      for (r = P.r0; r < P.r1; r++) if (F.t[r] === NULL16) { i = (F.sy[r] - P.y0) * W + (F.sx[r] - P.x0); if (G[i] >= 0) { F.t[r] = G[i]; by1++; } }   // ①
      var left = []; for (r = P.r0; r < P.r1; r++) if (F.t[r] === NULL16) left.push(r);
      if (!left.length) return;
      var known = []; for (i = 0; i < W * H; i++) if (G[i] >= 0) known.push(i);
      if (known.length < 2) return;
      var ext = {}, px = 1, py = 1, best = null, q;              // ② 피치 = 알려진 타일의 가장 큰 가로 · 세로 폭(가장자리 타일은 원 밖이 잘려 작음)
      for (q = 0; q < known.length; q++) { i = known[q]; x = i % W; y = (i / W) | 0; var e = ext[G[i]] || (ext[G[i]] = [x, x, y, y]); if (x < e[0]) e[0] = x; if (x > e[1]) e[1] = x; if (y < e[2]) e[2] = y; if (y > e[3]) e[3] = y; }
      for (var tk in ext) { px = Math.max(px, ext[tk][1] - ext[tk][0] + 1); py = Math.max(py, ext[tk][3] - ext[tk][2] + 1); }
      if (px * py <= 1) return;
      for (var oy = 0; oy < py && !best; oy++) for (var ox = 0; ox < px && !best; ox++) {   // 시작점: 블록마다 타일 하나 · 타일마다 블록 하나(어긋남 0)
        var nbx = Math.ceil((W + ox) / px), B = {}, T = {}, ok = true;
        for (q = 0; q < known.length && ok; q++) {
          i = known[q]; x = i % W; y = (i / W) | 0; var b = (((y + oy) / py) | 0) * nbx + (((x + ox) / px) | 0), t = G[i];
          if (B[b] == null) B[b] = t; else if (B[b] !== t) ok = false;
          if (ok) { if (T[t] == null) T[t] = b; else if (T[t] !== b) ok = false; }
        }
        if (ok) best = { px: px, py: py, ox: ox, oy: oy, nbx: nbx, B: B, T: T };
      }
      if (!best) return;
      var namer = tileNamer(best);
      left.forEach(function (rr) {
        var xx = F.sx[rr] - P.x0, yy = F.sy[rr] - P.y0, bx = ((xx + best.ox) / best.px) | 0, by = ((yy + best.oy) / best.py) | 0, b = by * best.nbx + bx;
        if (best.B[b] != null) { F.t[rr] = best.B[b]; by2++; return; }
        if (!namer) return;
        var nm = namer(bx, by), id = M.tiles.indexOf(nm);
        if (id < 0) { if (M.tiles.length >= NULL16 - 1) return; M.tiles.push(nm); id = M.tiles.length - 1; added++; }
        best.B[b] = id; F.t[rr] = id; byName++;
      });
    });
    var left = miss - by1 - by2 - byName;
    this.tileFill = { missing: miss, sameSlot: by1, tileBlock: by2, named: byName, newTiles: added, left: left };
    if (window.console) console.info("[타일 채움] 빈 tile " + miss + "행 → 같은 슬롯 " + by1 + " · 타일 블록 " + by2 + " · 이름 규칙 " + byName + (added ? "(새 타일 " + added + ")" : "") + " · 남음 " + left);
  };
  function tileNamer(best) {                                    // 알려진 블록 이름의 숫자 두 개 = 블록 좌표(열, 행 또는 행, 열) + 상수 인 규칙 → 새 블록 이름 함수(없으면 null)
    var re = /^(\D*)(-?\d+)(\D+)(-?\d+)(\D*)$/, pre = null, mid, suf, S = [];
    for (var b in best.B) {
      var m = re.exec(M.tiles[best.B[b]] || ""); if (!m) return null;
      if (pre == null) { pre = m[1]; mid = m[3]; suf = m[5]; } else if (pre !== m[1] || mid !== m[3] || suf !== m[5]) return null;
      S.push([(+b) % best.nbx, ((+b) / best.nbx) | 0, +m[2], +m[4]]);
    }
    if (!S.length) return null;
    function fit(sw) {                                           // sw = false: 앞 숫자 = 열 · 뒤 = 행, true: 반대
      var a = S[0][2] - (sw ? S[0][1] : S[0][0]), c = S[0][3] - (sw ? S[0][0] : S[0][1]);
      for (var q = 1; q < S.length; q++) if (S[q][2] - (sw ? S[q][1] : S[q][0]) !== a || S[q][3] - (sw ? S[q][0] : S[q][1]) !== c) return null;
      return function (bx, by) { return pre + ((sw ? by : bx) + a) + mid + ((sw ? bx : by) + c) + suf; };
    }
    return fit(false) || fit(true);
  }
  FrameIndex.prototype.buildPairs = function () {
    var F = this.data.F, PAIR = this.PAIR = new Int32Array(M.rows).fill(-1);   // 짝 찾기 = partition 격자 정수 인덱스(문자열 키 Map 대신; 행 수만큼 문자열 생성 제거)
    M.partitions.forEach(function (P) {
      var W = P.x1 - P.x0 + 1, ix = new Int32Array(W * (P.y1 - P.y0 + 1)).fill(-1), r;
      for (r = P.r0; r < P.gs; r++) ix[(F.sy[r] - P.y0) * W + (F.sx[r] - P.x0)] = r;
      for (r = P.gs; r < P.r1; r++) { var a = ix[(F.sy[r] - P.y0) * W + (F.sx[r] - P.x0)]; if (a >= 0) { PAIR[a] = r; PAIR[r] = a; } }
    });
  };
  FrameIndex.prototype.facIdx = function () { var dstate = this.deps.store.data; for (var i = 0; i < FAC.length; i++) if (FAC[i].name === dstate.fac) return i; return 0; };
  FrameIndex.prototype.x2arr = function () { return this.data.F["f" + this.facIdx()]; };
  /* 구분인자 이상치 정리(2026-12-11): frame 로드 직후 1번, 구분인자(f0…)마다 · partition 마다 중앙값 ± K σ(σ = P5~P95 점들의 표준편차, auto-filter 와 같은 규칙) 밖의
     인자 값을 NULL16 으로 바꿈 — 그 행의 ITEM 값은 그대로(지도 · S01 · S03 에는 남고 S02 점 · 추세선 · 기준 띠 · 중심 맞춤 비교에서만 빠짐).
     S02 x 축 · 구간 = 남은 값 범위(FAC[i].xlo/xhi, 전체 partition), 양자화 lo/hi 는 그대로. 결과 = this.facClean = [{name, removed}] */
  /* gA 에 없는 슬롯의 gB 행 제외(2026-12-11): partition 마다 gA 슬롯(sx, sy) 집합 밖의 gB 행 = data.drop(행 번호) · data.dropM(행 표시).
     값 묶음이 풀릴 때 그 행 값 = NULL16(통계 · 산점 · ECDF · 비교 모두 빠짐), 구분인자 값도 NULL16, 그리드 맵은 그 칸을 그리지 않음. sig.js(tools/sig_screen.py)도 같은 규칙 */
  FrameIndex.prototype.buildDrop = function () {
    var F = this.data.F, d = [];
    M.partitions.forEach(function (P) { var W = P.x1 - P.x0 + 1, has = new Uint8Array(W * (P.y1 - P.y0 + 1)), r;
      for (r = P.r0; r < P.gs; r++) has[(F.sy[r] - P.y0) * W + (F.sx[r] - P.x0)] = 1;
      for (r = P.gs; r < P.r1; r++) if (!has[(F.sy[r] - P.y0) * W + (F.sx[r] - P.x0)]) d.push(r); });
    var dm = new Uint8Array(M.rows); d.forEach(function (r) { dm[r] = 1; });
    this.data.drop = Int32Array.from(d); this.data.dropM = d.length ? dm : null; GridRenderer.dropM = this.data.dropM; GridRenderer.CIRC = {};
    for (var i = 0; i < FAC.length; i++) { var X = F["f" + i]; if (X) d.forEach(function (r) { X[r] = NULL16; }); }
    var self = this; Object.keys(this.data.bun).forEach(function (b) { self.data.dropApply(self.data.bun[b]); });   // 이미 풀린 묶음
    if (d.length && window.console) console.info("[gB 슬롯 정리] gA 에 없는 슬롯의 gB " + d.length + "행 제외");
  };
  FrameIndex.prototype.buildSel = function () {                 // 판정 영역 밖 행 표시(us = 0, 또는 같은 슬롯 짝의 다른 그룹이 0)
    var F = this.data.F, U = F && F.us; if (!HAS_US || !U) return; var PAIR = this.PAIR, n = M.rows, m = new Uint8Array(n), idx = new Int32Array(n).fill(-1), O = [], r;
    for (r = 0; r < n; r++) if (!U[r] || (PAIR && PAIR[r] >= 0 && !U[PAIR[r]])) { m[r] = 1; idx[r] = O.length; O.push(r); }
    if (!O.length) return; this.data.usM = m; this.data.usO = Int32Array.from(O); this.data.usI = idx;
    var self = this; Object.keys(this.data.bun).forEach(function (b) { self.data.usApply(self.data.bun[b]); });   // 이미 풀린 묶음
    if (window.console) console.info("[판정 영역] us = 0 인 " + O.length + "/" + n + "행은 계산에서 빼고 흐리게 그림");
  };
  function facBounds(a) {                                         // a = 정렬된 값 → {lo, hi}, 점 5개 미만 · σ 0 이면 무한(정리 안 함)
    var o = { lo: -Infinity, hi: Infinity }; if (a.length < 5) return o;
    var q = function (t) { return a[Math.min(a.length - 1, Math.max(0, Math.round(t * (a.length - 1))))]; };
    var med = q(.5), p0 = q(AutoFilter.P_LO), p1 = q(AutoFilter.P_HI), m = 0, n = 0, ss = 0, i;
    for (i = 0; i < a.length; i++) if (a[i] >= p0 && a[i] <= p1) { m += a[i]; n++; }
    m /= n || 1; for (i = 0; i < a.length; i++) if (a[i] >= p0 && a[i] <= p1) ss += (a[i] - m) * (a[i] - m);
    var sd = n > 1 ? Math.sqrt(ss / (n - 1)) : 0; if (sd > 0) { o.lo = med - AutoFilter.K * sd; o.hi = med + AutoFilter.K * sd; }
    return o;
  }
  FrameIndex.prototype.cleanFactors = function () {
    var F = this.data.F, out = this.facClean = [], msg = [];
    FAC.forEach(function (f, fi) {
      var X = F["f" + fi], sp = f.hi - f.lo, removed = 0, kmin = Infinity, kmax = -Infinity; if (!X) return;
      var dq = function (q) { return f.lo + q / (NULL16 - 1) * sp; };
      M.partitions.forEach(function (P) {
        var a = [], r; for (r = P.r0; r < P.r1; r++) if (X[r] !== NULL16) a.push(dq(X[r]));
        a.sort(function (u, w) { return u - w; }); var b = facBounds(a);
        for (r = P.r0; r < P.r1; r++) { if (X[r] === NULL16) continue; var x = dq(X[r]); if (x < b.lo || x > b.hi) { X[r] = NULL16; removed++; } else { if (x < kmin) kmin = x; if (x > kmax) kmax = x; } }
      });
      f.xlo = isFinite(kmin) ? kmin : f.lo; f.xhi = isFinite(kmax) ? kmax : f.hi;
      if (!(f.xhi > f.xlo)) { f.xlo -= .5; f.xhi += .5; }
      out.push({ name: f.name, removed: removed }); msg.push(f.name + " " + removed);
    });
    if (window.console && msg.length) console.info("[인자 정리] 중앙값 ± " + AutoFilter.K + "σ 밖 인자 값 → 널: " + msg.join(" · "));
  };
  FrameIndex.prototype.x2f = function () { var f = FAC[this.facIdx()]; return function (q) { return q === NULL16 ? NaN : f.lo + q / (NULL16 - 1) * (f.hi - f.lo); }; };   // S02 x 변환(점 루프 밖에서 1번 만듦)

  /* ================= 제외(행 단위) — 단일 = 그 metric 만, 글로벌 = 모든 metric·모든 partition 의 같은 (slot_x, slot_y) =================
     저장 키: 단일 "P03|gA|x,y"(metric 키별 목록), 글로벌 "x,y". 좌표 문자열이라 재빌드해도 위치 유지. 화면 표시만(빌드 통계·순위는 그대로) */
  /* 버전: v = 아무 제외 변경마다(노드 단위 집계용) · vg = 글로벌 제외 변경/전체 초기화 · vk[k] = 그 ITEM 의 단일 제외 변경.
     ITEM 별 캐시·이미지 키는 ver(k) = vg.vk[k] → 단일 제외는 그 ITEM 카드만 다시 그림. 변경 알림 = "exclusion" { k: ITEM | null(글로벌·전체) } */
  function ExclusionStore(store, frame, bus) { this.s = store; this.fr = frame; this.bus = bus; this.v = 0; this.vg = 0; this.vk = {}; this.cache = new Lru(64); this.zero = null; }   // cache = metric 별 마스크 64개
  ExclusionStore.prototype.ver = function (k) { return this.vg + "." + (this.vk[k] || 0); };
  ExclusionStore.prototype.anyVer = function () { return this.v; };
  ExclusionStore.prototype.rowKey = function (F, r) { return M.partitions[F.p[r]].id + "|" + GR[F.g[r]] + "|" + F.sx[r] + "," + F.sy[r]; };   // 단일 제외 저장 키 "P03|gA|x,y"
  ExclusionStore.prototype.mask = function (k) {                // Uint8Array(행): 0 표시, 1 단일, 2 글로벌 — 읽기 전용(호출 측에서 고치지 않음)
    var d = this.s.data, lst = d.exS[M.metrics[k].key];
    if (!d.exG.length && !(lst && lst.length)) return this.zero || (this.zero = new Uint8Array(M.rows));   // 제외 없음 → 공유 0 배열(metric 마다 행 수만큼 새로 만들지 않음)
    var key = k + "|" + this.ver(k), hit = this.cache.get(key); if (hit) return hit;
    var F = this.fr(), one = {}, all = {}, n = M.rows, m = new Uint8Array(n);
    (lst || []).forEach(function (s) { one[s] = 1; }); d.exG.forEach(function (s) { all[s] = 1; });
    if (d.exG.length || Object.keys(one).length) for (var r = 0; r < n; r++) { if (all[F.sx[r] + "," + F.sy[r]]) m[r] = 2; else if (one[this.rowKey(F, r)]) m[r] = 1; }
    return this.cache.set(key, m);
  };
  ExclusionStore.prototype.count = function (k, p) { var m = this.mask(k), P = M.partitions[p], c = 0; for (var r = P.r0; r < P.r1; r++) if (m[r]) c++; return c; };
  ExclusionStore.prototype.total = function () { var d = this.s.data; return Object.keys(d.exS).reduce(function (a, k) { return a + d.exS[k].length; }, 0) + d.exG.length; };
  ExclusionStore.prototype.hasSingle = function (k) { return !!this.s.data.exS[M.metrics[k].key]; };
  ExclusionStore.prototype.apply = function (k, mask, global) {  // 드래그한 행(mask)을 제외에 더함(단일 = 그 metric, 글로벌 = 좌표)
    var d = this.s.data, F = this.fr(), dst = global ? d.exG : (d.exS[M.metrics[k].key] = d.exS[M.metrics[k].key] || []), have = {}, ex = this.mask(k);
    dst.forEach(function (s) { have[s] = 1; });
    for (var r = 0; r < mask.length; r++) if (mask[r] && !ex[r]) { var s = global ? F.sx[r] + "," + F.sy[r] : this.rowKey(F, r); if (!have[s]) { dst.push(s); have[s] = 1; } }
    this.changed(global ? null : k);
  };
  ExclusionStore.prototype.reset = function (k) { var d = this.s.data; if (k === null) { d.exS = {}; d.exG = []; } else delete d.exS[M.metrics[k].key]; this.changed(k); };   // null = 전체 초기화
  ExclusionStore.prototype.changed = function (k) {             // 글로벌은 키가 모두 바뀌니 캐시를 비워 메모리 정리, 단일은 다른 ITEM 캐시를 그대로 둠
    this.v++; if (k === null) { this.vg++; this.cache.clear(); } else this.vk[k] = (this.vk[k] || 0) + 1;
    this.s.save(); this.bus.emit("exclusion", { k: k });
  };

  /* ================= auto-filter(카드 단위) — 중앙값 ± 5σ(2026-12-10: 10σ → 5σ · 끔 = 아무것도 숨기지 않고 축 = 전체 최솟값~최댓값, 켬 = 숨기고 남은 점에 맞춤 → 켜면 늘 좁아지거나 그대로), σ = P5~P95 안 점들의 표준편차(n−1), 카드 partition 의 점(gA·gB · 제외 반영) 기준 ================= */
  function prow(p, g) { var P = M.partitions[p]; return g === 0 ? [P.r0, P.gs] : g === 1 ? [P.gs, P.r1] : [P.r0, P.r1]; }   // partition 행 범위(그룹별 / 전체)
  function AutoFilter(excl, bus) {                          // 카드 단위(partition × metric) 표시 범위. 캐시 = (metric, partition, 제외 버전) 512개
    var c = this.c = new Lru(512); this.ex = excl;
    bus.on("exclusion", function (e) { if (e.k === null) c.clear(); }, "AutoFilter");   // 글로벌 제외 · 전체 초기화 → 비움(Refresher 보다 먼저 등록)
  }
  AutoFilter.K = 5; AutoFilter.P_LO = .05; AutoFilter.P_HI = .95;   // 중앙값 ± K·σ, σ 는 P_LO~P_HI 안 점들로
  AutoFilter.prototype.info = function (k, v, p) {
    var key = k + "|" + p + "|" + this.ex.ver(k), hit = this.c.get(key); if (hit) return hit;
    var ex = this.ex.mask(k), a = [], R = prow(p);
    for (var r = R[0]; r < R[1]; r++) if (v[r] !== NULL16 && !ex[r]) a.push(v[r]);
    var s = Uint16Array.from(a).sort();
    function q(p) { if (!s.length) return 0; var x = (s.length - 1) * p, i = Math.floor(x); return deq(s[i], k) + (deq(s[Math.min(s.length - 1, i + 1)], k) - deq(s[i], k)) * (x - i); }
    var med = q(.5), p5 = q(AutoFilter.P_LO), p95 = q(AutoFilter.P_HI), n = 0, mean = 0, m2 = 0, i, y;
    for (i = 0; i < s.length; i++) { y = deq(s[i], k); if (y >= p5 && y <= p95) { n++; var d = y - mean; mean += d / n; m2 += d * (y - mean); } }   // Welford 한 번 순회
    var sig = n > 1 ? Math.sqrt(m2 / (n - 1)) : 0, lo = sig > 0 ? med - AutoFilter.K * sig : -Infinity, hi = sig > 0 ? med + AutoFilter.K * sig : Infinity, kmin = Infinity, kmax = -Infinity, rem = 0;
    for (i = 0; i < s.length; i++) { y = deq(s[i], k); if (y < lo || y > hi) rem++; else { if (y < kmin) kmin = y; if (y > kmax) kmax = y; } }
    var amin = s.length ? deq(s[0], k) : Infinity, amax = s.length ? deq(s[s.length - 1], k) : -Infinity;   // 끔일 때 축 = 숨기지 않은 모든 점(제외만 반영)
    return this.c.set(key, { lo: lo, hi: hi, removed: rem, kmin: kmin, kmax: kmax, amin: amin, amax: amax });
  };
  AutoFilter.prototype.mask = function (k, v) {               // 행 → 1 = 그 partition 의 auto-filter 범위 밖(맵 빗금 · 색 범위에서 뺌). 2026-12-14
    var key = "m" + k + "|" + this.ex.ver(k), hit = this.c.get(key); if (hit) return hit;
    var o = new Uint8Array(v.length);
    for (var p = 0; p < NP; p++) { var a = this.info(k, v, p), R = prow(p); if (!a.removed) continue;
      for (var r = R[0]; r < R[1]; r++) if (v[r] !== NULL16) { var y = deq(v[r], k); if (y < a.lo || y > a.hi) o[r] = 1; } }
    return this.c.set(key, o);
  };

  /* ================= 선택(브러시) — 단일 = ITEM(metric) 별 행 마스크(그 ITEM 카드만) · 글로벌 = 드래그한 행의 (slot_x, slot_y) 좌표 →
     모든 ITEM · 모든 partition · gA·gB 두 그룹의 같은 좌표(글로벌 제외와 같은 범위). 좌표 배치가 모든 ITEM 공통이라 행 마스크 하나를 공유.
     우선순위: 그 ITEM 에 단일 선택이 있으면 단일, 없으면 글로벌. 둘 다 메모리에만(새로고침하면 해제)
     글로벌 강조를 적용(결과 ≥ 1행)하면 단일 선택은 모두 버림(통일). 글로벌 뒤에 다시 단일 강조한 ITEM 은 단일 우선 ================= */
  function SelectionStore(frame, bus) { this.fr = frame; this.bus = bus; this.one = {}; this.oneV = {}; this.g = null; this.gV = 0; }   // oneV[k] · gV = 선택 버전(이미지 캐시 키). 변경 알림 = "selection" { k, all }
  SelectionStore.prototype.of = function (k, p) {              // 그 partition 에 선택 행이 있을 때만 강조(다른 partition 카드는 흐리게 하지 않음)
    var S = this.one[k]; if (S) return S.parts[p] ? S : null;
    return this.g && this.g.parts[p] ? this.g : null;
  };
  SelectionStore.prototype.ver = function (k) { return (this.oneV[k] || 0) + "g" + this.gV; };
  SelectionStore.prototype.getOne = function (k) { return this.one[k] || null; };
  SelectionStore.prototype.hasGlobal = function () { return !!this.g; };
  SelectionStore.prototype.count = function () { return Object.keys(this.one).length + (this.g ? 1 : 0); };
  SelectionStore.prototype.put = function (k, v) { if (v) this.one[k] = v; else delete this.one[k]; this.oneV[k] = (this.oneV[k] || 0) + 1; };
  SelectionStore.prototype.setOne = function (k, v) { this.put(k, v); this.bus.emit("selection", { k: k, all: false }); };
  SelectionStore.prototype.setGlobal = function (v) { this.g = v; this.gV++; this.bus.emit("selection", { k: null, all: true }); };
  SelectionStore.prototype.applyGlobal = function (mask, add) {  // 드래그한 행들의 좌표 → 같은 좌표의 모든 행
    var F = this.fr(), set = new Set(), n = M.rows, m = new Uint8Array(n), r, cnt = 0, parts = {}, G = this.g;
    for (r = 0; r < n; r++) if (mask[r]) set.add((F.sx[r] + 32768) * 65536 + (F.sy[r] + 32768));
    for (r = 0; r < n; r++) if (set.has((F.sx[r] + 32768) * 65536 + (F.sy[r] + 32768)) || (add && G && G.mask[r])) { m[r] = 1; cnt++; parts[F.p[r]] = 1; }
    if (cnt) { var self = this; Object.keys(this.one).forEach(function (k) { self.put(+k, null); }); }   // 글로벌 적용 = 단일 선택 모두 버림(통일). 알림은 아래 1번
    this.setGlobal(cnt ? { mask: m, n: cnt, parts: parts, global: true } : null);
  };
  SelectionStore.prototype.clear = function () {                // 단일 · 글로벌 모두 해제(알림 1번)
    var self = this; Object.keys(this.one).forEach(function (k) { self.put(+k, null); }); this.g = null; this.gV++;
    this.bus.emit("selection", { k: null, all: true });
  };

  /* ================= 맵 값 · 짝(diff) · 타일 · 추세선 — metric 별 LRU 캐시 =================
     · diff = gA − gB, 짝 = 같은 partition · 같은 (slot_x, slot_y)
     · 맵 표시: 원값 / 타일 중앙값(같은 partition·그룹·타일 슬롯 중앙값) · 색 스케일: 고정 도메인 / 분위 10등급 / z(발산) */
  var HAS_T = !!(M.tiles && M.tiles.length);
  var HAS_US = !!(M.chunks && M.chunks.frame && M.chunks.frame.buffers && M.chunks.frame.buffers.us);   // 판정 영역 버퍼(2026-12-17)
  function absQ(arr, p) { var a = []; for (var i = 0; i < arr.length; i++) if (!isNaN(arr[i])) a.push(Math.abs(arr[i])); if (!a.length) return 1; a.sort(function (x, y) { return x - y; }); return a[Math.min(a.length - 1, Math.floor(a.length * p))] || 1; }
  function ValueModel(deps) { this.deps = deps; this.c = new Lru(96); this.gi = new Lru(64); }   // c = metric 별 값 배열(키에 맵 표시 포함) · gi = (partition, 그룹) → 격자 칸 → 행(타일 경계 · 호버)
  ValueModel.prototype.raw = function (k, v) { var key = "r" + k, h = this.c.get(key); if (h) return h; var o = new Float32Array(v.length); for (var r = 0; r < v.length; r++) o[r] = deq(v[r], k); return this.c.set(key, o); };
  ValueModel.prototype.tile = function (k, v) { var data = this.deps.data; var F = data.F;
    var key = "t" + k, h = this.c.get(key); if (h) return h;
    var raw = this.raw(k, v), NT = M.tiles.length, n = v.length, NJ = NP * 2 * NT, cnt = new Uint32Array(NJ), off = new Uint32Array(NJ + 1), id = new Int32Array(n), j, r;
    for (r = 0; r < n; r++) { var t = F.t[r]; if (t === NULL16) { id[r] = -1; continue; } j = (F.p[r] * 2 + F.g[r]) * NT + t; id[r] = j; if (!isNaN(raw[r])) cnt[j]++; }   // ① 묶음(partition, 그룹, 타일)별 개수
    for (j = 0; j < NJ; j++) off[j + 1] = off[j] + cnt[j];   // ② 시작 위치
    var buf = new Float32Array(off[NJ]), fill = off.slice(0, NJ), mid = new Float32Array(NJ);
    for (r = 0; r < n; r++) if (id[r] >= 0 && !isNaN(raw[r])) buf[fill[id[r]]++] = raw[r];   // ③ 값 채움
    for (j = 0; j < NJ; j++) mid[j] = cnt[j] ? ValueModel.medianOf(buf.subarray(off[j], off[j + 1]).sort()) : NaN;   // ④ 묶음별 중앙값
    var o = new Float32Array(n); for (r = 0; r < n; r++) o[r] = id[r] < 0 ? NaN : mid[id[r]];   // ⑤ 행 = 자기 묶음 중앙값
    return this.c.set(key, o);
  };
  ValueModel.medianOf = function (s) { var h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };   // 정렬된 배열 → 중앙값(짝수 = 가운데 두 값 평균)
  ValueModel.prototype.tileN = function (r) { var data = this.deps.data; var F = data.F; if (!HAS_T || F.t[r] === NULL16) return 0; var c = 0, P = M.partitions[F.p[r]]; for (var i = F.g[r] ? P.gs : P.r0; i < (F.g[r] ? P.r1 : P.gs); i++) if (F.t[i] === F.t[r]) c++; return c; };
  ValueModel.prototype.mode = function (k, v) { var dstate = this.deps.store.data, b = dstate.mode === "tile" && HAS_T ? this.tile(k, v) : this.raw(k, v), af = this.afMask(k, v); if (!af) return b;   // auto-filter 켬 = 범위 밖 슬롯은 결측(빗금)
    var key = "f" + k + dstate.mode + this.afSfx(k), h = this.c.get(key); if (h) return h; var o = Float32Array.from(b); for (var r = 0; r < o.length; r++) if (af[r]) o[r] = NaN; return this.c.set(key, o); };
  ValueModel.prototype.afMask = function (k, v) { var dstate = this.deps.store.data; return v && dstate.af && this.deps.autoFilter ? this.deps.autoFilter.mask(k, v) : null; };   // v 없음(묶음 아직 안 풀림) = null   // 2026-12-14
  ValueModel.prototype.afSfx = function (k) { var dstate = this.deps.store.data; return dstate.af && this.deps.autoFilter ? "|a" + this.deps.excl.ver(k) : ""; };
  ValueModel.prototype.dom = function (k, v) { var m = M.metrics[k], af = v ? this.afMask(k, v) : null; if (!af) return [m.dlo, m.dhi];   // 고정 색 범위: 끔 = 빌드 때 p1~p99 · 켬 = 범위 밖 점을 뺀 원값 p1~p99(모든 partition 공통)
    var key = "L" + k + this.afSfx(k), h = this.c.get(key); if (h) return h; var raw = this.raw(k, v), a = [];
    for (var r = 0; r < raw.length; r++) if (!af[r] && !isNaN(raw[r])) a.push(raw[r]);
    if (a.length < 2) return this.c.set(key, [m.dlo, m.dhi]); var s = Float32Array.from(a).sort();
    var lo = Math.max(m.dlo, s[Math.floor((s.length - 1) * .01)]), hi = Math.min(m.dhi, s[Math.ceil((s.length - 1) * .99)]);   // 켜면 좁아지기만(필터와 무관한 쪽 끝은 그대로)
    return this.c.set(key, hi > lo ? [lo, hi] : [m.dlo, m.dhi]); };
  ValueModel.prototype.diff = function (k, v) { var data = this.deps.data, dstate = this.deps.store.data, frameIndex = this.deps.frameIndex; var PAIR = frameIndex.PAIR; var F = data.F;                                  // gA 행 자리에 (gA − gB). 맵 표시(원값/타일 중앙값)를 따름
    var key = "d" + k + dstate.mode + this.afSfx(k), h = this.c.get(key); if (h) return h; var a = this.mode(k, v), o = new Float32Array(v.length).fill(NaN);
    for (var r = 0; r < v.length; r++) if (F.g[r] === 0 && PAIR[r] >= 0) o[r] = a[r] - a[PAIR[r]];
    return this.c.set(key, o);
  };
  ValueModel.prototype.diffDom = function (k, v) { var dstate = this.deps.store.data; var key = "D" + k + dstate.mode + this.afSfx(k), h = this.c.get(key); return h !== undefined ? h : this.c.set(key, absQ(this.diff(k, v), .98)); };   // 차이 색 범위 ±p98|gA−gB|
  ValueModel.prototype.qEdges = function (k, v) { var dstate = this.deps.store.data;                                    // 분위 등급 경계(그 metric 의 전체 슬롯 기준)
    var key = "q" + k + dstate.mode + this.afSfx(k), h = this.c.get(key); if (h) return h; var a = this.mode(k, v), s = [];
    for (var i = 0; i < a.length; i++) if (!isNaN(a[i])) s.push(a[i]); s.sort(function (x, y) { return x - y; });
    var e = []; for (var j = 1; j < 10; j++) e.push(s.length ? s[Math.floor(s.length * j / 10)] : 0); return this.c.set(key, e);
  };
  ValueModel.prototype.color = function (k, v) { var dstate = this.deps.store.data, palette = this.deps.palette;                                   // 행 → [r,g,b] | null(결측)
    var m = M.metrics[k], vals = this.mode(k, v), LD = palette.lut(palette.div), LS = palette.lut(palette.seq);
    var fx;                                                    // 값 → 색(판정 영역 밖 칸의 흐린 색도 같은 눈금으로: f.x)
    if (dstate.scale === "z") fx = function (x) { return isNaN(x) ? null : lutAt(LD, ((x - m.mean) / (m.std || 1) + 3) / 6); };
    else if (dstate.scale === "quantile") { var ed = this.qEdges(k, v); fx = function (x) { if (isNaN(x)) return null; var b = 0; while (b < 9 && x >= ed[b]) b++; return lutAt(LS, b / 9); }; }
    else { var DO = this.dom(k, v), dlo = DO[0], dhi = DO[1]; fx = function (x) { return isNaN(x) ? null : lutAt(LS, (x - dlo) / ((dhi - dlo) || 1)); }; }
    var f = function (r) { return fx(vals[r]); }; f.x = fx; return f;
  };
  /* 선별 결과가 있으면 B DIFF 맵 = SenPIA 차이 맵과 같은 그림(SIG.dsmooth 한 곳의 계산: 튀는 값을 자른 뒤 주변 h×h 평균 ÷σ, −1σ ~ +1σ 7단계, 색 변수 --sg-d0…6).
     값 = 원값(맵 표시 · 색 스케일 옵션은 gA · gB 맵에만). 제외 슬롯은 지금처럼 칸만 비움(평균에는 들어감 — SenPIA 판정과 같은 값) */
  ValueModel.prototype.sigZ = function (k, v) { var data = this.deps.data, frameIndex = this.deps.frameIndex; var F = data.F, PAIR = frameIndex.PAIR;   // 행 → 주변 평균 차이(σ), gA 행 자리만
    var key = "z" + k, h = this.c.get(key); if (h) return h;
    var y = new Float64Array(v.length); for (var r = 0; r < v.length; r++) y[r] = deq(v[r], k);
    var Q = SIG.dsmooth(k, y, F.g, F.sx, F.sy, PAIR), o = new Float64Array(v.length).fill(NaN);
    for (r = 0; r < v.length; r++) if (F.g[r] === 0 && PAIR[r] >= 0) o[r] = Q.Z[(F.sy[r] - Q.y0) * Q.W + (F.sx[r] - Q.x0)];
    o._sw = Q.sw; o._sw0 = Q.sw0; o._res = Q.res; o._fl = !!Q.floored;   // 호버에 1σ · 분해능 하한 표시(2026-12-16)
    o.sw = Q.sw; return this.c.set(key, o);   // sw ≤ 0 · 없음 = σ 없음(판정 불가) → 맵 전체 결측
  };
  ValueModel.prototype.sigDiffColor = function (k, v) { var theme = this.deps.theme; var z = this.sigZ(k, v), C = [];
    for (var n = 0; n < 7; n++) C.push(theme.hex("--sg-d" + n));
    return function (r) { var x = z[r]; return x === x ? C[SIG.dbin(x)] : null; };
  };
  ValueModel.prototype.diffColor = function (k, v) { if (SIG) return this.sigDiffColor(k, v); var palette = this.deps.palette; var d = this.diff(k, v), D = this.diffDom(k, v), LD = palette.lut(palette.div); return function (r) { return isNaN(d[r]) ? null : lutAt(LD, (d[r] / D + 1) / 2); }; };
  ValueModel.prototype.grid = function (p, g) { var data = this.deps.data; var F = data.F;
    var key = p + "|" + g, h = this.gi.get(key); if (h) return h; var P = M.partitions[p], W = P.x1 - P.x0 + 1, H = P.y1 - P.y0 + 1, a = new Int32Array(W * H).fill(-1);
    for (var r = g ? P.gs : P.r0; r < (g ? P.r1 : P.gs); r++) a[(F.sy[r] - P.y0) * W + (F.sx[r] - P.x0)] = r; return this.gi.set(key, { a: a, W: W, H: H });
  };
  // 그룹별 추세선(1차 회귀) — 카드 partition 의 결측 아닌 점 기준(제외와 무관 · auto-filter 켬이면 범위 밖 점 뺌 2026-12-14). S02 는 고른 구분인자 기준
  function FitModel(deps) { this.deps = deps; this.c = new Lru(256); }
  FitModel.prototype.of = function (k, v, s2, p, af) { var data = this.deps.data, frameIndex = this.deps.frameIndex; var F = data.F;   // af = auto-filter 켬이면 범위 밖 점 빼고 맞춤(2026-12-14)
    var key = k + "|" + p + "|" + (s2 ? "f" + frameIndex.facIdx() : "x") + (af ? "|" + af.lo + "," + af.hi : ""), h = this.c.get(key); if (h) return h; var X2 = s2 ? frameIndex.x2arr() : null, X2V = frameIndex.x2f(), S = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], R = prow(p);
    for (var r = R[0]; r < R[1]; r++) { if (v[r] === NULL16) continue; var x = s2 ? X2V(X2[r]) : F.sx[r]; if (isNaN(x)) continue; var y = deq(v[r], k); if (af && (y < af.lo || y > af.hi)) continue; var a = S[F.g[r]]; a[0]++; a[1] += x; a[2] += y; a[3] += x * x; a[4] += x * y; }
    return this.c.set(key, S.map(function (a) { var n = a[0], d = n * a[3] - a[1] * a[1]; if (n < 3 || !d) return null; var b = (n * a[4] - a[1] * a[2]) / d; return [b, (a[2] - b * a[1]) / n]; }));
  };

  /* ================= 그리기 ================= */
  // 배율 제한: A 미니 카드 1, B 카드 최대 2 (다운로드는 cv._dpr = 2 로 따로)
  function CanvasKit(deps) { this.deps = deps; this.off = document.createElement("canvas"); }   // off = 그리드 1:1 픽셀 그림판(확대 복사용)
  CanvasKit.prototype.dpr = function (cv) { return cv._dpr || Math.min(cv.dataset.full === "1" ? 2 : 1, window.devicePixelRatio || 1); };
  CanvasKit.prototype.measure = function (cv) { if (!cv._W) { cv._W = cv.clientWidth; cv._H = cv.clientHeight; } return cv._W && cv._H; };   // CSS 크기는 카드 생성 시 1번만 읽음
  /* 썸네일 · 리스트 막대용: 캔버스 픽셀 크기를 (pw, ph) 로 맞추고 빈 그림판을 돌려줌.
     크기가 같으면 다시 넣지 않음(넣을 때마다 메모리를 새로 잡고 레이아웃이 무효가 됨) — 변환 · 투명도만 기본값으로 돌리고 지움. 그리는 쪽은 색 · 글꼴을 매번 직접 정함 */
  CanvasKit.fit = function (cv, pw, ph) {
    var ctx = cv._ctx || (cv._ctx = cv.getContext("2d"));
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, pw, ph); }
    return ctx;
  };
  CanvasKit.prototype.prep = function (cv) {                                        // width/height 는 바뀔 때만(설정할 때마다 캔버스 메모리를 새로 잡고 레이아웃을 무효화)
    if (!this.measure(cv)) return null;
    var dpr = this.dpr(cv), W = cv._W, H = cv._H, pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    var ctx = cv._ctx || (cv._ctx = cv.getContext("2d")); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
    return { ctx: ctx, W: W, H: H, dpr: dpr };
  };
  CanvasKit.prototype.msg = function (cv, t) { var theme = this.deps.theme; var o = this.prep(cv); if (!o) return; o.ctx.fillStyle = theme.css("--muted"); o.ctx.font = "11px sans-serif"; o.ctx.fillText(t, 6, 16); };
  function nice(lo, hi, n) { if (!(hi > lo)) hi = lo + 1; var st = Math.pow(10, Math.floor(Math.log10((hi - lo) / n))), e = (hi - lo) / n / st; st *= e >= 7.5 ? 10 : e >= 3.5 ? 5 : e >= 1.5 ? 2 : 1; var o = []; for (var t = Math.ceil(lo / st) * st; t <= hi + 1e-9; t += st) o.push(+t.toPrecision(10)); return o; }
  /* 그룹 역할·표시 — gA = 비교군(강조: 주홍, 위에 그림), gB = 대조군(기준: 회청, 아래에 연하게 · 점선)
     PlotStyle.GSTY 의 [미니, 큰 카드] 쌍: 점 반경 r · 점 투명도 a · 추세선 두께 lw · 점선 dash */
  var CMP = 0, REF = 1, DRAW_ORDER = [REF, CMP];
  /* 그룹 하나만 보기(2026-12-11): B 큰 차트(S01 · S02 · S03 · 중심 맞춤 비교)의 범례 알약을 누르면 그 ITEM 카드에서만 그 그룹 점 · 선만 그림.
     아무 데나 다시 누르면 모두 보기. 상태 = ITEM 키 → 그룹(한 번에 한 ITEM), 저장하지 않음. 이미지 캐시 키에 들어감 */
  var XLSEQ = 0;                                              // Excel 추출 집계 범위 번호(트리 집계 캐시 키가 겹치지 않게)
  var SOLO = { s: {}, of: function (k) { var g = this.s[k]; return g === undefined ? -1 : g; }, any: function () { return Object.keys(this.s).length > 0; } };
  function soloOn(cv) { return cv && cv.dataset && cv.dataset.full === "1" ? SOLO.of(+cv.dataset.mk) : -1; }   // 이 캔버스에 걸린 그룹(-1 = 모두)
  function soloFit(fit, so) { if (!fit || so < 0) return fit; var o = []; o[so] = fit[so]; return o; }
  function PlotStyle(deps) { this.deps = deps; }                                  // 그룹 색은 테마를 따름 → 인스턴스(theme 주입)
  PlotStyle.ROLE = ["비교군", "대조군"];
  PlotStyle.GSTY = [{ col: "--c1", r: [1.1, 2.6], a: [.5, .55], lw: [1.3, 2.2], dash: null },   // r = 타점 반지름 [A 미니, B 큰 차트] · 2026-12-14 살짝 키움(이전 gA 0.9 · 2.2 / gB 0.8 · 1.6)
            { col: "--c3", r: [1, 1.9], a: [.45, .5], lw: [1.1, 1.6], dash: [[3, 2], [5, 3]] }];
  PlotStyle.prototype.col = function (g) { var theme = this.deps.theme; return theme.css(PlotStyle.GSTY[g].col); };
  PlotStyle.prototype.axes = function (ctx, W, H, pm, xlo, xhi, ylo, yhi, sx, sy, L) { var theme = this.deps.theme;   // L(선택, 2026-12-11) = {x, y: 축 이름, yfmt: 눈금 글자}
    ctx.strokeStyle = theme.css("--line"); ctx.fillStyle = theme.css("--muted"); ctx.font = "10px sans-serif"; ctx.lineWidth = 1; ctx.textAlign = "right";
    var yf = L && L.yfmt || function (t) { return t; }, tx = L && L.x ? H - pm.b + 12 : H - 4;   // 축 이름이 있으면 x 눈금을 한 줄 위로
    nice(ylo, yhi, 4).forEach(function (t) { var y = Math.round(sy(t)) + .5; ctx.beginPath(); ctx.moveTo(pm.l, y); ctx.lineTo(W - pm.r, y); ctx.stroke(); ctx.fillText(yf(t), pm.l - 3, y + 3); });
    ctx.textAlign = "center"; nice(xlo, xhi, 5).forEach(function (t) { ctx.fillText(t, sx(t), tx); });
    if (!L) return;
    ctx.fillStyle = theme.css("--fg"); ctx.globalAlpha = .72; ctx.font = "600 10px sans-serif";
    if (L.x) { ctx.textAlign = "center"; ctx.fillText(L.x, pm.l + (W - pm.l - pm.r) / 2, H - 3); }
    if (L.y) { ctx.save(); ctx.translate(10, pm.t + (H - pm.t - pm.b) / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = "center"; ctx.fillText(L.y, 0, 0); ctx.restore(); }
    ctx.globalAlpha = 1; ctx.font = "10px sans-serif"; ctx.fillStyle = theme.css("--muted");
  };
  /* 기준 띠 그리기(2026-12-11, A 안): 띠가 있는 구간이 이어진 덩어리마다 위 · 아래 경계를 구간 중심점으로 잇는 단조 3차 곡선(Fritsch–Carlson — 점 사이에서 값 범위를 넘지 않음),
     덩어리 양 끝은 구간 가장자리까지 평평하게. 채우기 1번 + 같은 경로 옅은 테두리(가장자리 번짐) — 그리는 양은 이전과 비슷 */
  /* 원형 타점(2026-12-11): 색 · 반지름 · 배율마다 원 한 장을 미리 그려 두고(drawImage 로 찍음) — 점마다 arc 를 그리는 것보다 빠르고, 겹친 점의 투명도 누적도 사각형 때와 같음 */
  PlotStyle.DOTS = new Map();
  PlotStyle.dot = function (ctx, X, Y, rad) {
    var t = ctx.getTransform ? ctx.getTransform() : null, k = t ? Math.abs(t.a) || 1 : 1, col = ctx.fillStyle, key = col + "|" + rad + "|" + k, sp = PlotStyle.DOTS.get(key);
    if (!sp) { var px = Math.max(1, rad * k), n = Math.ceil(px * 2) + 2; sp = document.createElement("canvas"); sp.width = sp.height = n; var g = sp.getContext("2d"); g.fillStyle = col; g.beginPath(); g.arc(n / 2, n / 2, px, 0, 2 * Math.PI); g.fill(); sp._s = n / k;
      if (PlotStyle.DOTS.size > 256) PlotStyle.DOTS.clear(); PlotStyle.DOTS.set(key, sp); }
    ctx.drawImage(sp, X - sp._s / 2, Y - sp._s / 2, sp._s, sp._s);
  };
  PlotStyle.monoPath = function (ctx, X, Y, move) {           // X 오름차순 점들을 단조 3차 곡선으로(move = 첫 점 moveTo)
    var n = X.length, d = [], m = [], i; if (move) ctx.moveTo(X[0], Y[0]); else ctx.lineTo(X[0], Y[0]); if (n < 2) return;
    for (i = 0; i < n - 1; i++) d.push((Y[i + 1] - Y[i]) / ((X[i + 1] - X[i]) || 1));
    m[0] = d[0]; m[n - 1] = d[n - 2]; for (i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 3 * (d[i - 1] + d[i]) / (2 / d[i - 1] * (d[i - 1] / d[i] + 1) + 2 / d[i] * (d[i] / d[i - 1] + 1)) || 0;
    for (i = 0; i < n - 1; i++) { var h = (X[i + 1] - X[i]) / 3; ctx.bezierCurveTo(X[i] + h, Y[i] + m[i] * h, X[i + 1] - h, Y[i + 1] - m[i + 1] * h, X[i + 1], Y[i + 1]); }
  };
  PlotStyle.smoothBand = function (ctx, BD, sx, sy, full) {
    var B = BD.B, runs = [], cur = null, j;
    for (j = 0; j < B.nb; j++) { if (BD.lo[j] === BD.lo[j]) { if (!cur) runs.push(cur = []); cur.push(j); } else cur = null; }
    ctx.beginPath();
    runs.forEach(function (r) {
      var X = [], U = [], L = [], a = sx(B.e0(r[0])), b = sx(B.e1(r[r.length - 1]));
      X.push(a); U.push(sy(BD.hi[r[0]])); L.push(sy(BD.lo[r[0]]));
      r.forEach(function (q) { X.push(sx((B.e0(q) + B.e1(q)) / 2)); U.push(sy(BD.hi[q])); L.push(sy(BD.lo[q])); });
      X.push(b); U.push(sy(BD.hi[r[r.length - 1]])); L.push(sy(BD.lo[r[r.length - 1]]));
      PlotStyle.monoPath(ctx, X, U, true);
      PlotStyle.monoPath(ctx, X.slice().reverse(), L.slice().reverse(), false); ctx.closePath();
    });
    ctx.fill();
    if (full) { ctx.save(); ctx.globalAlpha = .45; ctx.lineWidth = 4; ctx.strokeStyle = ctx.fillStyle; ctx.lineJoin = "round"; ctx.stroke(); ctx.restore(); }   // 가장자리 번짐(큰 차트만)
  };
  PlotStyle.prototype.legendItem = function (ctx, x, g, lab, sub) { var style = this, theme = this.deps.theme;   // 범례 한 칸(2026-12-11): 알약 안에 [선 + 점] 견본 · 그룹 이름(굵게) · 역할(흐리게). 반환 = 다음 x
    var St = PlotStyle.GSTY[g], col = style.col(g), y = 9, h = 16;
    ctx.save(); ctx.font = "600 10px sans-serif"; var w1 = ctx.measureText(lab).width; ctx.font = "10px sans-serif"; var w2 = sub ? ctx.measureText(sub).width + 4 : 0;
    var w = 8 + 18 + 6 + w1 + w2 + 8, cv = ctx.canvas, so = soloOn(cv);
    if (cv && cv._lg) cv._lg.push({ g: g, x0: x, x1: x + w + 1, y0: 0, y1: 22 });   // 알약 누르기 판정용(CSS px)
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x + .5, y - h / 2 + .5, w, h, 8); else ctx.rect(x + .5, y - h / 2 + .5, w, h);
    ctx.fillStyle = theme.css("--card"); ctx.fill(); ctx.strokeStyle = theme.css("--line"); ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = St.dash ? 1.6 : 2.2; ctx.setLineDash(St.dash ? [3, 2] : []);
    ctx.beginPath(); ctx.moveTo(x + 8, y + .5); ctx.lineTo(x + 26, y + .5); ctx.stroke(); ctx.setLineDash([]);
    var r = St.r[1] + .6; ctx.fillRect(x + 17 - r, y + .5 - r, 2 * r, 2 * r);
    ctx.textAlign = "left"; ctx.font = "600 10px sans-serif"; ctx.fillStyle = theme.css("--fg"); ctx.fillText(lab, x + 32, y + 4);
    if (sub) { ctx.font = "10px sans-serif"; ctx.fillStyle = theme.css("--muted"); ctx.fillText(sub, x + 32 + w1 + 4, y + 4); }
    ctx.restore(); if (so >= 0 && so !== g) { ctx.save(); ctx.globalAlpha = .6; ctx.fillStyle = theme.css("--card"); ctx.fillRect(x, y - h / 2, w + 1, h + 1); ctx.restore(); }   // 숨긴 그룹 알약 = 흐리게
    return x + w + 6;
  };
  PlotStyle.prototype.legend = function (ctx, pm, fit) { var style = this;     // 범례 = 그룹 두 칸만(2026-12-11: 기울기 숫자 · 점 수 · 기준 밖 · 필터 글은 뺌 — 도움말에만)
    var x = pm.l; [CMP, REF].forEach(function (g) { x = style.legendItem(ctx, x, g, GR[g], PlotStyle.ROLE[g]); });
  };
  PlotStyle.prototype.trend = function (ctx, fit, xlo, xhi, sx, sy, pm, W, H, full) { var style = this, theme = this.deps.theme;   // 그룹별 추세선: 대조군(점선·가늘게) 먼저 → 비교군(실선·굵게). 바탕색 테두리로 점 위에서도 보이게
    var f1 = full ? 1 : 0;
    ctx.save(); ctx.beginPath(); ctx.rect(pm.l, pm.t, W - pm.l - pm.r, H - pm.t - pm.b); ctx.clip();
    DRAW_ORDER.forEach(function (g) { var f = fit[g], S = PlotStyle.GSTY[g]; if (!f) return;
      [[theme.css("--panel"), S.lw[f1] + 2, null], [style.col(g), S.lw[f1], S.dash && S.dash[f1]]].forEach(function (st) {
        ctx.strokeStyle = st[0]; ctx.lineWidth = st[1]; ctx.setLineDash(st[2] || []); ctx.beginPath(); ctx.moveTo(sx(xlo), sy(f[0] * xlo + f[1])); ctx.lineTo(sx(xhi), sy(f[0] * xhi + f[1])); ctx.stroke(); }); });
    ctx.setLineDash([]); ctx.restore();
  };

  /* 구간 나누기: S01 의 slot_x 가 N 종 이하면 값마다 1구간, 아니면 N 등분. 기준 띠 · diff plot · 간략 diff 막대가 같은 구간을 씀 */
  function Binner(deps) { this.deps = deps; }
  Binner.N = 16;
  Binner.prototype.of = function (s2) { var frameIndex = this.deps.frameIndex;
    var N = Binner.N, fc = FAC[frameIndex.facIdx()], xlo = s2 ? fc.xlo : M.frame.sxlo, xhi = s2 ? fc.xhi : M.frame.sxhi, span = (xhi - xlo) || 1;   // N = 지역 값(bin 은 점마다 불림 — 핫 루프 규칙)
    var intX = !s2 && M.frame.sxhi - M.frame.sxlo + 1 <= N, nb = intX ? M.frame.sxhi - M.frame.sxlo + 1 : N;
    return intX ? { nb: nb, xlo: xlo - .5, xhi: xhi + .5, bin: function (x) { return x - M.frame.sxlo; }, e0: function (j) { return M.frame.sxlo + j - .5; }, e1: function (j) { return M.frame.sxlo + j + .5; } }
      : { nb: nb, xlo: xlo, xhi: xhi, bin: function (x) { return Math.min(N - 1, Math.max(0, Math.floor((x - xlo) / span * N))); },
          e0: function (j) { return xlo + j * span / N; }, e1: function (j) { return xlo + (j + 1) * span / N; } };
  };
  /* 기준 띠: x 구간별 대조군(B) 중앙값 ± 2·강건σ(MAD). 비교군(A) 점이 띠 밖이면 진하게, 안이면 흐리게 → 기준을 벗어난 A 가 바로 보임
     구간 = diff plot 과 같음(S01 의 slot_x 가 16종 이하면 값마다 1구간). B 점 5개 미만 구간은 띠 없음(판정 불가 → 그 구간 A 는 숨기지 않고 진하게, 비율 계산에서는 제외) */
  function BandModel(deps) { this.deps = deps; this.c = new Lru(256); }
  BandModel.K = 2;
  BandModel.prototype.of = function (k, v, p, s2, af) { var binning = this.deps.binning, data = this.deps.data, frameIndex = this.deps.frameIndex; var F = data.F;
    var key = k + "|" + p + "|" + (s2 ? "f" + frameIndex.facIdx() : "x") + "|" + (af ? 1 : 0), h = this.c.get(key); if (h) return h;   // 제외 무관 → 키에 제외 버전 없음
    var BN = binning.of(s2), X2 = s2 ? frameIndex.x2arr() : null, X2V = frameIndex.x2f(), ys = [], j, R = prow(p, REF);   // 기준 띠 = 제외와 무관하게 대조군 전체(diffModel 기준과 같은 원칙)
    for (j = 0; j < BN.nb; j++) ys.push([]);
    for (var r = R[0]; r < R[1]; r++) {
      if (v[r] === NULL16) continue; var x = s2 ? X2V(X2[r]) : F.sx[r]; if (isNaN(x)) continue;
      var y = deq(v[r], k); if (af && (y < af.lo || y > af.hi)) continue; ys[BN.bin(x)].push(y);
    }
    var lo = new Float64Array(BN.nb).fill(NaN), hi = new Float64Array(BN.nb).fill(NaN);
    for (j = 0; j < BN.nb; j++) if (ys[j].length >= 5) { var mj = med(ys[j]), sj = rsd(ys[j]); lo[j] = mj - BandModel.K * sj; hi[j] = mj + BandModel.K * sj; }
    return this.c.set(key, { B: BN, lo: lo, hi: hi });
  };

  function GridRenderer(deps) { this.deps = deps; }
  GridRenderer.prototype.key = function (cv, d, k, full) { var dstate = this.deps.store.data; return "g|" + k + "|" + d.p + "|" + d.g + "|" + (full ? 1 : 0) + "|" + dstate.scale + "|" + dstate.mode + "|" + (dstate.af ? 1 : 0); };   // 색 스케일·맵 표시 · auto-filter
  GridRenderer.prototype.draw = function (cv, o, v) { var data = this.deps.data, excl = this.deps.excl, frameIndex = this.deps.frameIndex, kit = this.deps.kit, selection = this.deps.selection, theme = this.deps.theme, values = this.deps.values; var PAIR = frameIndex.PAIR; var F = data.F;                              // partition p · group g(0 gA, 1 gB, 2 = diff gA−gB) · metric k 격자(슬롯 1개 = 1칸)
    var k = +cv.dataset.mk, p = +cv.dataset.p, g = +cv.dataset.g, dif = g === 2, ctx = o.ctx, P = M.partitions[p], full = cv.dataset.full === "1";
    var W = P.x1 - P.x0 + 1, H = P.y1 - P.y0 + 1, pad = full ? 8 : 2, CI = GridRenderer.circ(F, p);   // 원판 원(2026-12-11): 슬롯 범위를 가로 · 세로 따로 늘려 원 안에 둥글게(칸 = 직사각형 가능) · 가운데 = 원 중심
    var D = Math.min(o.W, o.H) - 2 * pad, kk = CI ? D / (2 * CI.ru) : 0;
    var sx = CI ? kk / CI.ax : Math.min((o.W - 2 * pad) / W, (o.H - 2 * pad) / H), sy = CI ? kk / CI.ay : sx, s = Math.min(sx, sy);   // s = 작은 쪽(크기 문턱 판단용)
    var ox = CI ? o.W / 2 - CI.cx * sx : (o.W - W * sx) / 2, oy = CI ? o.H / 2 - CI.cy * sy : (o.H - H * sy) / 2;
    var r0 = g === 1 ? P.gs : P.r0, r1 = g === 1 ? P.r1 : P.gs, ex = excl.mask(k), sel = selection.of(k, p), nul = theme.hex("--null"), pan = theme.hex("--panel");
    var col = dif ? values.diffColor(k, v) : values.color(k, v), X = function (r) { return dif && PAIR[r] >= 0 ? ex[r] || ex[PAIR[r]] : ex[r]; };
    var inSel = function (r) { return sel.mask[r] || (dif && PAIR[r] >= 0 && sel.mask[PAIR[r]]); };
    var mu = sel ? theme.hex("--muted") : null, gry = sel ? [pan[0] * .8 + mu[0] * .2, pan[1] * .8 + mu[1] * .2, pan[2] * .8 + mu[2] * .2] : null;   // 선택 밖 = 값 색 없는 균일 옅은 회색(제외 = 바탕색과 구분)
    kit.off.width = W; kit.off.height = H; var oc = kit.off.getContext("2d"), img = oc.createImageData(W, H), d = img.data;
    var DM = data.dropM;                                     // gA 에 없는 슬롯의 gB 행 = 그리지 않음(2026-12-11)
    var UM = data.usM, UQ = UM && !dif ? data.usQ(k) : null, UI = data.usI, mu2 = UM ? theme.hex("--muted") : null, ugry = UM ? [pan[0] * .86 + mu2[0] * .14, pan[1] * .86 + mu2[1] * .14, pan[2] * .86 + mu2[2] * .14] : null;   // 판정 영역 밖 = 원래 값 색을 바탕 쪽으로 흐리게(DIFF = 옅은 회색)
    var uOut = function (r) { return UM && (UM[r] || (dif && PAIR[r] >= 0 && UM[PAIR[r]])); };
    for (var r = r0; r < r1; r++) { if (DM && DM[r]) continue;
      var xr = X(r), c = xr ? pan : (col(r) || nul), i = ((F.sy[r] - P.y0) * W + (F.sx[r] - P.x0)) * 4;
      if (!xr && uOut(r)) { var uq = UQ ? UQ[UI[r]] : NULL16, uc = uq !== NULL16 && uq != null && col.x ? col.x(deq(uq, k)) : null; c = uc ? [uc[0] * .3 + pan[0] * .7, uc[1] * .3 + pan[1] * .7, uc[2] * .3 + pan[2] * .7] : ugry; }
      if (sel && !xr && !inSel(r)) c = gry;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
    }
    oc.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(kit.off, ox, oy, W * sx, H * sy);
    if (sel && full && s >= 4) { ctx.strokeStyle = theme.css("--fg"); ctx.globalAlpha = .7; ctx.lineWidth = 1; ctx.beginPath();   // 선택 칸 테두리(큰 맵만)
      for (r = r0; r < r1; r++) if (!(DM && DM[r]) && !X(r) && inSel(r)) ctx.rect(ox + (F.sx[r] - P.x0) * sx + .5, oy + (F.sy[r] - P.y0) * sy + .5, sx - 1, sy - 1);
      ctx.stroke(); ctx.globalAlpha = 1; }
    if (full && s >= 5) {                                    // 칸 간격(확대 크기일 때만)
      ctx.strokeStyle = theme.css("--card"); ctx.lineWidth = 1; ctx.beginPath();
      for (var gx = 0; gx <= W; gx++) { ctx.moveTo(ox + gx * sx, oy); ctx.lineTo(ox + gx * sx, oy + H * sy); }
      for (var gy = 0; gy <= H; gy++) { ctx.moveTo(ox, oy + gy * sy); ctx.lineTo(ox + W * sx, oy + gy * sy); }
      ctx.stroke();
    }
    if (s >= 3) {                                            // 결측 빗금: 미니 맵에도(쿨-웜 가운데 회색과 결측 색이 헷갈리지 않게)
      ctx.strokeStyle = theme.css("--hatch"); ctx.lineWidth = 1; ctx.beginPath();
      for (r = r0; r < r1; r++) if (!(DM && DM[r]) && !X(r) && !col(r) && !uOut(r)) { var hx = ox + (F.sx[r] - P.x0) * sx, hy = oy + (F.sy[r] - P.y0) * sy; ctx.moveTo(hx + 1, hy + sy - 1); ctx.lineTo(hx + sx - 1, hy + 1); }
      ctx.stroke();
    }
    if (full && s >= 4) { ctx.strokeStyle = theme.css("--muted"); ctx.lineWidth = 1; ctx.beginPath();   // 제외 슬롯 ×
      for (r = r0; r < r1; r++) if (!(DM && DM[r]) && X(r)) { var x = ox + (F.sx[r] - P.x0) * sx, y = oy + (F.sy[r] - P.y0) * sy; ctx.moveTo(x + 1, y + 1); ctx.lineTo(x + sx - 1, y + sy - 1); ctx.moveTo(x + sx - 1, y + 1); ctx.lineTo(x + 1, y + sy - 1); }
      ctx.stroke(); }
    if (full && HAS_T && s >= 3) {                           // 타일 경계(오른쪽·아래 이웃과 타일이 다르면 선)
      var GI = values.grid(p, g === 1 ? 1 : 0); ctx.strokeStyle = theme.css("--fg"); ctx.globalAlpha = .5; ctx.lineWidth = 1; ctx.beginPath();
      for (r = r0; r < r1; r++) { if (DM && DM[r]) continue;
        var cx = F.sx[r] - P.x0, cy = F.sy[r] - P.y0, rr = cx + 1 < W ? GI.a[cy * W + cx + 1] : -1, rb = cy + 1 < H ? GI.a[(cy + 1) * W + cx] : -1;
        if (rr >= 0 && F.t[rr] !== F.t[r]) { ctx.moveTo(ox + (cx + 1) * sx, oy + cy * sy); ctx.lineTo(ox + (cx + 1) * sx, oy + (cy + 1) * sy); }
        if (rb >= 0 && F.t[rb] !== F.t[r]) { ctx.moveTo(ox + cx * sx, oy + (cy + 1) * sy); ctx.lineTo(ox + (cx + 1) * sx, oy + (cy + 1) * sy); }
      }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (CI) { ctx.strokeStyle = theme.css("--muted"); ctx.globalAlpha = .75; ctx.lineWidth = full ? 1.3 : 1; ctx.beginPath(); ctx.arc(o.W / 2, o.H / 2, D / 2, 0, 2 * Math.PI); ctx.stroke(); ctx.globalAlpha = 1; }   // 원판 원
    cv._geo = { ox: ox, oy: oy, s: sx, sy: sy, r0: r0, r1: r1, P: P, g: g };   // s = 가로 칸 · sy = 세로 칸
  };
  GridRenderer.CIRC = {};                                     // partition 별 원판 원: 중심(셀) · 범위(ax · ay 칸) · 정규 반지름 ru(범위를 가로 · 세로 따로 1 로 늘린 좌표에서 가장 먼 슬롯 모서리 + 여유) — 두 그룹 슬롯 합, frame 하나에 고정
  GridRenderer.circ = function (F, p) { var c = GridRenderer.CIRC[p]; if (c !== undefined) return c;
    var P = M.partitions[p], x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, r, R2 = 0;
    var DMc = GridRenderer.dropM;
    for (r = P.r0; r < P.r1; r++) { if (DMc && DMc[r]) continue; var x = F.sx[r] - P.x0, y = F.sy[r] - P.y0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (!(x1 >= x0)) return (GridRenderer.CIRC[p] = null);
    var cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2, AX = x1 - x0 + 1, AY = y1 - y0 + 1;
    for (r = P.r0; r < P.r1; r++) { if (DMc && DMc[r]) continue; var qx = F.sx[r] - P.x0, qy = F.sy[r] - P.y0, dx = Math.max(Math.abs(qx - cx), Math.abs(qx + 1 - cx)) / AX, dy = Math.max(Math.abs(qy - cy), Math.abs(qy + 1 - cy)) / AY; R2 = Math.max(R2, dx * dx + dy * dy); }
    return (GridRenderer.CIRC[p] = { cx: cx, cy: cy, ax: AX, ay: AY, ru: Math.sqrt(R2) + .35 / Math.max(AX, AY) });
  };

  function ScatterRenderer(deps) { this.deps = deps; }
  ScatterRenderer.prototype.key = function (cv, d, k, full) { var dstate = this.deps.store.data, frameIndex = this.deps.frameIndex; return "s|" + d.tab + "|" + k + "|" + d.p + "|" + (d.tab === "sc2" ? frameIndex.facIdx() : "") + "|" + (full ? 1 : 0) + "|" + (dstate.af ? 1 : 0); };
  ScatterRenderer.prototype.draw = function (cv, o, v) { var autoFilter = this.deps.autoFilter, bands = this.deps.bands, data = this.deps.data, dstate = this.deps.store.data, excl = this.deps.excl, fits = this.deps.fits, frameIndex = this.deps.frameIndex, selection = this.deps.selection, style = this.deps.style, theme = this.deps.theme; var F = data.F;                           // 카드 산점: 카드 partition 의 gA·gB 점만, 범례 = group. y 범위는 metric 공통(partition 간 비교)
    var k = +cv.dataset.mk, p = +cv.dataset.p, s2 = cv.dataset.tab === "sc2", ctx = o.ctx, W = o.W, H = o.H, m = M.metrics[k], full = cv.dataset.full === "1";
    var pm = full ? { l: 50, r: 8, t: 24, b: 30 } : { l: 2, r: 2, t: 2, b: 2 };   // 위 = 범례 한 줄 · 왼쪽 · 아래 = 축 이름(2026-12-11)
    var fc = FAC[frameIndex.facIdx()], X2 = s2 ? frameIndex.x2arr() : null, X2V = frameIndex.x2f(), xlo = s2 ? fc.xlo : M.frame.sxlo, xhi = s2 ? fc.xhi : M.frame.sxhi, ylo = m.dlo, yhi = m.dhi;
    var ex = excl.mask(k), ai = autoFilter.info(k, v, p), af = dstate.af ? ai : null;   // A 미니도 같은 숨김 + y 축 맞춤
    var y0 = af ? af.kmin : ai.amin, y1 = af ? af.kmax : ai.amax;   // 켬 = 남은 점 · 끔 = 모든 점(이전 끔 = p1–p99 라 켜면 오히려 넓어졌음)
    if (isFinite(y0) && isFinite(y1)) { var pd = (y1 - y0) * .06 || 1; ylo = y0 - pd; yhi = y1 + pd; }
    else { var sp = (m.dhi - m.dlo) * .08; ylo -= sp; yhi += sp; }
    var sx = function (x) { return pm.l + (x - xlo) / ((xhi - xlo) || 1) * (W - pm.l - pm.r); }, sy = function (y) { return H - pm.b - (y - ylo) / ((yhi - ylo) || 1) * (H - pm.t - pm.b); };
    if (full) style.axes(ctx, W, H, pm, xlo, xhi, ylo, yhi, sx, sy, { x: s2 ? fc.name + " 값" : "slot X", y: m.key + " 값" });   // S01: slot X · S02: 구분인자 값 → ITEM 값
    var f1 = full ? 1 : 0, sel = selection.of(k, p), out = 0, mut = theme.css("--muted"), hits = [[], []], BD = bands.of(k, v, p, s2, af), bout = 0, bn = 0, so = soloOn(cv);
    // ⑦ 기준 띠(대조군 중앙값 ± 2σ, x 구간별) — 맨 아래
    ctx.save(); ctx.beginPath(); ctx.rect(pm.l, pm.t, W - pm.l - pm.r, H - pm.t - pm.b); ctx.clip(); ctx.fillStyle = theme.css("--band");
    PlotStyle.smoothBand(ctx, BD, sx, sy, full);                 // 2026-12-11: 구간 직사각형 → 구간 중심을 이은 부드러운 띠(값을 넘쳐 출렁이지 않는 곡선) · 가장자리 살짝 흐리게
    ctx.restore();
    var UM = data.usM, UQ = UM ? data.usQ(k) : null;             // 판정 영역 밖 점 = 맨 아래에 흐린 회색(계산 · 띠 · 추세에는 안 들어감)
    if (UQ) { ctx.save(); ctx.beginPath(); ctx.rect(pm.l, pm.t, W - pm.l - pm.r, H - pm.t - pm.b); ctx.clip(); ctx.fillStyle = mut; ctx.globalAlpha = full ? .16 : .12;
      for (var Ru = prow(p), ru = Ru[0]; ru < Ru[1]; ru++) { if (!UM[ru] || (so >= 0 && F.g[ru] !== so)) continue; var uq = UQ[data.usI[ru]]; if (uq === NULL16) continue;
        var ux = s2 ? X2V(X2[ru]) : F.sx[ru]; if (isNaN(ux)) continue; PlotStyle.dot(ctx, sx(ux), sy(deq(uq, k)), PlotStyle.GSTY[F.g[ru]].r[full ? 1 : 0]); }
      ctx.restore(); }
    // ① 대조군 먼저(작게·연하게) → 비교군 위(띠 안 = 흐리게, 띠 밖 = 진하게)
    DRAW_ORDER.forEach(function (g) { if (so >= 0 && g !== so) return;   // 그룹 하나만 보기
      var S = PlotStyle.GSTY[g], rad = S.r[f1], strong = [], cmp = g === CMP;
      ctx.fillStyle = sel ? mut : style.col(g); ctx.globalAlpha = sel ? .12 : cmp ? (full ? .16 : .14) : S.a[f1];
      for (var R = prow(p, g), r = R[0]; r < R[1]; r++) {
        if (v[r] === NULL16 || ex[r]) continue;
        var x = s2 ? X2V(X2[r]) : F.sx[r]; if (isNaN(x)) continue;          // S02: 고른 구분인자에 그 슬롯 행이 없으면 점 없음
        var y = deq(v[r], k); if (af && (y < af.lo || y > af.hi)) continue;
        var yr = y; if (y < ylo || y > yhi) { out++; y = Math.max(ylo, Math.min(yhi, y)); }
        var X = sx(x), Y = sy(y);
        if (sel && sel.mask[r]) { hits[g].push(X, Y); continue; }
        if (cmp) { var bj = BD.B.bin(x), lo = BD.lo[bj]; if (lo === lo) bn++;      // 띠 없는 구간(대조군 점 부족)의 비교군 점은 진하게, 비율 계산에선 제외
          if (lo !== lo || yr < lo || yr > BD.hi[bj]) { if (lo === lo) bout++; strong.push(X, Y); continue; } }
        PlotStyle.dot(ctx, X, Y, rad);
      }
      if (strong.length) { ctx.globalAlpha = sel ? .12 : full ? .8 : .75; for (var i = 0; i < strong.length; i += 2) PlotStyle.dot(ctx, strong[i], strong[i + 1], rad); }
    });
    ctx.globalAlpha = .9;
    DRAW_ORDER.forEach(function (g) { var H2 = hits[g], rad = PlotStyle.GSTY[g].r[f1]; ctx.fillStyle = style.col(g); for (var h = 0; h < H2.length; h += 2) PlotStyle.dot(ctx, H2[h], H2[h + 1], rad); });
    ctx.globalAlpha = 1;
    var fit = fits.of(k, v, s2, p, af); style.trend(ctx, soloFit(fit, so), xlo, xhi, sx, sy, pm, W, H, full);
    if (full) { cv._lg = []; style.legend(ctx, pm, fit);                     // 점 수 · 기준 밖 · 기울기 · 필터 = 그림에서 빼고 도움말로(2026-12-11)
      cv.title = (s2 ? "구분인자 " + fc.name + " · " : "") + pLab(p, " ") + "점" + (bn ? " · " + GR[CMP] + " 기준 밖 " + bout + "/" + bn + " (" + Math.round(100 * bout / bn) + "%)" : "") + (out ? " · 범위 밖 " + out : "") + (af && af.removed ? " · 필터 −" + af.removed : "")
        + (fit ? "\n기울기: " + [CMP, REF].map(function (g) { return GR[g] + " " + (fit[g] ? fmt(fit[g][0]) : "–"); }).join(" · ") : ""); }
    cv._sg = { sx: sx, sy: sy, ylo: ylo, yhi: yhi, s2: s2, af: af };
  };
  /* diff plot = "중심 맞춤 비교" (대조군 = gB = 기준, 비교군 = gA — CMP/REF 상수)
     위: 비교군을 수준 차(평균 차)만큼 옮겨 대조군 위에 겹쳐 그림 + 그룹별 추세선 → 중심만 다르면 두 구름·두 선이 포개짐
     아래 띠(x 16구간) = "튀는 구간만" (A 간략 막대와 같은 문법): 가운데 선 = 대조군 기준(0)
       구간마다 막대 = 비교군의 대조군 추세 대비 중앙값 차(중심 맞춤 후 = 모양 차). 위 = gA 높음 · 아래 = 낮음
       정상(|차| < 그 구간 gB 잔차 1σ) = 짧은 회색 · 유의(|차| ≥ gB 1σ, 효과 크기 기준) = 주홍
       산포 이상(gA/gB 잔차 σ 비가 [0.8, 1.25] 밖, 구간 두 그룹 모두 점 30개 이상일 때만) = 막대 반대쪽 끝의 작은 ◆ (위치 차와 구분)
     통계는 강건값(중앙값 · MAD σ): 튀는 점 몇 개가 판정을 흔들지 않게
     점 집합: 카드 partition 의 점 중 결측·제외·auto-filter 숨김 제외. 판정은 화면 표시용(빌드 diff rank 점수와 별개) */
  function DiffModel(deps) { this.deps = deps; }                                   // 캐시 없음(선택 · 제외 · 필터가 바뀌면 다시 계산 — 카드 그림은 이미지 캐시가 맡음)
  DiffModel.SPREAD_LO = 0.8; DiffModel.SPREAD_HI = 1.25; DiffModel.SPREAD_N = 30; DiffModel.BIN_K = 1;   // DiffModel.SPREAD_N = 산포 판정에 필요한 구간별 그룹 점 수
  function lsq(xs, ys) { var n = xs.length, mx = 0, my = 0, i; for (i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; } mx /= n; my /= n; var a = 0, b = 0; for (i = 0; i < n; i++) { a += (xs[i] - mx) * (ys[i] - my); b += (xs[i] - mx) * (xs[i] - mx); } var k = b ? a / b : 0; return [k, my - k * mx]; }
  function med(a) { if (!a.length) return 0; var s = Float64Array.from(a).sort(), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
  function rsd(a) { if (a.length < 2) return 0; var m = med(a), d = a.map(function (x) { return Math.abs(x - m); }); return 1.4826 * med(d); }   // 강건 σ(MAD) — 튀는 점 몇 개에 흔들리지 않게
  function sdv(a) { if (a.length < 2) return 0; var m = 0, i; for (i = 0; i < a.length; i++) m += a[i]; m /= a.length; var v = 0; for (i = 0; i < a.length; i++) v += (a[i] - m) * (a[i] - m); return Math.sqrt(v / (a.length - 1)); }
  DiffModel.prototype.of = function (k, v, s2, p) { var autoFilter = this.deps.autoFilter, binning = this.deps.binning, data = this.deps.data, dstate = this.deps.store.data, excl = this.deps.excl, frameIndex = this.deps.frameIndex; var F = data.F;                           // 점 모으기(카드 partition) → 수준 차 · 추세선 · 구간 통계 · 판정
    var ex = excl.mask(k), af = dstate.af ? autoFilter.info(k, v, p) : null, X2 = s2 ? frameIndex.x2arr() : null, X2V = frameIndex.x2f(), fc = FAC[frameIndex.facIdx()];
    // G = 화면용 점(제외 빠짐, r = 행 번호 · 선택 강조용). Rf = 기준 통계용 대조군 점 = 제외와 무관하게 전체
    // (제외는 화면 숨김 · 비교군 판정에만 반영 — 기준이 제외로 흔들리지 않게)
    var G = [{ x: [], y: [], r: [] }, { x: [], y: [], r: [] }], Rf = { x: [], y: [] }, R = prow(p);
    for (var r = R[0]; r < R[1]; r++) {
      if (v[r] === NULL16) continue; var x = s2 ? X2V(X2[r]) : F.sx[r]; if (isNaN(x)) continue;
      var y = deq(v[r], k); if (af && (y < af.lo || y > af.hi)) continue; var g = F.g[r];
      if (g === REF) { Rf.x.push(x); Rf.y.push(y); }
      if (ex[r]) continue; var Gg = G[g]; Gg.x.push(x); Gg.y.push(y); Gg.r.push(r);
    }
    var Cp = G[CMP];                                           // 기준 = 대조군(전체), 옮겨 겹치는 쪽 = 비교군(제외 반영)
    if (Rf.x.length < 3 || Cp.x.length < 3) return null;
    var off = med(Cp.y) - med(Rf.y), yb = Cp.y.map(function (y) { return y - off; });
    var fa = lsq(Rf.x, Rf.y), fb = lsq(Cp.x, yb), BN = binning.of(s2), nb = BN.nb, bin = BN.bin;   // 구간 = 기준 띠와 같음(S01 slot_x 16종 이하면 값마다 1구간)
    var ra = Rf.y.map(function (y, i) { return y - (fa[0] * Rf.x[i] + fa[1]); }), rbAll = yb.map(function (y, i) { return y - (fb[0] * Cp.x[i] + fb[1]); });
    var A = [], B = [], D = [], i, j;                          // A = 대조군 잔차, B = 비교군 잔차(자기 추세), D = 비교군 − 대조군 추세
    for (j = 0; j < nb; j++) { A.push([]); B.push([]); D.push([]); }
    for (i = 0; i < ra.length; i++) A[bin(Rf.x[i])].push(ra[i]);
    for (i = 0; i < yb.length; i++) { var bj = bin(Cp.x[i]); B[bj].push(rbAll[i]); D[bj].push(yb[i] - (fa[0] * Cp.x[i] + fa[1])); }
    var bins = [];
    for (j = 0; j < nb; j++) {
      if (A[j].length < 3 || B[j].length < 3) { bins.push(null); continue; }
      var sa = rsd(A[j]), sb = rsd(B[j]), md = med(D[j]) - med(A[j]), mo = sa > 0 && Math.abs(md) >= DiffModel.BIN_K * sa;   // 중앙값·MAD 기반(강건). 유의 = 효과 크기(gB 1σ)
      bins.push({ sa: sa, sb: sb, md: md, mo: mo, so: sa > 0 && A[j].length >= DiffModel.SPREAD_N && B[j].length >= DiffModel.SPREAD_N && (sb / sa < DiffModel.SPREAD_LO || sb / sa > DiffModel.SPREAD_HI) });   // 점이 적으면 σ 비가 흔들려 산포 판정 안 함
    }
    var dxlo = BN.xlo, dxhi = BN.xhi;                           // S02 x 축 = 정리 후 남은 인자 값 범위(binning)
    return { G: G, yb: yb, off: off, fa: fa, fb: fb, xlo: dxlo, xhi: dxhi, bins: bins, nb: nb, fc: fc, rem: af ? af.removed : 0 };   // 정수 x 면 xlo/xhi = 값 ± 0.5
  };
  function DiffRenderer(deps) { this.deps = deps; }
  DiffRenderer.prototype.key = function (cv, d, k) { var dstate = this.deps.store.data, frameIndex = this.deps.frameIndex; return "sd|" + d.tab + "|" + k + "|" + d.p + "|" + (d.tab === "sc2" ? frameIndex.facIdx() : "") + "|" + (dstate.af ? 1 : 0); };
  DiffRenderer.prototype.draw = function (cv, o, v) { var diffs = this.deps.diffs, selection = this.deps.selection, style = this.deps.style, theme = this.deps.theme;
    var k = +cv.dataset.mk, p = +cv.dataset.p, s2 = cv.dataset.tab === "sc2", ctx = o.ctx, W = o.W, H = o.H, Dm = diffs.of(k, v, s2, p);
    cv._sg = null;                                            // 브러시 대상 아님
    if (!Dm) { ctx.fillStyle = theme.css("--muted"); ctx.font = "11px sans-serif"; ctx.fillText("비교할 점이 부족함", 6, 16); return; }
    var stripH = Math.max(30, Math.min(44, Math.round(H * .16))), pm = { l: 38, r: 8, t: 24, b: 4 }, mainB = H - 16 - stripH - 6;   // 아래 띠는 납작하게(참고용, 카드 높이의 약 16%·30~44px)
    var allY = Float64Array.from(Dm.G[REF].y.concat(Dm.yb)).sort(), qq = function (p) { return allY[Math.min(allY.length - 1, Math.floor(allY.length * p))]; };
    var ylo = qq(.002), yhi = qq(.998), pd = (yhi - ylo) * .08 || 1; ylo -= pd; yhi += pd;   // y 범위 = 0.2~99.8% (튀는 점은 가장자리에 붙임)
    var cl = function (y) { return Math.max(ylo, Math.min(yhi, y)); };
    var sx = function (x) { return pm.l + (x - Dm.xlo) / ((Dm.xhi - Dm.xlo) || 1) * (W - pm.l - pm.r); }, sy = function (y) { return mainB - (y - ylo) / ((yhi - ylo) || 1) * (mainB - pm.t); };
    // 본 그림: 축(눈금 y 만) + 점 + 추세선
    ctx.strokeStyle = theme.css("--line"); ctx.fillStyle = theme.css("--muted"); ctx.font = "10px sans-serif"; ctx.lineWidth = 1; ctx.textAlign = "right";
    nice(ylo, yhi, 3).forEach(function (t) { var y = Math.round(sy(t)) + .5; ctx.beginPath(); ctx.moveTo(pm.l, y); ctx.lineTo(W - pm.r, y); ctx.stroke(); ctx.fillText(t, pm.l - 3, y + 3); });
    var sel = selection.of(k, p), PTS = []; PTS[REF] = [Dm.G[REF].x, Dm.G[REF].y, Dm.G[REF].r]; PTS[CMP] = [Dm.G[CMP].x, Dm.yb, Dm.G[CMP].r];
    // 대조군(기준) 먼저 작고 연하게 → 비교군(옮긴 점) 위에 진하게. 선택(단일·글로벌)이 있으면 선택 밖 = 흐린 회색, 선택 점 = 그룹 색으로 맨 위(산점과 같은 문법)
    var mut = theme.css("--muted"), hit = [[], []], so = soloOn(cv);
    DRAW_ORDER.forEach(function (g) { if (so >= 0 && g !== so) return;   // 그룹 하나만 보기
      var S = PTS[g], rad = PlotStyle.GSTY[g].r[1]; ctx.fillStyle = sel ? mut : style.col(g); ctx.globalAlpha = sel ? .12 : g === CMP ? .5 : .45;
      for (var j = 0; j < S[0].length; j++) { var X = sx(S[0][j]), Y = sy(cl(S[1][j])); if (sel && sel.mask[S[2][j]]) { hit[g].push(X, Y); continue; } PlotStyle.dot(ctx, X, Y, rad); }
    });
    if (sel) { ctx.globalAlpha = .9; DRAW_ORDER.forEach(function (g) { var Hh = hit[g], rad = PlotStyle.GSTY[g].r[1]; ctx.fillStyle = style.col(g); for (var h = 0; h < Hh.length; h += 2) PlotStyle.dot(ctx, Hh[h], Hh[h + 1], rad); }); }
    ctx.globalAlpha = 1;
    var FT = []; FT[REF] = Dm.fa; FT[CMP] = Dm.fb;
    style.trend(ctx, soloFit(FT, so), Dm.xlo, Dm.xhi, sx, sy, { l: pm.l, r: pm.r, t: pm.t, b: H - mainB }, W, H, true);
    // 아래 띠: 튀는 구간만 — 기준선(0) + 구간 막대(정상 = 짧은 회색, gB 1σ 밖 = 주홍) + 산포 이상 ◆
    var y0 = mainB + 6, Mx = 0; Dm.bins.forEach(function (b) { if (b) Mx = Math.max(Mx, Math.abs(b.md), DiffModel.BIN_K * b.sa); }); Mx = Mx || 1;
    var half = stripH / 2 - 6, yc = Math.round(y0 + stripH / 2), ys = function (val) { return yc - val / Mx * half; }, bw = (W - pm.l - pm.r) / Dm.nb, warn = style.col(CMP), mut = theme.css("--muted");
    ctx.strokeStyle = theme.css("--line"); ctx.lineWidth = 1; ctx.strokeRect(pm.l + .5, y0 + .5, W - pm.l - pm.r - 1, stripH - 1);
    var hotN = 0, sprN = 0;
    Dm.bins.forEach(function (b, j) {
      if (!b) return; var bx = pm.l + j * bw + bw * .2, bww = bw * .6, bh = Math.max(1, Math.abs(ys(b.md) - yc));
      if (b.mo) hotN++;
      ctx.fillStyle = b.mo ? warn : mut; ctx.globalAlpha = b.mo ? 1 : .4; ctx.fillRect(bx, b.md >= 0 ? yc - bh : yc, bww, bh); ctx.globalAlpha = 1;
      if (b.so) {                                             // 산포 이상: 막대 반대쪽 끝에 ◆
        sprN++; var cx = bx + bww / 2, cy = b.md >= 0 ? y0 + stripH - 4 : y0 + 4, r = 2.6;
        ctx.fillStyle = theme.css("--fg"); ctx.globalAlpha = .75; ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
      }
    });
    ctx.fillStyle = theme.css("--fg"); ctx.globalAlpha = .6; ctx.fillRect(pm.l, yc - .5, W - pm.l - pm.r, 1); ctx.globalAlpha = 1;
    cv.title = "아래 띠: 구간별 gA − gB(중심 맞춤 후) · 주홍 = gB 1σ 밖 " + hotN + "구간 · ◆ 산포 차(σ 비 0.8~1.25 밖) " + sprN + "구간";
    ctx.fillStyle = theme.css("--muted"); ctx.font = "10px sans-serif";
    ctx.textAlign = "right"; ctx.fillText(GR[REF] + " 기준", pm.l - 3, y0 + 9);
    ctx.textAlign = "center"; nice(Dm.xlo, Dm.xhi, 5).forEach(function (t) { if (t >= Dm.xlo && t <= Dm.xhi) ctx.fillText(t, sx(t), H - 3); });
    // 머리: 범례만(2026-12-11 — 이동량 · 필터 글은 도움말로)
    cv.title = (cv.title ? cv.title + "\n" : "") + (s2 ? "구분인자 " + Dm.fc.name + " · " : "") + GR[CMP] + " " + (Dm.off >= 0 ? "−" : "+") + fmt(Math.abs(Dm.off)) + " 이동해 중심 맞춤" + (Dm.rem ? " · 필터 −" + Dm.rem : "");
    var lx = pm.l; cv._lg = []; ctx.save(); ctx.translate(0, 2);
    lx = style.legendItem(ctx, lx, CMP, GR[CMP], "비교군 · 중심 맞춤"); style.legendItem(ctx, lx, REF, GR[REF], "대조군 · 기준");
    ctx.restore();
  };

  function EcdfModel(bus, deps) { this.deps = deps;                                  // 카드 partition 의 group 별 정렬 값(제외 반영) — (metric, partition, 제외 버전, af) 별 LRU 256
    var c = this.c = new Lru(256);
    bus.on("exclusion", function (e) { if (e.k === null) c.clear(); }, "EcdfModel");   // 글로벌 제외 · 전체 초기화 → 비움(Refresher 보다 먼저 등록)
  }
  function afOut(af, y) { return !!af && (y < af.lo || y > af.hi); }   // auto-filter 범위 밖(af = AutoFilter.info 결과 또는 null)
  EcdfModel.prototype.sorted = function (k, v, p, af) { var data = this.deps.data, excl = this.deps.excl; var F = data.F;                             // 카드 partition 의 group 별 정렬 값(제외 반영, af 켜짐 = 중앙값 ± 10σ 밖 제외 후 누적 비율 0~1 재계산)
    var key = k + "|" + p + "|" + excl.ver(k) + "|" + (af ? "f" : ""), hit = this.c.get(key); if (hit) return hit;
    var ex = excl.mask(k), a = [[], []], R = prow(p); for (var r = R[0]; r < R[1]; r++) if (v[r] !== NULL16 && !ex[r] && !afOut(af, deq(v[r], k))) a[F.g[r]].push(v[r]);
    return this.c.set(key, a.map(function (x) { return Uint16Array.from(x).sort(); }));
  };
  EcdfModel.prototype.sel = function (k, v, p, sel, af) { var data = this.deps.data, excl = this.deps.excl; var F = data.F;                           // 선택 행의 원본 곡선 위 위치(group 별 [원값, 누적 비율] 평탄 배열) — 곡선 행 집합 · 순서 = EcdfHitTest 와 같음. 선택이 바뀔 때만 그리므로 캐시 안 함
    // 정렬 없이: 순위 = (캐시된 정렬 값에서 더 작은 값 수) + (같은 값 중 앞 행 수) → (값, 행) 오름차순 순위와 같음
    var S = this.sorted(k, v, p, af), ex = excl.mask(k), rk = [[], []], R = prow(p), seen = this.seen || (this.seen = [new Uint32Array(65536), new Uint32Array(65536)]);
    seen[0].fill(0); seen[1].fill(0);
    for (var r = R[0]; r < R[1]; r++) { var x = v[r]; if (x === NULL16 || ex[r] || afOut(af, deq(x, k))) continue;
      var g = F.g[r]; if (sel.mask[r]) rk[g].push(EcdfModel.lower(S[g], x) + seen[g][x]); seen[g][x]++; }
    return rk.map(function (a, g) { var s = S[g], n = s.length, o = []; Uint32Array.from(a).sort().forEach(function (i) { o.push(s[i], (i + .5) / n); }); return o; });   // 순위 순서(곡선 순서)로 그림
  };
  EcdfModel.lower = function (a, x) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; };   // x 보다 작은 값 수(정렬 배열)
  /* ecdf: 대조군(가는 점선) 먼저 → 비교군(굵은 실선) 위. 화면 폭 기준으로 계단을 줄여 그림(모양은 정확)
     선택(단일·글로벌)이 있으면: 원본 곡선 = 흐린 회색(곡선은 다시 계산하지 않음), 선택 행 = 곡선 위 제자리에 그룹 색 점(산점 선택 강조와 같은 문법). 제외는 곡선 자체에서 빠짐 */
  function EcdfRenderer(deps) { this.deps = deps; }
  EcdfRenderer.prototype.key = function (cv, d, k, full) { return "e|" + k + "|" + d.p + "|" + (full ? 1 : 0) + "|" + (this.deps.store.data.af ? 1 : 0); };
  EcdfRenderer.prototype.draw = function (cv, o, v) { var autoFilter = this.deps.autoFilter, dstate = this.deps.store.data, ecdfs = this.deps.ecdfs, selection = this.deps.selection, style = this.deps.style, theme = this.deps.theme;
    var k = +cv.dataset.mk, p = +cv.dataset.p, ctx = o.ctx, W = o.W, H = o.H, m = M.metrics[k], full = cv.dataset.full === "1";
    var ai = autoFilter.info(k, v, p), af = dstate.af ? ai : null, pm = full ? { l: 50, r: 8, t: 22, b: 30 } : { l: 2, r: 2, t: 2, b: 2 }, xlo, xhi;   // af: A 미니도 같은 규칙(full 무관) · 왼쪽 · 아래 = 축 이름
    var x0 = af ? af.kmin : ai.amin, x1 = af ? af.kmax : ai.amax;
    if (isFinite(x0) && isFinite(x1)) { var pd = (x1 - x0) * .06 || 1; xlo = x0 - pd; xhi = x1 + pd; }   // 산점 y 축과 같은 규칙
    else { var sp = (m.dhi - m.dlo) * .08; xlo = m.dlo - sp; xhi = m.dhi + sp; }
    var sx = function (x) { return pm.l + (Math.max(xlo, Math.min(xhi, x)) - xlo) / ((xhi - xlo) || 1) * (W - pm.l - pm.r); }, sy = function (q) { return H - pm.b - q * (H - pm.t - pm.b); };
    if (full) style.axes(ctx, W, H, pm, xlo, xhi, 0, 1, sx, sy, { x: m.key + " 값", y: "누적 비율(백분위)", yfmt: function (t) { return Math.round(t * 100) + "%"; } });   // S03 ECDF: x = ITEM 값, y = 그 값 이하의 비율
    var px = Math.max(1, Math.floor((W - pm.l - pm.r))), f1 = full ? 1 : 0, sel = selection.of(k, p), so = soloOn(cv);
    function curves(S, col, alpha) {
      DRAW_ORDER.forEach(function (g) {
        var s = S[g], St = PlotStyle.GSTY[g]; if (!s.length || (so >= 0 && g !== so)) return;   // 그룹 하나만 보기
        ctx.strokeStyle = col || style.col(g); ctx.globalAlpha = alpha; ctx.lineWidth = g === CMP ? (full ? 2.2 : 1.4) : (full ? 1.4 : 1); ctx.setLineDash(St.dash ? St.dash[f1] : []);
        ctx.beginPath(); ctx.moveTo(sx(deq(s[0], k)), sy(0));
        var step = Math.max(1, Math.floor(s.length / (px * 2)));
        for (var i2 = 0; i2 < s.length; i2 += step) { var x = sx(deq(s[i2], k)); ctx.lineTo(x, sy(i2 / s.length)); ctx.lineTo(x, sy(Math.min(1, (i2 + step) / s.length))); }
        ctx.lineTo(sx(deq(s[s.length - 1], k)), sy(1)); ctx.stroke();
      });
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    }
    var S = ecdfs.sorted(k, v, p, af);
    if (sel) { curves(S, theme.css("--muted"), .35); var SP = ecdfs.sel(k, v, p, sel, af);   // 원본 곡선(흐리게) 위 선택 행 자리에 그룹 색 점(산점 강조 문법)
      ctx.globalAlpha = .9; DRAW_ORDER.forEach(function (g) { if (so >= 0 && g !== so) return; var P = SP[g], rad = PlotStyle.GSTY[g].r[f1]; ctx.fillStyle = style.col(g);
        for (var j = 0; j < P.length; j += 2) { var X = sx(deq(P[j], k)), Y = sy(P[j + 1]); PlotStyle.dot(ctx, X, Y, rad); } });
      ctx.globalAlpha = 1;
      if (full) { ctx.font = "10px sans-serif"; ctx.textAlign = "right"; ctx.fillStyle = theme.css("--muted"); ctx.fillText((sel.global ? "글로벌 " : "") + "선택 gA " + SP[CMP].length / 2 + " · gB " + SP[REF].length / 2 + "점 · 곡선 = 전체", W - pm.r, pm.t - 4); } }   // 범례 줄 오른쪽(곡선과 겹치지 않게)
    else curves(S, null, 1);
    if (full) { cv._lg = []; style.legend(ctx, pm); }
    cv._sg = { sx: sx, sy: sy, af: af };                      // EcdfHitTest 용(그린 좌표계)
  };

  /* ecdf 박스 판정 — 박스 안에 그려진 곡선 지점의 행. 그룹별 원값 오름차순 i 번째 행 = (sx(값), sy((i + .5) / n)) — 렌더러와 같은 좌표계 */
  function EcdfHitTest(deps) { this.deps = deps; }
  EcdfHitTest.prototype.mask = function (c, inR) { var data = this.deps.data, excl = this.deps.excl; var F = data.F;
    var k = +c.dataset.mk, p = +c.dataset.p, v = data.metric(k), ex = excl.mask(k), S = c._sg, mask = new Uint8Array(M.rows), a = [[], []], R = prow(p);
    for (var r = R[0]; r < R[1]; r++) if (v[r] !== NULL16 && !ex[r] && !afOut(S.af, deq(v[r], k))) a[F.g[r]].push(r);
    a.forEach(function (rows) {
      rows.sort(function (x, y) { return v[x] - v[y] || x - y; });
      for (var i = 0, n = rows.length; i < n; i++) if (inR(S.sx(deq(v[rows[i]], k)), S.sy((i + .5) / n))) mask[rows[i]] = 1;
    });
    return mask;
  };

  /* 렌더러 = { key(cv, dataset, k, full): 그림을 바꾸는 상태(공통 꼬리 제외), draw(cv, o, v) }. 새 차트 종류 = add 한 줄. 모르는 종류 = 산점 */
  function RendererRegistry() { this.m = {}; }
  RendererRegistry.prototype.add = function (kind, r) { this.m[kind] = r; return this; };
  RendererRegistry.prototype.get = function (kind) { return this.m[kind] || this.m.sc; };

  /* 그린 이미지 캐시 — 모든 차트가 카드(partition × metric) 단위 → 키에 partition 포함. 그리드는 (metric, partition, 그룹).
     키 = 그림을 바꾸는 모든 상태. 바이트 예산 LRU(96MB). 복원 시 브러시용 좌표(_geo/_sg)도 함께 */
  function ImageCache(renderers, deps) { this.deps = deps; this.r = renderers; this.lru = new Lru(0, 96 * 1024 * 1024); this.st = { draws: 0, imgHits: 0, imgMiss: 0 }; }
  ImageCache.prototype.key = function (cv) { var excl = this.deps.excl, kit = this.deps.kit, selection = this.deps.selection, theme = this.deps.theme;
    var d = cv.dataset, k = +d.mk, full = d.full === "1", size = cv._W + "x" + cv._H + "@" + kit.dpr(cv);
    return this.r.get(d.kind).key(cv, d, k, full) + "|" + excl.ver(k) + "|" + selection.ver(k) + "|" + size + "|" + theme.ver + "|o" + soloOn(cv);
  };
  ImageCache.prototype.restore = function (cv) { var kit = this.deps.kit;              // 캐시에 있으면 복사만(매우 쌈). 스크롤 중에도 이것만은 함
    if (cv._dpr || !kit.measure(cv)) return false;
    var e = this.lru.get(this.key(cv)); if (!e) return false;
    var o = kit.prep(cv); o.ctx.setTransform(1, 0, 0, 1, 0, 0); o.ctx.drawImage(e.c, 0, 0);
    cv._geo = e.geo; cv._sg = e.sg; cv._lg = e.lg; this.st.imgHits++; delete cv.dataset.dirty; return true;
  };
  ImageCache.prototype.store = function (cv) {                // 다운로드용(2배) 그림은 캐시하지 않음
    if (cv._dpr) return;
    var c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; c.getContext("2d").drawImage(cv, 0, 0);
    this.lru.set(this.key(cv), { c: c, geo: cv._geo, sg: cv._sg, lg: cv._lg }, c.width * c.height * 4); this.st.imgMiss++;
  };
  ImageCache.prototype.clear = function () { this.lru.clear(); };
  /* 트리 썸네일(tmap · tdiff) 그림 캐시 — ImageCache 와 같은 원리(복사 재사용), 키 = 캔버스 종류 · 모델 키 · 크기 · 테마.
     모델 키(PatternMap/NodeDiff.nodeKey)가 그림을 바꾸는 상태(노드 · partition · 상위 ITEM · 제외)를 모두 담음 */
  function ThumbCache(deps) { this.deps = deps; this.lru = new Lru(0, 16 * 1024 * 1024); this.st = { draws: 0, hits: 0 }; }
  ThumbCache.dpr = function () { return Math.min(2, window.devicePixelRatio || 1); };   // 썸네일 draw 와 같은 식
  ThumbCache.prototype.key = function (cv, modelKey, w, h) { return cv.className + "|" + modelKey + "|" + w + "x" + h + "|" + this.deps.theme.ver; };
  ThumbCache.prototype.restore = function (cv, modelKey, cw, ch) {   // cw · ch = 미리 읽은 CSS 크기(여러 캔버스를 읽기 → 쓰기 순서로 처리해 강제 레이아웃 반복을 피함)
    var dpr = ThumbCache.dpr(), w = Math.round(cw * dpr), h = Math.round(ch * dpr); if (!w || !h) return false;
    var e = this.lru.get(this.key(cv, modelKey, w, h)); if (!e) return false;
    CanvasKit.fit(cv, w, h).drawImage(e.c, 0, 0); cv.title = e.title;
    this.st.hits++; delete cv.dataset.dirty; return true;
  };
  ThumbCache.prototype.store = function (cv, modelKey) {
    var c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; c.getContext("2d").drawImage(cv, 0, 0);
    this.lru.set(this.key(cv, modelKey, cv.width, cv.height), { c: c, title: cv.title }, c.width * c.height * 4);
  };
  ThumbCache.prototype.clear = function () { this.lru.clear(); };
  ThumbCache.prototype.has = function (cv, modelKey, w, h) { return this.lru.has(this.key(cv, modelKey, w, h)); };
  ThumbCache.prototype.room = function () { return this.lru.maxB - this.lru.bytes; };     // 남은 바이트(유휴 선그리기는 남은 만큼만 — 캐시를 밀어내며 끝없이 돌지 않게)
  function Counters() { this.rebuilds = 0; this.refreshes = 0; this.fills = 0; }         // 갱신 계측(테스트: 조작마다 목록 재구성 · 전체 갱신 · 카드 채움 횟수)
  /* 그리기 스케줄러
     · 빠른 스크롤 중(속도 > FAST px/ms)에는 새로 그리지 않고 캐시 복사만. 멈추고 IDLE ms 지나면 남은 것만 그림
     · 그릴 때는 한 프레임 BUDGET ms 까지만, 화면 가운데 카드부터. 화면을 벗어난(DOM 에서 빠진) 캔버스는 큐에서 버림
     · 정책 주입 policy = { prio(cv) → 숫자(작을수록 먼저), warm() (this = 스케줄러) } — 생략 시 CARD_POLICY(카드 목록). 트리 썸네일은 TreeThumbs.POLICY
     · deps.after = 먼저 끝나야 하는 스케줄러(썸네일 → 카드). 그쪽 큐가 남아 있으면 이번 프레임은 쉬고 다음 프레임에 다시 봄 */
  function DrawScheduler(draw, deps, policy) { this.deps = deps; this.policy = policy || DrawScheduler.CARD_POLICY;
    this.draw = draw; this.q = new Set(); this.raf = 0; this.fast = false; this.idleT = 0; this.warmT = 0;
    this.pumpFn = this.pump.bind(this);
  }
  DrawScheduler.BUDGET = 8; DrawScheduler.IDLE = 100; DrawScheduler.FAST = 2;
  DrawScheduler.cardPrio = function (cv) {                                               // 화면 가운데까지 거리(작을수록 먼저). style.top 은 숫자라 레이아웃 읽기 없음
    var el = cv._card, sc = el && el._sc; if (!sc) return 0;
    return Math.abs(parseFloat(el.style.top) + el._h / 2 - (sc._top + sc._vh / 2));
  };
  DrawScheduler.prototype.enqueue = function (cv) { cv.dataset.dirty = "1"; this.q.add(cv); this.kick(); };
  DrawScheduler.prototype.kick = function () { if (!this.raf && !this.fast && this.q.size) this.raf = requestAnimationFrame(this.pumpFn); };
  DrawScheduler.prototype.pump = function () {
    this.raf = 0; if (this.fast) return;
    var after = this.deps.after; if (after && after.q.size) { this.raf = requestAnimationFrame(this.pumpFn); return; }
    var t0 = performance.now(), list = [], Q = this.q, prio = this.policy.prio;
    Q.forEach(function (cv) { if (!cv.isConnected) Q.delete(cv); else list.push(cv); });
    list.sort(function (a, b) { return prio(a) - prio(b); });
    for (var i = 0; i < list.length; i++) {
      if (i && performance.now() - t0 > DrawScheduler.BUDGET) break;   // 최소 1장은 그림
      Q.delete(list[i]); this.draw(list[i]);
    }
    this.kick(); if (!Q.size) this.policy.warm.call(this);
  };
  /* 유휴 선그리기: 화면 카드를 다 그리고 스크롤이 멈춰 있으면 가상 리스트의 여유 범위(overscan)를 위아래 1화면으로 넓힘
     → 다음 화면 카드가 미리 만들어지고 그려져 이미지 캐시에 들어감. 빠른 스크롤이 시작되면 여유 범위를 다시 2행으로 */
  DrawScheduler.prototype.scheduleWarm = function () { var views = this.deps.views;
    clearTimeout(this.warmT); var self = this;
    var going = false; views.each(function (V) { if (V.A.ov > 2 || V.B.ov > 2) going = true; });   // 이미 넓히는 중이면 다음 단계는 바로(30ms), 첫 단계만 유휴 확인(250ms)
    this.warmT = setTimeout(function () {
      if (self.fast || self.q.size) return;
      views.each(function (V) { [V.A, V.B].forEach(function (L) {
        if (!L.sc.offsetParent || !L.rowH) return; var o = Math.ceil(L.sc.clientHeight / L.rowH) + 2;
        if (L.ov < o) { L.ov = Math.min(o, L.ov + 2); L.update(); }   // 2행씩 단계적으로(한 번에 1화면 카드를 만들면 긴 멈춤) → 그린 뒤 pump 가 다시 부름
      }); });
    }, going ? 30 : 250);
  };
  DrawScheduler.prototype.onScroll = function (sc) {
    var now = performance.now(), top = sc.scrollTop, dt = now - (sc._t || 0), v = dt > 0 && dt < 200 ? Math.abs(top - (sc._top || 0)) / dt : 0, self = this;
    sc._t = now; sc._top = top; sc._vh = sc.clientHeight;
    var jump = Math.abs(top - (sc._top0 === undefined ? top : sc._top0)) > sc._vh * .8; sc._top0 = top;   // 한 번에 화면 0.8개 넘게 이동해도 빠른 스크롤(첫 이벤트 포함)
    if (v > DrawScheduler.FAST || jump) { this.fast = true; if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; } }
    clearTimeout(this.idleT); this.idleT = setTimeout(function () { self.fast = false; self.kick(); self.policy.warm.call(self); }, DrawScheduler.IDLE);
  };
  DrawScheduler.CARD_POLICY = { prio: DrawScheduler.cardPrio, warm: DrawScheduler.prototype.scheduleWarm };

  /* 카드 그리기 — 동기 그리기(스케줄러 · 다운로드가 부름) · 화면 카드 칠하기(캐시 복사 또는 큐) · metric 조건으로 다시 그리기 */
  function CardPainter(images, renderers, deps) { this.deps = deps; this.img = images; this.r = renderers; this.sch = null; }
  CardPainter.prototype.draw = function (cv) { var data = this.deps.data, kit = this.deps.kit; var F = data.F;
    if (!F || !cv.isConnected) return;
    var k = +cv.dataset.mk, v = data.metric(k);
    if (!v) { kit.msg(cv, "로딩…"); return; }                 // data-dirty 유지 → 묶음 로드 후 redraw 가 다시 넣음
    if (this.img.restore(cv)) return;
    var o = kit.prep(cv); if (!o) return;
    this.r.get(cv.dataset.kind).draw(cv, o, v);
    this.img.st.draws++; delete cv.dataset.dirty;
    this.img.store(cv);
  };
  CardPainter.prototype.paint = function (cards) { var kit = this.deps.kit;            // 1단계: 크기 읽기(레이아웃 1번) → 2단계: 캐시 복사 또는 큐
    var cvs = [], img = this.img, sch = this.sch;
    cards.forEach(function (el) { (el._cv || []).forEach(function (c) { c._card = el; kit.measure(c); cvs.push(c); }); });
    cvs.forEach(function (c) { if (!img.restore(c)) sch.enqueue(c); });
  };
  CardPainter.prototype.live = function () { var views = this.deps.views; var a = []; views.each(function (V) { V.A.pool.forEach(function (el) { a.push(el); }); V.B.pool.forEach(function (el) { a.push(el); }); if (V.T) V.T.reps.forEach(function (el) { if (el.isConnected) a.push(el); }); }); return a; };   // 간략 보기 대표 카드 포함
  CardPainter.prototype.redraw = function (pred) { var cardFill = this.deps.filler; var c = this.live().filter(function (el) { return pred(+el.dataset.mk); }); c.forEach(function (el) { cardFill.fill(el); }); this.paint(c); };

  /* ================= 아이템(카드) 목록 — 정렬·검색·partition 필터. 코드 = k * NP + p ================= */
  /* 간략 모드 = B(와 숨은 A 목록) 정렬을 카드 패턴차 점수 높은 순으로 자동 고정. dstate.sort(사용자 정렬)는 그대로 → 전수로 돌아가면 원래 정렬.
     crank = 전체 카드 중 패턴차 순위(1 = 가장 큼, 뷰·노드와 무관하게 같은 번호, 점수 버전마다 다시) · rankOf = 빌드 점수(metric) 순위 */
  /* 고급 검색(사이드바 항목 검색 · 리스트 상단 박스 공통, dstate.q). OR = "@" "|", AND = "," "&" — AND 가 먼저 묶임: "a,b|c" = (a 그리고 b) 또는 c.
     조건 = 대소문자 무시 포함 검색, 앞뒤 공백 무시, 빈 조건 무시. 대상 문자열 = "partition id + ITEM 이름" */
  function QueryMatcher(text) {
    this.text = text || "";
    this.groups = this.text.toLowerCase().split(/[@|]/).map(function (g) {
      return g.split(/[,&]/).map(function (t) { return t.trim(); }).filter(Boolean);
    }).filter(function (g) { return g.length; });
  }
  QueryMatcher.prototype.empty = function () { return !this.groups.length; };
  QueryMatcher.prototype.test = function (s) {               // s = 소문자 대상 문자열
    return this.empty() || this.groups.some(function (g) { return g.every(function (t) { return s.indexOf(t) >= 0; }); });
  };
  QueryMatcher.prototype.describe = function () {            // 해석 결과(사용자 확인용): (a 그리고 b) 또는 c
    return this.groups.map(function (g) { return g.length > 1 ? "(" + g.join(" 그리고 ") + ")" : g[0]; }).join(" 또는 ");
  };
  function CardOrder(deps) { this.deps = deps; this.crank = { ver: -1, r: null }; this.q = new QueryMatcher(""); this.rankOf = SIG ? SL.rank : (function () { var a = M.metrics.map(function (m, k) { return k; }).filter(function (k) { return M.metrics[k].score !== null; }); a.sort(function (x, y) { return M.metrics[y].score - M.metrics[x].score || x - y; }); var r = {}; a.forEach(function (k, i) { r[k] = i + 1; }); return r; })(); }
  CardOrder.prototype.sortMode = function () { var dstate = this.deps.store.data; var self = this; return dstate.amode === "brief" ? "dscore" : dstate.sort; };
  CardOrder.prototype.score = function (c) { var brief = this.deps.brief; var self = this; return brief.score.get((c / NP) | 0, c % NP); };
  CardOrder.prototype.rank = function (c) { var brief = this.deps.brief; var self = this; // 전체 카드 중 패턴차 순위(1 = 가장 큼) — 뷰·노드와 무관하게 같은 번호
    if (SIG) return SL.rank[(c / NP) | 0];                    // 선별 결과: 유의차 순위(판정 불가 = 0)
    if (self.crank.ver !== brief.score.ver || !self.crank.r) {
      var n = NM * NP, sc = new Float32Array(n), ord = new Int32Array(n), r = new Int32Array(n), i;
      for (i = 0; i < n; i++) { sc[i] = self.score(i); ord[i] = i; }
      Array.prototype.sort.call(ord, function (a, b) { return sc[b] - sc[a] || a - b; });
      for (i = 0; i < n; i++) r[ord[i]] = sc[ord[i]] >= 0 ? i + 1 : 0;
      self.crank = { ver: brief.score.ver, r: r };
    }
    return self.crank.r[c]; };
  CardOrder.prototype.query = function () { var dstate = this.deps.store.data; var self = this; if (self.q.text !== (dstate.q || "")) self.q = new QueryMatcher(dstate.q); return self.q; };
  CardOrder.prototype.build = function (filterFn) { var dstate = this.deps.store.data, status = this.deps.status;
    var self = this;
    var Q = self.query(), pf = dstate.part, out = [], mode = self.sortMode();
    for (var k = 0; k < NM; k++) {
      if (filterFn && !filterFn(k)) continue;
      var mk = M.metrics[k].key.toLowerCase();
      for (var p = 0; p < NP; p++) {
        if (pf && M.partitions[p].id !== pf) continue;
        if (!Q.empty() && !Q.test(M.partitions[p].id.toLowerCase() + " " + mk)) continue;
        out.push(k * NP + p);
      }
    }
    var cmp = {
      pm: function (a, b) { return (a % NP) - (b % NP) || a - b; },                                        // partition → metric(사내 기본)
      mp: function (a, b) { return a - b; },                                                               // metric → partition
      drank: function (a, b) { var sa = M.metrics[(a / NP) | 0].score, sb = M.metrics[(b / NP) | 0].score; return ((sb === null ? -1 : sb) - (sa === null ? -1 : sa)) || a - b; },
      status: function (a, b) { return StatusStore.RANK[status.of((a / NP) | 0)] - StatusStore.RANK[status.of((b / NP) | 0)] || (a % NP) - (b % NP) || a - b; },
      dscore: function (a, b) { return (RK_[a] || Infinity) - (RK_[b] || Infinity) || a - b; }   // 간략 모드 자동: 패턴차 큰 순(점수 없음 = 맨 뒤)
    }[mode];
    if (SIG && (mode === "drank" || mode === "dscore")) cmp = CardOrder.sigCmp;   // 선별 결과: 정렬 diff rank · 간략 자동 = 유의차 큰 순
    else if (mode === "dscore") { self.rank(0); var RK_ = self.crank.r; }   // 순위표를 한 번 만들어 비교에 씀
    out.sort(cmp);
    return Int32Array.from(out);
  };

  CardOrder.sigCmp = function (a, b) { return SL.pos[(a / NP) | 0] - SL.pos[(b / NP) | 0] || a - b; };   // 유의차 큰 순(SL.ord 순서)

  /* ================= 카드 HTML ================= */
  function CardTemplate(order, deps) { this.deps = deps; this.order = order; }
  CardTemplate.DL = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';   // 2026-12-09: 다운로드 → 클립보드 복사(겹친 사각형)
  CardTemplate.OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';
  CardTemplate.DTAG = '<span class="dtag">DIFF</span>';
  CardTemplate.SGDSC = SIG ? '<div class="sgdsc" title="' + esc("차이 ÷ σ · 7단계 (−1σ 아래 · +1σ 위 = 끝 색)") + '"><span>' + esc(GR[1]) + ' 높음 −1σ</span><span class="sgdleg" aria-hidden="true">' +
    [0, 1, 2, 3, 4, 5, 6].map(function (n) { return '<i style="background:var(--sg-d' + n + ')"></i>'; }).join("") + "</span><span>+1σ " + esc(GR[0]) + " 높음</span></div>" : "";   // 선별 결과: B DIFF 맵 아래 색 눈금(SenPIA 차이 맵과 같음)
  CardTemplate.AF_TIP = "auto-filter: 중앙값 ± " + AutoFilter.K + "σ 밖 타점 숨김 (σ = P5~P95 안 점들의 표준편차) · 적용 = A 서머리 미니 · B 의 Map(빗금 · 색 범위) · X - Item · M - Item(추세선 포함) · Dist.";
  CardTemplate.JUDGE_TIP = " — 눌러서 변경 · 단축키 1 PENDING / 2 CHECK / 3 PASS · Z 되돌리기";   // 판정 배지 title 끝(카드 · 리스트 공통)
  CardTemplate.cv = function (kind, k, p, g, full, tab) { return '<canvas data-kind="' + kind + '" data-mk="' + k + '" data-p="' + p + '"' + (g !== undefined ? ' data-g="' + g + '"' : "") + ' data-full="' + (full ? 1 : 0) + '"' + (tab ? ' data-tab="' + tab + '"' : "") + "></canvas>"; };
  CardTemplate.figA = function (cap, canvas) { return "<figure><figcaption>" + cap + "</figcaption>" + canvas + "</figure>"; };
  CardTemplate.prototype.head = function (k, p, isA) { var status = this.deps.status; var self = this; // .nm 안쪽 HTML(카드 틀은 재사용)
    var st = status.of(k), mm = M.metrics[k], mode = self.order.sortMode(), rk = mode === "dscore" ? self.order.rank(k * NP + p) : mode === "drank" ? self.order.rankOf[k] : 0;
    return (rk ? '<span class="rank"' + (SIG ? ' title="유의차 순위' + (mode === "dscore" ? " (묶음 보기 자동 정렬)" : "") + " · " + SIG.VI[SL.vd[k]].lab + " · 기준 대비 " + SIG.times(SL.best[k], 2) + '"' : mode === "dscore" ? ' title="패턴차 순위 (간략 모드 자동 정렬) · 점수 ' + fmt(self.order.score(k * NP + p)) + '"' : "") + ">#" + rk + "</span>" : "") +
      (ONEP ? '<b class="ik" title="' + esc(mm.key) + '">' + esc(mm.key) + "</b>" : "<b>" + esc(M.partitions[p].id) + "</b><span class=\"mk\">" + esc(mm.key) + "</span>") +   // ITEM 모드: 머리 = ITEM 이름
      '<button type="button" class="badge ' + st + '" data-st="' + k + '" tabindex="-1" aria-label="' + esc(mm.key) + " 검토 " + StatusStore.LABEL[st] + '" title="' + (ONEP ? "검토(ITEM 단위)" : "검토(metric 단위, 같은 metric 의 모든 partition 공통)") + CardTemplate.JUDGE_TIP + '">' + StatusStore.btnIn(st) + "</button>" +   // A·B 카드 모두 판정 변경 가능
      self.tags(k, p, isA) +
      (SIG && isA ? '<button type="button" class="sgj" tabindex="-1" title="SenPIA 근거 보기 (B 패널 근거 탭)" aria-label="SenPIA 근거 보기">' + SIG.VI[4].ic + "</button>" : "") +   // 2026-12-09: 글자 '판정' → 신호 막대 아이콘(판정 버튼과 헷갈림)   // 선별 결과: A → B 판정 카드
      (SIG && !isA && this.deps.store.data.tab === "sig" ? "" :   // 판정 탭 = 그림 없음 → 다운로드 버튼 없음
      '<button type="button" class="dl" tabindex="-1" aria-label="그림 복사" title="그림 복사 (클립보드, PNG) · 선택한 카드에서 D 키">' + CardTemplate.DL + "</button>"); };
  CardTemplate.prototype.tags = function (k, p, isA) { var autoFilter = this.deps.autoFilter, data = this.deps.data, dstate = this.deps.store.data, excl = this.deps.excl; var self = this; var F = data.F;
    if (!F || !data.bun[bundleOf(k)]) return "";
    var h = "", t = dstate.tab;
    if (dstate.af && (isA || t === "grids" || t === "sc1" || t === "sc2" || t === "ec3")) { var a = autoFilter.info(k, data.metric(k), p); if (a.removed) h += '<span class="ftag" title="' + CardTemplate.AF_TIP + " · 숨긴 타점 " + a.removed + '개">' + CardTemplate.FTAG + "</span>"; }   // 배지는 표시만, 숨긴 수는 도움말에   // A = 미니 S01~S03 에 항상 적용(탭 무관)
    var n = excl.count(k, p); if (n) h += '<span class="xtag" title="이 partition 에서 제외된 행 (화면 표시만)">제외 ' + n + (excl.hasSingle(k) ? '<button type="button" class="xone" data-mk="' + k + '" aria-label="이 metric 단일 제외 초기화">×</button>' : "") + "</span>";
    return h; };
  CardTemplate.prototype.bodyA = function (k, p) { var self = this; // 왼쪽 열 = 맵 gA·gB, 오른쪽 열 = B 의 통합 차트 미니(S01 · S02 · S03). 산점 탭은 고정(B 탭과 무관)
    var dmap = this.deps.store.data.dmap;                      // diff map 켜짐 → 둘째 맵 = DIFF(gA − gB), 꺼짐 → gB
    return '<div class="minis5"><div class="mcol">' + CardTemplate.figA(GR[0], CardTemplate.cv("grid", k, p, 0, false)) +
      (dmap ? '<figure class="diff"><figcaption>' + CardTemplate.DTAG + GR[0] + " − " + GR[1] + "</figcaption>" + CardTemplate.cv("grid", k, p, 2, false) + "</figure>" : CardTemplate.figA(GR[1], CardTemplate.cv("grid", k, p, 1, false))) + "</div>" +
      '<div class="pcol">' + (XYR ? '<figure class="sgxf"><figcaption>' + esc(SIG.xyLabel) + '</figcaption><div class="sgx" data-tab="sc1" data-kind="xy"></div></figure>' : CardTemplate.figA("X - Item", CardTemplate.cv("sc", k, p, undefined, false, "sc1"))) + CardTemplate.figA('M - Item <span class="fcap"></span>', CardTemplate.cv("sc", k, p, undefined, false, "sc2")) +
      CardTemplate.figA("Dist.", CardTemplate.cv("ec", k, p, undefined, false, "ec3")) + "</div></div>" +
      '<div class="mtr"></div>'; };
  CardTemplate.prototype.mtrA = function (k) { var self = this; var mm = M.metrics[k]; return "평균 " + fmt(mm.mean) + " · " + (SIG ? (SL.vd[k] ? "기준 대비 <b>" + SIG.times(SL.best[k], 1) + "</b>" : "판정 불가") : "패턴차 <b>" + fmt(mm.score) + "</b>"); };
  CardTemplate.prototype.dzCap = function (k, t) { if (SIG) return ""; var self = this; var z = (M.metrics[k].rk || [])[t === "sc2" ? 1 : 0]; return typeof z === "number" ? " · 패턴차 " + fmt(z) : ""; };
  CardTemplate.prototype.bodyB = function (k, p) { var dstate = this.deps.store.data; var self = this; // diff map / diff plot 은 사이드바 옵션(기본 ON)
    var t = dstate.tab;
    if (t === "sig") return '<div class="sgb"></div>';          // 판정 탭: 본문은 CardFiller 가 SIG.panelEl 로 채움
    if (t === "sc1" && XYR) return '<div class="sgx big" data-tab="sc1" data-kind="xy"></div>';   // 반응 곡선 쌍: CardFiller 가 SIG.xyEl 로 채움
    if (t === "grids") return '<div class="gpair gsr' + (dstate.dmap ? " g3" + (SIG ? " sgd" : "") : "") + '"><figure><figcaption>' + GR[0] + "</figcaption>" + CardTemplate.cv("grid", k, p, 0, true) + "</figure><figure><figcaption>" + GR[1] + "</figcaption>" + CardTemplate.cv("grid", k, p, 1, true) + "</figure>" + '<div class="gsrng"></div>' +
      (dstate.dmap ? '<figure class="diff"><figcaption>' + CardTemplate.DTAG + GR[0] + " − " + GR[1] + "</figcaption>" + CardTemplate.cv("grid", k, p, 2, true) + "</figure>" + CardTemplate.SGDSC : "") + "</div>";
    var kind = t === "ec3" ? "ec" : "sc", main = CardTemplate.cv(kind, k, p, undefined, true, t);
    if (!(dstate.dplot && kind === "sc")) return '<div class="chart">' + main + "</div>";
    return '<div class="spair"><figure><figcaption>' + GR[0] + " · " + GR[1] + "</figcaption>" + main + '</figure><figure class="diff"><figcaption title="기준 = 대조군 ' + esc(GR[REF]) + '">' + CardTemplate.DTAG + "중심 맞춤 비교" +
      '<span class="dleg" title="아래 띠: 구간별 gA − gB(중심 맞춤 후). 회색 = gB 1σ 안(정상), 주홍 = gB 1σ 밖, ◆ = 산포(σ 비) 차">띠: <i class="sw"></i>1σ 밖 · ◆ 산포</span>' +
      '<span class="dz">' + self.dzCap(k, t) + "</span></figcaption>" + CardTemplate.cv("sd", k, p, undefined, true, t) + "</figure></div>"; };
  /* B 그리드 gA · gB 맵 아래 색 범위(지금 색 스케일 옵션 기준, 두 맵 공통): 고정 = p1 ~ p99 원값 · z = ±3σ · 분위 = 10단계 → [안쪽 HTML, 도움말] */
  CardTemplate.prototype.rangeB = function (k) { var dstate = this.deps.store.data, m = M.metrics[k], sc = dstate.scale, cols = Palette.SEQ, l, r, tip, vals = this.deps.values, mv = vals && dstate.af ? this.deps.data.metric(k) : null, D = vals ? vals.dom(k, mv) : [m.dlo, m.dhi], fx = vals && vals.afMask(k, mv || null) ? " · auto-filter 범위 밖 점 뺌" : "";
    if (sc === "z") { var sd = m.std || 1; cols = Palette.DIV; l = "−3σ " + fmt(m.mean - 3 * sd); r = fmt(m.mean + 3 * sd) + " +3σ"; tip = "색 = z 점수 −3σ ~ +3σ (metric 평균 " + fmt(m.mean) + " · σ " + fmt(sd) + ")"; }
    else if (sc === "quantile") { l = "하위"; r = "상위"; tip = "색 = 분위 10단계 (그 metric 전체 슬롯 기준" + fx + ")"; }
    else { l = "p1 " + fmt(D[0]); r = fmt(D[1]) + " p99"; tip = "색 = " + GR[0] + " · " + GR[1] + " 공통 범위 원값 p1 ~ p99 (밖은 끝 색" + fx + ")"; }
    return ['<span>' + esc(l) + '</span><span class="gsleg" aria-hidden="true">' + cols.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join("") + "</span><span>" + esc(r) + "</span>", tip]; };
  CardTemplate.prototype.selInfo = function (k, p) { var data = this.deps.data, selection = this.deps.selection;
    var self = this;
    var S = selection.of(k, p); if (!S) return "";
    var v = data.metric(k); if (!v) return "";
    var R = prow(p), n1 = 0, s1 = 0, c1 = 0, s0 = 0, c0 = 0;
    for (var r = R[0]; r < R[1]; r++) { if (S.mask[r]) n1++; if (v[r] === NULL16) continue; var y = deq(v[r], k); s0 += y; c0++; if (S.mask[r]) { s1 += y; c1++; } }
    return '<div class="selinfo">' + (S.global ? "글로벌 선택 " : "선택 ") + n1.toLocaleString() + "행 · 평균 " + fmt(c1 ? s1 / c1 : NaN) + " (" + esc(pLab(p, " ")) + "전체 " + fmt(c0 ? s0 / c0 : NaN) + ')<button type="button" class="selx" data-mk="' + k + '"' + (S.global ? ' data-g="1" aria-label="글로벌 선택 해제(모든 ITEM)"' : ' aria-label="선택 해제"') + ">×</button></div>";
  };
  /* 카드 틀 재사용: 구조(A / B 탭별)가 같으면 innerHTML 을 다시 만들지 않고 머리글·수치·캔버스 data 만 바꿈.
     그리기는 하지 않는다(paintCards 가 캐시 복사 또는 스케줄러로) */
  function CardFiller(tpl, deps) { this.deps = deps; this.tpl = tpl; }
  CardFiller.prototype.fill = function (el) { var counters = this.deps.counters, data = this.deps.data, dstate = this.deps.store.data, frameIndex = this.deps.frameIndex; var tpl = this.tpl; var F = data.F;
    counters.fills++;
    var code = +el.dataset.code, k = (code / NP) | 0, p = code % NP, isA = el.dataset.pane === "a", sk = isA ? "a" + (dstate.dmap ? "D" : "") : "b:" + dstate.tab + (dstate.dmap ? "D" : "") + (dstate.dplot ? "P" : "");
    el.dataset.mk = k;
    if (el._sk !== sk) {
      el.innerHTML = '<div class="nm"></div>' + (SIG ? '<div class="sgv"></div>' : "") + (isA ? "" : '<div class="selslot"></div>') + (isA ? tpl.bodyA(k, p) : tpl.bodyB(k, p));
      el._sk = sk; el._nm = el.firstChild; el._sel = el.querySelector(".selslot"); el._mtr = el.querySelector(".mtr"); el._cv = $$("canvas", el);
      el._sgv = el.querySelector(".sgv"); el._sgb = el.querySelector(".sgb"); el._sgx = el.querySelector(".sgx"); el._sgxk = -1;
    }
    el._nm.innerHTML = tpl.head(k, p, isA);
    if (el._sgv) { var sgf = SIG.lineEl(k, SL); if (SIG.cells) sgf.insertBefore(SIG.cells(k, SL), sgf.firstChild); var sgs = SIG.star && SIG.star(k, SL); if (sgs) sgf.insertBefore(sgs, sgf.firstChild); var sgc = SIG.center && SIG.center(k); if (sgc) sgf.appendChild(sgc); el._sgv.replaceChildren(sgf); el._sgv.title = SIG.lineText(k, SL); }   // ① 판정 한 줄(수치는 도움말에만)
    if (el._sgb) el._sgb.replaceChildren(SIG.panelEl(k, SL));   // ⑥ 판정 탭
    if (el._sgx && el._sgxk !== k) { el._sgxk = k; el._sgx.replaceChildren(SIG.xyEl(k, SL, isA)); }   // 반응 곡선 쌍(ITEM 이 바뀔 때만 다시)
    if (el._sel) el._sel.innerHTML = tpl.selInfo(k, p);
    if (el._mtr) el._mtr.innerHTML = tpl.mtrA(k);
    $$(".dz", el).forEach(function (z) { z.textContent = tpl.dzCap(k, dstate.tab); });
    $$(".gsrng", el).forEach(function (z) { var g = tpl.rangeB(k); z.innerHTML = g[0]; z.title = g[1]; });   // gA · gB 색 범위
    $$(".fcap", el).forEach(function (z) { z.textContent = "(" + FAC[frameIndex.facIdx()].name + ")"; });
    el._cv.forEach(function (c) { c.dataset.mk = k; c.dataset.p = p; if (!isA && c.dataset.tab !== undefined) c.dataset.tab = dstate.tab; c.dataset.dirty = "1"; });   // A 미니 산점은 탭 고정
    el.setAttribute("aria-label", pLab(p, " ") + M.metrics[k].key);
    if (F) data.metric(k); };

  /* ================= 가상 스크롤 리스트 =================
     scroller(.pane-body) 안의 inner 높이 = 행 수 × 행 높이. 보이는 행 ± 여유(overscan) 만 절대 위치 카드로 만든다.
     카드는 인덱스 키로 재사용(포커스 중인 카드는 범위 밖이어도 유지). 열 수는 폭/최소폭 또는 N×M 설정. */
  function VList(o, deps) { this.deps = deps; var scheduler = deps.scheduler;
    var self = this; self.o = o; self.sc = o.scroller; self.inner = o.inner; self.codes = new Int32Array(0); self.pool = new Map(); self.cols = 1; self.rowH = 100; self.cardH = 100; self.ov = 2;
    self.sc.addEventListener("scroll", function () { scheduler.onScroll(self.sc); if (scheduler.fast) self.ov = 2; self.update(); }, { passive: true });   // 빠른 스크롤 = 여유 범위 최소
    if ("ResizeObserver" in window) new ResizeObserver(function () { self.layout(); }).observe(self.sc);
  }
  VList.prototype.setCodes = function (codes, keep) { this.codes = codes; this.clear(); if (!keep) this.sc.scrollTop = 0; this.layout(); };   // 정렬·필터가 바뀌면 맨 위로
  VList.prototype.clear = function () { this.pool.forEach(function (el) { el.remove(); }); this.pool.clear(); this.ov = 2; };
  VList.prototype.layout = function () {
    var W = this.inner.clientWidth, H = this.sc.clientHeight, gap = 8, g = this.o.geom(W, H);
    if (!W || !H) return;
    if (this.flap(W, H)) return;
    var cols = g.cols || Math.max(1, Math.floor((W + gap) / (g.minW + gap)));
    var cardH = g.rows ? Math.max(90, Math.floor((H - 16 - gap * (g.rows - 1)) / g.rows)) : g.cardH;
    var changed = cols !== this.cols || cardH !== this.cardH || W !== this.W;
    this.cols = cols; this.cardH = cardH; this.rowH = cardH + gap; this.W = W; this.colW = (W - gap * (cols - 1)) / cols; this.gap = gap;
    this.inner.style.height = Math.ceil(this.codes.length / cols) * this.rowH + "px"; this.inner.dataset.cols = cols;
    if (!changed) { this.update(); return; }
    var a = document.activeElement, fc = a && a.classList && a.classList.contains("wcard") && this.inner.contains(a) ? +a.dataset.code : null;   // 크기가 바뀌어 카드를 비움 → 포커스 카드 다시 잡기
    this.clear(); this.update();
    if (fc !== null) this.focusCode(fc, -1);
  };
  /* 2026-12-17: 크기 되먹임 막기 — 배치가 스크롤바 · 줄바꿈을 바꾸고 그것이 다시 크기를 바꿔 두 크기 사이를 오가면(카드가 적은 목록에서 계속 떨림)
     짧은 시간(VList.FLAP_MS) 안에 같은 두 크기가 번갈아 VList.FLAP_N 번 넘게 오면 그 사이 크기 변화는 무시하고 지금 배치를 유지. 새 크기(세 번째 값)가 오면 바로 풀림 */
  VList.FLAP_MS = 700; VList.FLAP_N = 4;
  VList.prototype.flap = function (W, H) {
    var key = W + "x" + H, now = performance.now(), f = this._flap || (this._flap = { hist: [], hold: null });
    if (f.hold && f.hold.indexOf(key) >= 0) return true;
    f.hold = null;
    var h = f.hist; if (h.length && h[h.length - 1].k === key) return false;
    h.push({ k: key, t: now }); while (h.length && now - h[0].t > VList.FLAP_MS) h.shift();
    if (h.length > VList.FLAP_N) { var a = h[h.length - 1].k, b = h[h.length - 2].k, alt = true;
      for (var i = h.length - 1; i >= Math.max(0, h.length - VList.FLAP_N - 1); i--) if (h[i].k !== ((h.length - 1 - i) % 2 ? b : a)) { alt = false; break; }
      if (alt) { f.hold = [a, b]; h.length = 0; return true; } }
    return false;
  };
  /* 카드 코드로 포커스(재구성 · 크기 변화 뒤). 목록에 없으면 fallback 순번(−1 = 포기). 포커스가 다른 곳에 살아 있으면 손대지 않음 */
  VList.prototype.focusCode = function (code, fallback) {
    var a = document.activeElement; if (a && a !== document.body && a.isConnected) return false;
    var j = Array.prototype.indexOf.call(this.codes, code); if (j < 0) j = Math.min(fallback, this.codes.length - 1); if (j < 0) return false;
    var el = this.pool.get(j) || this.scrollToIndex(j); if (!el) return false;
    el.focus({ preventScroll: true }); return true;
  };
  VList.prototype.update = function () { var cardFill = this.deps.filler, painter = this.deps.painter;
    var st = this.sc.scrollTop, H = this.sc.clientHeight, rowH = this.rowH, ov = this.ov;
    this.sc._top = st; this.sc._vh = H;
    var r0 = Math.max(0, Math.floor(st / rowH) - ov), r1 = Math.ceil((st + H) / rowH) + ov, i0 = r0 * this.cols, i1 = Math.min(this.codes.length, r1 * this.cols);
    var self = this, act = document.activeElement, free = [], fresh = [];
    this.pool.forEach(function (el, i) { if ((i < i0 || i >= i1 || +el.dataset.code !== self.codes[i]) && el !== act && !el.contains(act)) { free.push(el); self.pool.delete(i); } });
    for (var i = i0; i < i1; i++) {
      if (this.pool.has(i)) continue;
      var el = free.pop();                                    // 범위 밖으로 나간 카드 노드를 그대로 옮겨 씀(크기 같음 → 캔버스 크기 측정값도 유지)
      if (!el) { el = document.createElement("article"); el.className = "wcard " + this.o.cls; el.dataset.pane = this.o.pane; el.tabIndex = -1; el._sc = this.sc; el._h = this.cardH; this.inner.appendChild(el); }
      el.dataset.idx = i; el.dataset.code = this.codes[i]; el.classList.remove("hl");
      el.style.cssText = "top:" + (Math.floor(i / this.cols) * rowH) + "px;left:" + ((i % this.cols) * (this.colW + this.gap)) + "px;width:" + this.colW + "px;height:" + this.cardH + "px";
      this.pool.set(i, el); cardFill.fill(el); fresh.push(el);
    }
    free.forEach(function (el) { el.remove(); });
    if (fresh.length) painter.paint(fresh);
    if (this.o.onRange) this.o.onRange(i0, i1);
  };
  VList.prototype.scrollToIndex = function (i) {             // 가운데로 스크롤 후 그 카드 요소 반환
    if (i < 0 || i >= this.codes.length) return null;
    var row = Math.floor(i / this.cols); this.sc.scrollTop = Math.max(0, row * this.rowH - (this.sc.clientHeight - this.rowH) / 2); this.update();
    return this.pool.get(i) || null;
  };
  VList.prototype.refresh = function () { var cardFill = this.deps.filler, painter = this.deps.painter; var c = []; this.pool.forEach(function (el) { cardFill.fill(el); c.push(el); }); painter.paint(c); };

  /* ================= 뷰(분석 / Check +) ================= */
  /* 뷰 = 같은 상태 · 같은 카드 코드를 쓰는 화면(분석 / Check +). 다른 점 = 요소 id 접두어(pre) · 뷰 필터(Check + = CHECK 판정 ITEM 만).
     A · B = 가상 리스트, T = 간략 트리, L = 리스트, AV = A 보기 전환 바(mount 때 만듦) */
  /* A 카드(서머리 카드) 크기 규칙 — 목록 · 대표 카드 공용. 열 폭 × MAP_RATIO → 맵 한 변(8px 단위 · 상한) → 그 맵이 들어가는 카드 높이.
     CHROME 은 실제 머리 · 수치 줄보다 크게 잡아 맵 캔버스 높이 ≥ 맵 한 변 보장 */
  function ACardGeom() {}
  ACardGeom.MIN_W = 340; ACardGeom.GAP = 8; ACardGeom.PAD_X = 18; ACardGeom.COL_GAP = 5; ACardGeom.CAP = 13; ACardGeom.MAP_GAP = 5; ACardGeom.CHROME = SIG ? 76 : 60; ACardGeom.STEP = 8; ACardGeom.MAP_RATIO = 0.8; ACardGeom.MAP_MAX = 208;
  ACardGeom.mapSide = function (cardW) { var c = (cardW - ACardGeom.PAD_X - ACardGeom.COL_GAP) / 2 * ACardGeom.MAP_RATIO; return Math.max(84, Math.min(ACardGeom.MAP_MAX, Math.ceil(c / ACardGeom.STEP) * ACardGeom.STEP)); };   // 열 폭의 80%(사용자: 꽉 채움은 너무 큼), 8px 올림
  ACardGeom.height = function (cardW) { return 2 * (ACardGeom.mapSide(cardW) + ACardGeom.CAP) + ACardGeom.MAP_GAP + ACardGeom.CHROME; };   // 최소폭 340 → 347, 상한 → 507
  ACardGeom.forList = function (W) {                          // 목록 기하(열 수 · 카드 높이) — VList 는 g.cols 를 그대로 씀
    var cols = Math.max(1, Math.floor((W + ACardGeom.GAP) / (ACardGeom.MIN_W + ACardGeom.GAP))), colW = (W - ACardGeom.GAP * (cols - 1)) / cols;
    return { minW: ACardGeom.MIN_W, cols: cols, cardH: ACardGeom.height(colW) };
  };
  function DashView(pre, filter, deps, spec) { this.deps = deps; this.pre = pre; this.filter = filter; this.spec = spec || {}; this.mounted = false; this.A = null; this.B = null; this.T = null; this.L = null; this.AV = null; this.codes = null; }
  DashView.prototype.tagText = function () { return this.spec.tag ? " (" + this.spec.tag + ")" : ""; };   // 개수 문구의 뷰 표시(CHECK · PASS) — 사내 기준선 표면 유지(화면 정리 뒤 내부에서는 쓰지 않음)
  DashView.prototype.hiddenNote = function () { var status = this.deps.status, h = this.spec.hides;   // 분석: PASS 로 빠진 개수 안내
    var n = h ? status.counts()[h] : 0; return (n > 0 ? " · " + StatusStore.LABEL[h] + " " + n.toLocaleString() + "개 제외" : "") + (h && RK.viewScopeNote ? RK.viewScopeNote() : "");   // + 판정 불가로 뺀 개수(SenPIA 선별 결과가 있을 때)
  };
  DashView.geomA = function (W) { return ACardGeom.forList(W); };   // 맵 2 + 미니 산점 3
  DashView.prototype.gridSub = function () { var dstate = this.deps.store.data; return dstate.tab === "grids" ? "map" : "plot"; };   // 셸의 N×M 선택 상자가 저장하는 키: state.grid["b:map" | "b:plot"]
  DashView.prototype.geomB = function () { var dstate = this.deps.store.data;
    var cfg = (RK.state.grid || {})["b:" + this.gridSub()] || {};
    var t = dstate.tab, minW = t === "sig" ? 440 : t === "grids" ? (dstate.dmap ? 600 : 420) : (XYR && t === "sc1" ? 560 : dstate.dplot && t !== "ec3" ? 720 : 380);   // diff 가 붙으면 카드가 넓어짐
    return { minW: minW, cardH: (t === "grids" ? 300 : t === "sig" ? 230 : 270) + (SIG ? 16 : 0) + (SIG && t === "grids" && dstate.dmap ? 16 : 0), cols: +cfg.n || 0, rows: +cfg.m || 0 };
  };
  DashView.prototype.el = function (id) { return document.getElementById(this.pre + id); };
  DashView.prototype.mount = function () { var dstate = this.deps.store.data, tabBar = this.deps.tabBar;
    var V = this; if (V.mounted) return; V.mounted = true;
    if (dstate.aWidth) V.el("split").style.setProperty("--a-width", dstate.aWidth);
    V.A = new VList({ scroller: V.el("a-body"), inner: V.el("a-list"), pane: "a", cls: "wa", geom: DashView.geomA }, V.deps);
    V.B = new VList({ scroller: V.el("b-body"), inner: V.el("b-grid"), pane: "b", cls: "wb", geom: function () { return V.geomB(); } }, V.deps);
    var deps = V.deps;                                     // 간략 뷰도 DashView 가 받은 의존성 묶음
    V.T = new TreeView(V, deps);                                   // 간략 분석(트리) · B 경로 표시
    V.L = new ListView(V, deps);                                   // 전수 · 리스트(모든 ITEM 목록 + 고급 검색)
    V.AV = new AViewBar(V, deps);                                  // A 보기 전환 [전수|간략] + 하위 [서머리카드|리스트] / [트리|서머리카드]
    V.OD = new OptsDock(V, deps);                                  // 보기 옵션: A 머리 검색 · 정렬, B 머리 구분인자 · 맵 표시(사이드바 패널 대신)
    tabBar.render(V); V.rebuild(); V.AV.apply();
  };
  /* 재구성처럼 요소를 새로 만드는 작업 fn 을 포커스 대상 유지로 감쌈(FocusKeeper: 전 → 기억, 후 → 같은 대상 · 없으면 같은 순번) */
  DashView.prototype.keepFocus = function (fn) { var fk = this.deps.focus, f = fk.capture(this); fn.call(this); if (f) fk.restore(this, f); };
  DashView.prototype.rebuild = function (keep) { if (keep) this.keepFocus(function () { this.rebuildNow(true); }); else this.rebuildNow(false); };   // keep = 스크롤 유지 재구성(판정 · 묶음 도착 등)
  DashView.prototype.rebuildNow = function (keep) { var brief = this.deps.brief, cardOrder = this.deps.order, counters = this.deps.counters, dstate = this.deps.store.data;
    var V = this; counters.rebuilds++;
    var codes = cardOrder.build(brief.viewFilter(V));                    // 뷰 필터(Check +) + 선택 노드(간략 분석)
    V.codes = codes; V.A.setCodes(codes, keep); V.B.setCodes(codes, keep);
    var nm = 0, seen = {}; for (var i = 0; i < codes.length; i++) { var kk = (codes[i] / NP) | 0; if (!seen[kk]) { seen[kk] = 1; nm++; } }
    V.el("a-count").title = ONEP ? "" : "metric " + nm.toLocaleString() + " × partition " + (dstate.part ? 1 : NP);
    V.el("a-count").textContent = codes.length.toLocaleString() + (ONEP ? "개" : "장") + (dstate.q ? " · 검색 적용" : "") + (!DashStore.UNI && dstate.amode === "brief" && dstate.node ? " · 묶음 " + dstate.node : "");
    if (DashStore.UNI) { var fx = V.famx; if (!fx) { fx = V.famx = document.createElement("button"); fx.type = "button"; fx.className = "famx"; fx.title = "묶음 골라 보기 해제 — 전체 ITEM 으로"; fx.addEventListener("click", function () { V.deps.store.set({ node: "" }); }); V.el("a-count").parentNode.insertBefore(fx, V.el("a-count").nextSibling); }
      fx.hidden = !dstate.node; fx.textContent = ""; if (dstate.node) { fx.style.setProperty("--fh", TreeView.hue(dstate.node)); var fb = document.createElement("b"); fb.textContent = dstate.node; fx.appendChild(document.createTextNode("묶음 ")); fx.appendChild(fb); fx.appendChild(document.createTextNode(" ✕")); } }
    var hn = V.hiddenNote().replace(/^ · /, ""); V.el("a-count").title = hn;   // 2026-12-16: "… 제외" 안내는 글자로 붙이지 않고 마우스 도움말로만 — 길어지면 같은 줄의 묶음 · 카드 · 목록 버튼이 다음 줄로 밀려 눌리지 않음
    if (V.T) { V.T.renderCrumb(); V.T.render(); }
    if (V.L) V.L.render();
    if (V.OD) V.OD.sync();
    var e = V.el("a-list").parentNode.querySelector(".vempty");
    if (e) e.hidden = codes.length > 0;
  };
  DashView.prototype.refresh = function () { var toolbar = this.deps.toolbar; this.A.refresh(); this.B.refresh(); toolbar.render(this); if (this.T) this.T.repaint(); if (this.L) this.L.refresh(); };

  /* 뷰 명세 표(순서 = 사이드바 순서). only = 그 판정만 · hides = 그 판정 빼고. 뷰 추가 = 표에 한 줄 + 본문 섹션(id 접두사 pre) */
  function ViewRegistry(deps) { this.deps = deps; var status = deps.status, self = this;
    this.m = {}; this.byRoot = {};
    ViewRegistry.SPECS.forEach(function (spec) { var V = new DashView(spec.pre, ViewRegistry.filterOf(spec, status), deps, spec); self.m[spec.page] = V; self.byRoot[spec.pre + "dash-root"] = V; });
    this.cur = this.m["sec-analysis"];
  }
  ViewRegistry.SPECS = [
    { page: "sec-analysis", pre: "", hides: "pass" },
    { page: "sec-check", pre: "ck-", only: "check" },
    { page: "sec-pass", pre: "ps-", only: "pass" }
  ];
  ViewRegistry.filterOf = function (spec, status) {
    if (spec.only) return function (k) { return status.of(k) === spec.only; };
    if (spec.hides) return function (k) { return status.of(k) !== spec.hides && (!RK.viewScope || RK.viewScope(k)); };   // RK.viewScope = SenPIA 제안 의 보기 범위(필수 · 미검토, 없으면 그대로)
    return null;
  };
  ViewRegistry.prototype.get = function (page) { return this.m[page] || null; };
  ViewRegistry.prototype.all = function () { var m = this.m; return Object.keys(m).map(function (k) { return m[k]; }); };
  ViewRegistry.prototype.each = function (f) { var m = this.m; Object.keys(m).forEach(function (k) { if (m[k].mounted) f(m[k]); }); };   // 마운트된 뷰만
  ViewRegistry.prototype.of = function (el) { var r = el && el.closest && el.closest(".dash-root"); return r ? this.byRoot[r.id] || null : null; };
  ViewRegistry.prototype.shown = function () { var V = this.cur, r = V && V.mounted && V.el("dash-root"); return r && r.offsetParent ? V : null; };   // 지금 화면에 보이는 대시 뷰(없으면 null)
  ViewRegistry.prototype.rebuildAll =function (keep) { this.each(function (V) { V.rebuild(keep); }); };
  ViewRegistry.isShown = function (V) { return !!V.el("dash-root").offsetParent; };   // 스크롤 모드(시트 전부 보임)도 뷰마다 판단
  /* 보이는 뷰만 지금 다시 만들고 숨은 뷰는 표시만(stale) → 보일 때(mount) 다시 만듦. 숨은 상태로 만들면 트리 썸네일이 크기 0 으로 그려진 채 남음 */
  ViewRegistry.prototype.rebuildShown = function (keep) { this.each(function (V) { if (ViewRegistry.isShown(V)) V.rebuild(keep); else V.stale = true; }); };
  ViewRegistry.prototype.reveal = function (V) { if (!V.mounted) return; if (V.stale) { V.stale = false; V.rebuild(true); } else if (V.T) V.T.resumeThumbs(); };
  ViewRegistry.prototype.refreshAll = function () { var counters = this.deps.counters; counters.refreshes++; this.each(function (V) { V.refresh(); }); };

  /* B 머리: 탭 버튼 · 색 범례(그리드 탭) · 도구 상자 */
  function TabBar(deps) { this.deps = deps; }
  TabBar.TABS = [{ id: "grids", label: "Map", tip: "gA · gB Map (+ DIFF)" }, { id: "sc1", label: "X - Item", tip: "x = slot_x, y = ITEM 값" }, { id: "sc2", label: "M - Item", tip: "x = 구분인자 값, y = ITEM 값" }, { id: "ec3", label: "Dist.", tip: "ITEM 값 누적 분포(ECDF)" }].concat(SIG ? [{ id: "sig", label: "근거", tip: "SenPIA 판정 근거" }] : []);
  TabBar.MODE_LBL = { tile: "타일 중앙값" };
  TabBar.grad = function (id, P) { return '<svg width="64" height="10" role="img" aria-label="색 범례"><defs><linearGradient id="' + id + '">' + P.map(function (c, i) { return '<stop offset="' + i / (P.length - 1) + '" stop-color="' + c + '"/>'; }).join("") + '</linearGradient></defs><rect width="64" height="10" fill="url(#' + id + ')"/></svg>'; };
  TabBar.sigSteps = function () { var s = ""; for (var n = 0; n < 7; n++) s += '<i style="background:var(--sg-d' + n + ')"></i>';   // 선별 결과: DIFF 7단계 범례(색 변수 — 테마를 따라감)
    return '<span class="sgdleg" role="img" aria-label="diff 색 범례" title="' + esc("DIFF Map = SenPIA 차이 Map과 같은 그림 — 같은 슬롯 짝 " + GR[0] + " − " + GR[1] + ", 튀는 값을 자른 뒤 주변 " + SIG.dwin + "×" + SIG.dwin +
      " 평균 ÷ σ · 보라 = " + GR[1] + " 높음, 주황 = " + GR[0] + " 높음 · −1σ ~ +1σ 7단계") + '">' + s + "</span>"; };
  TabBar.prototype.legend = function (V) { var dstate = this.deps.store.data;                                   // B 그리드 탭: 색 스케일 범례 + diff 범례 + 맵 표시 + 결측
    var L = V.el("d-legend"); if (!L) return;
    if (dstate.tab !== "grids") { L.innerHTML = ""; return; }
    if (document.documentElement.classList.contains("rk-optsdock")) {   // 2026-12-09: 원값 범위는 카드마다(gA · gB 아래 한 줄) → 머리 범례 없음. 선별 결과가 없으면 DIFF 범위만(카드에 DIFF 눈금이 없음)
      L.innerHTML = SIG || !dstate.dmap ? "" : TabBar.grad(V.pre + "lgd", Palette.DIV) + "<span>diff ±p98</span>"; return;
    }
    var rng = dstate.scale === "z" ? "−3σ ~ +3σ" : dstate.scale === "quantile" ? "하위10% ~ 상위10%" : "p1 ~ p99";
    L.innerHTML = TabBar.grad(V.pre + "lg", dstate.scale === "z" ? Palette.DIV : Palette.SEQ) + "<span>" + rng + "</span>" +
      (dstate.dmap ? '<span style="margin-left:6px"></span>' + (SIG ? TabBar.sigSteps() + "<span>diff ±1σ</span>"
        : TabBar.grad(V.pre + "lgd", Palette.DIV) + "<span>diff ±p98</span>") : "") +
      (dstate.mode !== "raw" && HAS_T ? '<b class="mode" title="슬롯 값 대신 같은 타일 슬롯들의 중앙값">' + TabBar.MODE_LBL[dstate.mode] + "</b>" : "") + '<i class="nul" title="결측"></i>';
  };
  TabBar.prototype.render = function (V) { var dstate = this.deps.store.data, tabBar = this, toolbar = this.deps.toolbar;
    tabBar.legend(V);
    V.el("tabs").innerHTML = TabBar.TABS.map(function (t) { return '<button type="button" role="tab" data-tab="' + t.id + '" aria-selected="' + (t.id === dstate.tab) + '" tabindex="' + (t.id === dstate.tab ? 0 : -1) + '" title="' + t.tip + '">' + t.label + "</button>"; }).join("");
    toolbar.render(V);
    if (V.OD) V.OD.sync();
  };
  TabBar.prototype.legendAll = function () { var tabBar = this, views = this.deps.views; views.each(function (V) { tabBar.legend(V); }); };

  /* ================= B 플롯 도구 상자 — 드래그 모드 · 강조/제외 하위 선택 · auto-filter · 선택 해제 · 제외 초기화 =================
     S01·S02 산점 탭: auto-filter · 드래그 박스 강조(단일·글로벌)/제외(단일·글로벌) · 선택 해제 · 제외 초기화. 그리드 탭: 강조(단일·글로벌) · 선택 해제
     (그리드 탭에서 제외 모드가 골라져 있으면 단일 강조로 동작). mode: none 기본 커서 · hl 단일 강조 · hlg 글로벌 강조 · ex1 단일 제외 · exg 글로벌 제외(시작값 none, 저장 안 함).
     openGrp: 하위 선택을 펼친 묶음("hl" 강조 / "ex" 제외). 강조·제외 모드일 때만 <html> 에 dm-on → B 큰 차트 crosshair */
  function PlotToolbar(deps) { this.deps = deps; this.mode = "none"; this.openGrp = null; }
  PlotToolbar.ICON = {
    none: { tip: "기본 커서 — 드래그 박스 없음 (Esc 로도 돌아옴)", svg: '<path d="M6 3.5l12.5 9.2-5.6.9 3.3 6.4-2.4 1.2-3.3-6.4-4.5 3.7z" fill="currentColor" stroke-linejoin="round"/>' },
    hlm: { tip: "강조 — 눌러서 단일 / 글로벌 선택", svg: '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5" stroke-dasharray="3 2.2"/><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>' },
    hl: { tip: "단일 강조 — 이 ITEM 에서만 드래그한 행 강조", svg: '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5" stroke-dasharray="3 2.2"/><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>' },
    hlg: { tip: "글로벌 강조 — 드래그한 행의 (slot_x, slot_y) 를 모든 ITEM·partition·gA·gB 에서 강조", svg: '<path d="M7 3.5h13.5V17" opacity=".55"/><path d="M5 6h13v13" opacity=".8"/><rect x="2.5" y="8.5" width="13" height="13" rx="1.5" stroke-dasharray="3 2.2"/><circle cx="9" cy="15" r="2.6" fill="currentColor" stroke="none"/>' },
    ex: { tip: "제외 — 눌러서 단일 / 글로벌 선택", svg: '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5" stroke-dasharray="3 2.2"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>' },
    ex1: { tip: "단일 제외 — 이 metric 에서만 드래그한 행 제외", svg: '<rect x="5" y="5" width="14" height="14" rx="1.5"/><path d="M9 9l6 6M15 9l-6 6"/>' },
    exg: { tip: "글로벌 제외 — 모든 metric·partition 에서 같은 (slot_x, slot_y) 제외", svg: '<path d="M7 3.5h13.5V17" opacity=".55"/><path d="M5 6h13v13" opacity=".8"/><rect x="2.5" y="8.5" width="13" height="13" rx="1.5"/><path d="M6 12l6 6M12 12l-6 6"/>' }
  };
  if (XYR) TabBar.TABS.forEach(function (t) { if (t.id === "sc1") { t.label = SIG.xyLabel; t.tip = "조건 단계에 따른 " + GR[0] + " − " + GR[1] + " 변화(반응 곡선)"; } });   // 반응 판정: X - Item 탭 = 반응 곡선
  PlotToolbar.PLOT_TABS = { sc1: 1, sc2: 1, ec3: 1 };   // 제외 · 박스 도구가 모두 있는 탭(S01~S03)
  PlotToolbar.AF_TIP = "auto-filter: 카드별 중앙값 ± " + AutoFilter.K + "σ 밖 타점 숨김(σ = P5~P95 점들의 표준편차), 축 · 추세선 자동 맞춤 · A 서머리 미니와 B 의 Map(범위 밖 = 빗금, 색 범위에서 뺌) · X - Item · M - Item · Dist. 에 함께 적용";
  /* 2026-12-17 표시 글자: 상태 표식(숨긴 타점 있음) · 켜고 끄는 단추 이름 — 이전 = "FILTERED" · "auto-filter" (기능 · 도움말은 그대로) */
  CardTemplate.FTAG = "이상치 숨김"; PlotToolbar.AF_LAB = "이상치 자동 숨김";
  PlotToolbar.prototype.iconBtn = function (key, attrs, dm, cls) {
    var ic = PlotToolbar.ICON[key], grp = dm === "ex" || dm === "hlm", tip = grp && key !== dm ? PlotToolbar.ICON[dm].tip + " (현재: " + ic.tip.split(" — ")[0] + ")" : ic.tip;
    return '<button type="button" class="ic' + (cls ? " " + cls : "") + '" ' + attrs + ' data-dm="' + (dm || key) + '" data-tip="' + tip + '" aria-label="' + tip + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + ic.svg + "</svg></button>";
  };
  /* 2026-12-09 도구 줄(B 머리 둘째 줄) = 늘 같은 자리: [기본 커서][강조 ▾][제외 ▾] | [선택 해제][제외 초기화 n][auto-filter].
     강조 · 제외 = 분할 버튼(오피스 리본처럼): 본체 = 마지막에 고른 범위로 바로 시작(다시 누르면 기본 커서), ▾ = 아래로 메뉴(이 ITEM 만 · 모든 ITEM).
     그 탭에서 못 쓰는 버튼은 숨기지 않고 흐리게(판정 탭 = 전부, 그리드 탭 = 제외 · 제외 초기화) — 탭이 바뀌어도 자리가 그대로 */
  PlotToolbar.SCOPE = { hl: [["hl", "이 ITEM 만", "드래그한 행을 이 ITEM 에서만 강조"], ["hlg", "모든 ITEM", "드래그한 행의 (slot_x, slot_y) 를 모든 ITEM 에서 강조"]],
    ex: [["ex1", "이 ITEM 만", "드래그한 행을 이 ITEM 에서만 제외"], ["exg", "모든 ITEM", "같은 (slot_x, slot_y) 를 모든 ITEM 에서 제외"]] };
  PlotToolbar.CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>';
  PlotToolbar.SCP = { one: '<rect x="7" y="4" width="10" height="16" rx="2"/>',                                         // 범위 아이콘: 카드 1장 = 이 ITEM 만
    all: '<rect x="11" y="3" width="9" height="13" rx="1.8" opacity=".5"/><rect x="8" y="5.5" width="9" height="13" rx="1.8" opacity=".75"/><rect x="4" y="8" width="9" height="13" rx="1.8"/>' };   // 카드 여러 장 = 모든 ITEM
  PlotToolbar.prototype.split = function (grp, menuKey, face, on, open, dis, label) {
    var ic = PlotToolbar.ICON[face], glob = face === "hlg" || face === "exg", base = PlotToolbar.ICON[grp === "hl" ? "hl" : "ex"].svg;
    var svg = function (d, cls) { return '<svg viewBox="0 0 24 24"' + (cls ? ' class="' + cls + '"' : "") + ' aria-hidden="true">' + d + "</svg>"; };
    return '<span class="exwrap sbtn sb-' + grp + (open ? " open" : "") + (on ? " on" : "") + '">' +
      '<button type="button" class="sbm" data-dm="' + face + '" aria-pressed="' + on + '"' + (dis ? " disabled" : "") + ' title="' + esc(ic.tip + (on ? " · 다시 누르면 기본 커서" : "")) + '" aria-label="' + label + " · " + (glob ? "모든 ITEM" : "이 ITEM 만") + '">' +
        svg(base) + "<span>" + label + "</span>" + svg(glob ? PlotToolbar.SCP.all : PlotToolbar.SCP.one, "scp") + "</button>" +
      '<button type="button" class="sba" data-dm="' + menuKey + '" aria-haspopup="menu" aria-expanded="' + open + '"' + (dis ? " disabled" : "") + ' aria-label="' + label + ' 범위 고르기" title="' + label + ' 범위 고르기">' + PlotToolbar.CHEV + "</button>" +
      '<span class="sbmenu" role="menu"' + (open ? "" : " hidden") + ">" + PlotToolbar.SCOPE[grp].map(function (it) {
        var g = it[0] === "hlg" || it[0] === "exg";
        return '<button type="button" class="sbi" role="menuitemradio" data-dm="' + it[0] + '" aria-checked="' + (face === it[0]) + '" title="' + esc(it[2]) + '">' + svg(g ? PlotToolbar.SCP.all : PlotToolbar.SCP.one) + it[1] + "</button>"; }).join("") +
      "</span></span>";
  };
  PlotToolbar.prototype.render = function (V) { var dstate = this.deps.store.data, excl = this.deps.excl, selection = this.deps.selection;
    var box = V.el("pctl"); if (!box) return;
    var plot = !!PlotToolbar.PLOT_TABS[dstate.tab] && !(XYR && dstate.tab === "sc1"), dis = !(plot || dstate.tab === "grids");   // 반응 곡선 탭 = 타점 도구 없음
    box.hidden = false;
    var dm = this.mode, nEx = excl.total(), nSel = selection.count();
    var exOn = plot && (dm === "ex1" || dm === "exg"), exAsHl = !plot && (dm === "ex1" || dm === "exg");   // 제외가 없는 탭(그리드)에서 제외 모드 = 단일 강조로 동작(BrushController) → 강조로 보임
    var hlOn = dm === "hl" || dm === "hlg" || exAsHl;
    var hlFace = exAsHl ? "hl" : hlOn ? dm : (this.hlLast || "hl"), exFace = exOn ? dm : (this.exLast || "ex1");
    box.innerHTML = '<span class="dmode" role="group" aria-label="드래그 박스">' + this.iconBtn("none", 'role="radio" aria-checked="' + (dm === "none") + '"' + (dis ? " disabled" : ""), null, "nonebtn") +
      this.split("hl", "hlm", hlFace, hlOn, this.openGrp === "hl", dis, "강조") + this.split("ex", "ex", exFace, exOn, this.openGrp === "ex", dis || !plot, "제외").replace('class="exwrap sbtn sb-ex', 'class="exwrap sbtn sb-ex' + (dstate.tab === "grids" ? " gone" : "")) + "</span>" +   // 그리드 탭: 제외 없음 → 안 보임(자리는 남겨 다른 버튼이 움직이지 않게)
      '<span class="tsep" aria-hidden="true"></span>';
    var rs = '<button type="button" class="selreset"' + (nSel && !dis ? "" : " disabled") + ' title="강조 모두 해제' + (selection.hasGlobal() ? " (모든 ITEM 강조 포함)" : "") + '">선택 해제</button>' +
      '<button type="button" class="exreset"' + (nEx && plot ? "" : " disabled") + ' title="' + (plot ? "제외 모두 되돌리기" : "산점 · ecdf 탭에서 씀") + '">제외 초기화<span class="n">' + (nEx ? nEx : "") + "</span></button>",
      af = '<button type="button" class="af" aria-pressed="' + dstate.af + '"' + (dis ? " disabled" : "") + ' title="' + PlotToolbar.AF_TIP + '">' + PlotToolbar.AF_LAB + "</button>", mo = this.openGrp === "more";
    /* 2026-12-17: 가끔 쓰는 [선택 해제] · [제외 초기화] 는 [⋮] 메뉴 안으로(되돌릴 것이 있으면 [⋮] 에 점). PlotToolbar.MORE = false 면 이전처럼 줄에 나란히 */
    box.innerHTML += PlotToolbar.MORE ? af + '<span class="exwrap sbtn sb-more' + (mo ? " open" : "") + '"><button type="button" class="ic morebtn' + (nSel || nEx ? " has" : "") + '" data-dm="more" aria-haspopup="menu" aria-expanded="' + mo + '" aria-label="선택 해제 · 제외 초기화" title="선택 해제 · 제외 초기화' + (nSel || nEx ? " — 되돌릴 것이 있습니다" : "") + '">⋮</button>' +
      '<span class="sbmenu" role="menu"' + (mo ? "" : " hidden") + ">" + rs + "</span></span>" : rs + af;
  };
  PlotToolbar.prototype.renderAll = function () { var views = this.deps.views; var self = this; views.each(function (V) { self.render(V); }); };
  PlotToolbar.prototype.isHighlight = function () { return this.mode === "hl" || this.mode === "hlg"; };   // 강조(단일/글로벌) 드래그 모드인가
  PlotToolbar.prototype.setMode = function (m) { this.mode = m; this.openGrp = null; if (m === "hl" || m === "hlg") this.hlLast = m; else if (m === "ex1" || m === "exg") this.exLast = m; document.documentElement.classList.toggle("dm-on", m !== "none"); this.renderAll(); };
  PlotToolbar.prototype.setOpen = function (g) { this.openGrp = g; this.renderAll(); };
  PlotToolbar.prototype.closeIfOutside = function (e) { if (this.openGrp && !(e.target.closest && e.target.closest(".exwrap"))) this.setOpen(null); };
  PlotToolbar.prototype.onClick = function (pc) { var dstate = this.deps.store.data, excl = this.deps.excl, selection = this.deps.selection, store = this.deps.store;
    if (pc.classList.contains("af")) store.set({ af: !dstate.af });   // auto-filter 는 이미지 캐시 키에 포함
    else if (pc.dataset.dm === "more") this.setOpen(this.openGrp === "more" ? null : "more");
    else if (pc.dataset.dm === "ex" || pc.dataset.dm === "hlm") { var gp = pc.dataset.dm === "ex" ? "ex" : "hl"; this.setOpen(this.openGrp === gp ? null : gp); }   // 묶음 아이콘 = 하위 선택 펼치기
    else if (pc.dataset.dm) this.setMode(pc.classList.contains("sbm") && this.mode === pc.dataset.dm ? "none" : pc.dataset.dm);   // 분할 버튼 본체를 다시 누르면 기본 커서
    else if (pc.classList.contains("selreset")) { this.openGrp = null; selection.clear(); this.renderAll(); }
    else if (pc.classList.contains("exreset")) { this.openGrp = null; excl.reset(null); this.renderAll(); }
  };
  PlotToolbar.MORE = true;

  /* ================= 판정 선택기(3칸) — 분석·Check + 의 A·B 카드 배지. 판정 = metric 단위(한 곳에서 바꾸면 A·B 모두 갱신) ================= */
  function StatusPicker(status) { this.st = status; this.cur = null; }   // cur = { k, el(선택기), btn(원래 배지) }
  StatusPicker.KEY = { pending: "1", check: "2", pass: "3" };   // 판정 단축키 표시(JudgeShortcut.KEYS 와 같은 키)
  StatusPicker.prototype.isOpen = function () { return !!this.cur; };
  StatusPicker.prototype.open = function (btn, k) {
    this.close(); var st = this.st.of(k), sp = document.createElement("span");
    sp.className = "bsplit from-" + st; sp.setAttribute("role", "group"); sp.setAttribute("aria-label", M.metrics[k].key + " 검토 선택");
    sp.innerHTML = ["pending", "check", "pass"].map(function (s) { return '<button type="button" class="half ' + s + (s === st ? " cur" : "") + '" data-pick="' + s + '" aria-pressed="' + (s === st) + '" title="단축키 ' + StatusPicker.KEY[s] + '" aria-keyshortcuts="' + StatusPicker.KEY[s] + '">' + StatusStore.icon(s) + StatusStore.LABEL[s] + '<i class="kk">' + StatusPicker.KEY[s] + "</i></button>"; }).join("");
    btn.replaceWith(sp); this.cur = { k: k, el: sp, btn: btn }; requestAnimationFrame(function () { sp.classList.add("open"); });
  };
  StatusPicker.prototype.close = function () { if (!this.cur) return; var o = this.cur; this.cur = null; if (o.el.isConnected) o.el.replaceWith(o.btn); };
  StatusPicker.prototype.pick = function (s) {                 // 같은 판정 = 닫기, 다른 판정 = 변경(화면은 판정 변경 갱신이 새로 그림)
    var o = this.cur; if (s === this.st.of(o.k)) { this.close(); return; }
    this.cur = null; this.st.set(o.k, s);
  };

  /* ================= 그림 복사(PNG → 클립보드, 안 되면 파일): 카드의 캔버스를 2배로 다시 그려 합성 ================= */
  function CardDownloader(draw, deps) { this.deps = deps; this.draw = draw; }
  CardDownloader.PAD = 16; CardDownloader.RAD = 12; CardDownloader.MAT = "#ffffff";   // 복사 그림 액자: 바깥 여백(px) · 카드 모서리 · 여백 색(투명이면 일부 앱에서 검게 붙음)
  function rrect(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }          // draw(cv) = 캔버스 즉시 그리기(cv._dpr 배율)
  /* compose(el, S) = 카드 그림(액자 포함) 캔버스만 만듦 — 클립보드 복사(save)와 Excel 추출(2026-12-15)이 함께 씀. S = 배율(기본 2) */
  CardDownloader.prototype.save = function (el) { var dstate = this.deps.store.data;
    var out = this.compose(el); if (!out) return;
    this.deliver(el, out, dstate);
  };
  CardDownloader.prototype.compose = function (el, S0) { var theme = this.deps.theme;
    var draw = this.draw;
    var cvs = $$("canvas", el); if (!cvs.length && !el.querySelector(".sgx svg")) return null;
    var S = S0 || 2; cvs.forEach(function (c) { c._dpr = S; draw(c); });   // S 배·캐시 안 씀
    var R = el.getBoundingClientRect(), PAD = CardDownloader.PAD, RAD = CardDownloader.RAD, out = document.createElement("canvas"); out.width = (Math.ceil(R.width) + 2 * PAD) * S; out.height = (Math.ceil(R.height) + 2 * PAD) * S;
    var g = out.getContext("2d"); g.scale(S, S);
    g.fillStyle = CardDownloader.MAT; g.fillRect(0, 0, R.width + 2 * PAD, R.height + 2 * PAD);   // 액자(2026-12-11): 흰 여백 · 옅은 그림자 · 둥근 카드 · 1px 테두리
    g.translate(PAD, PAD); rrect(g, 0, 0, R.width, R.height, RAD);
    g.save(); g.shadowColor = "rgba(0,0,0,.10)"; g.shadowBlur = 10; g.shadowOffsetY = 3; g.fillStyle = theme.css("--card"); g.fill(); g.restore();
    g.save(); rrect(g, 0, 0, R.width, R.height, RAD); g.clip();   // 카드 내용은 둥근 모서리 안
    /* 2026-12-17: 카드에 boxed 가 붙어 있으면(자세히 보기) 오른쪽 열 차트(M - Item · Dist.)도 반응 그림 칸과 같은 테두리 · 바탕 · 안쪽 여백으로. 그 외 카드는 이전 그대로 */
    var boxed = el.classList.contains("boxed"), bxp = boxed && el.querySelector(".sgx .p"), bxs = bxp ? getComputedStyle(bxp) : null, BXIN = 6;
    cvs.forEach(function (c) { var r = c.getBoundingClientRect(), x = r.left - R.left, y = r.top - R.top;
      if (boxed && c.closest(".pcol")) { var rr = (bxs && parseFloat(bxs.borderTopLeftRadius)) || 8, bg = bxs ? bxs.backgroundColor : "", ln = bxs && parseFloat(bxs.borderTopWidth) > 0 ? bxs.borderTopColor : theme.css("--line");
        g.save(); rrect(g, x + .5, y + .5, r.width - 1, r.height - 1, rr); if (bg && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(bg)) { g.fillStyle = bg; g.fill(); }
        g.strokeStyle = ln; g.lineWidth = 1; g.stroke(); g.clip(); g.drawImage(c, x + BXIN, y + BXIN, r.width - 2 * BXIN, r.height - 2 * BXIN);
        if (c.dataset.kind === "ec") {   // Dist. 오른쪽 아래 그룹 범례(선 견본 + 이름) — 곡선이 왼쪽 아래 → 오른쪽 위라 비는 자리
          var lx = x + r.width - 12, ly = y + r.height - 13; g.font = "600 10.5px " + getComputedStyle(el).fontFamily; g.textBaseline = "middle"; g.textAlign = "left";
          for (var gi = Math.min(GR.length, PlotStyle.GSTY.length) - 1; gi >= 0; gi--) { var Sg = PlotStyle.GSTY[gi]; lx -= g.measureText(GR[gi]).width; g.fillStyle = theme.css("--muted"); g.fillText(GR[gi], lx, ly);
            lx -= 23; g.strokeStyle = theme.css(Sg.col); g.lineWidth = Sg.dash ? 1.6 : 2.2; g.setLineDash(Sg.dash ? [3, 2] : []); g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx + 18, ly); g.stroke(); g.setLineDash([]); lx -= 12; }
        }
        g.restore(); return; }
      g.drawImage(c, x, y, r.width, r.height); });
    /* 2026-12-14: 빼는 판정 배지 · 순위 알약 자리를 당겨 메움(같은 줄에서 그 뒤에 오는 이름 · 태그를 왼쪽으로) — 그리는 위치만 옮김, 화면 DOM 은 그대로 */
    function shiftOf(x) { var nm = x.closest && x.closest(".nm"); if (!nm || x === nm) return 0; var xr = x.getBoundingClientRect(), gap = parseFloat(getComputedStyle(nm).columnGap) || 0, d = 0;
      $$(".rank, .badge", nm).forEach(function (h) { var hr = h.getBoundingClientRect(); if (hr.width && hr.right <= xr.left + 1 && Math.abs(hr.top + hr.height / 2 - (xr.top + xr.height / 2)) < hr.height) d += hr.width + gap; });
      return -d; }
    function paintSvg(v) { var q = v.getBoundingClientRect(), vb = v.viewBox && v.viewBox.baseVal; if (!q.width || !vb || !vb.width) return;   // 판정 아이콘(SVG) → 캔버스: 계산된 색 · 굵기로 다시 그림
      g.save(); g.translate(q.left - R.left, q.top - R.top); g.scale(q.width / vb.width, q.height / vb.height); g.translate(-vb.x, -vb.y);
      $$("path, circle, rect, line, polyline", v).forEach(function (e2) { var c3 = getComputedStyle(e2), p2 = new Path2D(), tg = e2.tagName, A = function (n) { return +e2.getAttribute(n) || 0; };
        if (tg === "path") p2 = new Path2D(e2.getAttribute("d") || ""); else if (tg === "circle") p2.arc(A("cx"), A("cy"), A("r"), 0, 2 * Math.PI);
        else if (tg === "rect") { if (p2.roundRect) p2.roundRect(A("x"), A("y"), A("width"), A("height"), A("rx")); else p2.rect(A("x"), A("y"), A("width"), A("height")); }
        else if (tg === "line") { p2.moveTo(A("x1"), A("y1")); p2.lineTo(A("x2"), A("y2")); }
        else { var pts = (e2.getAttribute("points") || "").trim().split(/[\s,]+/).map(Number); for (var j = 0; j + 1 < pts.length; j += 2) p2[j ? "lineTo" : "moveTo"](pts[j], pts[j + 1]); }
        var op = parseFloat(c3.opacity); g.globalAlpha = op >= 0 ? op : 1; var none = /none|rgba\(\d+, \d+, \d+, 0\)/;
        if (c3.fill && !none.test(c3.fill)) { g.fillStyle = c3.fill; g.fill(p2); }
        if (c3.stroke && !none.test(c3.stroke)) { g.strokeStyle = c3.stroke; g.lineWidth = parseFloat(c3.strokeWidth) || 1; g.lineCap = c3.strokeLinecap || "butt"; g.lineJoin = c3.strokeLinejoin || "miter"; var da3 = c3.strokeDasharray; g.setLineDash(da3 && da3 !== "none" ? da3.split(/[\s,]+/).map(parseFloat) : []); g.stroke(p2); } });
      g.restore(); }
    $$(".nm, figcaption, .mtr, .ftag, .xtag, .selinfo, .dtag, .dz, .sgdsc, .gsrng, .sgv", el).forEach(function (t) {   // 2026-12-11: 판정 배지(.badge) · 순위(.rank)는 복사 그림에 넣지 않음(ITEM 이름은 넣음) · 2026-12-14: SenPIA 판정 줄(.sgv 아이콘 · 글) 넣음
      var cs = getComputedStyle(t), tsh = shiftOf(t); if (!t.getClientRects().length) return;
      g.save(); g.translate(tsh, 0);
      if (t.classList.contains("sgv")) { $$("*", t).forEach(function (e3) { if (e3.closest("svg")) return; var c4 = getComputedStyle(e3), bg = c4.backgroundColor;   // 판정 칸(색 바탕) 먼저 → 아이콘
          if (bg && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(bg)) { var q4 = e3.getBoundingClientRect(); if (q4.width) { rrect(g, q4.left - R.left, q4.top - R.top, q4.width, q4.height, Math.min(q4.height / 2, parseFloat(c4.borderTopLeftRadius) || 0)); g.fillStyle = bg; g.fill(); } } });
        $$("svg", t).forEach(paintSvg); }
      if (/badge|ftag|xtag|rank|dtag/.test(t.className)) { var r = t.getBoundingClientRect(), bx = r.left - R.left, by = r.top - R.top, br = Math.min(r.height / 2, parseFloat(cs.borderTopLeftRadius) || 0), bw = parseFloat(cs.borderTopWidth) || 0;   // 화면처럼 둥근 알약(2026-12-11)
        rrect(g, bx, by, r.width, r.height, br); g.fillStyle = cs.backgroundColor; g.fill();
        if (bw > 0 && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(cs.borderTopColor)) { rrect(g, bx + bw / 2, by + bw / 2, r.width - bw, r.height - bw, Math.max(0, br - bw / 2)); g.strokeStyle = cs.borderTopColor; g.lineWidth = bw; g.stroke(); } }
      g.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily; g.fillStyle = cs.color; g.textBaseline = "middle";
      Array.prototype.forEach.call(t.childNodes, function (n) { if (n.nodeType !== 3 || !n.textContent.trim()) return; var rg = document.createRange(); rg.selectNodeContents(n); var q = rg.getBoundingClientRect(); g.fillText(n.textContent, q.left - R.left, q.top - R.top + q.height / 2); });
      var nob = function (x) { return !x.closest(".badge, .rank"); };   // 판정 배지 · 순위 알약 안의 글 · 아이콘은 빼기(2026-12-11)
      $$(".bl", t).filter(nob).forEach(function (b) { var q = b.getBoundingClientRect(), c2 = getComputedStyle(b); g.font = c2.fontWeight + " " + c2.fontSize + " " + c2.fontFamily; g.fillStyle = c2.color; g.fillText(b.textContent, q.left - R.left, q.top - R.top + q.height / 2); });   // 판정 배지 라벨(빈 알약으로 찍히던 것)
      $$("svg.bi", t).filter(nob).forEach(function (v) { var q = v.getBoundingClientRect(), k2 = q.width / 24; g.save(); g.translate(q.left - R.left, q.top - R.top); g.scale(k2, k2); g.strokeStyle = getComputedStyle(v).color; g.lineCap = g.lineJoin = "round";   // 판정 아이콘(원 · 깃발 · 체크)
        Array.prototype.forEach.call(v.children, function (e2) { var c3 = getComputedStyle(e2), da = e2.getAttribute("stroke-dasharray"); g.lineWidth = parseFloat(c3.strokeWidth) || 2; g.setLineDash(da ? da.split(/[\s,]+/).map(Number) : []);
          if (e2.tagName === "circle") { g.beginPath(); g.arc(+e2.getAttribute("cx"), +e2.getAttribute("cy"), +e2.getAttribute("r"), 0, 2 * Math.PI); g.stroke(); } else if (e2.tagName === "path" && window.Path2D) g.stroke(new Path2D(e2.getAttribute("d"))); });
        g.restore(); });
      $$("svg.bc", t).filter(nob).forEach(function (v) { var q = v.getBoundingClientRect(), cx = q.left - R.left + q.width / 2, cy = q.top - R.top + q.height / 2, w = q.width * .2; g.strokeStyle = getComputedStyle(v).color; g.lineWidth = 1.4; g.beginPath(); g.moveTo(cx - w, cy - w / 2); g.lineTo(cx, cy + w / 2); g.lineTo(cx + w, cy - w / 2); g.stroke(); });
      if (t.classList.contains("sgdsc") || t.classList.contains("gsrng")) $$("span, i", t).forEach(function (s) { var q = s.getBoundingClientRect(), c2 = getComputedStyle(s);   // DIFF 색 눈금: 칸 색 · 글
        if (s.tagName === "I") { g.fillStyle = c2.backgroundColor; g.fillRect(q.left - R.left, q.top - R.top, q.width, q.height); }
        else if (!s.children.length) { g.font = c2.fontWeight + " " + c2.fontSize + " " + c2.fontFamily; g.fillStyle = c2.color; g.fillText(s.textContent, q.left - R.left, q.top - R.top + q.height / 2); } });
      $$("b, span.mk, span.fcap", t).filter(nob).forEach(function (b) { if (b.closest("button")) return; var q = b.getBoundingClientRect(), c2 = getComputedStyle(b); g.font = c2.fontWeight + " " + c2.fontSize + " " + c2.fontFamily; g.fillStyle = c2.color; g.fillText(b.textContent, q.left - R.left + (t.classList.contains("nm") ? shiftOf(b) : 0), q.top - R.top + q.height / 2); });
      g.restore();
    });
    $$(".sgx", el).forEach(function (x) {                       // 반응 곡선 쌍(SVG · 글)도 복사 그림에(2026-12-17)
      $$(".p, .hd i, .sg-meter i", x).forEach(function (b) { var c5 = getComputedStyle(b), bg = c5.backgroundColor, q5 = b.getBoundingClientRect(); if (!q5.width) return; var rr5 = Math.min(q5.height / 2, parseFloat(c5.borderTopLeftRadius) || 0), bw5 = parseFloat(c5.borderTopWidth) || 0;
        if (bg && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(bg)) { rrect(g, q5.left - R.left, q5.top - R.top, q5.width, q5.height, rr5); g.fillStyle = bg; g.fill(); }
        if (bw5 > 0 && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(c5.borderTopColor)) { rrect(g, q5.left - R.left + bw5 / 2, q5.top - R.top + bw5 / 2, q5.width - bw5, q5.height - bw5, rr5); g.strokeStyle = c5.borderTopColor; g.lineWidth = bw5; g.stroke(); } });
      $$("svg", x).forEach(paintSvg);
      $$(".hd b, .hd .x, .hd .sh, .nt, .lg span, svg text", x).forEach(function (t5) { var q6 = t5.getBoundingClientRect(), c6 = getComputedStyle(t5); if (!q6.width) return; g.font = c6.fontWeight + " " + c6.fontSize + " " + c6.fontFamily; g.fillStyle = t5.tagName === "text" ? c6.fill : c6.color; g.textBaseline = "middle"; g.textAlign = "left"; g.fillText(t5.textContent, q6.left - R.left, q6.top - R.top + q6.height / 2); });
    });
    g.restore(); rrect(g, .5, .5, R.width - 1, R.height - 1, RAD); g.strokeStyle = theme.css("--line"); g.lineWidth = 1; g.stroke();   // 테두리는 내용 위에
    cvs.forEach(function (c) { c._dpr = 0; draw(c); });   // 원래 배율로(캐시 복사)
    return out;
  };
  CardDownloader.prototype.deliver = function (el, out, dstate) {
    var code = +el.dataset.code, name = (pLab(code % NP, "_") + M.metrics[(code / NP) | 0].key + "_" + (el.dataset.pane === "a" ? "A" : "B_" + dstate.tab)).replace(/[\\/:*?"<>|\s]+/g, "_") + ".png";
    var btn = el.querySelector("button.dl");                    // 2026-12-09: 클립보드에 PNG 복사(사용자 결정 — 모듈에 직접). 안 되는 환경이면 파일로 저장
    function mark(ok) { if (!btn) return; btn.classList.add(ok ? "done" : "fail"); btn.innerHTML = ok ? CardTemplate.OK : CardTemplate.DL; btn.title = ok ? "복사됨" : "복사하지 못해 파일로 저장함";
      setTimeout(function () { btn.classList.remove("done", "fail"); btn.innerHTML = CardTemplate.DL; btn.title = "그림 복사 (클립보드, PNG) · 선택한 카드에서 D 키"; }, 1600); }
    function save(b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); }
    out.toBlob(function (b) {
      var cb = navigator.clipboard, CI = window.ClipboardItem;
      if (!b) return mark(false);
      if (!cb || !cb.write || !CI) { save(b); return mark(false); }
      cb.write([new CI({ "image/png": b })]).then(function () { mark(true); }, function () { save(b); mark(false); });
    }, "image/png");
  };

  /* ================= 브러시(드래그) — B 큰 차트에서 박스를 끌어 강조(선택) · 제외 ================= */
  function BrushController(toolbar, deps) { this.deps = deps;
    this.tb = toolbar; this.cur = null; this.swallow = false;   // cur = { c(캔버스), x, y, add(Shift), r(캔버스 사각형) }
    var bx = this.box = document.createElement("div"); bx.className = "mx-brush"; bx.hidden = true; document.body.appendChild(bx);
    document.addEventListener("mousedown", this.onDown.bind(this));
    document.addEventListener("mousemove", this.onMove.bind(this));
    window.addEventListener("mouseup", this.onUp.bind(this));
    document.addEventListener("click", this.onClickCapture.bind(this), true);   // 드래그 끝의 click 은 삼킴
  }
  BrushController.prototype.active = function () { return !!this.cur; };
  BrushController.prototype.cancel = function () { if (this.cur) { this.cur = null; this.box.hidden = true; } };
  BrushController.prototype.exMode = function (c) { var dstate = this.deps.store.data; var m = this.tb.mode; return (m === "ex1" || m === "exg") && PlotToolbar.PLOT_TABS[dstate.tab] && (c.dataset.kind === "sc" || c.dataset.kind === "ec") ? m : null; }   // 제외는 S01~S03 에서만
  BrushController.prototype.onDown = function (e) { var data = this.deps.data;
    var c = this.tb.mode !== "none" && e.button === 0 && e.target.closest && e.target.closest('.wb canvas[data-full="1"]'); if (!c || c.dataset.kind === "sd" || c.dataset.g === "2" || !data.metric(+c.dataset.mk)) return;   // diff 캔버스는 브러시 대상 아님
    e.preventDefault(); this.cur = { c: c, x: e.clientX, y: e.clientY, add: e.shiftKey, r: c.getBoundingClientRect() }; this.box.className = "mx-brush" + (this.exMode(c) ? " ex" : "");
  };
  BrushController.prototype.rect = function (e) { var b = this.cur, R = b.r, cx = Math.max(R.left, Math.min(R.right, e.clientX)), cy = Math.max(R.top, Math.min(R.bottom, e.clientY)); return { l: Math.min(b.x, cx), t: Math.min(b.y, cy), r: Math.max(b.x, cx), b: Math.max(b.y, cy) }; };
  BrushController.prototype.onMove = function (e) { if (!this.cur) return; var q = this.rect(e), bx = this.box; bx.hidden = false; bx.style.cssText = "left:" + q.l + "px;top:" + q.t + "px;width:" + (q.r - q.l) + "px;height:" + (q.b - q.t) + "px"; };
  BrushController.prototype.onUp = function (e) { var data = this.deps.data, excl = this.deps.excl, selection = this.deps.selection; var F = data.F;
    if (!this.cur) return; var b = this.cur, q = this.rect(e), self = this; this.cur = null; this.box.hidden = true;
    if (q.r - q.l < 4 && q.b - q.t < 4) return;
    this.swallow = true; setTimeout(function () { self.swallow = false; }, 0);
    var c = b.c, k = +c.dataset.mk, n = M.rows, mask = this.maskOf(b, q), r;
    var xm = this.exMode(c); if (xm) return excl.apply(k, mask, xm === "exg");
    if (this.tb.mode === "hlg") return selection.applyGlobal(mask, b.add);   // 글로벌 강조: 좌표 기준으로 모든 ITEM
    var prev = selection.getOne(k); if (b.add && prev) for (r = 0; r < n; r++) mask[r] |= prev.mask[r];
    var cnt = 0, parts = {}; for (r = 0; r < n; r++) if (mask[r]) { cnt++; parts[F.p[r]] = 1; }
    selection.setOne(k, cnt ? { mask: mask, n: cnt, parts: parts } : null);
  };
  BrushController.prototype.maskOf = function (b, q) { var data = this.deps.data, excl = this.deps.excl, frameIndex = this.deps.frameIndex; var F = data.F;          // 박스 q 안에 그려진(제외 아닌) 행 = 1
    var c = b.c, k = +c.dataset.mk, v = data.metric(k), n = M.rows, mask = new Uint8Array(n), R = b.r, ex = excl.mask(k);
    function inR(x, y) { x += R.left; y += R.top; return x >= q.l && x <= q.r && y >= q.t && y <= q.b; }
    if (c.dataset.kind === "grid") { var G = c._geo; for (var r = G.r0; r < G.r1; r++) if (!ex[r] && inR(G.ox + (F.sx[r] - G.P.x0 + .5) * G.s, G.oy + (F.sy[r] - G.P.y0 + .5) * (G.sy || G.s))) mask[r] = 1; }
    else if (c.dataset.kind === "ec") return this.deps.ecdfHit.mask(c, inR);   // ecdf = 박스 안에 그려진 곡선 지점의 행
    else {                                                    // 산점 = 카드 partition 의 점만
      var S = c._sg, PR = prow(+c.dataset.p), X2 = S.s2 ? frameIndex.x2arr() : null, X2V = frameIndex.x2f();
      for (r = PR[0]; r < PR[1]; r++) {
        if (v[r] === NULL16 || ex[r]) continue;
        var x = S.s2 ? X2V(X2[r]) : F.sx[r]; if (isNaN(x)) continue;
        var y = deq(v[r], k);
        if (S.af && (y < S.af.lo || y > S.af.hi)) continue;
        if (inR(S.sx(x), S.sy(Math.max(S.ylo, Math.min(S.yhi, y))))) mask[r] = 1;
      }
    }
    return mask;
  };
  BrushController.prototype.onClickCapture = function (e) { if (this.swallow) { this.swallow = false; e.stopPropagation(); e.preventDefault(); } };

  /* ================= 호버 툴팁(B 그리드 · diff map): 슬롯 값 · 짝 그룹 값 · 차이 · 타일 · 제외 · 선택 ================= */
  function HoverTip(brush, deps) { this.deps = deps;
    this.brush = brush;
    var tip = this.el = document.createElement("div"); tip.className = "mx-tip"; tip.hidden = true; document.body.appendChild(tip);
    document.addEventListener("scroll", function () { tip.hidden = true; }, true);
    document.addEventListener("mousemove", this.onMove.bind(this));
  }
  HoverTip.prototype.cellRow = function (cv, ev) { var values = this.deps.values;
    var G = cv._geo; if (!G) return -1; var R = cv.getBoundingClientRect(), P = G.P, W = P.x1 - P.x0 + 1, H = P.y1 - P.y0 + 1;
    var X = Math.floor((ev.clientX - R.left - G.ox) / G.s), Y = Math.floor((ev.clientY - R.top - G.oy) / (G.sy || G.s));
    return X < 0 || Y < 0 || X >= W || Y >= H ? -1 : values.grid(+cv.dataset.p, G.g === 1 ? 1 : 0).a[Y * W + X];
  };
  HoverTip.prototype.describe = function (cv, r) { var data = this.deps.data, dstate = this.deps.store.data, excl = this.deps.excl, frameIndex = this.deps.frameIndex, selection = this.deps.selection, values = this.deps.values; var PAIR = frameIndex.PAIR; var F = data.F;
    var k = +cv.dataset.mk, v = data.metric(k); if (!v) return "";
    var m = M.metrics[k], raw = values.raw(k, v), b = PAIR[r], g = F.g[r], ex = excl.mask(k);
    var L = [pLab(F.p[r], " · ") + GR[g] + " · (" + F.sx[r] + ", " + F.sy[r] + ")",
      m.key + " = " + fmt(raw[r]) + "  ·  " + GR[1 - g] + (b >= 0 ? " = " + fmt(raw[b]) : " 짝 없음")];
    if (b >= 0) { var a0 = g === 0 ? r : b, b0 = g === 0 ? b : r; L.push(GR[0] + " − " + GR[1] + " = " + fmt(raw[a0] - raw[b0])); }
    if (SIG && cv.dataset.g === "2" && b >= 0) { var Zk = values.sigZ(k, v), z = Zk[g === 0 ? r : b]; L.push("주변 " + SIG.dwin + "×" + SIG.dwin + " 평균 차이 = " + (z === z ? (z > 0 ? "+" : z < 0 ? "−" : "") + Math.abs(z).toFixed(2) + "σ" : Zk._sw > 0 ? "– (주변 값 부족)" : "– (σ 없음 · 판정 불가)")); if (Zk._sw > 0) L.push("1σ = " + fmt(Zk._sw) + (Zk._fl ? " — 분해능 " + fmt(Zk._res) + " × 2 하한(실제 σ " + fmt(Zk._sw0) + ")" : "")); }   // 선별 결과: DIFF 맵 칸 값
    if (HAS_T && F.t[r] !== NULL16) L.push("타일 " + M.tiles[F.t[r]] + (dstate.mode === "tile" ? " (" + values.tileN(r) + "슬롯) 중앙값 = " + fmt(values.tile(k, v)[r]) : ""));
    if (ex[r] || (cv.dataset.g === "2" && b >= 0 && ex[b])) L.push("✕ 제외됨 — 화면에서만 숨김");
    if (data.usM && data.usM[r]) { var uq0 = data.usQ(k), uv = uq0 ? uq0[data.usI[r]] : NULL16; L.push("◌ 판정 영역 밖(user_select = 0) — 판정 · 통계에서 뺌" + (uv !== NULL16 && uv != null ? " · 원래 값 " + fmt(deq(uv, k)) : "")); }
    var afm = values.afMask(k, v); if (afm && (afm[r] || (cv.dataset.g === "2" && b >= 0 && afm[b]))) L.push("FILTERED — auto-filter 범위 밖(빗금)");
    var Sk = selection.of(k, F.p[r]); if (Sk) L.push(Sk.mask[r] ? "● 선택 영역 안" : "○ 선택 영역 밖");
    return L.join("\n");
  };
  HoverTip.prototype.onMove = function (ev) {
    var tip = this.el, cv = ev.target.closest && ev.target.closest('.wb canvas[data-kind="grid"]');
    if (!cv || this.brush.active()) { tip.hidden = true; return; }
    var r = this.cellRow(cv, ev); if (r < 0) { tip.hidden = true; return; }
    tip.textContent = this.describe(cv, r); tip.hidden = false;
    tip.style.left = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 6) + "px"; tip.style.top = Math.min(ev.clientY + 14, innerHeight - tip.offsetHeight - 6) + "px";
  };

  /* ================= 카드 이동 — 탭 전환 · 목록 위치 이동 + 잠깐 강조 ================= */
  function CardNavigator(deps) { this.deps = deps; this.flashT = 0; }
  CardNavigator.prototype.flash = function (el) { if (!el) return; el.classList.remove("hl"); void el.offsetWidth; el.classList.add("hl"); clearTimeout(this.flashT); this.flashT = setTimeout(function () { el.classList.remove("hl"); }, 1400); };
  CardNavigator.prototype.setTab = function (t) { var dstate = this.deps.store.data, store = this.deps.store; if (t !== dstate.tab) store.set({ tab: t }); };   // B 탭 전환(분석·Check + 공유) — 탭 버튼 · A 미니 차트 클릭 공통
  CardNavigator.prototype.tabOfCanvas = function (c) { return c.dataset.kind === "grid" ? "grids" : c.dataset.kind === "ec" ? "ec3" : c.dataset.tab || null; }   // 맵 → grids, 산점 → 고정 탭(sc1/sc2), ecdf → ec3
  CardNavigator.prototype.jump = function (V, toB, idx) { var L = toB ? V.B : V.A, el = L.scrollToIndex(idx); this.flash(el); return el; };
  CardNavigator.prototype.cardClick = function (e, card) { var views = this.deps.views;
    var V = views.of(card), toB = card.dataset.pane === "a", mc = toB && e.target.closest("canvas, .sgx"), t = mc && this.tabOfCanvas(mc);
    if (t) this.setTab(t);                                    // A 미니 차트 클릭 → B 를 그 차트의 탭으로(그래프 밖이면 탭 유지)
    this.jump(V, toB, +card.dataset.idx); card.focus({ preventScroll: true });
  };

  /* ================= 클릭 — 문서 click 하나를 규칙 표로 나눠 줌 =================
     before(fn): 규칙 전에 항상 실행(false 면 멈춤). on(선택자 | null, fn, { when, pass }): 맞는 첫 규칙만 실행(pass 면 다음 규칙도 봄). 순서 = 우선순위 */
  function ActionRouter(root) { this.pre = []; this.rules = []; root.addEventListener("click", this.dispatch.bind(this)); }
  ActionRouter.prototype.before = function (fn) { this.pre.push(fn); return this; };
  ActionRouter.prototype.on = function (sel, fn, opt) { this.rules.push({ sel: sel, fn: fn, when: opt && opt.when, pass: opt && opt.pass }); return this; };
  ActionRouter.prototype.dispatch = function (e) {
    for (var i = 0; i < this.pre.length; i++) if (this.pre[i](e) === false) return;
    for (var j = 0; j < this.rules.length; j++) {
      var r = this.rules[j], el = r.sel ? e.target.closest && e.target.closest(r.sel) : e.target;
      if (!el || (r.when && !r.when(e, el))) continue;
      r.fn(e, el); if (!r.pass) return;
    }
  };

  /* ================= 키보드 — Esc 단계 해제 · 카드 키(화살표 · Home/End · PageUp/Down · Enter · Space · D) ================= */
  /* Esc 단계 목록: steps = [{ name, when(), run() }] — 위에서부터 첫 번째로 해당하는 단계 하나만 실행. 단계 추가 = 목록에 원소 추가(구성 루트) */
  function EscapeChain(steps) { this.steps = steps; }
  EscapeChain.prototype.handle = function () {
    for (var i = 0; i < this.steps.length; i++) if (this.steps[i].when()) { this.steps[i].run(); return true; }
    return false;
  };
  /* 판정 변경 기록 · 되돌리기(키 · 마우스 구분 없음). Refresher 보다 먼저 버스에 등록(기록 → 화면). 되돌리는 중의 변경은 기록하지 않음 */
  function StatusHistory(status, bus) { this.status = status; this.stack = []; this.replaying = false; bus.on("status", this.record.bind(this), "StatusHistory"); }
  StatusHistory.MAX = 5000;                                    // 2026-12-19: 200 → 5000(한 번에 여러 개 적용 = 기록 여러 줄)
  StatusHistory.prototype.gid = function () { return (this.gseq = (this.gseq || 0) + 1); };   // 한 번의 여러 개 적용을 묶는 번호
  StatusHistory.prototype.record = function (e) { if (this.replaying) return; this.stack.push({ k: e.k, prev: e.prev, g: e.g || 0 }); if (this.stack.length > StatusHistory.MAX) this.stack.shift(); };
  StatusHistory.prototype.undo = function () {
    var h = this.stack.pop(); if (!h) return null;
    if (h.g) { var pairs = [[h.k, h.prev]], st = this.stack; while (st.length && st[st.length - 1].g === h.g) { var x = st.pop(); pairs.push([x.k, x.prev]); }   // 여러 개 적용 = 한 번에 되돌림
      this.replaying = true; try { this.status.setPairs(pairs, 0); } finally { this.replaying = false; }
      return { k: h.k, to: h.prev, n: pairs.length }; }
    this.replaying = true; try { this.status.set(h.k, h.prev); } finally { this.replaying = false; }
    return { k: h.k, to: h.prev };
  };
  /* 화면 아래 짧은 알림 1개(연타 = 즉시 교체, 쌓이지 않음) */
  function Toast(doc) { var el = this.el = doc.createElement("div"); el.className = "rk-toast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); el.hidden = true; doc.body.appendChild(el); this.t = 0; }
  Toast.MS = 1000;
  Toast.prototype.show = function (text, ms) { var el = this.el; el.textContent = text; el.hidden = false; clearTimeout(this.t); this.t = setTimeout(function () { el.hidden = true; }, ms || Toast.MS); };
  /* 판정 대상(포커스 요소) 알아내기 · 목록 재구성 뒤 다음 대상으로 포커스 */
  function ItemCursor(deps) { this.deps = deps; }
  ItemCursor.prototype.at = function (el) { var views = this.deps.views;
    var V = views.of(el); if (!V || !el.classList) return null;
    if (el.classList.contains("lrow")) return el.classList.contains("lhead") ? null : { kind: "list", V: V, i: +el.dataset.i, k: +el.dataset.k };
    if (!el.classList.contains("wcard")) return null;
    if (el.classList.contains("rep")) return { kind: "rep", V: V, code: +el.dataset.code, node: el.dataset.node, pos: ItemCursor.reps(V).indexOf(el) };
    return { kind: "card", V: V, L: el.dataset.pane === "a" ? V.A : V.B, i: +el.dataset.idx, code: +el.dataset.code };
  };
  ItemCursor.prototype.metricOf = function (ctx) { return ctx.kind === "list" ? ctx.k : (ctx.code / NP) | 0; };
  ItemCursor.next = function (list, i, same) { if (!list.length) return -1; return Math.min(same ? i + 1 : i, list.length - 1); };   // 그 자리에 남았으면 다음, 빠졌으면 같은 자리(= 다음 항목)
  ItemCursor.prototype.advance = function (ctx) {
    if (ctx.kind === "card") { var L = ctx.L, j = ItemCursor.next(L.codes, ctx.i, L.codes[ctx.i] === ctx.code); if (j < 0) return; var el = L.scrollToIndex(j); if (el) el.focus({ preventScroll: true }); return; }
    if (ctx.kind === "list") { var LV = ctx.V.L, jj = ItemCursor.next(LV.items, ctx.i, LV.items[ctx.i] === ctx.k); if (jj >= 0) LV.go(jj, true); return; }
    ItemCursor.focusRep(ctx.V, ctx, true);                    // 대표 카드: 트리 순서(노드 위 → 아래, 가장 튀는 → 전형)의 다음 대표 카드
  };
  ItemCursor.reps = function (V) { var t = V.el("a-tree"); return t ? Array.prototype.slice.call(t.querySelectorAll(".wcard.rep")) : []; };   // 문서 순서 = 트리 표시 순서
  /* 대표 카드 포커스: next = 판정 뒤(남았으면 그 다음, 빠졌으면 같은 순번) / 아니면 같은 카드(없으면 같은 순번). 화면 밖이면 보이게 스크롤 */
  ItemCursor.focusRep = function (V, f, next) {
    var reps = ItemCursor.reps(V), i = -1;
    if (!reps.length) { var t0 = V.el("a-tree"), row = t0 && (t0.querySelector('.trow[data-path="' + cssEsc(f.node) + '"]') || t0.querySelector('.trow[tabindex="0"]') || t0.querySelector(".trow")); if (row) row.focus({ preventScroll: true }); return !!row; }   // 대표 카드가 없어짐(노드 ITEM 전부 PASS) → 그 노드 행(없으면 트리 첫 행)
    for (var j = 0; j < reps.length; j++) if (+reps[j].dataset.code === f.code && reps[j].dataset.node === f.node) { i = j; break; }
    var t = i >= 0 ? (next ? i + 1 : i) : f.pos; t = Math.max(0, Math.min(t, reps.length - 1));
    var el = reps[t]; el.focus({ preventScroll: true }); el.scrollIntoView({ block: "nearest" }); return true;
  };
  ItemCursor.prototype.focusMetric = function (V, k) {        // 되돌리기 후: 보이는 A(리스트 또는 카드)에서 metric k 로
    if (V.L && !V.L.el.hidden) { var i = Array.prototype.indexOf.call(V.L.items, k); if (i >= 0) V.L.go(i, true); return; }
    for (var j = 0, c = V.A.codes; j < c.length; j++) if (((c[j] / NP) | 0) === k) { var el = V.A.scrollToIndex(j); if (el) el.focus({ preventScroll: true }); return; }
  };
  /* 뷰 재구성 전후 포커스 대상 유지(요소는 버려지므로 내용 키로 기억: 카드 = 창 · 코드 · 순번 / 리스트 행 = k · 순번 / 대표 카드 = 코드 · 노드 · 순번).
     복원은 포커스가 사라졌을 때만(그 사이 다른 곳으로 옮겨졌으면 그대로) */
  function FocusKeeper() {}
  FocusKeeper.prototype.capture = function (V) { var a = document.activeElement, root = V.el("dash-root");
    if (!a || !a.classList || !root || !root.contains(a)) return null;
    if (a.classList.contains("rep")) return { kind: "rep", code: +a.dataset.code, node: a.dataset.node, pos: ItemCursor.reps(V).indexOf(a) };
    if (a.classList.contains("wcard")) return { kind: "card", pane: a.dataset.pane, code: +a.dataset.code, i: +a.dataset.idx };
    if (a.classList.contains("lrow") && !a.classList.contains("lhead")) return { kind: "list", k: +a.dataset.k, i: +a.dataset.i };
    return null;
  };
  FocusKeeper.prototype.restore = function (V, f) { var a = document.activeElement;
    if (a && a !== document.body && a.isConnected) return;
    if (f.kind === "rep") { ItemCursor.focusRep(V, f, false); return; }
    if (f.kind === "list") { var L = V.L; if (!L || L.el.hidden) return; var i = Array.prototype.indexOf.call(L.items, f.k); if (i < 0) i = Math.min(f.i, L.items.length - 1); if (i >= 0) L.go(i, true); return; }
    (f.pane === "a" ? V.A : V.B).focusCode(f.code, f.i);
  };
  /* 키 판정 연속 작업 중(마지막 키 판정 후 HOLD) 판단 · 그동안 순위 재정렬 미루기(미룬 작업은 최신 1개만) */
  function JudgePace() { this.last = -Infinity; this.fn = null; this.t = 0; }
  JudgePace.HOLD = 2000;
  JudgePace.prototype.mark = function () { this.last = performance.now(); };
  JudgePace.prototype.busy = function () { return performance.now() - this.last < JudgePace.HOLD; };
  JudgePace.prototype.defer = function (fn) { var self = this; this.fn = fn; clearTimeout(this.t);
    (function wait() { var left = self.last + JudgePace.HOLD - performance.now(); if (left > 0) { self.t = setTimeout(wait, left + 20); return; } var f = self.fn; self.fn = null; if (f) f(); })();
  };
  /* 판정 · 되돌리기 키(e.code 기준 — 한/영 무관). 분배는 KeyRouter, 기록은 StatusHistory, 포커스는 ItemCursor, 알림은 Toast */
  function JudgeShortcut(deps) { this.deps = deps; }
  JudgeShortcut.KEYS = { Digit1: "pending", Numpad1: "pending", Digit2: "check", Numpad2: "check", KeyC: "check", Digit3: "pass", Numpad3: "pass", KeyP: "pass" };
  JudgeShortcut.isUndo = function (e) { return e.code === "KeyZ" && !e.shiftKey && !e.altKey; };   // Z · Ctrl+Z · Cmd+Z
  JudgeShortcut.MSG = {
    stay: function (name, s) { return name + ": " + StatusStore.LABEL[s] + " · Z 되돌리기"; },
    move: function (name, s, k) { var inSig = s === "pending" && k != null && RK.sig && RK.sig.rec && RK.sig.rec(k);   // 제안 ITEM 의 PENDING = 분석 시트 아님(SenPIA 제안 목록에 남음, 2026-12-10)
      return name + ": " + StatusStore.LABEL[s] + (s === "pass" ? " → Pass + 로 이동" : s === "check" ? " → Check + 로 이동" : inSig ? " → SenPIA 제안 목록에 남음" : " → " + (($("#sec-analysis") || {}).dataset || {}).title + "으로 이동") + " · Z 되돌리기"; },
    undo: function (name, s, n) { return n > 1 ? "되돌림: " + n.toLocaleString() + "개" : "되돌림: " + name + " → " + StatusStore.LABEL[s]; },
    many: function (n, ch, s) { return !ch ? "이미 모두 " + StatusStore.LABEL[s] : n.toLocaleString() + "개 → " + StatusStore.LABEL[s] + (ch < n ? " (바뀐 것 " + ch.toLocaleString() + "개)" : "") + " · Z 되돌리기"; }
  };
  JudgeShortcut.prototype.handle = function (e, el) { var status = this.deps.status, history = this.deps.history, cursor = this.deps.cursor, toast = this.deps.toast, views = this.deps.views;
    var act = JudgeShortcut.KEYS[e.code]; if (!act || e.shiftKey) return false;
    var Lm = ListView.MULTI && el.classList.contains("lrow") ? (views.of(el) || {}).L : null;
    if (Lm && Lm.sel.size) { e.preventDefault(); this.deps.pace.mark(); Lm.apply(act); return true; }   // 목록에서 여러 개 고름 = 고른 것 전부(2026-12-19)
    var ctx = cursor.at(el); if (!ctx) return false;
    this.deps.pace.mark();                                     // 연속 키 판정 중 = 묶음 도착에 따른 재정렬 미룸
    e.preventDefault(); var k = cursor.metricOf(ctx), changed = status.set(k, act);   // 동기: 이 안에서 Refresher 가 목록 재구성까지 끝냄
    cursor.advance(ctx);
    if (changed) toast.show((!ctx.V.filter || ctx.V.filter(k) ? JudgeShortcut.MSG.stay : JudgeShortcut.MSG.move)(M.metrics[k].key, act, k));
    return true;
  };
  JudgeShortcut.prototype.undo = function (V) { var history = this.deps.history, toast = this.deps.toast, cursor = this.deps.cursor;   // V = 포커스를 옮길 뷰
    this.deps.pace.mark(); var r = history.undo(); if (!r) return;
    toast.show(JudgeShortcut.MSG.undo(M.metrics[r.k].key, r.to, r.n), r.n > 1 ? 2200 : 0); if (!(r.n > 1)) cursor.focusMetric(V, r.k);
  };
  /* 단축키 도움말 창(바깥 클릭 · × · Esc = 닫기, 닫으면 열기 전 포커스로) */
  function ShortcutHelp(doc) { var self = this; this.prev = null;
    var el = this.el = doc.createElement("div"); el.className = "rk-keyhelp"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "단축키"); el.hidden = true;
    el.innerHTML = '<div class="kh"><button type="button" class="x" data-close aria-label="닫기">×</button><h3>단축키</h3>' + ShortcutHelp.ROWS.map(function (g) {
      return "<h4>" + g[0] + "</h4><table>" + g[1].map(function (r) { return "<tr><td>" + r[0].map(function (k) { return "<kbd>" + esc(k) + "</kbd>"; }).join(" ") + "</td><td>" + esc(r[1]) + "</td></tr>"; }).join("") + "</table>";
    }).join("") + "</div>";
    doc.body.appendChild(el);
    el.addEventListener("click", function (e) { if (e.target === el || e.target.closest("[data-close]")) self.close(); });
  }
  ShortcutHelp.ROWS = [
    ["카드 · 리스트 이동", [[["←", "→", "↑", "↓"], "이동"], [["Home", "End"], "처음 · 끝"], [["PageUp", "PageDown"], "여러 줄 이동"], [["Enter"], "B 짝 카드로"], [["Space"], "검토 선택기"]]],
    ["검토 (검토 후 자동으로 다음 카드)", [[["1"], "PENDING"], [["2", "C"], "CHECK"], [["3", "P"], "PASS"], [["Z", "Ctrl+Z"], "되돌리기"]]],
    ["목록에서 여러 개 고르기", [[["누른 채 훑기"], "지나간 줄 고르기"], [["Shift", "클릭"], "범위"], [["Ctrl", "클릭"], "하나씩 더하기 · 빼기"], [["Shift", "↑", "↓"], "범위 넓히기"], [["Ctrl", "A"], "지금 목록 전부"], [["1", "2", "3"], "고른 것 전부 검토"], [["Esc"], "선택 해제"]]],
    ["기타", [[["D"], "그림 복사(클립보드)"], [["Esc"], "단계 해제"], [["["], "사이드바 접기"], [["?"], "이 도움말"]]]
  ];
  ShortcutHelp.prototype.isOpen = function () { return !this.el.hidden; };
  ShortcutHelp.prototype.open = function () { if (this.isOpen()) return; this.prev = document.activeElement; this.el.hidden = false; this.el.querySelector("[data-close]").focus(); };
  ShortcutHelp.prototype.close = function () { if (!this.isOpen()) return; this.el.hidden = true; var p = this.prev; this.prev = null; if (p && p.isConnected && p.focus) p.focus({ preventScroll: true }); };

  function KeyRouter(deps) { this.deps = deps; this.picker = deps.picker; this.tb = deps.toolbar; this.brush = deps.brush; this.nav = deps.nav; this.dl = deps.downloader; this.esc = deps.esc; document.addEventListener("keydown", this.onKey.bind(this)); }
  KeyRouter.IGNORE_TAGS = { INPUT: 1, SELECT: 1, TEXTAREA: 1 };
  KeyRouter.prototype.onKey = function (e) { var views = this.deps.views, help = this.deps.help, judge = this.deps.judge;
    // Esc = EscapeChain(구성 루트의 단계 목록) — 도움말 → 선택기 → 하위 묶음 → 그리는 박스 → 강조 선택(강조 모드) → 선택 해제 + 기본 커서. 제외는 유지
    if (e.key === "Escape") { this.esc.handle(); return; }
    if (help.isOpen()) return;                                 // 도움말이 열려 있으면 다른 키 무시
    var t = e.target, quiet = e.ctrlKey || e.altKey || e.metaKey || e.repeat || (t && KeyRouter.IGNORE_TAGS[t.tagName]);   // 도움말 · 판정 키만 적용(기존 이동 키는 누르고 있기 그대로)
    if (!quiet && (e.key === "?" || (e.shiftKey && e.code === "Slash"))) { e.preventDefault(); help.open(); return; }
    var uV = JudgeShortcut.isUndo(e) && !e.repeat && !(t && KeyRouter.IGNORE_TAGS[t.tagName]) && !this.picker.isOpen() ? views.of(t) || views.shown() : null;   // 되돌리기: 카드 밖(마우스 판정 뒤 body)에서도 · Ctrl 허용
    if (uV) { e.preventDefault(); judge.undo(uV); return; }
    var tgt = t && t.classList && (t.classList.contains("wcard") || (t.classList.contains("lrow") && !t.classList.contains("lhead"))) ? t : null;
    if (tgt && !quiet && !this.picker.isOpen() && judge.handle(e, tgt)) return;
    var card = e.target.closest && e.target.closest(".wcard"); if (!card || e.target !== card) return;
    if (card.classList.contains("rep")) { if (e.key === "Enter") { e.preventDefault(); card.click(); } else if (e.code === "KeyD") { e.preventDefault(); this.dl.save(card); } return; }   // 간략 보기 대표 카드: 목록 이동 없음
    var V = views.of(card), L = card.dataset.pane === "a" ? V.A : V.B, i = +card.dataset.idx, d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: L.cols, ArrowUp: -L.cols, PageDown: L.cols * 3, PageUp: -L.cols * 3 }[e.key];
    if (e.key === "Home") d = -i; else if (e.key === "End") d = L.codes.length - 1 - i;
    if (d !== undefined) { e.preventDefault(); var j = Math.max(0, Math.min(L.codes.length - 1, i + d)), el = L.scrollToIndex(j); if (el) el.focus({ preventScroll: true }); return; }   // 인덱스 기준 이동(가상 스크롤)
    if (e.key === "Enter") { e.preventDefault(); this.nav.jump(V, card.dataset.pane === "a", i); return; }
    if (e.key === " ") { e.preventDefault(); var b = card.querySelector(".badge[data-st]"); if (b) this.picker.open(b, +b.dataset.st); return; }
    if (e.code === "KeyD") { e.preventDefault(); this.dl.save(card); }
  };

  /* ================= 사이드바 옵션(두 시트 공유) — 검색 · 정렬 · partition · 구분인자 · 색 스케일 · 모드 · diff ================= */
  function SidebarOptions(deps) { this.deps = deps; var dstate = deps.store.data, frameIndex = deps.frameIndex, store = deps.store, views = deps.views;
    if (ONEP) {                                               // ITEM 모드: partition 필터 숨김, 정렬 "partition → metric / metric → partition" → "ITEM 이름순" 하나로
      $("#dpart").closest("label").hidden = true;
      var o1 = $('#dsort option[value="pm"]'), o2 = $('#dsort option[value="mp"]'); if (o1) o1.textContent = "ITEM 이름순"; if (o2) o2.remove();
    }
    $("#dq").value = dstate.q; $("#dsort").value = dstate.sort;
    this.syncSortUI();
    $("#dpart").innerHTML = '<option value="">전체 partition</option>' + M.partitions.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.id) + "</option>"; }).join(""); $("#dpart").value = dstate.part;
    $("#dq").placeholder = "ITEM 검색"; $("#dq").title = "AND = \",\" 또는 \"&\", OR = \"@\" 또는 \"|\" (AND 가 먼저 묶임) · 예: temp10,DC10|YIELD = (temp10 그리고 DC10) 또는 YIELD";
    var self = this, qT; $("#dq").addEventListener("input", function () { var v = this.value; clearTimeout(qT); qT = setTimeout(function () { self.setQuery(v); }, 200); });
    $("#dsort").addEventListener("change", function () { store.pickSort(this.value); });
    $("#dfac").innerHTML = FAC.map(function (f) { return '<option value="' + esc(f.name) + '">' + esc(f.name) + "</option>"; }).join(""); $("#dfac").value = FAC[frameIndex.facIdx()].name;
    $("#dscale").value = dstate.scale; $("#dmode").value = dstate.mode; $("#ddmap").checked = dstate.dmap; $("#ddplot").checked = dstate.dplot;
    if (!HAS_T) { $("#dmode").value = "raw"; $("#dmode").disabled = true; $("#dmode").title = "tile 열이 없는 데이터"; }
    $("#dscale").addEventListener("change", function () { store.set({ scale: this.value }); });
    $("#dmode").addEventListener("change", function () { store.set({ mode: this.value }); });
    $("#ddmap").addEventListener("change", function () { store.set({ dmap: this.checked }); });
    $("#ddplot").addEventListener("change", function () { store.set({ dplot: this.checked }); });
    $("#dfac").addEventListener("change", function () { store.set({ fac: this.value }); });   // S02 만 바뀜 — A 카드의 S02 미니는 항상 보이므로 탭과 무관하게 갱신
    $("#dpart").addEventListener("change", function () { store.set({ part: this.value }); });
    // B 패널 N×M: 셸의 .gridsel 이 값을 저장(state.grid) → 셸 핸들러 다음에 실행되는 이 핸들러가 가상 리스트를 다시 배치
    $$('.gridsel[data-grid="b"] select').forEach(function (s) { s.addEventListener("change", function () { views.each(function (W) { W.B.clear(); W.B.layout(); }); }); });
    if (SIG) {                                                // 선별 결과: diff rank 자리 = 유의차 큰 순(값 drank 그대로)
      var od = $('#dsort option[value="drank"]'); if (od) od.textContent = "유의차 큰 순";
      $("#dsort-auto").textContent = "간략: 유의차 큰 순 자동";
    }
    this.simplify();
  }
  /* 2026-12-09 보기 옵션 정리: 사이드바 패널을 숨기고(칸 #d* 는 그대로 — 배선 · 값 동기용) 패널 머리 OptsDock 으로.
     색 스케일 = 고정 p1–p99, diff map · diff plot = 늘 켬, 정렬 = 이름순 · 차이 큰 순(partition 여러 개면 partition 순서 둘 + 차이 큰 순) */
  SidebarOptions.prototype.simplify = function () { var dstate = this.deps.store.data, store = this.deps.store;
    document.documentElement.classList.add("rk-optsdock");
    var fix = { scale: "clamp", dmap: true, dplot: true };
    if (dstate.sort === "status" || (ONEP && dstate.sort === "mp")) fix.sort = "pm";
    Object.keys(fix).forEach(function (k) { if (dstate[k] !== fix[k]) store.quiet(k, fix[k]); });
    $("#dscale").value = "clamp"; $("#ddmap").checked = true; $("#ddplot").checked = true; $("#dsort").value = dstate.sort;
    var ot = $('#dmode option[value="tile"]'); if (ot) ot.textContent = "타일 중앙값";
  };
  function OptsDock(V, deps) { this.V = V; this.deps = deps; var store = deps.store, self = this;
    var a = this.a = document.createElement("span"); a.className = "odock odock-a";
    a.innerHTML = '<label class="oq" title="' + esc("ITEM 검색 — AND = \",\" 또는 \"&\", OR = \"@\" 또는 \"|\" (AND 가 먼저 묶임) · B 패널에도 적용") + '">' +
      '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg><input type="search" placeholder="ITEM 검색" aria-label="ITEM 검색"></label>' +
      (ONEP ? "" : '<select class="opart" aria-label="partition"><option value="">전체 partition</option>' + M.partitions.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.id) + "</option>"; }).join("") + "</select>") +
      '<select class="osort" aria-label="정렬">' + OptsDock.SORTS().map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + "</option>"; }).join("") + "</select>";
    var head = V.el("a-count").parentNode; head.insertBefore(a, head.querySelector(".aview") || head.querySelector(".vstat"));
    this.q = a.querySelector("input"); this.sort = a.querySelector(".osort"); this.part = a.querySelector(".opart");
    var qT; this.q.addEventListener("input", function () { var v = this.value; clearTimeout(qT); qT = setTimeout(function () { OptsDock.setQuery(v, store); }, 200); });
    this.sort.addEventListener("change", function () { $("#dsort").value = this.value; store.pickSort(this.value); });
    if (this.part) this.part.addEventListener("change", function () { $("#dpart").value = this.value; store.set({ part: this.value }); });
    var b = this.b = document.createElement("span"); b.className = "odock odock-b";
    b.innerHTML = (FAC.length > 1 ? '<label class="oseg ofac" data-tab="sc2" title="M - Item 의 x축 (A 카드 M - Item 미니도 같음)">구분인자<select aria-label="구분인자 (S02 x축)">' +
        FAC.map(function (f) { return '<option value="' + esc(f.name) + '">' + esc(f.name) + "</option>"; }).join("") + "</select></label>" : "") +
      (HAS_T ? '<span class="oseg" data-tab="grids" role="group" aria-label="Map 표시"><button type="button" data-mode="raw" title="슬롯 값 그대로">원값</button><button type="button" data-mode="tile" title="같은 타일 슬롯들의 중앙값">타일 중앙값</button></span>' : "");
    var L = V.el("d-legend"), bh = L.parentNode; bh.insertBefore(b, L.nextSibling);
    var fs = b.querySelector(".ofac select"); if (fs) fs.addEventListener("change", function () { $("#dfac").value = this.value; store.set({ fac: this.value }); });
    // B 머리 두 줄(늘 같은 자리): 1줄 = 탭 · [⊞ 그리드 크기], 2줄 = 보기 칸(탭 전용) · 도구 줄
    bh.classList.add("bh2"); var br = document.createElement("span"); br.className = "bh-break"; br.setAttribute("aria-hidden", "true"); bh.appendChild(br);
    var gs = bh.querySelector('.gridsel[data-grid="b"]');
    if (gs) {
      var gw = this.g = document.createElement("span"); gw.className = "bgrid";
      gw.innerHTML = '<button type="button" class="bgbtn" aria-haspopup="true" aria-expanded="false" title="카드 그리드 크기 (열 × 행)"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/></svg><span class="bgv"></span></button><span class="bgpop" hidden></span>';
      bh.insertBefore(gw, br); gw.querySelector(".bgpop").appendChild(gs);
      var gb = gw.querySelector(".bgbtn"), gp = gw.querySelector(".bgpop");
      gb.addEventListener("click", function (e) { e.stopPropagation(); var o = gp.hidden; gp.hidden = !o; gb.setAttribute("aria-expanded", String(o)); });
      document.addEventListener("click", function (e) { if (!gp.hidden && !gw.contains(e.target)) { gp.hidden = true; gb.setAttribute("aria-expanded", "false"); } });
      $$("select", gs).forEach(function (sel) { sel.addEventListener("change", function () { self.sync(); }); });
    }
    b.addEventListener("click", function (e) { var x = e.target.closest("button"); if (!x) return;
      if (x.dataset.fac) { $("#dfac").value = x.dataset.fac; store.set({ fac: x.dataset.fac }); } else if (x.dataset.mode) { $("#dmode").value = x.dataset.mode; store.set({ mode: x.dataset.mode }); }
      self.sync(); });
    this.sync();
  }
  OptsDock.SORTS = function () { return (ONEP ? [["pm", "이름순"]] : [["pm", "partition → metric"], ["mp", "metric → partition"]]).concat([["drank", SIG ? "유의차 큰 순" : "차이 큰 순"]]); };
  OptsDock.setQuery = function (v, store) { if (store.data.q === v) return; var dq = $("#dq"); if (dq && dq.value !== v) dq.value = v; store.set({ q: v }); };
  OptsDock.prototype.sync = function () { var d = this.deps.store.data, br = d.amode === "brief", fac = FAC.length ? FAC[0].name : "";
    for (var i = 0; i < FAC.length; i++) if (FAC[i].name === d.fac) fac = d.fac;
    if (this.q !== document.activeElement && this.q.value !== (d.q || "")) this.q.value = d.q || "";
    this.sort.value = d.sort; this.sort.disabled = br; this.sort.title = br ? "묶음 보기: " + (SIG ? "유의차" : "차이") + " 큰 순 자동" : "카드 정렬";
    if (this.part) this.part.value = d.part;
    $$(".oseg", this.b).forEach(function (s) { s.hidden = s.dataset.tab !== d.tab; });
    var fs = this.b.querySelector(".ofac select"); if (fs) fs.value = fac;
    if (this.g) { var sl = $$("select", this.g), n = sl[0] && sl[0].value, m = sl[1] && sl[1].value; $(".bgv", this.g).textContent = n || m ? (n || "자동") + " × " + (m || "자동") : "자동"; }
    $$("button[data-mode]", this.b).forEach(function (x) { x.setAttribute("aria-pressed", String(x.dataset.mode === d.mode)); });
    this.b.hidden = false;                                     // 빈칸이어도 자리는 남김(도구 줄이 움직이지 않게)
  };
  SidebarOptions.prototype.syncSortUI = function () { var dstate = this.deps.store.data; var b = dstate.amode === "brief"; $("#dsort").disabled = b; $("#dsort-auto").hidden = !b; };   // 간략 모드: 사이드바 정렬 잠금 + 자동 정렬 안내
  SidebarOptions.prototype.setQuery = function (v) { var dstate = this.deps.store.data, store = this.deps.store;          // 검색어 한 곳(dstate.q) — 사이드바 · 리스트 상단 박스 양방향 연동(입력 중인 상자는 건드리지 않음)
    if (dstate.q === v) return;
    var dq = $("#dq"); if (dq !== document.activeElement && dq.value !== v) dq.value = v;
    store.set({ q: v });
  };

  /* ================= A/B 너비(공유) — 구분선 드래그. 드래그 중엔 저장 없이 바꾸고 놓을 때 저장 ================= */
  function SplitResizer(V, deps) { this.deps = deps; var store = deps.store;
    var self = this, g = V.el("gutter"), split = V.el("split"), drag = false; if (!g) return;
    g.addEventListener("mousedown", function (e) { drag = true; e.preventDefault(); });
    window.addEventListener("mousemove", function (e) { if (drag) { var r = split.getBoundingClientRect(); self.set((e.clientX - r.left) / r.width * 100); } });
    window.addEventListener("mouseup", function () { if (drag) { drag = false; store.save(); } });
  }
  SplitResizer.prototype.set = function (p) { var dstate = this.deps.store.data, store = this.deps.store, views = this.deps.views; store.quiet("aWidth", Math.min(70, Math.max(20, p)).toFixed(1) + "%"); views.all().forEach(function (W) { W.el("split").style.setProperty("--a-width", dstate.aWidth); }); };

  /* ================= 간략 분석(트리 요약) =================
     ITEM(metric) 이름 = 평가 + "_" + 서픽스 1~5단 → 이름 트리. A 패널 보기 전환 "전수 | 간략"(뷰마다, 상태는 공유).
     · ItemTree   : 이름 → 노드(경로 · 자식 · 소속 metric). 이름만 씀
     · CardScore  : 카드(ITEM × partition) 점수 — 빌드 값 metrics[k].ps[p] 우선 / 없으면 데이터로 계산(빌드 패턴차와 같은 식) / 데이터 전이면 metric 점수(임시)
     · NodeStats  : 노드 요약 — 점수 = 카드 점수 상위 10% 평균, partition 별 최고, CHECK 수, 최악·전형 카드, 정상 기준(p90)
     · PatternMap : ITEM 별 표준화 diff 맵(gA − gB, ÷σ, partition 합침) → 노드 평균 맵(썸네일) · 형제 노드 패턴 유사도(묶기)
     · TreeView   : 뷰마다 하나. 트리 · 펼침 · 대표 카드 · 노드 선택(B 필터) · B 경로 표시
     노드 선택(dstate.node)은 전수 모드에서도 A·B 카드 목록 필터로 동작 */

  /* 이름 → 단(segment) 나누기. 1단 = 앞 토큰 min(head, 토큰 수 − 1)개 묶음(suffix 있는 ITEM 은 항상 그룹 아래), 나머지 = 1토큰 1단.
     "_" 없는 이름 = null(단독 ITEM). head 는 빌드 설정 M.treeHead(없으면 3) */
  function NameSegmenter(sep, head) { this.sep = sep; this.head = Math.max(1, head | 0); }
  NameSegmenter.prototype.segments = function (key) {
    var t = key.split(this.sep); if (t.length < 2) return null;
    var h = Math.min(this.head, t.length - 1);
    return [t.slice(0, h).join(this.sep)].concat(t.slice(h));
  };
  NameSegmenter.HEAD = M.treeHead || 3;                       // 1단 = 앞 토큰 3개 묶음(빌드 설정으로 바꿀 수 있음)
  /* ITEM 이름 트리. 만드는 순서: (1) 단 나누기로 원 트리 (2) 단독 ITEM → "단독 ITEM" 노드(같은 이름의 그룹이 있으면 그 그룹의 자신 ITEM)
     (3) 자식 1개 · 자기 ITEM 없는 사슬 압축(한 행으로 이어 붙임 — 실제로 갈라지는 곳에서만 단) (4) 자기 ITEM 과 자식이 함께 있는 노드 → "(자신)" 잎 행
     노드: id · path(고유, B 필터·펼침 저장 키) · name(행 표시) · key(잎 ITEM 이름) · solo(단독 묶음) · self((자신) 행) · own · items(하위 전체) */
  function ItemTree(keys, seg) {
    this.sep = seg.sep; this.nodes = []; this.byPath = new Map();
    var sep = seg.sep, raw = this.rawNode("", ""), rawBy = new Map([["", raw]]), solo = [];
    function child(parent, path, name) { var n = rawBy.get(path); if (!n) { n = ItemTree.prototype.rawNode(path, name); rawBy.set(path, n); parent.kids.push(n); } return n; }
    // 긴 이름 먼저(그룹 머리 = 앞 3토큰이 먼저 생김) → 짧은 이름이 기존 노드 경로와 같으면 그 노드의 자신 ITEM. 순서와 무관하게 같은 모양
    var ord = keys.map(function (key, k) { return k; }).sort(function (x, y) { return keys[y].split(sep).length - keys[x].split(sep).length || x - y; });
    ord.forEach(function (k) {
      var key = keys[k], s = seg.segments(key); if (!s) { solo.push(k); return; }
      var hit = rawBy.get(key); if (hit) { hit.own.push(k); return; }
      var n = raw, path = ""; s.forEach(function (t, i) { path = i ? path + sep + t : t; n = child(n, path, t); }); n.own.push(k);
    });
    solo.forEach(function (k) {                                // 단독 ITEM: 같은 이름의 그룹(예: evalA 와 evalA_x)이 있으면 그 그룹의 자신 ITEM
      var hit = rawBy.get(keys[k]); if (hit && hit !== raw) { hit.own.push(k); return; }
      var g = child(raw, ItemTree.SOLO_PATH, "단독 ITEM"); g.solo = true; child(g, ItemTree.SOLO_PATH + sep + keys[k], keys[k]).own.push(k);
    });
    raw.kids.forEach(function (c) { this.compress(c); }, this);
    this.root = this.finish(raw, null, keys);
    for (var j = this.nodes.length - 1; j >= 0; j--) {        // 자식은 부모보다 뒤에 만들어짐 → 뒤에서부터 모으면 하위 전체
      var n = this.nodes[j], a = n.own.slice(); n.children.forEach(function (c) { for (var q = 0; q < c.items.length; q++) a.push(c.items[q]); });
      n.items = a.sort(function (x, y) { return x - y; });
    }
  }
  ItemTree.SOLO_PATH = "(단독 ITEM)"; ItemTree.SELF_SUF = " (자신)";
  ItemTree.prototype.rawNode = function (path, name) { return { path: path, name: name, kids: [], own: [], solo: false }; };
  ItemTree.prototype.compress = function (r) {                // 자식 1개 · 자기 ITEM 없음 → 자식을 끌어올려 이름 이어 붙임(단독 묶음은 그대로)
    while (!r.solo && r.kids.length === 1 && !r.own.length) { var c = r.kids[0]; r.name += this.sep + c.name; r.path = c.path; r.kids = c.kids; r.own = c.own; }
    r.kids.forEach(function (c) { this.compress(c); }, this);
  };
  ItemTree.prototype.finish = function (r, parent, keys) {    // 원 트리 → 최종 노드(id · depth · parent). 자기 ITEM + 자식 → "(자신)" 잎을 첫 자식으로
    var n = this.add(parent, r.path, r.name); n.solo = r.solo;
    if (r.own.length && r.kids.length) { var s = this.add(n, r.path + ItemTree.SELF_SUF, "(자신)"); s.self = true; s.own = r.own; s.key = keys[r.own[0]]; }
    else { n.own = r.own; if (!r.kids.length && r.own.length) n.key = keys[r.own[0]]; }
    r.kids.forEach(function (c) { this.finish(c, n, keys); }, this);
    return n;
  };
  ItemTree.prototype.add = function (parent, path, name) {
    var n = { id: this.nodes.length, path: path, name: name, key: null, solo: false, self: false, depth: parent ? parent.depth + 1 : 0, parent: parent, children: [], own: [], items: null };
    this.nodes.push(n); this.byPath.set(path, n); if (parent) parent.children.push(n); return n;
  };
  ItemTree.prototype.get = function (path) { return this.byPath.get(path) || null; };
  ItemTree.prototype.chain = function (node) { var a = []; for (var n = node; n && n.parent; n = n.parent) a.unshift(n); return a; };   // 루트 제외 조상 → 자신

  function CardScore(deps) { this.deps = deps;
    this.hasPs = M.metrics.every(function (m) { return Array.isArray(m.ps) && m.ps.length === NP; });
    this.calc = this.hasPs ? null : new Float32Array(NM * NP).fill(NaN); this.ver = 0;
  }
  CardScore.prototype.get = function (k, p) { var data = this.deps.data; var F = data.F;                // 점수 없음(그룹 점 없음) = −1
    if (this.hasPs) { var s = M.metrics[k].ps[p]; return s === null || s === undefined ? -1 : s; }
    var c = this.calc[k * NP + p]; if (c === c) return c;
    var v = F && data.bun[bundleOf(k)] ? data.metric(k) : null;
    if (!v) { if (F && data.ALL) data.metric(k); var ms = M.metrics[k].score; return ms === null ? -1 : ms; }   // 데이터 전: metric 점수(임시) — 묶음이 오면 다시 계산
    this.computeMetric(k, v); return this.calc[k * NP + p];
  };
  CardScore.prototype.exact = function (k) { return this.hasPs || this.calc[k * NP] === this.calc[k * NP]; };
  CardScore.prototype.computeMetric = function (k, v) { var data = this.deps.data; var F = data.F;     // 빌드(MetricStats)와 같은 식: max(S01 기울기 차, S02(구분인자 1번) 기울기 차, 중앙값 차) / metric σ
    var m = M.metrics[k], sd = m.std || 1, f0 = F.f0, f = FAC[0], x2span = (f.hi - f.lo) || 1, sxspan = (M.frame.sxhi - M.frame.sxlo) || 1;
    function slope(S) { var n = S[0], d = n * S[3] - S[1] * S[1]; return n < 3 || !d ? 0 : (n * S[4] - S[1] * S[2]) / d; }
    function add(S, x, y) { S[0]++; S[1] += x; S[2] += y; S[3] += x * x; S[4] += x * y; }
    for (var p = 0; p < NP; p++) {
      var G = [0, 1].map(function (g) {
        var R = prow(p, g), ys = [], A = [0, 0, 0, 0, 0], B = [0, 0, 0, 0, 0];
        for (var r = R[0]; r < R[1]; r++) { if (v[r] === NULL16) continue; var y = deq(v[r], k); ys.push(y); add(A, F.sx[r], y); if (f0[r] !== NULL16) add(B, f.lo + f0[r] / (NULL16 - 1) * (f.hi - f.lo), y); }
        return { med: ys.length ? med(ys) : NaN, s1: slope(A), s2: slope(B) };
      });
      var s = isNaN(G[0].med) || isNaN(G[1].med) ? -1 : Math.max(Math.abs(G[1].med - G[0].med) / sd, Math.abs(G[1].s1 - G[0].s1) * sxspan / sd, Math.abs(G[1].s2 - G[0].s2) * x2span / sd);
      this.calc[k * NP + p] = s;
    }
    this.ver++;
  };

  /* 판정 변경 → 영향 범위 버전(간략 집계 캐시 키). node = 판정한 ITEM 이 속한 잎 노드부터 뿌리까지만 +1(그 경로만 다시 집계).
     member = 판정 값별 변경 수 — 뷰 소속 규칙(only · hides)의 값이 바뀐 앞뒤에 있으면 그 뷰의 카드 집합이 바뀜. 각 ITEM 은 정확히 한 노드의 own 에만 있음(ItemTree.finish) */
  function StatusVersions(tree, bus) { var self = this; this.tree = tree; this.nv = new Uint32Array(tree.nodes.length); this.tv = { pending: 0, check: 0, pass: 0 };
    this.leaf = new Int32Array(NM).fill(-1); tree.nodes.forEach(function (n) { n.own.forEach(function (k) { self.leaf[k] = n.id; }); });
    bus.on("status", this.bump.bind(this), "StatusVersions");
  }
  StatusVersions.prototype.bump = function (e) { var id = this.leaf[e.k];
    if (id < 0) { for (var i = 0; i < this.nv.length; i++) this.nv[i]++; }   // 트리 밖 ITEM(없어야 함) = 전부 다시
    else for (var n = this.tree.nodes[id]; n; n = n.parent) this.nv[n.id]++;
    this.tv[e.prev]++; this.tv[e.next]++;
  };
  StatusVersions.prototype.node = function (n) { return this.nv[n.id]; };
  StatusVersions.prototype.member = function (spec) { var s = spec && (spec.only || spec.hides); return s ? s + this.tv[s] : "-"; };

  function NodeStats(score, sv, deps) { this.deps = deps; this.S = score; this.sv = sv; this.cache = new Map(); this.thr = new Map(); }
  NodeStats.TOP_SHARE = 0.1; NodeStats.MAP_ITEMS = 64;          // 점수 = 상위 10% 평균 · 노드 맵·diff = 점수 상위 10% ITEM(최대 64) 평균
  NodeStats.prototype.key = function (node, cx) { return node.id + "|" + cx.id + "|" + this.S.ver + "|" + this.sv.node(node); };
  NodeStats.prototype.of = function (node, cx) {
    var key = this.key(node, cx), h = this.cache.get(key); if (h) return h;
    var o = this.compute(node, cx);
    if (this.cache.size > 4000) this.cache.clear();
    this.cache.set(key, o); return o;
  };
  NodeStats.prototype.compute = function (node, cx) { var status = this.deps.status;   // 캐시 없는 순수 집계(of · audit 공용)
    if (SIG) return this.computeSig(node, cx);
    var S = this.S, sc = [], codes = [], pmax = new Float32Array(NP).fill(-1), chk = 0, items = 0, ibest = [], exact = true;
    for (var i = 0; i < node.items.length; i++) {
      var k = node.items[i]; if (!cx.m(k)) continue;
      var any = false, kb = -1;
      for (var p = 0; p < NP; p++) { if (!cx.p(k, p)) continue; var s = S.get(k, p); sc.push(s); codes.push(k * NP + p); any = true; if (s > pmax[p]) pmax[p] = s; if (s > kb) kb = s; }
      if (!any) continue; items++; ibest.push([kb, k]); if (status.of(k) === "check") chk++; if (!S.exact(k)) exact = false;
    }
    var o = { items: items, cards: sc.length, score: -1, pmax: pmax, chk: chk, worst: -1, typical: -1, top: [], exact: exact };
    if (sc.length) {
      var ord = sc.map(function (s, j) { return j; }).sort(function (a, b) { return sc[b] - sc[a] || codes[a] - codes[b]; });
      var n10 = Math.max(1, Math.ceil(sc.length * NodeStats.TOP_SHARE)), t = 0; for (var j = 0; j < n10; j++) t += Math.max(0, sc[ord[j]]); o.score = t / n10;
      o.worst = codes[ord[0]];
      var md = sc[ord[ord.length >> 1]], bj = ord[0], bd = Infinity;   // 전형 = 카드 점수 중앙값에 가장 가까운 카드
      for (j = 0; j < ord.length; j++) { var d = Math.abs(sc[ord[j]] - md); if (d < bd) { bd = d; bj = ord[j]; } }
      o.typical = codes[bj];
      var nTop = Math.min(NodeStats.MAP_ITEMS, Math.max(1, Math.ceil(ibest.length * NodeStats.TOP_SHARE)));   // 노드 맵 = 점수 상위 10% ITEM(최소 1, 최대 64)
      o.top = ibest.sort(function (a, b) { return b[0] - a[0]; }).slice(0, nTop).map(function (x) { return x[1]; });    }
    return o;
  };
  /* 선별 결과 집계(NP = 1 → 카드 = ITEM). rec = 추천(표준 유의 이상) 수 · look = 볼 것(CHECK, 또는 추천인데 PASS 아님 — Pass + 는 추천) 수
     vmax = 가장 강한 판정 · bmax = 최대 best · 대표 = 유의차 순서 첫(가장 강한) · 가운데(전형) · 맵 = 순서 앞 10%(최소 1, 최대 64) */
  NodeStats.prototype.computeSig = function (node, cx) { var status = this.deps.status;
    var a = [], chk = 0, rec = 0, look = 0, vmax = 0, bmax = -1;
    for (var i = 0; i < node.items.length; i++) {
      var k = node.items[i]; if (!cx.m(k) || !cx.p(k, 0)) continue;
      a.push(k); var s = status.of(k), v = SL.vd[k];
      if (s === "check") chk++;
      if (v >= 3) rec++;
      if (s === "check" || (v >= 3 && (s !== "pass" || cx.only === "pass"))) look++;
      if (v > vmax) vmax = v; if (SL.best[k] > bmax) bmax = SL.best[k];
    }
    a.sort(function (x, y) { return SL.pos[x] - SL.pos[y]; });
    var n = a.length;
    return { items: n, cards: n, score: n ? bmax : -1, pmax: [n ? bmax : -1], chk: chk, rec: rec, look: look, vmax: vmax, bmax: n ? bmax : -1,
      worst: n ? a[0] : -1, typical: n ? a[n >> 1] : -1, top: a.slice(0, Math.min(NodeStats.MAP_ITEMS, Math.max(1, Math.ceil(n * NodeStats.TOP_SHARE)))), exact: true };
  };
  NodeStats.prototype.normalBar = function (root, cx) {     // 정상 기준 = (필터 적용) 전체 카드 점수의 p90 — 노드 점수가 이보다 낮고 CHECK 가 없으면 "정상". 키 = 뷰 소속 버전(판정은 점수를 안 바꿈)
    var key = cx.mid + "|" + this.S.ver, h = this.thr.get(key); if (h !== undefined) return h;
    var v = this.barOf(root, cx); this.thr.clear(); this.thr.set(key, v); return v;
  };
  NodeStats.prototype.barOf = function (root, cx) {
    var a = [], S = this.S; root.items.forEach(function (k) { if (!cx.m(k)) return; for (var p = 0; p < NP; p++) if (cx.p(k, p)) a.push(S.get(k, p)); });
    a.sort(function (x, y) { return x - y; }); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * .9))] : 0;
  };
  NodeStats.FIELDS = ["items", "cards", "score", "chk", "worst", "typical", "exact", "rec", "look", "vmax", "bmax"];   // 뒤 넷 = 선별 결과(없으면 둘 다 undefined)
  NodeStats.prototype.audit = function (nodes, root, cx) {   // 검증용: 캐시 값 = 새 계산인지(다른 노드 path 목록). 운영 경로에서는 호출 안 함
    var self = this, bad = [];
    nodes.forEach(function (n) { var a = self.of(n, cx), b = self.compute(n, cx);
      var same = NodeStats.FIELDS.every(function (f) { return Object.is(a[f], b[f]); }) && a.top.join() === b.top.join() && Array.prototype.join.call(a.pmax) === Array.prototype.join.call(b.pmax);
      if (!same) bad.push(n.path || "(root)");
    });
    if (!SIG && !Object.is(this.normalBar(root, cx), this.barOf(root, cx))) bad.push("(normalBar)");
    return { n: nodes.length, bad: bad };
  };

  function PatternMap(deps) { this.deps = deps;
    var X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity;
    M.partitions.forEach(function (P) { X0 = Math.min(X0, P.x0); X1 = Math.max(X1, P.x1); Y0 = Math.min(Y0, P.y0); Y1 = Math.max(Y1, P.y1); });
    this.X0 = X0; this.Y0 = Y0; this.W = X1 - X0 + 1; this.H = Y1 - Y0 + 1;
    this.items = new Lru(1024); this.nodes = new Lru(2048);
  }
  PatternMap.SIM_R = 0.8;                                      // 형제 노드 묶기 = 패턴 상관 ≥ 0.8
  PatternMap.prototype.itemMap = function (k, pf) { var data = this.deps.data, frameIndex = this.deps.frameIndex; var PAIR = frameIndex.PAIR; var F = data.F;          // ITEM 맵: 칸 = (slot_x, slot_y), 값 = partition 평균 (gA − gB) / σ. 데이터 전이면 null
    var key = k + "|" + pf, h = this.items.get(key); if (h) return h;
    if (!F || !PAIR || !data.bun[bundleOf(k)]) { if (F && data.ALL) data.metric(k); return null; }
    var v = data.metric(k), sd = M.metrics[k].std || 1, n = this.W * this.H, sum = new Float32Array(n), cnt = new Uint16Array(n);
    for (var p = 0; p < NP; p++) {
      if (pf && M.partitions[p].id !== pf) continue;
      for (var R = prow(p, 0), r = R[0]; r < R[1]; r++) {
        var b = PAIR[r]; if (b < 0 || v[r] === NULL16 || v[b] === NULL16) continue;
        var c = (F.sy[r] - this.Y0) * this.W + (F.sx[r] - this.X0); sum[c] += (deq(v[r], k) - deq(v[b], k)) / sd; cnt[c]++;
      }
    }
    for (var i = 0; i < n; i++) sum[i] = cnt[i] ? sum[i] / cnt[i] : NaN;
    return this.items.set(key, sum);
  };
  /* 노드 맵 = 점수 상위 10% ITEM 맵의 평균. ITEM 마다 gA−gB 의 부호(방향)가 제각각이라 그냥 평균하면 상쇄돼 거의 빈 맵이 됨
     → 가장 점수 높은 ITEM 맵을 기준으로, 기준과 상관이 음수인 ITEM 은 부호를 뒤집어 더함(방향 맞춤: 같은 공간 패턴이면 극성과 무관하게 남음).
     색 = 기준 ITEM 의 방향(주황 = 기준 ITEM 에서 gA > gB). 도메인 = ±p98|값| */
  PatternMap.prototype.nodeKey = function (node, st, pf) { return node.id + "|" + pf + "|" + st.top.join(","); };   // 노드 맵 모델 키(썸네일 캐시도 씀)
  PatternMap.prototype.nodeMap = function (node, st, pf) {
    var key = this.nodeKey(node, st, pf), h = this.nodes.get(key); if (h) return h;
    if (!st.top.length) return null;
    var n = this.W * this.H, sum = new Float32Array(n), cnt = new Uint16Array(n), miss = false, self = this, ref = null;
    st.top.forEach(function (k) {
      var a = self.itemMap(k, pf); if (!a) { miss = true; return; }
      var s = 1; if (!ref) ref = { a: a }; else if (self.corr(ref, { a: a }) < 0) s = -1;
      for (var i = 0; i < n; i++) if (a[i] === a[i]) { sum[i] += s * a[i]; cnt[i]++; }
    });
    if (miss) return null;
    for (var i = 0; i < n; i++) sum[i] = cnt[i] ? sum[i] / cnt[i] : NaN;
    return this.nodes.set(key, { a: sum, dom: absQ(sum, .98) });
  };
  PatternMap.prototype.corr = function (A, B) {
    var a = A.a, b = B.a, n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (var i = 0; i < a.length; i++) { var x = a[i], y = b[i]; if (x !== x || y !== y) continue; n++; sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y; }
    if (n < 3) return 0; var d = Math.sqrt((n * saa - sa * sa) * (n * sbb - sb * sb)); return d ? (n * sab - sa * sb) / d : 0;
  };
  PatternMap.prototype.draw = function (cv, map) { var palette = this.deps.palette, theme = this.deps.theme;           // 썸네일: 발산 색(diff map 과 같은 보라-주황), 결측 = --null
    var w = cv._w || cv.clientWidth, h = cv._h || cv.clientHeight; if (!w || !h) return;   // _w · _h = 부르는 쪽이 미리 읽어 둔 CSS 크기(TreeThumbs.flush · ListView.update) → 그리는 도중 레이아웃 읽기 없음
    var dpr = Math.min(2, window.devicePixelRatio || 1), ctx = CanvasKit.fit(cv, Math.round(w * dpr), Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!map) { ctx.fillStyle = theme.css("--muted"); ctx.font = "9px sans-serif"; ctx.textAlign = "center"; ctx.fillText("…", w / 2, h / 2 + 3); return; }
    var DD = Math.min(w, h), sx = DD / this.W, sy = DD / this.H, s = sx, ox = (w - DD) / 2, oy = (h - DD) / 2, a = map.a, D = map.dom || 1;   // 2026-12-11: 슬롯 범위를 정사각 칸에 꽉(가로 · 세로 따로) — 원판이 홀쭉하게 보이지 않게
    var LD = palette.lut(palette.div);
    for (var y = 0; y < this.H; y++) for (var x = 0; x < this.W; x++) {
      var val = a[y * this.W + x]; if (val !== val) continue; var c = lutAt(LD, (Math.max(-1, Math.min(1, val / D)) + 1) / 2);
      ctx.fillStyle = "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")"; ctx.fillRect(ox + x * sx, oy + y * sy, Math.ceil(sx), Math.ceil(sy));
    }
  };

  /* 노드 diff(트리 행 미니 막대) = 상위 ITEM 의 slot_x 구간별 평균 diff. 대상 = 점수 상위 10% ITEM(최대 64, 노드 맵과 같음)
     ITEM 마다: 기준 = 대조군 gB 추세선(slot_x), σ = gB 잔차 강건σ(MAD) → ÷σ 로 단위를 없애 ITEM 끼리 평균
       구간(slot_x, diff plot 과 같은 구간)별  d = 비교군 gA − gB 추세의 중앙값 − gB 잔차 중앙값(수준 차 포함 — diff plot 처럼 중심을 맞추지 않음)
                                               a = gB 잔차 1σ(정상 판정 기준)
     ITEM 마다 gA−gB 방향(부호)이 달라 그냥 평균하면 상쇄 → 가장 점수 높은 ITEM 의 d 와 내적이 음수인 ITEM 은 부호를 뒤집어 더함(방향 맞춤, 노드 맵과 같은 원칙)
     강조: |d| ≥ a (gA 중심이 gB ±1σ 밖) 구간 막대를 주홍 */
  function NodeDiff(deps) { this.deps = deps; this.items = new Lru(2048); this.nodes = new Lru(2048); }
  NodeDiff.prototype.item = function (k, pf) { var binning = this.deps.binning, data = this.deps.data, excl = this.deps.excl; var F = data.F;               // ITEM 하나의 구간 diff(÷σ). 데이터 전이면 null(로드 시작), 점 부족이면 { none }
    var key = k + "|" + pf + "|" + excl.ver(k), h = this.items.get(key); if (h) return h;
    if (!F || !data.bun[bundleOf(k)]) { if (F && data.ALL) data.metric(k); return null; }
    var v = data.metric(k), ex = excl.mask(k), BN = binning.of(false), G = [{ x: [], y: [] }, { x: [], y: [] }], i, j;
    for (var p = 0; p < NP; p++) {
      if (pf && M.partitions[p].id !== pf) continue;
      for (var R = prow(p), r = R[0]; r < R[1]; r++) { if (v[r] === NULL16 || (ex[r] && F.g[r] !== REF)) continue; var g = G[F.g[r]]; g.x.push(F.sx[r]); g.y.push(deq(v[r], k)); }   // 대조군(기준) = 제외 무관 전체, 비교군 = 제외 반영
    }
    var Rf = G[REF], Cp = G[CMP]; if (Rf.x.length < 3 || Cp.x.length < 3) return this.items.set(key, { none: true });
    var fa = lsq(Rf.x, Rf.y), A = [], D = [];
    for (j = 0; j < BN.nb; j++) { A.push([]); D.push([]); }
    var ra = Rf.y.map(function (y, i) { return y - (fa[0] * Rf.x[i] + fa[1]); }), sg = rsd(ra) || sdv(ra) || 1;
    for (i = 0; i < ra.length; i++) A[BN.bin(Rf.x[i])].push(ra[i]);
    for (i = 0; i < Cp.x.length; i++) D[BN.bin(Cp.x[i])].push(Cp.y[i] - (fa[0] * Cp.x[i] + fa[1]));
    var d = new Float64Array(BN.nb).fill(NaN), a = new Float64Array(BN.nb).fill(NaN);
    for (j = 0; j < BN.nb; j++) if (A[j].length >= 3 && D[j].length >= 3) { d[j] = (med(D[j]) - med(A[j])) / sg; a[j] = rsd(A[j]) / sg; }
    return this.items.set(key, { d: d, a: a });
  };
  NodeDiff.prototype.nodeKey = function (node, st, pf) { return node.id + "|" + pf + "|" + this.deps.excl.anyVer() + "|" + st.top.join(","); };   // 노드 diff 모델 키(썸네일 캐시도 씀)
  NodeDiff.prototype.of = function (node, st, pf) {         // 노드 = 상위 ITEM 의 방향 맞춤 평균. 데이터 전이면 null
    var key = this.nodeKey(node, st, pf), h = this.nodes.get(key); if (h) return h;
    if (!st.top.length) return null;
    var list = [], miss = false, self = this;
    st.top.forEach(function (k) { var it = self.item(k, pf); if (!it) miss = true; else if (!it.none) list.push(it); });
    if (miss) return null; if (!list.length) return this.nodes.set(key, { none: true });
    var nb = list[0].d.length, ref = list[0].d, d = new Float64Array(nb), a = new Float64Array(nb), n = new Uint16Array(nb), j;
    list.forEach(function (it) {
      var dot = 0; for (j = 0; j < nb; j++) if (it.d[j] === it.d[j] && ref[j] === ref[j]) dot += it.d[j] * ref[j];
      var s = dot < 0 ? -1 : 1;
      for (j = 0; j < nb; j++) if (it.d[j] === it.d[j]) { d[j] += s * it.d[j]; a[j] += it.a[j]; n[j]++; }
    });
    var out = 0, has = 0, mx = 0;
    for (j = 0; j < nb; j++) { if (!n[j]) { d[j] = a[j] = NaN; continue; } d[j] /= n[j]; a[j] /= n[j]; has++; if (Math.abs(d[j]) >= a[j]) out++; mx = Math.max(mx, Math.abs(d[j])); }
    return this.nodes.set(key, { d: d, a: a, nb: nb, items: list.length, out: out, has: has, mx: mx });
  };
  /* 부호 있는 단순 막대: 가운데 선 = 대조군 gB 기준(0). 구간(slot_x)마다 막대 1개, 위 = gA 가 gB 보다 높음 · 아래 = 낮음(대표 ITEM 방향 기준)
     높이 = |d|(÷σ, 고정 눈금 ±NodeDiff.FULL σ — 행끼리 비교 가능, 넘으면 끝에 붙임). 수준 차 포함(B 패널 S01 산점과 같은 관점: gA 구름이 gB 띠 위/아래 어디에 있나)
     gB ±1σ 안(정상) = 기준선 근처 짧은 회색, 밖 = 주홍. 교차(기울기 차)는 위 → 아래로, 한 방향 차이는 한쪽으로만 솟음. 띠·상자·산포는 그리지 않음(간략용) */
  NodeDiff.FULL = 3;
  NodeDiff.prototype.draw = function (cv, D) { var style = this.deps.style, theme = this.deps.theme;
    var w = cv._w || cv.clientWidth, h = cv._h || cv.clientHeight; if (!w || !h) return;   // _w · _h = 부르는 쪽이 미리 읽어 둔 CSS 크기(TreeThumbs.flush · ListView.update) → 그리는 도중 레이아웃 읽기 없음
    var dpr = Math.min(2, window.devicePixelRatio || 1), ctx = CanvasKit.fit(cv, Math.round(w * dpr), Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!D || D.none) { ctx.fillStyle = theme.css("--muted"); ctx.font = "9px sans-serif"; ctx.textAlign = "center"; ctx.fillText(D ? "점 부족" : "…", w / 2, h / 2 + 3); cv.title = ""; return; }
    var gap = 1, bw = (w - gap * (D.nb - 1)) / D.nb, hot = style.col(CMP), mut = theme.css("--muted"), c0 = Math.round(h / 2), half = c0 - 1, up = 0, dn = 0;
    for (var j = 0; j < D.nb; j++) {
      var v = D.d[j]; if (v !== v) continue; var out = Math.abs(v) >= D.a[j];
      if (out) { if (v > 0) up++; else dn++; }
      var bh = Math.max(1, Math.min(1, Math.abs(v) / NodeDiff.FULL) * half);
      ctx.fillStyle = out ? hot : mut; ctx.globalAlpha = out ? 1 : .45; ctx.fillRect(j * (bw + gap), v >= 0 ? c0 - bh : c0, bw, bh);
    }
    ctx.globalAlpha = .55; ctx.fillStyle = theme.css("--fg"); ctx.fillRect(0, c0 - .5, w, 1); ctx.globalAlpha = 1;   // gB 기준선
    cv.title = (SIG ? "유의차 상위 10% ITEM " : "상위 10% ITEM ") + D.items + "개 평균 diff (기준선 = 대조군 gB, ÷σ, 수준 차 포함)\n막대 = slot_x " + D.nb + "구간 · 위 = gA 높음 / 아래 = gA 낮음 (대표 ITEM 방향 기준) · 끝까지 = ±" + NodeDiff.FULL + "σ · 주홍 = gB ±1σ 밖\n" +
      "gB ±1σ 밖 구간 " + D.out + " / " + D.has + " (위 " + up + " · 아래 " + dn + ") · 최대 " + fmt(D.mx) + "σ";
  };

  /* 간략 분석 모델 묶음: 이름 트리 · 카드 점수 · 노드 요약 · 노드 맵 · 노드 diff + 선택 노드 필터 · 트리 집계 범위 */
  function BriefModel(deps) { this.deps = deps;
    this.tree = new ItemTree(M.metrics.map(function (m) { return m.key; }), new NameSegmenter("_", NameSegmenter.HEAD));
    this.score = new CardScore(deps); this.sv = new StatusVersions(this.tree, deps.bus); this.stats = new NodeStats(this.score, this.sv, deps); this.pmap = new PatternMap(deps); this.ndiff = new NodeDiff(deps); this.maskC = null;
  }
  BriefModel.prototype.nodeMask = function () { var dstate = this.deps.store.data;               // 선택 노드의 metric 표시(Uint8Array) — 노드 없으면 null
    var n = dstate.node ? this.tree.get(dstate.node) : null; if (!n) return null;
    if (this.maskC && this.maskC.n === n) return this.maskC.m;
    var m = new Uint8Array(NM); n.items.forEach(function (k) { m[k] = 1; }); this.maskC = { n: n, m: m }; return m;
  };
  // 노드 필터는 간략 모드에서만(전수 = 항상 전체 ITEM). 선택 노드는 dstate.node 에 남아 간략으로 돌아오면 다시 적용
  /* 묶음 = 이름 앞 토큰 min(HEAD, 토큰 수 − 1)개(트리 1단과 같은 규칙, 합치기 없음). 색 = TreeView.hue(SenPIA 제안 목록과 같은 규칙) */
  var Fam = { c: null, mf: null, mm: null, mn: 0,
    of: function (k) { var c = this.c || (this.c = new Array(NM)); if (c[k] === undefined) { var t = M.metrics[k].key.split("_"), n = Math.min(NameSegmenter.HEAD, t.length - 1); c[k] = n > 0 ? t.slice(0, n).join("_") : ""; } return c[k]; },
    rest: function (k) { var f = this.of(k), key = M.metrics[k].key; return f ? key.slice(f.length + 1) : key; },
    mask: function (f) { if (!f) return null; if (this.mf !== f) { var m = new Uint8Array(NM), n = 0; for (var k = 0; k < NM; k++) if (this.of(k) === f) { m[k] = 1; n++; } this.mf = f; this.mm = n ? m : null; this.mn = n; } return this.mm; },
    count: function (f) { this.mask(f); return this.mf === f ? this.mn : 0; } };
  BriefModel.prototype.viewFilter = function (V) { var dstate = this.deps.store.data; var nm = DashStore.UNI ? Fam.mask(dstate.node) : dstate.amode === "brief" ? this.nodeMask() : null, f = V.filter; return nm || f ? function (k) { return (!nm || nm[k]) && (!f || f(k)); } : null; };
  BriefModel.cardOk = function (k, p, Q, pf) { return (!pf || M.partitions[p].id === pf) && Q.test(M.partitions[p].id.toLowerCase() + " " + M.metrics[k].key.toLowerCase()); };
  BriefModel.prototype.scoreCtx = function (V) { var cardOrder = this.deps.order, dstate = this.deps.store.data;              // 트리 집계 범위 = 뷰 필터(Check +) · partition 필터 · 항목 검색 (노드 선택은 제외: 트리는 전체를 보여줌)
    var Q = cardOrder.query(), pf = dstate.part, f = V.filter, id = V.pre + "|" + pf + "|" + Q.text + (V.spec.hides && RK.viewScopeVer ? "|s" + RK.viewScopeVer : "");   // 2026-12-11: 분석 뷰 필터에 들어가는 보기 범위(RK.viewScope) 버전도 키에 — 빠지면 범위를 바꿔도 이전 범위 집계(묶음 갈래 · ITEM 수)가 남음   // id = 판정 무관 범위(노드 집계는 그 노드 ITEM 판정에만 의존 → 노드 판정 버전과 함께 키) · mid = + 뷰 소속 버전(전체 정상 기준 키)
    return { id: id, mid: id + "|" + this.sv.member(V.spec), pf: pf, only: V.spec.only || "", m: function (k) { return !f || f(k); }, p: function (k, p) { return BriefModel.cardOk(k, p, Q, pf); } };
  };

  /* 트리 썸네일(tmap · tdiff) 그리기 일정 · 캐시 연결 — 캐시에 있으면 복사로 끝, 없으면 썸네일 스케줄러(화면 가운데 행부터, 프레임 예산)에 넣음.
     그리기 함수는 PatternMap/NodeDiff.draw 그대로(픽셀 불변). 모델이 null(데이터 전 "…")이면 캐시하지 않음 → 묶음이 오면 repaint 가 다시 넣음 */
  function TreeThumbs(deps) { this.deps = deps; this.sc = null; this.st = { byKind: { tmap: 0, tdiff: 0 } }; this.size = {}; }   // size = 종류별 CSS 크기 [w, h](처음 잰 값) → attr() 가 width · height 속성으로
  TreeThumbs.kind = function (cv) { return cv.classList.contains("tdiff") ? "tdiff" : "tmap"; };
  TreeThumbs.MARGIN = 1;                                       // 트리 화면 위아래로 이만큼(화면 높이의 배수)까지만 채움. 그 밖의 행은 대기 목록(scroller._pend)에 두었다가 스크롤로 다가오면 채움
  TreeThumbs.POLICY = {
    prio: function (cv) { var sc = cv._sc; return sc ? Math.abs(cv._y - (sc._top + sc._vh / 2)) : 0; },   // 행 위치(큐에 넣을 때 기록) ↔ 트리 화면 가운데
    warm: function () { var t = this.deps.thumbs; if (t) t.scheduleWarm(); }   // this = 썸네일 스케줄러(큐가 비었을 때 · 스크롤이 멈췄을 때 부름)
  };
  TreeThumbs.WARM = 16;                                        // 유휴 선그리기 1단계에 큐로 보내는 썸네일 수
  TreeThumbs.prototype.modelKey = function (cv, n, st, pf) { var brief = this.deps.brief; return cv.classList.contains("tdiff") ? brief.ndiff.nodeKey(n, st, pf) : brief.pmap.nodeKey(n, st, pf); };
  TreeThumbs.prototype.queue = function (tree, cx, scroller) { var brief = this.deps.brief;
    var self = this, pend = []; this.sc = scroller;
    $$("canvas.tmap, canvas.tdiff", tree).forEach(function (cv) {   // 모델 키만 적어 대기 목록에(문서 순서 = 위 → 아래). 크기 · 위치는 flush 가 화면 근처 것만 읽음
      var n = brief.tree.get(cv.dataset.path); if (!n) return;
      cv._cx = cx; cv._sc = scroller; cv._mk = self.modelKey(cv, n, brief.stats.of(n, cx), cx.pf); pend.push(cv);
    });
    if (pend.length && !this.size.tmap) this.learn(pend);
    scroller._pend = pend; this.flush(scroller); this.scheduleWarm();
  };
  /* 유휴 선그리기: 화면 근처를 다 채우고 쉬는 동안, 캐시에 없는 나머지 썸네일을 화면에서 가까운 것부터 WARM 장씩 그려 캐시에 넣음 → 트리를 스크롤하면 복사로 바로 보임.
     캐시에 이미 있는 것은 대기 목록에 그대로(다가오면 flush 가 복사). 카드 · 썸네일 스케줄러가 바쁘거나 빠른 스크롤 중이면 쉬고, 캐시에 남은 자리가 없으면 끝 */
  TreeThumbs.prototype.scheduleWarm = function () { var self = this;
    clearTimeout(this.warmT); this.warmT = setTimeout(function () { self.warm(); }, this.warming ? 30 : 250);
  };
  TreeThumbs.prototype.warm = function () { var cache = this.deps.cache, scheduler = this.deps.scheduler, after = scheduler.deps.after;
    var self = this, sc = this.sc, pend = sc && sc._pend, size = this.size; this.warming = false;
    if (!pend || !pend.length || !size.tmap || !sc.clientHeight) return;
    if (scheduler.fast || scheduler.q.size || (after && (after.fast || after.q.size))) { this.scheduleWarm(); return; }   // 바쁨 → 잠시 뒤 다시 봄
    var d = ThumbCache.dpr(), px = function (cv) { var s = size[TreeThumbs.kind(cv)]; return [Math.round(s[0] * d), Math.round(s[1] * d)]; };
    if (cache.room() < TreeThumbs.WARM * size.tdiff[0] * size.tdiff[1] * d * d * 4) return;
    var R = sc.getBoundingClientRect(), mid = R.top + sc.clientHeight / 2, a = 0, b = pend.length;
    while (a < b) { var m = (a + b) >> 1; if (pend[m].parentNode.getBoundingClientRect().top < mid) a = m + 1; else b = m; }   // a = 화면 가운데보다 아래에 있는 첫 대기 썸네일
    var up = a - 1, dn = a, idx = [];
    while (idx.length < TreeThumbs.WARM && (up >= 0 || dn < pend.length)) {              // 가운데에서 위아래로 번갈아 가며 캐시에 없는 것을 고름
      var i = dn < pend.length && (up < 0 || dn - a <= a - 1 - up) ? dn++ : up--, p = px(pend[i]);
      if (!cache.has(pend[i], pend[i]._mk, p[0], p[1])) idx.push(i);
    }
    if (!idx.length) return;
    var top = sc.scrollTop, take = idx.map(function (j) { var cv = pend[j], s = size[TreeThumbs.kind(cv)]; cv._w = s[0]; cv._h = s[1]; cv._y = cv.parentNode.getBoundingClientRect().top - R.top + top; return cv; });
    idx.sort(function (x, y) { return y - x; }).forEach(function (j) { pend.splice(j, 1); });
    take.forEach(function (cv) { scheduler.enqueue(cv); });
    this.warming = true;                                       // 다음 단계는 바로(30 ms) — 이번 것을 다 그리면 pump 가 다시 부름
  };
  /* 캔버스 픽셀 크기를 미리 맞춰 둠 → 그릴 때 크기를 넣지 않아 레이아웃이 무효가 되지 않음(값이 틀려도 그릴 때 CanvasKit.fit 이 바로잡으므로 그림은 같음).
     learn = 첫 표시 때 종류별 CSS 크기를 1번 읽고 모든 썸네일에 한꺼번에 넣음 · attr = 그 뒤 rowHTML 이 속성으로 씀 */
  TreeThumbs.prototype.learn = function (pend) {
    var size = {}, d = ThumbCache.dpr(), i, cv, s;
    for (i = 0; i < pend.length && !(size.tmap && size.tdiff); i++) { cv = pend[i]; s = TreeThumbs.kind(cv); if (!size[s]) size[s] = [cv.clientWidth, cv.clientHeight]; }
    if (!size.tmap || !size.tdiff || !size.tmap[0] || !size.tdiff[0]) return;   // 숨은 시트(크기 0): 다음 표시 때
    this.size = size;
    for (i = 0; i < pend.length; i++) { cv = pend[i]; s = size[TreeThumbs.kind(cv)]; cv.width = Math.round(s[0] * d); cv.height = Math.round(s[1] * d); }
  };
  TreeThumbs.prototype.attr = function (kind) { var s = this.size[kind]; if (!s) return ""; var d = ThumbCache.dpr(); return ' width="' + Math.round(s[0] * d) + '" height="' + Math.round(s[1] * d) + '"'; };
  /* 대기 썸네일 중 트리 화면 ± MARGIN 화면 안의 것만 캐시 복사 또는 스케줄러로. 1) 읽기만(레이아웃 1번) → 2) 쓰기만.
     숨은 시트(높이 0)면 그대로 둠 → 보일 때 resume. 대기 목록이 위 → 아래 순서라 범위의 첫 행은 이분 탐색으로 찾음 */
  TreeThumbs.prototype.flush = function (scroller) { var cache = this.deps.cache, scheduler = this.deps.scheduler;
    var pend = scroller._pend; if (!pend || !pend.length) return;
    var vh = scroller.clientHeight; if (!vh) return;
    var R = scroller.getBoundingClientRect(), top = scroller.scrollTop, lo = R.top - vh * TreeThumbs.MARGIN, hi = R.top + vh * (1 + TreeThumbs.MARGIN);
    scroller._top = top; scroller._vh = vh;
    var a = 0, b = pend.length, i, cv;
    while (a < b) { var m = (a + b) >> 1; if (pend[m].parentNode.getBoundingClientRect().bottom < lo) a = m + 1; else b = m; }
    var take = [], row = null, y = 0;
    for (i = a; i < pend.length; i++) {
      cv = pend[i];
      if (cv.parentNode !== row) { row = cv.parentNode; y = row.getBoundingClientRect().top; if (y > hi) break; }
      cv._w = cv.clientWidth; cv._h = cv.clientHeight; cv._y = y - R.top + top; take.push(cv);
    }
    if (!take.length) return;
    pend.splice(a, take.length);
    for (i = 0; i < take.length; i++) { cv = take[i]; if (!cache.restore(cv, cv._mk, cv._w, cv._h)) scheduler.enqueue(cv); }
  };
  TreeThumbs.prototype.pending = function () { var n = 0; $$(".tbody").forEach(function (sc) { n += (sc._pend || []).length; }); return n; };   // 계측: 아직 대기 중인 썸네일 수
  TreeThumbs.prototype.draw = function (cv) { var brief = this.deps.brief, cache = this.deps.cache;
    if (!cv.isConnected || !cv._w) return;                    // 크기 = flush 가 읽어 둔 값
    var n = brief.tree.get(cv.dataset.path); if (!n) return;
    var cx = cv._cx, st = brief.stats.of(n, cx), diff = cv.classList.contains("tdiff");
    var model = diff ? brief.ndiff.of(n, st, cx.pf) : brief.pmap.nodeMap(n, st, cx.pf);
    if (diff) brief.ndiff.draw(cv, model); else brief.pmap.draw(cv, model);
    delete cv.dataset.dirty; cache.st.draws++; this.st.byKind[diff ? "tdiff" : "tmap"]++;
    if (model) cache.store(cv, this.modelKey(cv, n, st, cx.pf));
  };
  TreeThumbs.prototype.resume = function (tree, scroller) { var scheduler = this.deps.scheduler;   // 시트가 다시 보임: 숨은 동안 대기하던 것을 지금 위치로 채우고, 큐에서 빠진 dirty 는 다시 큐에
    this.flush(scroller);
    $$("canvas[data-dirty]", tree).forEach(function (cv) { if (cv._cx) scheduler.enqueue(cv); });
  };
  TreeThumbs.prototype.onScroll = function (sc) { this.deps.scheduler.onScroll(sc); this.flush(sc); };

  function TreeView(V, deps) {
    this.V = V; this.deps = deps; this.reps = []; this.normOpen = {}; this.cluOpen = {};
    var aBody = this.aBody = V.el("a-body"), bBody = V.el("b-body");   // 보기 전환 버튼 · 본문 보이기는 AViewBar 담당
    var tb = this.body = document.createElement("div"); tb.className = "pane-body tbody" + (ONEP ? " onep" : ""); /* onep: partition 막대 열 없음 */ tb.id = V.pre + "a-tree"; tb.hidden = true;
    tb.innerHTML = '<div class="ttool" role="toolbar" aria-label="간략 보기 도구">' +
      '<button type="button" class="chip" data-tf="tchk" title="CHECK 로 검토한 ITEM 이 있는 묶음만">CHECK만</button>' +
      '<button type="button" class="chip" data-tf="tfold" title="' + (!SIG ? "점수가 정상 기준(전체 카드 점수 상위 10% 경계) 미만이고 CHECK 가 없는 묶음를 한 줄로 접기"
        : V.spec.only === "pass" ? "제안 ITEM 이 없는 묶음를 한 줄로 접기 · 제안 = 기본 기준 차이 있음 이상"
        : "볼 것(CHECK ITEM, 또는 제안인데 PASS 가 아닌 ITEM)이 없는 묶음를 한 줄로 접기 · 제안 = 기본 기준 차이 있음 이상") + '">정상 접기</button>' +
      '<button type="button" class="chip" data-tf="tclu" title="같은 단의 묶음 중 평균 diff Map이 비슷한(상관 ≥ 0.8) 것을 하나로 묶기">비슷한 패턴 묶기</button>' +
      '<label class="tsort">정렬 <select aria-label="트리 정렬"><option value="score">' + (SIG ? "유의차 큰 순" : "점수 높은 순") + '</option><option value="name">이름순</option></select></label>' +
      '<input type="search" class="tq" placeholder="묶음 검색" title="묶음 이름 검색 (예: 평가A_V1)" aria-label="묶음 이름 검색"></div>' +
      '<div class="tlegend" title="' + esc((SIG ? "n = SenPIA 제안 ITEM 수(기본 기준 차이 있음 이상) · Map = 유의차 상위 10% ITEM 의 평균 diff(gA − gB, ÷σ, 방향 맞춤)" : ONEP ? "점수 = ITEM 패턴차 상위 10% 평균 · Map = 점수 상위 10% ITEM 의 평균 diff(gA − gB, ÷σ, 방향 맞춤)"
        : "점수 = 카드(ITEM × partition) 패턴차 상위 10% 평균 · Map = 점수 상위 10% ITEM 의 평균 diff(gA − gB, ÷σ, 방향 맞춤) · 막대 = partition 별 최고 점수") +
        " · diff 막대 = 상위 10% ITEM 의 slot_x 구간별 gA − gB (가운데 선 = gB 기준, 위 = gA 높음 · 아래 = 낮음), 주홍 = gB ±1σ 밖") + '">' +
        (SIG ? SG_CHIP + "제안 수" : "점수") + " · Map · 막대 = 상위 10% 평균 diff</div>" +
      '<div class="tree" role="tree" aria-label="ITEM 트리"></div>';
    aBody.parentNode.insertBefore(tb, aBody.nextSibling); this.tree = tb.querySelector(".tree");
    var cr = this.crumb = document.createElement("div"); cr.className = "crumb"; cr.id = V.pre + "crumb"; cr.hidden = true; cr.setAttribute("aria-label", "선택 묶음 경로");
    bBody.parentNode.insertBefore(cr, bBody);
    var thumbs = deps.thumbs; tb.addEventListener("scroll", function () { thumbs.onScroll(tb); }, { passive: true });   // 빠른 스크롤 중 썸네일 그리기 쉼
    this.bind();
  }
  TreeView.prototype.brief = function () { var dstate = this.deps.store.data; return dstate.amode === "brief" && dstate.bsub === "tree"; };   // 트리가 보일 때만 그림(간략 · 서머리카드는 A 카드 목록)
  TreeView.prototype.applyMode = function () { var dstate = this.deps.store.data;               // 도구 상태 맞추고, 트리가 보이면 그림
    $$(".chip", this.body).forEach(function (c) { c.setAttribute("aria-pressed", String(!!dstate[c.dataset.tf])); });
    this.body.querySelector(".tsort select").value = dstate.tsort; var q = this.body.querySelector(".tq"); if (q.value !== dstate.tq) q.value = dstate.tq;
    if (this.brief()) this.render(); else this.clearReps();
  };
  TreeView.prototype.clearReps = function () { this.reps = []; };
  TreeView.prototype.scoreCtx = function () { var brief = this.deps.brief; return brief.scoreCtx(this.V); };
  TreeView.prototype.kids = function (node, cx) { var dstate = this.deps.store.data, brief = this.deps.brief;            // 보일 자식: 항목 0 제외 · 판정만 · 검색 · 정렬
    var self = this, q = (dstate.tq || "").trim().toLowerCase();
    var a = node.children.map(function (c) { return { n: c, s: brief.stats.of(c, cx) }; }).filter(function (x) {
      if (!x.s.items) return false; if (dstate.tchk && !x.s.chk) return false;
      return !q || self.matches(x.n, q);
    });
    a.sort(dstate.tsort === "name" ? function (x, y) { return x.n.path < y.n.path ? -1 : x.n.path > y.n.path ? 1 : 0; } : SIG ? TreeView.sigCmp : function (x, y) { return y.s.score - x.s.score || (x.n.path < y.n.path ? -1 : 1); });
    function pin(x) { return x.n.self ? 0 : x.n.solo ? 2 : 1; }   // (자신) 행 = 맨 위, 단독 ITEM 묶음 = 맨 아래 (sort 는 안정 정렬)
    return a.sort(function (x, y) { return pin(x) - pin(y); });
  };
  TreeView.sigCmp = function (x, y) { return y.s.vmax - x.s.vmax || y.s.rec - x.s.rec || y.s.bmax - x.s.bmax || (x.n.path < y.n.path ? -1 : x.n.path > y.n.path ? 1 : 0); };   // 유의차 순: 가장 강한 판정 → 제안 수 → 최대 best → 경로
  TreeView.prototype.matches = function (n, q) {            // 자신 또는 하위 경로에 검색어
    if (n.path.toLowerCase().indexOf(q) >= 0) return true;
    for (var i = 0; i < n.children.length; i++) if (this.matches(n.children[i], q)) return true; return false;
  };
  TreeView.prototype.isOpen = function (n) { var dstate = this.deps.store.data; var q = (dstate.tq || "").trim(); return dstate.topen.indexOf(n.path) >= 0 || (!!q && n.children.length && n.path.toLowerCase().indexOf(q.toLowerCase()) < 0); };   // 검색 중에는 일치 노드까지 자동으로 펼침
  TreeView.prototype.render = function (keepScroll) { var data = this.deps.data, dstate = this.deps.store.data, brief = this.deps.brief; var F = data.F;
    if (!this.brief() || !F) return;
    var cx = this.scoreCtx(), thr = SIG ? 0 : brief.stats.normalBar(brief.tree.root, cx), out = [], self = this, gmax = 1e-9;
    brief.tree.root.children.forEach(function (c) { var pm = brief.stats.of(c, cx).pmax; for (var p = 0; p < pm.length; p++) if (pm[p] > gmax) gmax = pm[p]; });   // 막대 최댓값 = 뿌리 집계(전체 카드)와 같음 — 뿌리 ITEM = 자식 ITEM 합(뿌리 own 없음), 판정마다 바뀌는 뿌리 집계를 피함
    this.rowsN = 0; this.repSlots = [];
    function rows(node, depth) {
      var list = self.kids(node, cx), normal = [], groups = list.map(function (x) { return [x]; });
      if (dstate.tclu && list.length > 1) groups = self.cluster(list, cx);
      groups.forEach(function (g) {
        var x = g[0], isNormal = dstate.tfold && (SIG ? g.every(function (y) { return y.s.look === 0; })   // 선별 결과: 볼 것이 없는 노드(묶음은 모두)
          : !x.s.chk && x.s.score < thr && g.every(function (y) { return !y.s.chk && y.s.score < thr; }));
        if (isNormal && !self.normOpen[node.path]) { normal.push(g); return; }
        emit(g, depth);
      });
      if (normal.length) {
        var nn = normal.reduce(function (a, g) { return a + g.length; }, 0);
        out.push('<div class="tnorm" style="--ind:' + depth + '"><button type="button" data-norm="' + esc(node.path) + '">정상 ' + nn + "개 펼치기 ▸</button></div>");
      } else if (dstate.tfold && self.normOpen[node.path]) out.push('<div class="tnorm" style="--ind:' + depth + '"><button type="button" data-norm="' + esc(node.path) + '">정상 접기 ▴</button></div>');
    }
    function emit(g, depth) {
      var x = g[0], n = x.n, s = x.s, open = n.children.length && self.isOpen(n), sel = dstate.node === n.path, cluK = n.path;
      out.push(self.rowHTML(n, s, depth, open, sel, g.length > 1 ? g.length - 1 : 0, gmax, thr));
      if (open) { out.push('<div class="treps" data-rep="' + esc(n.path) + '" style="--ind:' + depth + '"></div>'); self.repSlots.push([n, s]); rows(n, depth + 1); }
      if (g.length > 1 && self.cluOpen[cluK]) g.slice(1).forEach(function (y) { emit([y], depth); });
    }
    rows(brief.tree.root, 0);
    var st = this.body.scrollTop;
    this.tree.innerHTML = out.length ? out.join("") : '<p class="vempty">묶음 없음</p>';
    if (keepScroll !== false) this.body.scrollTop = st;
    this.fillReps(); this.queueThumbs(cx);
    var f = this.tree.querySelector('.trow[tabindex="0"]') || this.tree.querySelector(".trow"); if (f) f.tabIndex = 0;
  };
  TreeView.PILL = true;
  TreeView.hue = function (n) { var h = 0; for (var q = 0; q < n.length; q++) h = (h * 31 + n.charCodeAt(q)) % 360; return (h * 137) % 360; };
  TreeView.prototype.rowHTML = function (n, s, depth, open, sel, more, gmax, thr) {
    var bars = ONEP ? "" : this.partBars(s, gmax, thr);       // ITEM 모드: partition 이 1개라 막대 없음
    var nm = n.name, thumbs = this.deps.thumbs;
    /* 2026-12-17 묶음 표식: 맨 위 묶음 = 색 알약, 그 아래 줄 = 이어진 칩(묶음 알약 + 나머지 이름). 색 = 묶음 이름에서 정한 색상(SenPIA 제안 목록과 같은 규칙) · TreeView.PILL = false 면 이전 글자 */
    var pill = "", hue = -1, R = this._roots || (this._roots = {});
    if (TreeView.PILL && !n.solo && !n.self) {
      var root = ""; if (!depth) { R[n.path] = 1; root = n.path; } else for (var rk in R) if (n.path.indexOf(rk + "_") === 0 && rk.length > root.length) root = rk;
      if (root) { hue = TreeView.hue(root); var rest = n.path.slice(root.length + 1);
        pill = '<span class="tfp' + (rest ? " j" : "") + '">' + esc(root) + "</span>" + (rest ? '<span class="tfr">' + esc(rest) + "</span>" : ""); }
    }
    return '<div class="trow' + (pill ? " tpl" : "") + (sel ? " sel" : "") + ((SIG ? s.rec > 0 : s.score >= thr) ? " hot" : "") + '" role="treeitem" aria-level="' + (depth + 1) + '"' + (n.children.length ? ' aria-expanded="' + !!open + '"' : "") +
      ' aria-selected="' + sel + '" tabindex="' + (sel ? 0 : -1) + '" data-path="' + esc(n.path) + '" style="--ind:' + depth + (hue >= 0 ? ";--fh:" + hue : "") + '">' +
      (n.children.length ? '<button type="button" class="tg" data-tg tabindex="-1" aria-label="' + (open ? "접기" : "펼치기") + '">' + (open ? "▾" : "▸") + "</button>" : '<span class="tg" aria-hidden="true">·</span>') +
      '<span class="tn' + (n.solo || n.self ? " tspec" : "") + '" title="' + esc(n.key || n.path) + (n.children.length ? "" : " (ITEM)") + (n.solo ? " — '_' 없는 단순 ITEM 모음" : "") + '">' + (pill || esc(nm)) + (more ? '<button type="button" class="tclu" data-clu="' + esc(n.path) + '" title="평균 diff Map이 비슷한 같은 단의 묶음 ' + more + '개를 묶음 — 눌러서 펼치기">+' + more + " 비슷</button>" : "") + "</span>" +
      '<span class="tc" title="ITEM ' + s.items + "개 × partition → 카드 " + s.cards + '장">' + s.items.toLocaleString() + " ITEM</span>" +
      '<span class="tk" title="CHECK ITEM ' + s.chk + " / " + s.items + '개">' + (s.chk ? '<span class="badge check">CHECK</span><b>' + s.chk + "</b>" : "—") + "</span>" +
      (SIG ? '<b class="ts' + (s.rec ? "" : " z") + '" title="SenPIA 제안(기본 기준 차이 있음 이상) ' + s.rec + "개 · 가장 강한 판정 " + SIG.VI[s.vmax].lab + '">' + SG_CHIP + s.rec + "</b>"
        : '<b class="ts" title="카드 점수 상위 10% 평균' + (s.exact ? "" : " (데이터 준비 전: metric 점수로 임시 계산)") + '">' + fmt(s.score < 0 ? NaN : s.score) + (s.exact ? "" : "*") + "</b>") +
      '<canvas class="tmap" data-path="' + esc(n.path) + '" aria-hidden="true"' + thumbs.attr("tmap") + "></canvas>" +
      '<canvas class="tdiff" data-path="' + esc(n.path) + '" role="img" aria-label="상위 10% ITEM 평균 diff (기준 = 대조군 gB)"' + thumbs.attr("tdiff") + "></canvas>" +
      bars + "</div>";
  };
  TreeView.prototype.barH = function (v, gmax) { return v < 0 ? 0 : Math.max(6, Math.round(100 * Math.min(1, v / gmax))); };
  TreeView.prototype.partBars = function (s, gmax, thr) {   // partition 여러 개: partition 별 최고 점수
    var b = ""; for (var p = 0; p < NP; p++) { var v = s.pmax[p]; b += '<span class="' + (v >= thr ? "hi" : "") + '" style="height:' + this.barH(v, gmax) + '%" title="' + esc(M.partitions[p].id) + " 최고 " + fmt(v < 0 ? NaN : v) + '"></span>'; }
    return '<span class="tp" aria-label="partition 별 최고 점수">' + b + "</span>";
  };
  TreeView.prototype.cluster = function (list, cx) { var dstate = this.deps.store.data, brief = this.deps.brief;        // 점수순 탐욕 묶기: 대표(점수 높은 쪽)와 상관 ≥ PatternMap.SIM_R 인 형제를 같은 묶음으로. 맵 준비 전 노드는 혼자
    var maps = list.map(function (x) { return x.n.solo ? null : brief.pmap.nodeMap(x.n, x.s, cx.pf); }), used = [], out = [];   // 단독 ITEM 묶음 = 서로 무관한 ITEM 평균 → 묶기 대상 아님
    var ord = list.map(function (x, i) { return i; }).sort(SIG ? function (a, b) { return TreeView.sigCmp(list[a], list[b]); } : function (a, b) { return list[b].s.score - list[a].s.score; });
    ord.forEach(function (i) {
      if (used[i]) return; used[i] = 1; var g = [list[i]];
      if (maps[i]) ord.forEach(function (j) { if (!used[j] && maps[j] && brief.pmap.corr(maps[i], maps[j]) >= PatternMap.SIM_R) { used[j] = 1; g.push(list[j]); } });
      out.push(g);
    });
    if (dstate.tsort === "name") out.sort(function (a, b) { return a[0].n.path < b[0].n.path ? -1 : 1; });
    return out;
  };
  TreeView.prototype.fillReps = function () { var brief = this.deps.brief, cardFill = this.deps.filler, painter = this.deps.painter;               // 펼친 노드마다 대표 카드 2장(최악 · 전형) — 기존 A 카드 재사용
    var self = this, cards = []; this.reps = [];
    this.repSlots.forEach(function (t) {
      var n = t[0], s = t[1], box = self.tree.querySelector('.treps[data-rep="' + cssEsc(n.path) + '"]'); if (!box || s.worst < 0) return;
      var list = [[SIG ? "가장 강한 차이" : "가장 튀는 카드", s.worst]]; if (s.typical >= 0 && s.typical !== s.worst) list.push([SIG ? "전형 (유의차 순서 가운데)" : "전형 카드 (점수 중앙값)", s.typical]);
      var h = 0;                                                // 카드 높이 = ACardGeom(격자 칸 폭) — 노드마다 폭을 한 번만 읽음
      list.forEach(function (L) {
        var w = document.createElement("div"); w.className = "repw";
        var k = (L[1] / NP) | 0, p = L[1] % NP;
        w.innerHTML = '<div class="repcap">' + L[0] + (SIG ? "" : " · 점수 " + fmt(brief.score.get(k, p))) + "</div>";   // 선별 결과: 제목만(판정은 카드 안 ① 줄)
        var el = document.createElement("article"); el.className = "wcard wa rep"; el.dataset.pane = "a"; el.tabIndex = -1; el.dataset.code = L[1]; el.dataset.node = n.path; el.dataset.idx = -1;
        w.appendChild(el); box.appendChild(w);
        if (!h) h = ACardGeom.height(w.getBoundingClientRect().width);
        el.style.height = h + "px"; cardFill.fill(el); self.reps.push(el); cards.push(el);
      });
    });
    if (cards.length) painter.paint(cards);
  };
  TreeView.prototype.resumeThumbs = function () { if (this.brief()) this.deps.thumbs.resume(this.tree, this.body); };
  TreeView.prototype.queueThumbs = function (cx) { this.deps.thumbs.queue(this.tree, cx, this.body); };   // 썸네일 = TreeThumbs(캐시 복사 또는 스케줄러)
  TreeView.prototype.repaint = function () { var cardFill = this.deps.filler, painter = this.deps.painter; if (!this.brief()) return; this.queueThumbs(this.scoreCtx()); this.reps.forEach(function (el) { cardFill.fill(el); }); painter.paint(this.reps); };
  TreeView.prototype.select = function (path) { var store = this.deps.store, brief = this.deps.brief;              // 노드 선택 = A(전수)·B 카드 목록 필터. "" = 해제
    if (path && !DashStore.UNI && !brief.tree.get(path)) path = "";
    store.set({ node: path });
  };
  TreeView.prototype.toggleOpen = function (path) { var store = this.deps.store, dstate = this.deps.store.data;
    var a = dstate.topen.slice(), i = a.indexOf(path); if (i >= 0) a.splice(i, 1); else a.push(path);
    if (a.length > 200) a.splice(0, a.length - 200);
    store.set({ topen: a });                                   // 펼침은 공유 상태 → 마운트된 모든 뷰의 트리(Refresher)
  };
  TreeView.prototype.renderCrumb = function () { var dstate = this.deps.store.data, brief = this.deps.brief;
    if (DashStore.UNI) { var c0 = this.crumb, f0 = dstate.node, n0 = 0;                                          // 통합 보기: 고른 묶음 한 줄(B 머리) — 묶음 이름 · 지금 보이는 ITEM 수 · 해제
      if (f0) { var cd0 = this.V.codes || [], sn0 = {}; for (var q0 = 0; q0 < cd0.length; q0++) { var k0 = (cd0[q0] / NP) | 0; if (!sn0[k0]) { sn0[k0] = 1; n0++; } } }
      if (!f0 || !Fam.count(f0)) { c0.hidden = true; c0.innerHTML = ""; return; }
      c0.hidden = false; c0.innerHTML = '<span class="lbl">묶음</span><button type="button" aria-current="true" data-crumb="' + esc(f0) + '">' + esc(f0) + '</button><span class="info">' + n0.toLocaleString() + ' ITEM</span><button type="button" class="clr" data-crumb="">← 전체</button>'; return; }
    var n = dstate.amode === "brief" && dstate.node ? brief.tree.get(dstate.node) : null, cr = this.crumb;   // 경로 표시 = 간략 모드(노드 필터가 걸릴 때)만
    if (!n) { cr.hidden = true; cr.innerHTML = ""; return; }
    var cx = this.scoreCtx(), s = brief.stats.of(n, cx);
    cr.hidden = false;
    cr.innerHTML = '<span class="lbl">묶음</span>' + brief.tree.chain(n).map(function (x, i) { return (i ? '<span class="sep">›</span>' : "") + '<button type="button" data-crumb="' + esc(x.path) + '"' + (x === n ? ' aria-current="true"' : "") + ">" + esc(x.name) + "</button>"; }).join("") +
      '<span class="info">' + s.items.toLocaleString() + " ITEM" + (ONEP ? "" : " · 카드 " + s.cards.toLocaleString() + "장") + (SIG ? ' · <span class="sgrec" title="SenPIA 제안(기본 기준 차이 있음 이상) ' + s.rec + '개">' + SG_CHIP + s.rec + "</span>" : " · 점수 " + fmt(s.score < 0 ? NaN : s.score)) + "</span>" + (s.chk ? '<span class="badge check">CHECK</span><b>' + s.chk + "</b>" : "") +
      '<button type="button" class="clr" data-crumb="">← 전체</button>';
  };
  TreeView.prototype.bind = function () { var store = this.deps.store, dstate = this.deps.store.data, brief = this.deps.brief, nav = this.deps.nav;
    var self = this, V = this.V;
    this.body.querySelector(".ttool").addEventListener("click", function (e) {
      var c = e.target.closest(".chip"); if (!c) return; var p = {}; p[c.dataset.tf] = !dstate[c.dataset.tf]; store.set(p);
    });
    this.body.querySelector(".tsort select").addEventListener("change", function () { store.set({ tsort: this.value }); });
    var qT; this.body.querySelector(".tq").addEventListener("input", function () { var v = this.value; clearTimeout(qT); qT = setTimeout(function () { store.set({ tq: v }); }, 200); });
    this.crumb.addEventListener("click", function (e) { var b = e.target.closest("[data-crumb]"); if (b) self.select(b.dataset.crumb); });
    this.tree.addEventListener("click", function (e) {
      var t;
      if ((t = e.target.closest("[data-tg]"))) { self.toggleOpen(t.closest(".trow").dataset.path); return; }
      if ((t = e.target.closest("[data-norm]"))) { self.normOpen[t.dataset.norm] = !self.normOpen[t.dataset.norm]; self.render(); return; }
      if ((t = e.target.closest("[data-clu]"))) { self.cluOpen[t.dataset.clu] = !self.cluOpen[t.dataset.clu]; self.render(); return; }
      var rc = e.target.closest(".wcard.rep");
      if (rc && e.target.closest(".badge, .bsplit, .dl")) return;   // 판정 배지·다운로드는 공통 처리만
      if (rc) {                                              // 대표 카드: 그 노드 선택(B 필터) → 누른 차트의 탭 → B 의 그 카드로 이동. 노드 선택이 트리를 다시 그려 카드가 빠지므로 여기서 끝까지 처리
        e.stopPropagation();
        var code = +rc.dataset.code, mc = e.target.closest("canvas, .sgx"), tb = mc && nav.tabOfCanvas(mc);
        if (dstate.node !== rc.dataset.node) self.select(rc.dataset.node);
        if (tb) nav.setTab(tb);
        nav.jump(V, true, V.B.codes.indexOf(code)); return;
      }
      if ((t = e.target.closest(".trow"))) self.select(t.dataset.path);
    });
    this.tree.addEventListener("keydown", function (e) {
      var r = e.target.closest && e.target.closest(".trow"); if (!r || e.target !== r) return;
      var rows = $$(".trow", self.tree), i = rows.indexOf(r), n = brief.tree.get(r.dataset.path), go = function (j) { if (j >= 0 && j < rows.length) { r.tabIndex = -1; rows[j].tabIndex = 0; rows[j].focus(); } };
      if (e.key === "ArrowDown") { e.preventDefault(); go(i + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); go(i - 1); }
      else if (e.key === "ArrowRight" && n && n.children.length && !self.isOpen(n)) { e.preventDefault(); self.toggleOpen(n.path); refocus(n.path); }
      else if (e.key === "ArrowLeft" && n && n.children.length && self.isOpen(n)) { e.preventDefault(); self.toggleOpen(n.path); refocus(n.path); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); self.select(n.path); refocus(n.path); }
    });
    function refocus(path) { var r = self.tree.querySelector('.trow[data-path="' + cssEsc(path) + '"]'); if (r) { $$(".trow", self.tree).forEach(function (x) { x.tabIndex = -1; }); r.tabIndex = 0; r.focus(); } }
  };
  function cssEsc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, "\\$&"); }

  /* ================= A 보기 전환 바 =================
     [전수 | 간략] + 하위 보기. 전수 = [서머리카드 | 리스트](노드 필터 없음, 항상 모든 ITEM) · 간략 = [트리 | 서머리카드](선택 노드 ITEM, 패턴차 순)
     본문 3개 중 하나만 보임: A 카드 목록(a-body) · 트리(TreeView.body) · 리스트(ListView.el). 뷰마다 하나, 상태(dstate)는 공유 */
  function AViewBar(V, deps) {
    this.V = V; this.deps = deps; var head = V.el("a-count").parentNode, self = this;
    var w = this.el = document.createElement("span"); w.className = "aview";
    w.innerHTML = '<span class="amode" role="radiogroup" aria-label="A 패널 보기">' +
      '<button type="button" role="radio" data-amode="full" title="전체 — 모든 ITEM 하나씩 (카드 · 목록)">전체</button>' +
      '<button type="button" role="radio" data-amode="brief" title="묶음 — ITEM 이름 앞부분이 같은 것끼리 묶어 보기, 고른 묶음의 ITEM 만 (트리 · 카드)">묶음</button></span>' +
      '<span class="amode asub" role="radiogroup" aria-label="하위 보기"></span>';
    if (DashStore.UNI) w.classList.add("uni");                 // 통합 보기: [전체 | 묶음] 숨김 — [카드 | 목록] 만
    head.insertBefore(w, head.querySelector(".vstat")); this.sub = w.querySelector(".asub");
    for (var tn = head.firstChild; tn; tn = tn.nextSibling) if (tn.nodeType === 3 && tn.nodeValue.trim() === "카드 서머리") { tn.nodeValue = "ITEM"; break; }   // 2026-12-09 쉬운 말: 카드 서머리 → ITEM
    w.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.amode) self.setMode(b.dataset.amode); else if (b.dataset.sub) self.setSub(b.dataset.sub);
    });
  }
  AViewBar.SUBS = {
    full: [["cards", "카드", "모든 ITEM 의 카드"], ["list", "목록", DashStore.UNI ? "ITEM 목록 — 같은 묶음끼리 모아 한 줄에 ITEM 하나 · 줄 = B 가 그 ITEM 으로 · 묶음 알약 = 그 묶음만 보기" : "모든 ITEM 목록 · 행을 누르면 B 가 그 ITEM 으로 이동"]],
    brief: [["tree", "트리", "ITEM 이름 묶음 트리 — 묶음을 누르면 그 묶음의 ITEM 만(A 카드 · B)"], ["cards", "카드", "트리에서 고른 묶음의 ITEM 카드(묶음 없으면 전체) · " + (SIG ? "유의차" : "패턴차") + " 큰 순"]]
  };
  AViewBar.prototype.subKey = function () { var dstate = this.deps.store.data; return dstate.amode === "brief" ? "bsub" : "fsub"; };
  AViewBar.prototype.flat = function () { var t = this.deps.brief && this.deps.brief.tree;      // 묶을 갈래가 없음(모든 ITEM 이 단독) → 트리 보기 숨김(2026-12-09)
    return !!t && t.root.children.every(function (c) { return c.path === ItemTree.SOLO_PATH; }); };
  AViewBar.prototype.shows = function () { var dstate = this.deps.store.data;                    // 보일 본문: "cards" | "tree" | "list"
    return dstate.amode === "brief" ? (dstate.bsub === "tree" && !this.flat() ? "tree" : "cards") : (dstate.fsub === "list" ? "list" : "cards");
  };
  AViewBar.prototype.setMode = function (m) { var store = this.deps.store;                // 전수 ↔ 간략: 노드 필터·정렬이 바뀌므로 목록 다시
    if (DashStore.UNI) m = "full";
    var p = { amode: m }; if (DashStore.SUB0) Object.assign(p, DashStore.SUB0);   // 전환할 때마다 기본 하위 보기(2026-12-18)
    store.set(p);
  };
  AViewBar.prototype.setSub = function (s) { var store = this.deps.store;                 // 하위 보기: 목록(필터·정렬)은 그대로, 본문만 바꿈
    var p = {}; p[this.subKey()] = s; store.set(p);
  };
  AViewBar.prototype.apply = function () { var dstate = this.deps.store.data;
    var V = this.V, s = this.shows(), cur = dstate[this.subKey()], flat = this.flat();
    if (flat && dstate.amode === "brief") cur = "cards";
    $$(".amode:not(.asub) button", this.el).forEach(function (x) { x.setAttribute("aria-checked", String(x.dataset.amode === dstate.amode)); });
    this.sub.innerHTML = AViewBar.SUBS[dstate.amode].filter(function (t) { return !(flat && t[0] === "tree"); }).map(function (t) { return '<button type="button" role="radio" data-sub="' + t[0] + '" aria-checked="' + (t[0] === cur) + '" title="' + t[2] + '">' + t[1] + "</button>"; }).join("");
    this.sub.hidden = this.sub.children.length < 2;            // 고를 것이 하나뿐이면(묶음 · 갈래 없음) 하위 전환 숨김
    V.T.aBody.hidden = s !== "cards"; V.T.body.hidden = s !== "tree"; V.L.el.hidden = s !== "list";
    V.T.applyMode(); V.T.renderCrumb();
    if (s === "list") V.L.render();
    if (s === "cards") { V.A.layout(); setTimeout(function () { V.A.layout(); }, 0); }   // 숨겨졌던 목록: 크기 다시 재고 그림
  };

  /* ================= 리스트(전수 · 리스트) =================
     모든 ITEM 한 줄씩(partition 여러 개여도 한 행). 순서 = B 카드 목록 순서(같은 정렬 · 검색 · Check+ 필터). 가상 스크롤(보이는 행만 만듦)
     열: 순번 · ITEM · 판정(눌러서 변경, 카드와 같은 선택기) · 패턴차 · 평균 · diff 막대(간략 트리와 같은 그림, ITEM 하나). 행 누름/Enter = B 를 그 ITEM 첫 카드로 */
  function ListView(V, deps) {
    this.V = V; this.deps = deps; this.items = new Int32Array(0); this.pool = new Map(); this.cur = -1; this.dirty = true;
    this.sel = new Set(); this.anchor = -1; this.sig0 = ""; this.dragged = false;   // 여러 개 선택(ITEM 번호) · 범위의 기준 ITEM · 보기 조건 서명
    var aBody = V.el("a-body"), el = this.el = document.createElement("div"); el.className = "lview"; el.hidden = true; el.id = V.pre + "a-listv";
    el.innerHTML = '<div class="ltool"><input type="search" class="lq" placeholder="ITEM 검색" aria-label="ITEM 고급 검색"' +
      ' title="AND = &quot;,&quot; 또는 &quot;&amp;&quot;, OR = &quot;@&quot; 또는 &quot;|&quot; (AND 가 먼저 묶임). 사이드바 항목 검색과 같은 값 · B 패널에도 적용"><span class="lcnt" role="status"></span></div>' +
      '<div class="lhint"></div>' +
      '<div class="lrow lhead" aria-hidden="true"><span class="ln">#</span><span>ITEM' + (DashStore.UNI ? " <small>묶음 · 이름</small>" : "") + '</span><span>검토</span><span class="lsc">' + (SIG ? "유의차" : "패턴차") + '</span><span class="lmn" title="이탈 = gB ±1σ 밖으로 나간 slot_x 구간 수 / 전체 구간 (오른쪽 diff 그림의 주홍 막대 수)">이탈</span><span>diff (gA − gB)</span></div>' +
      '<div class="lscroll" role="listbox" aria-multiselectable="true" aria-label="ITEM 목록"><div class="linner"></div><p class="vempty" hidden>검색 결과 없음</p></div>' +
      '<div class="lbar" hidden role="toolbar" aria-label="여러 ITEM 한 번에 검토"></div>';
    aBody.parentNode.insertBefore(el, aBody.nextSibling);
    this.q = el.querySelector(".lq"); this.cnt = el.querySelector(".lcnt"); this.hint = el.querySelector(".lhint");
    this.sc = el.querySelector(".lscroll"); this.inner = el.querySelector(".linner"); this.empty = el.querySelector(".vempty"); this.bar = el.querySelector(".lbar");
    this.bind();
  }
  ListView.ROW_H = 30; ListView.OV = 6;                        // 행 높이 · 여유 행
  ListView.GAP = 6;                                            // 통합 보기: 묶음 사이 틈(px)
  /* ---- 여러 개 선택 · 한 번에 검토(2026-12-19). ListView.MULTI = false 면 이전(한 줄씩) ----
     고르기: 누른 채 훑기 · Shift 클릭(범위) · Ctrl 클릭(하나씩) · Shift+↑↓ · Ctrl+A. 그냥 클릭 · ↑↓ = 선택 해제 + 이전처럼 그 ITEM 으로.
     적용 대상(target): 고른 줄이 있으면 고른 것, 없고 묶음만 보는 중이면 지금 보이는 그 묶음 전체, 둘 다 아니면 없음 → 아래 막대(.lbar)가 대상과 개수를 보여 줌.
     적용: 막대의 단추(둘 다) · 단축키 1 / 2 / 3(고른 줄이 있을 때만 — 묶음 전체는 단추로만). 줄의 검토 단추는 늘 그 줄만.
     지금 목록에 보이는 줄에만 적용: 정렬 · 검색 · 묶음 보기 · 단계가 바뀌면 선택 해제, 줄이 빠지기만 하면(검토해서 사라짐) 남은 것만 유지 */
  ListView.MULTI = true;
  ListView.ST = [["pending", "○", "1"], ["check", "⚑", "2"], ["pass", "✓", "3"]];
  ListView.prototype.indexOfK = function (k) { for (var i = 0, a = this.items; i < a.length; i++) if (a[i] === k) return i; return -1; };
  ListView.prototype.target = function () {                    // → { ks, mode: "sel" | "fam" } | null
    if (!ListView.MULTI) return null; var a = this.items, sel = this.sel;
    if (sel.size) { var ks = []; for (var i = 0; i < a.length; i++) if (sel.has(a[i])) ks.push(a[i]); return ks.length ? { ks: ks, mode: "sel" } : null; }
    var node = DashStore.UNI ? this.deps.store.data.node : ""; return node && a.length ? { ks: Array.from(a), mode: "fam", fam: node } : null;
  };
  ListView.prototype.paintSel = function () { var sel = this.sel; this.pool.forEach(function (r) { var on = sel.has(+r.dataset.k); r.classList.toggle("msel", on); if (on) r.setAttribute("aria-selected", "true"); else if (!r.classList.contains("cur")) r.setAttribute("aria-selected", "false"); }); this.syncBar(); };
  ListView.prototype.selClear = function () { if (!this.sel.size) return; this.sel.clear(); this.paintSel(); };
  ListView.prototype.selRange = function (i0, i1, base) {     // 줄 i0..i1(양 끝 포함)을 고름. base = 더할 바탕(Ctrl 훑기 · Ctrl+Shift), 없으면 바꿔치기
    var a = this.items, lo = Math.max(0, Math.min(i0, i1)), hi = Math.min(a.length - 1, Math.max(i0, i1)), s = new Set(base || []);
    for (var i = lo; i <= hi; i++) s.add(a[i]); this.sel = s; this.paintSel();
  };
  ListView.prototype.syncBar = function () { var b = this.bar; if (!b) return; var t = this.target();
    if (!t) { if (!b.hidden) { b.hidden = true; b.innerHTML = ""; } return; }
    var h = t.mode === "sel" ? '<b class="n">' + t.ks.length.toLocaleString() + "개</b><span>선택</span>"
      : '<span class="pl" style="--fh:' + TreeView.hue(t.fam) + '">' + esc(t.fam) + '</span><span>묶음 전체</span><b class="n">' + t.ks.length.toLocaleString() + "개</b>";
    h += '<span class="lab">한 번에 검토</span>' + ListView.ST.map(function (x) { return '<button type="button" class="bt ' + x[0] + '" data-apply="' + x[0] + '" title="' + (t.mode === "sel" ? "고른 " : "지금 보이는 이 묶음 ") + t.ks.length.toLocaleString() + "개를 " + StatusStore.LABEL[x[0]] + " 로" + (t.mode === "sel" ? " (단축키 " + x[2] + ")" : "") + '"><i>' + x[1] + "</i>" + StatusStore.LABEL[x[0]] + (t.mode === "sel" ? "<kbd>" + x[2] + "</kbd>" : "") + "</button>"; }).join("");
    h += '<span class="sp"></span>' + (t.mode === "sel" ? '<button type="button" class="x" data-apply="" title="선택 해제 (Esc)">선택 해제<kbd>Esc</kbd></button>' : '<span class="lab">줄을 고르면 고른 것에만 적용</span>');
    b.hidden = false; b.innerHTML = h; b.dataset.mode = t.mode;
  };
  ListView.prototype.apply = function (s) {                   // 대상 전부를 s 로 — 저장 · 기록 1묶음 · 화면 1번 · 알림(되돌리기 = Z 한 번)
    var t = this.target(); if (!t || !StatusStore.RANK.hasOwnProperty(s)) return 0;
    var status = this.deps.status, history = this.deps.history, toast = this.deps.toast, g = history ? history.gid() : 0;
    var n = t.ks.length, i0 = this.indexOfK(t.ks[0]), ch = status.setPairs(t.ks.map(function (k) { return [k, s]; }), g);   // 동기: 이 안에서 목록 재구성까지 끝남
    if (toast) toast.show(JudgeShortcut.MSG.many(n, ch, s), 2600);
    if (t.mode === "fam" && !this.items.length && !this.el.hidden) this.deps.store.set({ node: "" });           // 묶음 전체가 목록에서 빠짐 → 묶음만 보기 해제
    else if (!this.el.hidden && this.items.length) this.reveal(Math.max(0, Math.min(this.items.length - 1, i0)), true);   // 키보드가 이어지게 그 자리 줄에 포커스
    return ch;
  };
  ListView.prototype.rowAtY = function (clientY) {            // 화면 y → 줄 번호(틈은 아래 줄로, 범위 밖은 끝 줄)
    var y = clientY - this.inner.getBoundingClientRect().top, n = this.items.length; if (!n) return -1;
    if (!this.tops) return Math.max(0, Math.min(n - 1, Math.floor(y / ListView.ROW_H)));
    var T = this.tops, lo = 0, hi = n; while (lo < hi) { var md = (lo + hi) >> 1; if (T[md] + ListView.ROW_H > y) hi = md; else lo = md + 1; }
    return Math.max(0, Math.min(n - 1, lo));
  };
  ListView.prototype.reveal = function (i, focus) {           // B 는 그대로 두고 줄 i 만 보이게(+ 포커스) — 고르기 동작용
    if (i < 0 || i >= this.items.length) return; var top = this.top(i), H = this.sc.clientHeight;
    if (top < this.sc.scrollTop) this.sc.scrollTop = top; else if (top + ListView.ROW_H > this.sc.scrollTop + H) this.sc.scrollTop = top + ListView.ROW_H - H;
    this.update(); var r = this.pool.get(i); if (focus && r) { this.pool.forEach(function (x) { x.tabIndex = -1; }); r.tabIndex = 0; r.focus({ preventScroll: true }); }
  };
  ListView.prototype.top = function (i) { return this.tops ? this.tops[i] : i * ListView.ROW_H; };
  /* 통합 보기(2026-12-19): 카드 순서(지금 정렬) 그대로 두되 같은 묶음끼리 모음 — 묶음 순서 = 그 묶음에서 가장 앞선 ITEM 순, 묶음 안 = 정렬 순.
     행 위치는 묶음 사이 틈 때문에 고르지 않음 → tops[i](행 i 의 위 · tops[n] = 전체 높이) · fl[i] = 1 묶음 첫 줄 | 2 묶음 끝 줄 */
  ListView.prototype.group = function (a) {
    var by = new Map(), ord = [], out = [], i, n = a.length;
    for (i = 0; i < n; i++) { var f = Fam.of(a[i]) || "\u0000" + a[i], g = by.get(f); if (!g) { g = []; by.set(f, g); ord.push(g); } g.push(a[i]); }
    var tops = new Int32Array(n + 1), fl = new Uint8Array(n), y = 0, x = 0;
    ord.forEach(function (g, gi) { if (gi) y += ListView.GAP; g.forEach(function (k, j) { out.push(k); fl[x] = (j === 0 ? 1 : 0) | (j === g.length - 1 ? 2 : 0); tops[x++] = y; y += ListView.ROW_H; }); });
    tops[n] = y; this.tops = tops; this.fl = fl; return out;
  };
  ListView.prototype.render = function () { var dstate = this.deps.store.data, cardOrder = this.deps.order;                  // 목록 다시(필터·정렬·검색이 바뀜). 숨겨져 있으면 보일 때 함
    if (this.el.hidden) { this.dirty = true; return; } this.dirty = false;
    var codes = this.V.codes || [], seen = new Uint8Array(NM), a = [];
    for (var i = 0; i < codes.length; i++) { var k = (codes[i] / NP) | 0; if (!seen[k]) { seen[k] = 1; a.push(k); } }
    if (DashStore.UNI) a = this.group(a); else { this.tops = null; this.fl = null; }
    if (ListView.MULTI && this.sel.size) {                     // 선택은 '줄이 빠지기만 한' 다시 그리기에서만 유지(남은 것만). 정렬 · 검색 · 묶음 보기가 바뀌거나 새 줄이 생기면 해제
      var sg = [dstate.sort, dstate.q, dstate.node].join("\u0001"), old = new Set(this.items), keep = sg === this.sig0, ns = new Set();
      for (var q = 0; keep && q < a.length; q++) { if (!old.has(a[q])) keep = false; else if (this.sel.has(a[q])) ns.add(a[q]); }
      this.sel = keep ? ns : new Set(); }
    this.sig0 = [dstate.sort, dstate.q, dstate.node].join("\u0001");
    this.items = Int32Array.from(a);
    if (this.q !== document.activeElement && this.q.value !== (dstate.q || "")) this.q.value = dstate.q || "";
    var Q = cardOrder.query();
    this.cnt.textContent = a.length.toLocaleString() + (Q.empty() ? "개" : " / " + NM.toLocaleString() + "개");
    this.hint.title = Q.empty() ? "AND 가 먼저 묶임 — 예: temp10,DC10|YIELD = (temp10 그리고 DC10) 또는 YIELD" : "";
    this.hint.innerHTML = Q.empty() ? "AND <b>,</b> <b>&amp;</b> · OR <b>@</b> <b>|</b>"
      : "검색: " + esc(Q.describe());
    this.inner.style.height = this.top(a.length) + "px"; this.empty.hidden = a.length > 0;
    this.clear(); this.update(); this.syncBar();
  };
  ListView.prototype.refresh = function () { if (this.el.hidden) return; if (this.dirty) { this.render(); return; } this.clear(); this.update(); };   // 판정·점수·diff 다시
  ListView.prototype.clear = function () { this.pool.forEach(function (r) { r.remove(); }); this.pool.clear(); };
  ListView.prototype.update = function () {                  // 보이는 행 ± 여유만 만듦(포커스 행은 유지)
    var st = this.sc.scrollTop, H = this.sc.clientHeight || 400, n = this.items.length, self = this, act = document.activeElement;
    var i0 = Math.max(0, Math.floor(st / ListView.ROW_H) - ListView.OV), i1 = Math.min(n, Math.ceil((st + H) / ListView.ROW_H) + ListView.OV);
    if (this.tops) { var T = this.tops, lo = 0, hi = n; while (lo < hi) { var md = (lo + hi) >> 1; if (T[md] + ListView.ROW_H > st) hi = md; else lo = md + 1; } i0 = Math.max(0, lo - ListView.OV);   // 틈이 있어 이분 탐색
      lo = i0; hi = n; while (lo < hi) { md = (lo + hi) >> 1; if (T[md] >= st + H) hi = md; else lo = md + 1; } i1 = Math.min(n, lo + ListView.OV); }
    this.pool.forEach(function (r, i) { if ((i < i0 || i >= i1) && r !== act && !r.contains(act)) { r.remove(); self.pool.delete(i); } });
    for (var i = i0; i < i1; i++) if (!this.pool.has(i)) { var r = this.row(i); this.inner.appendChild(r); this.pool.set(i, r); this.drawDiff(r.querySelector("canvas"), this.items[i]); }
  };
  ListView.prototype.row = function (i) { var status = this.deps.status;
    var k = this.items[i], mm = M.metrics[k], st = status.of(k), r = document.createElement("div");
    r.className = "lrow" + (k === this.cur ? " cur" : ""); r.setAttribute("role", "option"); r.setAttribute("aria-selected", String(k === this.cur)); r.tabIndex = -1;
    r.dataset.i = i; r.dataset.k = k; r.style.top = this.top(i) + "px";
    if (this.sel.has(k)) { r.className += " msel"; r.setAttribute("aria-selected", "true"); }
    var nmH = esc(mm.key), fam = this.fl ? Fam.of(k) : "";
    if (fam) { var fb = this.fl[i], on = this.deps.store.data.node === fam; r.className += " lf" + (fb & 1 ? " lf1" : "") + (fb & 2 ? " lfz" : ""); r.style.setProperty("--fh", TreeView.hue(fam));
      nmH = '<button type="button" class="lfp' + (on ? " on" : "") + '" data-fam="' + esc(fam) + '" tabindex="-1" title="' + (on ? "묶음 골라 보기 해제 — 전체 ITEM 으로" : "이 묶음만 보기 — A(카드 · 목록) · B 가 묶음 " + esc(fam) + " 의 ITEM 만") + '">' + esc(fam) + '</button><span class="lfr">' + esc(Fam.rest(k)) + "</span>"; }
    r.innerHTML = '<span class="ln">' + (i + 1).toLocaleString() + '</span><span class="lnm' + (fam ? " lchip" : "") + '" title="' + esc(mm.key) + '">' + nmH + "</span>" +
      '<span><button type="button" class="badge ' + st + '" data-st="' + k + '" tabindex="-1" aria-label="' + esc(mm.key) + " 검토 " + StatusStore.LABEL[st] + '" title="검토' + CardTemplate.JUDGE_TIP + '">' + StatusStore.btnIn(st) + "</button></span>" +
      (SIG ? '<span class="lsc" title="' + esc(SIG.lineText(k, SL)) + '">' + sigIc(SL.vd[k]) + (SL.vd[k] ? SIG.times(SL.best[k], 1) : "–") + "</span>" : '<span class="lsc">' + fmt(mm.score) + "</span>") + '<span class="lmn">…</span><canvas class="ldiff" aria-hidden="true"></canvas>';   // 이탈 = drawDiff 가 채움(그림과 같은 값)
    return r;
  };
  ListView.prototype.diffOf = function (k) { var dstate = this.deps.store.data, brief = this.deps.brief;                 // ITEM 하나의 구간 diff → NodeDiff.draw 가 받는 모양. 데이터 전 = null("…", 묶음이 오면 refresh)
    var it = brief.ndiff.item(k, dstate.part); if (!it || it.none) return it;
    var nb = it.d.length, out = 0, has = 0, mx = 0;
    for (var j = 0; j < nb; j++) if (it.d[j] === it.d[j]) { has++; if (Math.abs(it.d[j]) >= it.a[j]) out++; mx = Math.max(mx, Math.abs(it.d[j])); }
    return { d: it.d, a: it.a, nb: nb, items: 1, out: out, has: has, mx: mx };
  };
  ListView.prototype.drawDiff = function (cv, k) { var brief = this.deps.brief;
    var D = this.diffOf(k); brief.ndiff.draw(cv, D);
    var mn = cv.parentNode && cv.parentNode.querySelector(".lmn");   // 2026-12-09 "평균" → "이탈": 주홍 막대 수 / 구간 수(0 = 흐리게), 도움말 = 최대 막대
    if (mn) { if (!D) { mn.textContent = "…"; mn.className = "lmn"; mn.title = ""; }
      else if (D.none || !D.has) { mn.textContent = "–"; mn.className = "lmn z"; mn.title = "구간 diff 를 계산할 수 없음"; }
      else { var mi = 0; for (var j = 0; j < D.nb; j++) if (D.d[j] === D.d[j] && Math.abs(D.d[j]) > Math.abs(D.d[mi] === D.d[mi] ? D.d[mi] : 0)) mi = j;
        var mxv = D.d[mi] === D.d[mi] ? D.d[mi] : 0;
        mn.innerHTML = "<b>" + D.out + "</b><i>/" + D.has + "</i>"; mn.className = "lmn" + (D.out ? "" : " z");
        mn.title = "gB ±1σ 밖 구간 " + D.out + " / " + D.has + " · 최대 " + (mxv > 0 ? "+" : mxv < 0 ? "−" : "") + Math.abs(mxv).toFixed(1) + "σ (" + (mxv >= 0 ? GR[0] + " 높음" : GR[0] + " 낮음") + ")"; } }
    if (D && !D.none) cv.title = "slot_x " + D.nb + "구간별 gA − gB (가운데 선 = gB 기준, ÷σ, 위 = gA 높음 · 아래 = 낮음, 끝까지 = ±" + NodeDiff.FULL + "σ) · 주홍 = gB ±1σ 밖 " + D.out + " / " + D.has + "구간";
  };
  ListView.prototype.go = function (i, focus) { var nav = this.deps.nav;              // i 번째 ITEM 선택 → 보이게 스크롤 · B 를 그 ITEM 첫 카드로 이동
    if (i < 0 || i >= this.items.length) return; var k = this.items[i], V = this.V;
    var sel0 = this.sel;
    this.cur = k; this.pool.forEach(function (r) { var on = +r.dataset.k === k; r.classList.toggle("cur", on); r.setAttribute("aria-selected", String(on || sel0.has(+r.dataset.k))); });
    var top = this.top(i), H = this.sc.clientHeight; if (top < this.sc.scrollTop) this.sc.scrollTop = top; else if (top + ListView.ROW_H > this.sc.scrollTop + H) this.sc.scrollTop = top + ListView.ROW_H - H;
    this.update(); var r = this.pool.get(i); if (focus && r) { this.pool.forEach(function (x) { x.tabIndex = -1; }); r.tabIndex = 0; r.focus({ preventScroll: true }); }
    for (var j = 0, c = V.B.codes; j < c.length; j++) if (((c[j] / NP) | 0) === k) { nav.jump(V, true, j); break; }
  };
  ListView.prototype.bind = function () { var sidebar = this.deps.sidebar;
    var self = this, qT;
    this.q.addEventListener("input", function () { var v = this.value; clearTimeout(qT); qT = setTimeout(function () { sidebar.setQuery(v); }, 200); });
    this.sc.addEventListener("scroll", function () { self.update(); }, { passive: true });
    if ("ResizeObserver" in window) new ResizeObserver(function () { if (!self.el.hidden) self.update(); }).observe(this.sc);
    this.inner.addEventListener("click", function (e) {
      if (e.target.closest(".badge, .bsplit")) return;        // 판정 선택기는 공통 처리
      var fp = e.target.closest(".lfp"); if (fp) { var st0 = self.deps.store; st0.set({ node: st0.data.node === fp.dataset.fam ? "" : fp.dataset.fam }); return; }   // 묶음 알약 = 그 묶음만 보기(다시 누르면 해제)
      var r = e.target.closest(".lrow"); if (!r) return; var i = +r.dataset.i;
      if (ListView.MULTI) {
        if (self.dragged) { self.dragged = false; return; }                        // 훑기 끝의 클릭은 버림
        if (e.shiftKey) { var a0 = self.indexOfK(self.anchor); if (a0 < 0) a0 = self.indexOfK(self.cur); if (a0 < 0) a0 = i; self.selRange(a0, i, e.ctrlKey || e.metaKey ? self.sel : null); self.reveal(i, true); return; }   // 범위(기준 줄 ~ 이 줄)
        if (e.ctrlKey || e.metaKey) { var k = self.items[i], s2 = new Set(self.sel); if (s2.has(k)) s2.delete(k); else s2.add(k); self.sel = s2; self.anchor = k; self.paintSel(); self.reveal(i, true); return; }   // 하나씩 더하기 / 빼기
        self.anchor = self.items[i]; self.selClear();
      }
      self.go(i, true);
    });
    if (ListView.MULTI) {
      this.bar.addEventListener("click", function (e) { var b = e.target.closest("[data-apply]"); if (!b) return; if (b.dataset.apply) self.apply(b.dataset.apply); else self.selClear(); });
      /* 누른 채 훑기: 세로로 4px 넘게 움직이면 시작(그 전에는 보통 클릭). 훑는 동안 B 는 움직이지 않음 · 위아래 끝에 닿으면 저절로 스크롤 */
      this.inner.addEventListener("mousedown", function (e) {
        if (e.button !== 0 || e.target.closest(".badge, .bsplit, .lfp, button, select, input, a")) return; var r0 = e.target.closest(".lrow"); if (!r0) return;
        if (e.shiftKey) e.preventDefault();                                         // Shift 클릭이 글자를 긁지 않게
        var i0 = +r0.dataset.i, y0 = e.clientY, on = false, base = e.ctrlKey || e.metaKey ? new Set(self.sel) : null, lastY = y0, raf = 0;
        var pick = function () { var i1 = self.rowAtY(lastY); if (i1 >= 0) self.selRange(i0, i1, base); };
        var tick = function () { raf = 0; if (!on) return; var R = self.sc.getBoundingClientRect(), d = lastY < R.top + 24 ? -Math.ceil((R.top + 24 - lastY) / 3) - 4 : lastY > R.bottom - 24 ? Math.ceil((lastY - R.bottom + 24) / 3) + 4 : 0;
          if (d) { var st = self.sc.scrollTop; self.sc.scrollTop = st + d; if (self.sc.scrollTop !== st) { self.update(); pick(); } raf = requestAnimationFrame(tick); } };
        var move = function (ev) { lastY = ev.clientY;
          if (!on) { if (Math.abs(lastY - y0) < 4) return; on = true; self.dragged = true; self.el.classList.add("lsel-drag"); var gs = window.getSelection && window.getSelection(); if (gs && gs.removeAllRanges) gs.removeAllRanges(); self.anchor = self.items[i0]; }
          ev.preventDefault(); pick(); if (!raf) raf = requestAnimationFrame(tick); };
        var up = function (ev) { document.removeEventListener("mousemove", move, true); document.removeEventListener("mouseup", up, true); if (raf) cancelAnimationFrame(raf);
          if (!on) return; on = false; self.el.classList.remove("lsel-drag"); var i1 = self.rowAtY(ev.clientY); self.reveal(i1 < 0 ? i0 : i1, true);
          setTimeout(function () { self.dragged = false; }, 0); };                    // 줄 밖에서 뗀 경우 클릭이 오지 않으므로 여기서도 풂
        document.addEventListener("mousemove", move, true); document.addEventListener("mouseup", up, true);
      });
    }
    this.inner.addEventListener("keydown", function (e) {
      var r = e.target.closest && e.target.closest(".lrow"); if (!r || e.target !== r) return; var i = +r.dataset.i;
      var d = { ArrowDown: 1, ArrowUp: -1, PageDown: 15, PageUp: -15 }[e.key];
      if (ListView.MULTI) {
        if ((e.ctrlKey || e.metaKey) && e.code === "KeyA") { e.preventDefault(); self.anchor = self.items[i]; self.selRange(0, self.items.length - 1, null); return; }   // 지금 목록 전부
        if (d && e.shiftKey) { e.preventDefault(); var j = Math.max(0, Math.min(self.items.length - 1, i + d)), a1 = self.indexOfK(self.anchor); if (a1 < 0) { a1 = i; self.anchor = self.items[i]; } self.selRange(a1, j, null); self.reveal(j, true); return; }   // 범위 넓히기 / 줄이기
        if (d || e.key === "Home" || e.key === "End") { self.selClear(); self.anchor = -1; }
      }
      if (d) { e.preventDefault(); self.go(Math.max(0, Math.min(self.items.length - 1, i + d)), true); }
      else if (e.key === "Home" || e.key === "End") { e.preventDefault(); self.go(e.key === "Home" ? 0 : self.items.length - 1, true); }
      else if (e.key === "Enter") { e.preventDefault(); self.go(i, true); }
    });
  };

  /* ================= 갱신 연결 — 저장소 이벤트 → 화면 갱신 =================
     상태를 바꾼 쪽은 화면을 모른다. change(바뀐 키) → 작업 표(ACTIONS) → 큰 작업이 작은 작업을 포함하게 정리 → ORDER 순서로 1번씩.
     새 상태 키를 추가하면 ACTIONS 한 줄만 고친다 */
  function Refresher(bus, deps) { this.deps = deps;
    this.stats = []; this.dataT = 0;
    bus.on("change", this.onChange.bind(this), "Refresher"); bus.on("exclusion", this.onExclusion.bind(this), "Refresher"); bus.on("selection", this.onSelection.bind(this), "Refresher");
    bus.on("status", this.onStatus.bind(this), "Refresher"); bus.on("bundle", this.onBundle.bind(this), "Refresher");
  }
  Refresher.ACTIONS = { q: ["rebuild"], sort: ["rebuild"], part: ["rebuild"], node: ["rebuild"], amode: ["sortUI", "rebuild", "aview"], fsub: ["aview"], bsub: ["aview"],
    scale: ["legend", "refresh"], mode: ["legend", "refresh"], dmap: ["legend", "relayoutB", "refreshA"], dplot: ["relayoutB"], fac: ["refresh"], af: ["refresh"], tab: ["tab"],
    tchk: ["treeMode"], tfold: ["treeMode"], tclu: ["treeMode"], tsort: ["treeMode"], tq: ["treeMode"], topen: ["treeRender"] };
  Refresher.ORDER = ["sortUI", "legend", "tab", "rebuild", "relayoutB", "refreshA", "refresh", "aview", "treeMode", "treeRender"];
  Refresher.RUN = {
    sortUI: function () { var sidebar = this.deps.sidebar; sidebar.syncSortUI(); },
    legend: function () { var tabBar = this.deps.tabBar; tabBar.legendAll(); },
    tab: function () { var tabBar = this.deps.tabBar, views = this.deps.views; RK.applyGrid("b"); views.each(function (W) { tabBar.render(W); W.B.clear(); W.B.layout(); }); },
    rebuild: function () { var views = this.deps.views; views.rebuildAll(); },
    relayoutB: function () { var views = this.deps.views; views.each(function (W) { W.B.clear(); W.B.layout(); }); },
    refreshA: function () { var views = this.deps.views; views.each(function (W) { W.A.refresh(); }); },   // A 카드 틀 다시(둘째 맵 gB ↔ DIFF)
    refresh: function () { var views = this.deps.views; views.refreshAll(); },
    aview: function () { var views = this.deps.views; views.each(function (W) { W.AV.apply(); }); },
    treeMode: function () { var views = this.deps.views; views.each(function (W) { W.T.applyMode(); }); },
    treeRender: function () { var views = this.deps.views; views.each(function (W) { W.T.render(); }); }
  };
  Refresher.prototype.onChange = function (e) {
    var want = {}; Object.keys(e.keys).forEach(function (k) { (Refresher.ACTIONS[k] || []).forEach(function (a) { want[a] = true; }); });
    if (want.rebuild) delete want.refresh;                     // 목록 재구성이 카드를 다시 채움
    if (want.tab) delete want.relayoutB;                       // 탭 작업이 B 재배치를 포함
    Refresher.ORDER.forEach(function (a) { if (want[a]) Refresher.RUN[a].call(this); }, this);
  };
  Refresher.prototype.onExclusion = function (e) { var painter = this.deps.painter, toolbar = this.deps.toolbar, views = this.deps.views;
    if (e.k === null) { views.refreshAll(); return; }
    var k = e.k; painter.redraw(function (kk) { return kk === k; });
    views.each(function (V) { toolbar.render(V); if (V.T) V.T.repaint(); });   // 제외 초기화 개수 · 간략 트리 diff 막대
  };
  Refresher.prototype.onSelection = function (e) { var painter = this.deps.painter, toolbar = this.deps.toolbar, views = this.deps.views;
    if (e.all) views.refreshAll(); else { var k = e.k; painter.redraw(function (kk) { return kk === k; }); }
    toolbar.renderAll();                                       // 도구 상자 "선택 해제" 활성
  };
  // 판정 변경 = 분석(PASS 빠짐) · Check + · Pass + 목록이 바뀜 → 모든 마운트 뷰 재구성(스크롤 유지). 트리 · 경로 표시는 DashView.rebuild 가 함
  Refresher.prototype.onStatus = function (e) { var views = this.deps.views;
    if (e && e.more) return;                                   // 여러 개를 한 번에 바꾸는 중 — 마지막 알림에서 1번만
    this.stats.forEach(function (f) { f(); });                 // 요약 통계 · Check + · Pass + 개수
    views.rebuildShown(true);
  };
  Refresher.prototype.onBundle = function (e) { var brief = this.deps.brief, cardOrder = this.deps.order, dstate = this.deps.store.data, painter = this.deps.painter, views = this.deps.views, pace = this.deps.pace;                // 묶음이 풀림: 그 묶음 metric 의 화면 카드 + 간략 점수·맵(모아서 400ms 뒤 한 번)
    var b = e.b; painter.redraw(function (kk) { return bundleOf(kk) === b; });
    function stale() { return !SIG && dstate.amode === "brief" && !brief.score.hasPs && cardOrder.crank.ver !== brief.score.ver; }   // 간략 + 점수를 계산하는 데이터(ps 없음) + 순위가 낡음
    function rerank() { if (stale()) views.rebuildAll(true); }  // 실행 때 다시 확인(그 사이 다른 재구성이 순위를 갱신했으면 생략)
    clearTimeout(this.dataT); this.dataT = setTimeout(function () {
      if (stale()) { if (pace.busy()) pace.defer(rerank); else rerank(); return; }   // 키 판정 연속 중이면 순서를 바꾸지 않고 끝난 뒤 한 번
      views.each(function (V) { V.keepFocus(function () { if (V.T) V.T.render(true); if (V.L) V.L.refresh(); }); });   // 트리 점수 · 리스트 diff 막대 "…" → 실제(대표 카드 포커스 유지)
    }, 400);
  };

  /* ================= 셸 계약 ================= */
  /* ================= 구성 루트 =================
     생성 순서 = 이벤트 리스너 등록 순서(저장소 → 판정 기록(StatusHistory) → 캐시 무효화 리스너(AutoFilter · EcdfModel) → … → 간략 집계 버전(StatusVersions, BriefModel 안) → Refresher 마지막) · 문서 리스너 순서도 원래대로.
     클래스는 생성자 deps 로만 의존을 받는다. 생성 순서상 뒤에 만들어지는 의존(순환: 목록 ↔ 간략 · 그리기 ↔ 뷰 · 뷰 ↔ 도구)은 끝에서 deps 로 연결 */
  function DashApp() {
    var bus = new Emitter(), store = new DashStore(DashStore.KEY, bus), dstate = store.data;   // dstate = 읽기 별칭(쓰기는 저장소 메서드로만)
    if (ONEP) store.forItemMode();
    var status = new StatusStore(store, bus);
    var history = new StatusHistory(status, bus);                // 판정 기록 — Refresher 보다 먼저 버스 등록(기록 → 화면)
    RK.dstate = dstate;
    RK.onSave(function () { localStorage.setItem(DashStore.KEY, JSON.stringify(dstate)); });
    var palette = new Palette(), theme = new ThemeColors();
    var loader = new ChunkLoader(C, MXG, waiters, raw, PEND, PEND_N), data = new DataStore(loader, bus), frameIndex = new FrameIndex(data, { store: store });
    var excl = new ExclusionStore(store, function () { return data.F; }, bus);
    var autoFilter = new AutoFilter(excl, bus);
    var selection = new SelectionStore(function () { return data.F; }, bus);
    var values = new ValueModel({ autoFilter: autoFilter, data: data, excl: excl, frameIndex: frameIndex, palette: palette, store: store, theme: theme });
    var fits = new FitModel({ data: data, frameIndex: frameIndex });
    var kit = new CanvasKit({ theme: theme });
    var style = new PlotStyle({ theme: theme });
    var binning = new Binner({ frameIndex: frameIndex });
    var bands = new BandModel({ binning: binning, data: data, frameIndex: frameIndex });
    var diffs = new DiffModel({ autoFilter: autoFilter, binning: binning, data: data, excl: excl, frameIndex: frameIndex, store: store });
    var ecdfs = new EcdfModel(bus, { data: data, excl: excl });
    var ecdfHit = new EcdfHitTest({ data: data, excl: excl });
    var renderers = new RendererRegistry().add("grid", new GridRenderer({ data: data, excl: excl, frameIndex: frameIndex, kit: kit, selection: selection, store: store, theme: theme, values: values })).add("sc", new ScatterRenderer({ autoFilter: autoFilter, bands: bands, data: data, excl: excl, fits: fits, frameIndex: frameIndex, selection: selection, store: store, style: style, theme: theme })).add("sd", new DiffRenderer({ diffs: diffs, frameIndex: frameIndex, selection: selection, store: store, style: style, theme: theme })).add("ec", new EcdfRenderer({ autoFilter: autoFilter, ecdfs: ecdfs, selection: selection, store: store, style: style, theme: theme }));
    var images = new ImageCache(renderers, { excl: excl, kit: kit, selection: selection, theme: theme });
    var counters = new Counters();
    var painter = new CardPainter(images, renderers, { data: data, kit: kit }), scheduler = new DrawScheduler(function (cv) { painter.draw(cv); }, {});
    data.isPinned = function (b) { return painter.live().some(function (el) { return bundleOf(+el.dataset.mk) === b; }); };   // 화면에 보이는 카드의 묶음은 유지
    painter.sch = scheduler;
    var cardOrder = new CardOrder({ status: status, store: store }), cardTpl = new CardTemplate(cardOrder, { autoFilter: autoFilter, data: data, excl: excl, selection: selection, status: status, store: store, values: values }), cardFill = new CardFiller(cardTpl, { counters: counters, data: data, frameIndex: frameIndex, store: store });
    var views = new ViewRegistry({ counters: counters, data: data, filler: cardFill, focus: new FocusKeeper(), order: cardOrder, painter: painter, scheduler: scheduler, status: status, store: store });
    var pace = new JudgePace();                                  // 키 판정 연속 작업 표시(JudgeShortcut) → 재정렬 미룸(Refresher)
    var tabBar = new TabBar({ store: store, views: views });
    var toolbar = new PlotToolbar({ excl: excl, selection: selection, store: store, views: views });
    var picker = new StatusPicker(status);
    var downloader = new CardDownloader(function (cv) { painter.draw(cv); }, { store: store, theme: theme });
    var brush = new BrushController(toolbar, { data: data, ecdfHit: ecdfHit, excl: excl, frameIndex: frameIndex, selection: selection, store: store });
    var hover = new HoverTip(brush, { data: data, excl: excl, frameIndex: frameIndex, selection: selection, store: store, values: values });
    var nav = new CardNavigator({ store: store, views: views });
    document.addEventListener("click", function (e) {           // 그룹 하나만 보기: 알약 = 그 그룹(같은 알약 다시 = 해제), 그 밖 아무 데나 = 모두 보기
      var c = e.target && e.target.closest && e.target.closest('.wb canvas[data-full="1"]'), hit = null, was = Object.keys(SOLO.s).map(Number);
      if (c && c._lg && (c.dataset.kind === "sc" || c.dataset.kind === "ec" || c.dataset.kind === "sd")) {
        var b = c.getBoundingClientRect(), lx = e.clientX - b.left, ly = e.clientY - b.top;
        c._lg.forEach(function (q) { if (lx >= q.x0 && lx <= q.x1 && ly >= q.y0 && ly <= q.y1) hit = q; });
      }
      if (!hit && !was.length) return;
      var k = c ? +c.dataset.mk : -1, same = hit && SOLO.of(k) === hit.g;
      SOLO.s = {}; if (hit && !same) SOLO.s[k] = hit.g;
      if (hit) { e.stopPropagation(); if (was.indexOf(k) < 0) was.push(k); }
      painter.redraw(function (kk) { return was.indexOf(kk) >= 0; });
    }, true);
    new ActionRouter(document)
      .before(function (e) { toolbar.closeIfOutside(e); })
      .before(function (e) { if (!views.of(e.target)) { picker.close(); return false; } })   // 대시보드 뷰 밖
      .on(".bsplit [data-pick]", function (e, el) { picker.pick(el.dataset.pick); }, { when: function () { return picker.isOpen(); } })
      .on(null, function (e) { if (picker.isOpen() && !e.target.closest(".bsplit")) picker.close(); }, { pass: true })
      .on(".wcard .badge[data-st], .lrow .badge[data-st]", function (e, el) { picker.open(el, +el.dataset.st); })   // A·B 카드 · 리스트 행 판정 배지
      .on(".selx", function (e, el) { if (el.dataset.g) selection.setGlobal(null); else selection.setOne(+el.dataset.mk, null); })   // 글로벌 선택 × = 모든 ITEM 에서 해제
      .on(".xone", function (e, el) { excl.reset(+el.dataset.mk); })
      .on(".pctl button", function (e, el) { toolbar.onClick(el); })
      .on(".wcard .dl", function (e, el) { downloader.save(el.closest(".wcard")); })
      .on(".wcard .sgj", function (e, el) { var card = el.closest(".wcard"); nav.setTab("sig"); nav.jump(views.of(card), true, +card.dataset.idx); card.focus({ preventScroll: true }); })   // A [판정] → B 판정 탭 · 같은 카드
      .on(".dtabs [role=tab]", function (e, el) { nav.setTab(el.dataset.tab); })
      .on(".wcard", function (e, el) { nav.cardClick(e, el); });
    var toast = new Toast(document), help = new ShortcutHelp(document), cursor = new ItemCursor({ views: views });
    var judge = new JudgeShortcut({ status: status, history: history, cursor: cursor, toast: toast, views: views, pace: pace });
    var esc = new EscapeChain([                                // Esc 단계(위 → 아래, 첫 해당 하나만)
      { name: "help", when: function () { return help.isOpen(); }, run: function () { help.close(); } },
      { name: "picker", when: function () { return picker.isOpen(); }, run: function () { picker.close(); } },
      { name: "group", when: function () { return !!toolbar.openGrp; }, run: function () { toolbar.setOpen(null); } },
      { name: "drawing", when: function () { return brush.active(); }, run: function () { brush.cancel(); } },   // 그리던 박스만 취소(선택 · 모드 유지)
      { name: "list-selection", when: function () { var V = views.shown(); return !!(V && V.L && !V.L.el.hidden && V.L.sel.size); }, run: function () { views.shown().L.selClear(); } },   // 목록의 여러 개 선택 해제(2026-12-19)
      { name: "hl-selection", when: function () { return toolbar.isHighlight() && selection.count() > 0; }, run: function () { selection.clear(); } },   // 강조 모드: 선택만 해제(모드 유지)
      { name: "reset", when: function () { return true; }, run: function () { brush.cancel(); if (selection.count()) selection.clear(); if (toolbar.mode !== "none") toolbar.setMode("none"); } }
    ]);
    new KeyRouter({ picker: picker, toolbar: toolbar, brush: brush, nav: nav, downloader: downloader, esc: esc, views: views, judge: judge, help: help });
    var sidebar = new SidebarOptions({ frameIndex: frameIndex, store: store, views: views });
    views.all().forEach(function (V) { new SplitResizer(V, { store: store, views: views }); });
    var brief = new BriefModel({ binning: binning, bus: bus, data: data, excl: excl, frameIndex: frameIndex, order: cardOrder, palette: palette, status: status, store: store, style: style, theme: theme });
    store.dropMissingNode(brief.tree);
    var thumbCache = new ThumbCache({ theme: theme });
    var thumbSch = new DrawScheduler(function (cv) { thumbs.draw(cv); }, { after: scheduler }, TreeThumbs.POLICY);   // 카드(대표 카드 포함) 먼저
    var thumbs = new TreeThumbs({ brief: brief, cache: thumbCache, scheduler: thumbSch });
    var refresher = new Refresher(bus, { brief: brief, order: cardOrder, pace: pace, painter: painter, sidebar: sidebar, store: store, tabBar: tabBar, toolbar: toolbar, views: views });
    /* 2026-12-19 시트를 옮겼을 때(분석 ↔ Check + ↔ Pass +) 고른 묶음에 그 시트의 ITEM 이 하나도 없으면 묶음 선택을 풂 — 칩만 남은 빈 화면 방지. DashStore.FAM_FIT = false 면 이전 */
    function famFit(V) { var f = dstate.node; if (!DashStore.FAM_FIT || !DashStore.UNI || !f || !V) return; var m = Fam.mask(f); if (m) for (var k = 0; k < NM; k++) if (m[k] && (!V.filter || V.filter(k))) return; store.set({ node: "" }); }
    function mount(page) {
      if (page && views.get(page)) views.cur = views.get(page);
      var list = page ? [views.get(page)] : views.all();
      theme.sync();
      data.loadFrame().then(function () { list.forEach(function (V) { if (V) { V.mount(); views.reveal(V); V.A.layout(); V.B.layout(); } }); if (page) famFit(views.get(page)); });
    }
    function rowsOf(k, v) {                                      // ITEM 하나의 행 값(선별 화면 Map · 반응 곡선용)
      var F = data.F, y = new Float64Array(v.length); for (var r = 0; r < v.length; r++) y[r] = v[r] === NULL16 ? NaN : deq(v[r], k);
      var u = null; if (data.usM) { var uq = data.usQ(k), O = data.usO; u = new Float64Array(v.length).fill(NaN); if (uq) for (var j = 0; j < O.length; j++) if (uq[j] !== NULL16) u[O[j]] = deq(uq[j], k); }
      return { y: y, g: F.g, sx: F.sx, sy: F.sy, t: F.t, pair: frameIndex.PAIR, out: data.usM || null, u: u };   // out = 판정 영역 밖 행(값은 y 에서 NaN) · u = 그 행의 원래 값(흐리게 그리기용)
    }
    RK.dash = {
      hasView: function (p) { return !!views.get(p); }, mount: mount, setView: function (p) { if (views.get(p)) views.cur = views.get(p); }, pre: function () { return views.cur.pre; },
      gridSub: function () { return views.cur.gridSub(); }, optsActive: function () { return !!(dstate.q || dstate.part || dstate.sort !== "pm" || frameIndex.facIdx() !== 0 || dstate.scale !== "clamp" || dstate.mode !== "raw" || !dstate.dmap || !dstate.dplot); },
      counts: function () { return status.counts(); }, onStats: function (f) { refresher.stats = [f]; }, redraw: function () { theme.sync(); views.each(function (V) { V.A.refresh(); V.B.refresh(); if (V.T) V.T.repaint(); }); },
      debug: function () { return { bundles: Object.keys(data.bun).length, loading: Object.keys(data.pend).length, cards: $$(".wcard").length,
        draws: images.st.draws, imgHits: images.st.imgHits, imgMiss: images.st.imgMiss, imgMB: +(images.lru.bytes / 1048576).toFixed(1), queue: scheduler.q.size,
        rebuilds: counters.rebuilds, refreshes: counters.refreshes, fills: counters.fills, listeners: JSON.parse(JSON.stringify(bus.tags)),
        thumbDraws: thumbCache.st.draws, thumbHits: thumbCache.st.hits, thumbKinds: { tmap: thumbs.st.byKind.tmap, tdiff: thumbs.st.byKind.tdiff }, thumbQueue: thumbSch.q.size, thumbPend: thumbs.pending() }; },
      dropImageCache: function () { images.clear(); thumbCache.clear(); },
      tileFill: function () { return frameIndex.tileFill || null; },                     // 타일 빈칸 채움 결과(없으면 null — 빈칸 없음)               // 테스트용
      treeAudit: function () { var V = views.shown() || views.cur, t = V.el("a-tree"), root = brief.tree.root;   // 테스트용: 보이는 트리 행 노드 + 뿌리의 집계 캐시 = 새 계산
        var nodes = [root]; if (t) $$(".trow[data-path]", t).forEach(function (r) { var n = brief.tree.get(r.dataset.path); if (n) nodes.push(n); });
        return brief.stats.audit(nodes, root, brief.scoreCtx(V)); },
      showKeys: function () { help.open(); },
      /* Excel 추출(2026-12-15, sigscreen.js xlExport 가 부름) — 화면 밖에서 카드 · 묶음 그림을 만듦. 화면 상태 · 캐시는 건드리지 않음 */
      xl: {
        load: function (ks) {                                     // ITEM 들의 값 묶음을 모두 받아 둠 → Promise
          return data.loadFrame().then(function () { var ps = []; ks.forEach(function (k) { if (!data.metric(k)) { var pr = data.pend[bundleOf(k)]; if (pr && ps.indexOf(pr) < 0) ps.push(pr); } }); return Promise.all(ps); });
        },
        card: function (k, w, S, cls) {                           // A 서머리 카드 그림(액자 포함) → 캔버스. w = 카드 CSS 폭 · cls = 카드에 덧붙일 class(선택, "boxed" = 오른쪽 열 차트 테두리)
          var W = w || 460, H = ACardGeom.height(W), host = document.createElement("div");
          host.style.cssText = "position:fixed;left:-30000px;top:0;width:" + W + "px;height:" + H + "px;overflow:hidden;pointer-events:none";
          var el = document.createElement("article"); el.className = "wcard wa" + (cls ? " " + cls : ""); el.dataset.pane = "a"; el.dataset.code = k * NP; el.style.cssText = "top:0;left:0;width:" + W + "px;height:" + H + "px";
          host.appendChild(el); document.body.appendChild(host);
          try { cardFill.fill(el); return downloader.compose(el, S || 2); } finally { host.remove(); }
        },
        tree: function (ks, tag) {                               // ks 가 든 묶음(가지) 행 — 트리 순서(위 → 아래). 잎(ITEM 하나)은 빼고 묶음만
          var set = new Uint8Array(NM); ks.forEach(function (k) { set[k] = 1; }); XLSEQ++;
          var cx = { id: "xl|" + tag + "|" + XLSEQ, mid: "xl|" + tag + "|" + XLSEQ, pf: "", only: "", m: function (k) { return !!set[k]; }, p: function () { return true; } };
          var rows = [], order = [];
          (function walk(n) {
            var c = 0; for (var i = 0; i < n.items.length; i++) if (set[n.items[i]]) c++; if (!c) return;
            if (n.parent && n.children.length) { var st = brief.stats.of(n, cx), ps = 0, ck = 0; n.items.forEach(function (k) { if (!set[k]) return; var s = status.of(k); if (s === "pass") ps++; else if (s === "check") ck++; });
              rows.push({ path: n.path, name: n.name, depth: n.depth, n: c, rec: st.rec || 0, chk: ck, pass: ps, vmax: st.vmax || 0, rep: st.worst >= 0 ? st.worst : -1, node: n, st: st }); }
            n.own.forEach(function (k) { if (set[k]) order.push(k); });
            n.children.forEach(walk);
          })(brief.tree.root);
          return { rows: rows, order: order };
        },
        diff: function (row, w, h) {                             // 묶음 DIFF 막대 썸네일 → 캔버스(값 묶음은 load 로 미리)
          var cv = document.createElement("canvas"); cv._w = w || 160; cv._h = h || 36;
          brief.ndiff.draw(cv, brief.ndiff.of(row.node, row.st, "")); return cv;
        }
      },
      /* 다른 시트에서 ITEM 하나로 찾아가기(2026-12-16): 검색어를 넣지 않고 지금 목록에서 그 ITEM 으로 스크롤 · 포커스 · 잠깐 강조.
         목록(A)에 없으면 고른 묶음을 풀고 다시 찾고, 그래도 없으면(사용자 검색어 · 보기 범위 밖) 그 ITEM 이름으로 걸러 보여 주고 알림. done(찾음 여부) */
      goItem: function (page, k, done) {
        var key = M.metrics[k].key, tries = 0, unNode = false;
        function flash(el) { if (!el) return; el.classList.remove("rk-flash"); void el.offsetWidth; el.classList.add("rk-flash"); setTimeout(function () { el.classList.remove("rk-flash"); }, 2200); }
        function find() {
          var V = views.get(page); if (!V || !V.mounted || !V.A) return null;
          if (V.L && !V.L.el.hidden) { var i = Array.prototype.indexOf.call(V.L.items, k); if (i < 0) return null; V.L.go(i, true); return V.L.pool.get(i) || true; }
          for (var j = 0, c = V.A.codes; j < c.length; j++) if (((c[j] / NP) | 0) === k) { var el = V.A.scrollToIndex(j); if (el) el.focus({ preventScroll: true });
            for (var q = 0, cb = V.B.codes; q < cb.length; q++) if (((cb[q] / NP) | 0) === k) { nav.jump(V, true, q); break; }   // B 도 그 ITEM 카드로(A 를 고른 것과 같게)
            return el || true; }
          return null;
        }
        (function step() {
          var r = find();
          if (r) { flash(r === true ? null : r); toast.show(key + " 로 이동했어요 · 다른 ITEM 도 그대로 보여요", 4000); if (done) done(true); return; }
          if (++tries < 12) { if (tries === 6 && dstate.node && !unNode) { unNode = true; store.set({ node: "" }); } setTimeout(step, 120); return; }
          OptsDock.setQuery(key, store);                         // 지금 보기에 없음 = 그 ITEM 만 걸러 보여 줌(검색창 ✕ = 전체)
          setTimeout(function () { var r2 = find(); flash(r2 === true ? null : r2); }, 300);
          toast.show(key + " 는 지금 보기 범위 밖이라 이 ITEM 만 걸러 보여 줘요 · 검색창을 비우면 전체", 6000); if (done) done(false);
        })();
      },
      stageSort: function () { return store.stageSort(); },
      rescope: function () { store.stageSort();                // 단계별 정렬 맞춤(2026-12-16) · 분석 시트 보기 범위(RK.viewScope)가 바뀜 — 고른 묶음에 새 범위 ITEM 이 없으면 묶음 선택을 풂(빈 목록 방지, 2026-12-11)
        var nd = dstate.node && brief.tree.get(dstate.node), V0 = views.get("sec-analysis");
        if (nd && V0 && V0.filter && !nd.items.some(function (k) { return V0.filter(k); })) { store.set({ node: "" }); return; }   // node 변경 = 재구성(Refresher)
        views.rebuildShown(true); },                                            // 셸 사이드바 "단축키" 버튼
      /* 선별 결과 시트(sigscreen.js)용: 검토 판정 읽기 · 판정(같은 저장 · 기록 · 알림) · 되돌리기 · 키 해석 · ITEM 원값 */
      statusOf: function (k) { return status.of(k); },
      judge: function (k, s) { if (!(k >= 0 && k < NM) || !StatusStore.RANK.hasOwnProperty(s)) return false;
        var ch = status.set(k, s); if (ch) toast.show(JudgeShortcut.MSG.stay(M.metrics[k].key, s)); return ch; },
      undo: function () { pace.mark(); var r = history.undo(); if (r) toast.show(JudgeShortcut.MSG.undo(M.metrics[r.k].key, r.to, r.n)); return r; },
      keyAction: function (e) {                                   // 대시보드와 같은 키 표 · 조건 → "pending" | "check" | "pass" | "undo" | null
        if (e.repeat) return null; if (JudgeShortcut.isUndo(e)) return "undo";
        if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return null; return JudgeShortcut.KEYS[e.code] || null; },
      itemRows: function (k) {                                    // → Promise { y: Float64Array(결측 NaN), g · sx · sy(frame, 읽기만), pair(Int32Array) }
        return data.loadFrame().then(function () {
          if (!data.F) throw new Error("frame 을 읽지 못했습니다");
          var v = data.metric(k); if (v) return v;
          var pr = data.pend[bundleOf(k)]; if (!pr) throw new Error("값 묶음을 읽지 못했습니다");
          return pr.then(function () { var w = data.metric(k); if (!w) throw new Error("값 묶음을 읽지 못했습니다"); return w; });
        }).then(function (v) { return rowsOf(k, v); });
      },
      itemRowsNow: function (k) { if (!data.F || !data.bun[bundleOf(k)]) return null; var v = data.metric(k); return v ? rowsOf(k, v) : null; },   // 이미 받아 둔 값이면 바로(카드 그림을 한 번에 그릴 때 — 자세히 보기 · 그림 복사), 아니면 null
      test: {                                                                             // 테스트용 조회(계산 없음 — 정답 대조가 독립이 되도록 원값 · 결과만 읽음)
        rows: function (k) { var v = data.metric(k), F = data.F, ex = excl.mask(k), o = { v: [], p: [], g: [], t: [], ex: [] };
          for (var r = 0; r < M.rows; r++) { o.v.push(v[r] === NULL16 ? null : deq(v[r], k)); o.p.push(F.p[r]); o.g.push(F.g[r]); o.t.push(HAS_T && F.t[r] !== NULL16 ? F.t[r] : null); o.ex.push(!!ex[r]); }
          return o; },
        af: function (k, p) { return autoFilter.info(k, data.metric(k), p); },
        tile: function (k) { return Array.prototype.map.call(values.tile(k, data.metric(k)), function (x) { return isNaN(x) ? null : x; }); },
        nodeItems: function (path) { var n = brief.tree.get(path); return n ? Array.prototype.slice.call(n.items) : null; }
      },
      total: NP * NM, slots: M.rows, rows: M.src_rows || M.rows, totalLabel: ONEP ? "ITEM" : "카드"
    };
    // 순환 의존 연결(생성 뒤) — 이 시점 전에는 화면 이벤트가 없음
    painter.deps.filler = cardFill;
    painter.deps.views = views;
    scheduler.deps.views = views;
    cardOrder.deps.brief = brief;
    views.deps.brief = brief;
    views.deps.thumbs = thumbs;
    thumbSch.deps.thumbs = thumbs;
    views.deps.nav = nav;
    views.deps.sidebar = sidebar;
    views.deps.history = history; views.deps.toast = toast;    // 목록의 여러 개 적용(ListView.apply)
    views.deps.tabBar = tabBar;
    views.deps.toolbar = toolbar;
    tabBar.deps.toolbar = toolbar;
  }
  var app = new DashApp();
})();
