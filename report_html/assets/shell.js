/* shell.js — 리포트 셸(레일 사이드바·시트 전환·검색·테마·N×M·키보드 이동).
   모듈 간 계약: window.RK
     셸이 제공 : RK.$, RK.$$, RK.esc(s), RK.state, RK.save(), RK.onSave(fn), RK.syncOpts(), RK.kbInit(root), RK.applyGrid(key), RK.diag(), RK.start()
     모듈이 등록: RK.dash  = { hasView(pageId), mount(pageId?), setView(pageId), pre(), gridSub(), optsActive(), counts(), onStats(fn), redraw(), total, slots, rows }
                  RK.tables = { count }
   로드 순서: shell.js → dashboard.js → tables.js → 인라인 RK.start() 호출  (모듈은 로드 때 등록만, 화면 시작은 RK.start) */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var RK = window.RK = window.RK || {};
  function D() { return RK.dash || null; }                 // 대시보드 모듈(없어도 셸은 동작)
  function esc(x) { return String(x).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }   // HTML 이스케이프(모든 모듈 공용: RK.esc)

  /* ================= 상태 (v2) — 저장값 검증. 저장 = 셸 상태 + 모듈 저장 함수(RK.onSave) ================= */
  function ShellState(key) {
    this.key = key; this.savers = [];
    this.data = { v: 2, page: "sec-summary", side: "auto", opts: true, theme: "light", closed: {} };   // side: auto | expanded | rail
    try {
      var old = JSON.parse(localStorage.getItem(key) || "{}");
      if (old.side && ["auto", "expanded", "rail"].indexOf(old.side) < 0) old.side = "auto";
      Object.assign(this.data, old, { v: 2 });
    } catch (e) { }
    window.addEventListener("pagehide", this.save.bind(this));
  }
  ShellState.prototype.save = function () { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { } this.savers.forEach(function (f) { try { f(); } catch (e) { } }); };
  ShellState.prototype.onSave = function (f) { this.savers.push(f); };

  /* ================= 사이드바: 펼침 ↔ 레일 · 옵션 패널 ================= */
  function Sidebar(app) { this.app = app; this.wide = window.matchMedia("(min-width: 1600px)"); }
  Sidebar.prototype.mode = function () { var s = this.app.state.side; return s === "expanded" || s === "rail" ? s : (this.wide.matches ? "expanded" : "rail"); };
  Sidebar.prototype.apply = function () {
    var state = this.app.state, mode = this.mode(), exp = mode === "expanded", t = $("#rk-side-toggle");
    this.app.shell.dataset.side = mode;
    t.setAttribute("aria-expanded", exp);
    t.title = (exp ? "사이드바 접기" : "사이드바 펼치기") + " ( [ )";
    $("#rk-side-toggle-lbl").textContent = exp ? "사이드바 접기" : "사이드바 펼치기";
    var host = Sidebar.optsHost(state.page);
    $$(".rk-navbtn[data-opts]").forEach(function (b) { b.setAttribute("aria-expanded", exp && state.opts && host === b); });
    this.syncOpts();
  };
  Sidebar.prototype.set = function (mode) { this.app.state.side = mode; this.apply(); this.app.save(); };
  // 옵션 패널은 하나(분석·Check + 공유). 현재 시트의 버튼 아래로 옮겨 붙인다.
  // 하위 시트(Check + · Pass +, PageNav.subSheets)면 부모(분석) 버튼 아래 — 세 시트 공유 패널이 한 자리에, Check + · Pass + 는 붙어 있게(2026-12-09)
  Sidebar.optsHost = function (page) {
    var btn = $('.rk-navbtn[data-opts][data-page="' + page + '"]');
    if (btn && btn.parentElement.classList.contains("rk-subnav")) return $('.rk-navlist > li > .rk-navbtn[data-opts][data-page="sec-analysis"]') || btn;
    return btn;
  };
  Sidebar.prototype.setOpts = function (open) {
    var btn = Sidebar.optsHost(this.app.state.page), panel = $("#rk-opts-analysis");
    $$(".rk-navbtn[data-opts]").forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
    if (btn && panel.parentElement !== btn.parentElement) btn.parentElement.appendChild(panel);
    if (btn) btn.setAttribute("aria-expanded", open && this.app.shell.dataset.side === "expanded");
    panel.hidden = !open || !btn;
  };
  Sidebar.prototype.syncOpts = function () {                // 옵션이 기본값이 아니면 옵션 버튼에 표시 점
    var on = !!(D() && D().optsActive());
    $$(".rk-navbtn[data-opts]").forEach(function (b) { b.classList.toggle("has-active-opts", on); });
  };
  Sidebar.prototype.bind = function () {
    var self = this, app = this.app;
    $("#rk-side-toggle").addEventListener("click", function () { self.set(app.shell.dataset.side === "expanded" ? "rail" : "expanded"); });
    $("#rk-search-open").addEventListener("click", function () { self.set("expanded"); $("#rk-search").focus(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "[" && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); $("#rk-side-toggle").click(); }
    });
    this.wide.addEventListener("change", function () { if (app.state.side === "auto") self.apply(); });
    $("#rk-side").addEventListener("transitionend", function (e) { if (e.propertyName === "width") app.diag(); });
  };

  /* ================= 섹션 전환 (시트 모드) / 스크롤스파이 (스크롤 모드) ================= */
  function PageNav(app) { this.app = app; this.scrollMode = false; }
  PageNav.prototype.setCurrent = function (id) {
    var scrollMode = this.scrollMode;
    $$(".rk-navbtn").forEach(function (b) {
      if (b.dataset.page === id) b.setAttribute("aria-current", scrollMode ? "location" : "page"); else b.removeAttribute("aria-current");
    });
    var sec = document.getElementById(id);
    $(".rk-crumbs").textContent = "현재: " + sec.dataset.title;
  };
  PageNav.prototype.show = function (id, fromUser) {
    var app = this.app, state = app.state, main = app.main, sec = document.getElementById(id); if (!sec) return;
    var hasOpts = !!sec.dataset.opts;
    if (this.scrollMode) {
      sec.scrollIntoView({ block: "start" });
    } else {
      $$(".rk-page").forEach(function (p) { p.hidden = p.id !== id; });
      main.classList.toggle("rk-fill", sec.classList.contains("rk-fillpage"));
      main.scrollTop = 0;
    }
    state.page = id; this.setCurrent(id);
    if (hasOpts) { if (fromUser === "toggle") state.opts = !state.opts; app.side.setOpts(state.opts); } else app.side.setOpts(false);
    if (D() && D().hasView(id)) D().mount(id);
    requestAnimationFrame(function () { app.grid.applyAll(); });
    try { history.replaceState(null, "", "#" + id); } catch (e) { }
    app.save(); requestAnimationFrame(function () { app.diag(); });
  };
  PageNav.prototype.setScrollMode = function (on) {
    var app = this.app, state = app.state, main = app.main;
    this.scrollMode = on;
    main.classList.toggle("rk-scrollmode", on);
    main.classList.remove("rk-fill");
    $$(".rk-page").forEach(function (p) { p.hidden = on ? false : p.id !== state.page; });
    if (!on) this.show(state.page); else { if (D()) D().mount(); this.setCurrent(state.page); document.getElementById(state.page).scrollIntoView({ block: "start" }); }
    requestAnimationFrame(function () { app.diag(); });
  };
  /* 2026-12-10 기존 내장 tables 시트 = 측정 격자표 → 이름만 "측정표"(화면만: id · data-page · tables.js 그대로) */
  PageNav.tablesName = function () {
    var N = "측정표", sec = $("#sec-tables"), nb = $('.rk-navbtn[data-page="sec-tables"]'), h = $("#h-tb");
    if (sec) sec.dataset.title = N; if (h) h.textContent = N;
    if (nb) { var lb = $(".lbl", nb); if (lb) lb.textContent = N; nb.title = N; }
  };
  PageNav.subSheets = function () {                             // 메뉴에서 Check + · Pass + 를 분석의 하위로(바로 아래에 붙임). 본문 시트 순서는 그대로
    var an = $('.rk-navlist > li > .rk-navbtn[data-page="sec-analysis"]'); if (!an) return;
    var at = an.parentNode;
    ["sec-check", "sec-pass"].forEach(function (id) {
      var b = $('.rk-navlist > li > .rk-navbtn[data-page="' + id + '"]'); if (!b) return;
      var li = b.parentNode; li.classList.add("rk-subnav"); at.after(li); at = li;
    });
  };
  PageNav.sideCompact = function () {                           // 사이드바 머리 한 줄(로고 + report · 날짜, 나머지는 도움말) · 폭 진단 상자 접기(2026-12-09, 화면만)
    var br = $(".rk-brand"), hd = $(".rk-side-head .t");
    if (br && hd) {
      var txt = function (s) { var e = $(s, hd); return e ? e.textContent.trim() : ""; }, meta = txt(".rk-meta"), m = meta.match(/\d{4}-(\d{2})-(\d{2})/), sp = $("span", br);
      if (sp && m) sp.textContent = "report · " + m[1] + "." + m[2];
      br.title = [txt("h1"), txt(".rk-sub"), meta].filter(Boolean).join("\n"); br.removeAttribute("aria-hidden");
    }
    PageNav.sideMore();
    var dg = $("#rk-diag"), h = dg && dg.firstElementChild;
    if (h && !dg.classList.contains("rk-fold")) {
      dg.classList.add("rk-fold"); h.setAttribute("role", "button"); h.tabIndex = 0; h.title = "눌러서 펼치기 · 접기";
      var tg = function () { dg.classList.toggle("open"); };
      h.addEventListener("click", tg); h.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tg(); } });
    }
  };
  /* 사이드바 아래 정리(2026-12-09): 단축키 · 테마만 남기고 [⋯ 더보기] 안에 전체 펼치기 · 접기, sig.js 상태, 폭 진단. "현재:" 줄은 숨김(시트 제목과 같음).
     요소는 옮기기만(id · data-global · 리스너 그대로) */
  PageNav.sideMore = function () {
    var tools = $(".rk-side-tools"); if (!tools || $(".rk-more", tools.parentNode)) return;
    var wrap = document.createElement("div"); wrap.className = "rk-more";
    wrap.innerHTML = '<button type="button" class="rk-btn rk-morebtn" aria-haspopup="true" aria-expanded="false" title="더보기 — 전체 펼치기 · 접기"><svg class="ico" viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/></svg><span class="lbl">더보기</span></button><div class="rk-morepop" hidden></div>';
    tools.appendChild(wrap);
    var pop = $(".rk-morepop", wrap), btn = $(".rk-morebtn", wrap);
    ["expand", "collapse"].forEach(function (g) { var b = $('.rk-btn[data-global="' + g + '"]', tools); if (b) pop.appendChild(b); });
    var dg = $("#rk-diag"); if (dg) pop.appendChild(dg);
    document.documentElement.classList.add("rk-sidemore");
    btn.addEventListener("click", function (e) { e.stopPropagation(); var o = pop.hidden; pop.hidden = !o; btn.setAttribute("aria-expanded", String(o)); });
    document.addEventListener("click", function (e) { if (!pop.hidden && !wrap.contains(e.target)) { pop.hidden = true; btn.setAttribute("aria-expanded", "false"); } });
  };
  /* 블록 접기 없앰(2026-12-10, 화면만): 블록 머리는 제목으로만 — 눌러도 접히지 않고 늘 펼침. <details> · data-global 은 그대로 */
  PageNav.blockFixed = function () {
    document.documentElement.classList.add("rk-noblockfold");
    $$("details.rk-block").forEach(function (d) { d.open = true; });
    document.addEventListener("click", function (e) { var s = e.target.closest && e.target.closest(".rk-block > summary"); if (s) { e.preventDefault(); s.parentNode.open = true; } }, true);
  };
  /* 2026-12-10 상세 데이터 = 참고 시트 묶음(화면만). 사이드바엔 이 시트 하나, 본문 = 하위 시트 카드(카드 전체가 버튼), 하위 시트 머리 = [← 상세 데이터].
     하위 시트의 섹션 · 메뉴 버튼 · id · 검색은 그대로(메뉴 줄만 숨김). 묶을 시트 = HUB.pages(실제 id 가 다르면 이 줄만 고침, 없는 id 는 건너뜀) */
  PageNav.HUB = { id: "sec-detail", title: "상세 데이터", pages: ["sec-rank", "sec-map", "sec-tables", "sec-base"] };
  PageNav.hub = function () {
    var H = PageNav.HUB; if (document.getElementById(H.id)) return;
    var mem = H.pages.filter(function (id) { return document.getElementById(id) && $('.rk-navbtn[data-page="' + id + '"]'); });
    if (!mem.length) return;
    var ICON = '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>';
    var nb0 = $('.rk-navbtn[data-page="' + mem[0] + '"]'), li0 = nb0.closest("li"), li = li0.cloneNode(true), hb = $(".rk-navbtn", li);
    hb.dataset.page = H.id; hb.setAttribute("aria-controls", H.id); hb.title = H.title; hb.removeAttribute("aria-current");
    $("svg.ico", hb).innerHTML = ICON; $(".lbl", hb).textContent = H.title; var hc = $(".cnt", hb); if (hc) hc.textContent = "";
    $$(".rk-npill, .ckn, .sg-ckn", hb).forEach(function (x) { x.remove(); });
    li0.parentNode.insertBefore(li, li0);
    mem.forEach(function (id) { $('.rk-navbtn[data-page="' + id + '"]').closest("li").classList.add("rk-hubhide"); });
    var s0 = document.getElementById(mem[0]), sec = document.createElement("section");
    sec.className = "rk-page rk-hubpage"; sec.id = H.id; sec.dataset.title = H.title; sec.hidden = true; sec.setAttribute("aria-labelledby", "h-hub");
    sec.innerHTML = '<div class="ph"><h2 id="h-hub"></h2></div><div class="rk-hubgrid"></div>'; $("#h-hub", sec).textContent = H.title;
    s0.parentNode.insertBefore(sec, s0);
    var grid = $(".rk-hubgrid", sec), cards = {};
    function info(id) {                                         // 카드 둘째 줄 = 그 시트의 탭 · 블록 이름(자동)
      var p = document.getElementById(id), tabs = $$(".pg-tab", p).map(function (t) { var c = t.cloneNode(true); $$(".pg-tabn", c).forEach(function (x) { x.remove(); }); return c.textContent.trim(); });
      var names = tabs.length ? tabs : $$(".rk-block", p).filter(function (b) { return !b.parentNode.closest(".rk-block"); }).map(function (b) { return (b.dataset.title || "").trim(); }).filter(Boolean);
      if (!names.length) return "";
      return (names.length > 3 ? names.length + "개 · " : "") + names.slice(0, 3).join(" · ") + (names.length > 3 ? " …" : "");
    }
    mem.forEach(function (id) {
      var nb = $('.rk-navbtn[data-page="' + id + '"]'), b = document.createElement("button"); b.type = "button"; b.className = "rk-hubcard"; b.dataset.go = id;
      b.innerHTML = '<span class="hi"><svg class="ico" viewBox="0 0 24 24"></svg></span><span class="hn"></span><span class="hm"></span><svg class="ha" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg><span class="hd"></span>';
      $(".hi svg", b).innerHTML = $("svg.ico", nb).innerHTML; $(".hn", b).textContent = $(".lbl", nb).textContent;
      b.addEventListener("click", function () { nb.click(); });
      grid.appendChild(b); cards[id] = b;
      var ph = $(".ph", document.getElementById(id));           // 하위 시트 머리: [← 상세 데이터]
      if (ph && !$(".rk-hubback", ph)) {
        var bk = document.createElement("button"); bk.type = "button"; bk.className = "rk-hubback"; bk.title = H.title + " 으로 돌아가기";
        bk.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg><span></span>'; $("span", bk).textContent = H.title;
        bk.addEventListener("click", function () { hb.click(); }); ph.insertBefore(bk, ph.firstChild);
      }
    });
    function refresh() { mem.forEach(function (id) { var d = info(id); $(".hd", cards[id]).textContent = d; cards[id].title = $(".hn", cards[id]).textContent + (d ? " — " + d : ""); }); }
    refresh();
    var proto = PageNav.prototype, orig = proto.setCurrent;    // 하위 시트에 있을 때도 메뉴는 상세 데이터가 켜짐
    proto.setCurrent = function (id) { orig.apply(this, arguments); if (mem.indexOf(id) >= 0) hb.setAttribute("aria-current", this.scrollMode ? "location" : "page"); if (id === H.id) refresh(); };
    var q = $("#rk-search");                                    // 블록 검색: 하위 시트 일치 수를 합쳐 메뉴 · 카드에
    if (q) q.addEventListener("input", function () { var v = q.value.trim(); setTimeout(function () {
      var sum = 0; mem.forEach(function (id) { var c = $('.rk-navbtn[data-page="' + id + '"] .cnt'), n = v && c ? +c.textContent || 0 : 0; sum += n; $(".hm", cards[id]).textContent = v && n ? n + "개 일치" : ""; cards[id].classList.toggle("nohit", !!v && !n); });
      if (hc) hc.textContent = v ? String(sum) : "";
    }, 0); });
  };
  PageNav.prototype.bind = function () {
    var self = this, app = this.app, state = app.state;
    PageNav.tablesName(); PageNav.subSheets(); PageNav.hub(); PageNav.sideCompact(); PageNav.blockFixed();
    $$(".rk-navbtn").forEach(function (b) {
      b.addEventListener("click", function () {
        var again = state.page === b.dataset.page && b.dataset.opts;
        self.show(b.dataset.page, again && app.shell.dataset.side === "expanded" ? "toggle" : "user");
      });
    });
    var spy = new IntersectionObserver(function (es) {
      if (!self.scrollMode) return;
      es.forEach(function (e) { if (e.isIntersecting) { state.page = e.target.id; if (D()) D().setView(e.target.id); self.setCurrent(e.target.id); app.side.setOpts(!!e.target.dataset.opts && state.opts); } });
    }, { root: app.main, rootMargin: "0px 0px -70% 0px" });
    $$(".rk-page").forEach(function (p) { spy.observe(p); });
    $("#diag-scroll").addEventListener("change", function () { self.setScrollMode(this.checked); });
  };

  /* ================= 블록 검색 (사이드바 검색 상자 → 블록 제목) ================= */
  function BlockSearch(app) { this.app = app; }
  BlockSearch.prototype.bind = function () {
    var app = this.app;
    $("#rk-search").addEventListener("input", function () {
      var v = this.value.trim().toLowerCase();
      $$(".rk-page").forEach(function (p) {
        var n = 0;
        $$(".rk-block", p).forEach(function (b) { var hit = !v || b.dataset.title.toLowerCase().indexOf(v) >= 0; b.classList.toggle("rk-hidden", !hit); if (hit && v) n++; });
        var c = $('.rk-navbtn[data-page="' + p.id + '"] .cnt'); if (c) c.textContent = v ? n : "";
      });
      app.kb.init(document);
    });
  };

  /* ================= 펼치기·접기 / 테마 ================= */
  function GlobalActions(app) { this.app = app; }
  GlobalActions.prototype.applyTheme = function () {         // 마더 규칙: "light" | "dark", 그 외 → "light"
    var state = this.app.state;
    if (state.theme !== "dark") state.theme = "light";
    document.documentElement.dataset.theme = state.theme;
    $('[data-global="theme"] .lbl').textContent = "테마: " + (state.theme === "dark" ? "다크" : "라이트");
    if (D()) D().redraw();
  };
  GlobalActions.prototype.bind = function () {
    var self = this, app = this.app;
    $$("[data-global]").forEach(function (b) {
      b.addEventListener("click", function () {
        var a = b.dataset.global;
        if (a === "expand" || a === "collapse") $$("main .rk-page:not([hidden]) details").forEach(function (d) { d.open = a === "expand"; });
        if (a === "theme") { app.state.theme = app.state.theme === "dark" ? "light" : "dark"; self.applyTheme(); app.save(); }   // 마더와 같이 라이트 ↔ 다크 두 가지
        if (a === "keys" && D() && D().showKeys) D().showKeys();   // 단축키 도움말(대시보드 계약)
      });
    });
  };

  /* ================= N×M 그리드 (패널별 저장: state.grid[key 또는 key:sub] = { n, m }) ================= */
  function GridLayout(app) {
    this.app = app;
    this.GRIDS = {
      b:   { el: function () { return D() && $("#" + D().pre() + "b-grid"); }, scroller: function () { return D() && $("#" + D().pre() + "b-body"); },   // 보이는 시트(분석/Check +)
             sub: function () { return D() ? D().gridSub() : "plot"; }, label: { map: "Map", plot: "산점" } }
    };
  }
  GridLayout.prototype.key = function (key) { var g = this.GRIDS[key]; return g.sub ? key + ":" + g.sub() : key; };
  GridLayout.prototype.syncSel = function (key) {           // 같은 key 의 선택 상자가 두 시트에 있음 → 모두 동기화
    var g = this.GRIDS[key], cfg = this.app.state.grid[this.key(key)] || {};
    $$('.gridsel[data-grid="' + key + '"]').forEach(function (box) {
      $$("select", box).forEach(function (sel) { sel.value = cfg[sel.dataset.k] || ""; });
      var gk = $(".gk", box); if (gk && g.sub) gk.textContent = g.label[g.sub()] + " 그리드";
    });
  };
  GridLayout.prototype.apply = function (key) {
    var g = this.GRIDS[key], el = g.el(), sc = g.scroller(), cfg = this.app.state.grid[this.key(key)] || {};
    this.syncSel(key);
    if (!el || !sc || !el.offsetParent || !sc.clientHeight) return;
    el.classList.toggle("nx-cols", !!cfg.n); el.classList.toggle("nx-rows", !!cfg.m);
    if (cfg.n) el.style.setProperty("--n", cfg.n); else el.style.removeProperty("--n");
    if (cfg.m) {
      // 보이는 높이 = 스크롤 영역 높이 − (스크롤 영역 맨 위에서 그리드 시작까지) − 아래 여백. 첫 화면에 정확히 M행이 들어가게
      var cs = getComputedStyle(sc), gap = parseFloat(getComputedStyle(el).rowGap) || 0;
      var top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
      var avail = sc.clientHeight - top - (parseFloat(cs.paddingBottom) || 0);
      el.style.setProperty("--cell-h", Math.max(90, Math.floor((avail - gap * (cfg.m - 1)) / cfg.m)) + "px");
    } else el.style.removeProperty("--cell-h");
  };
  GridLayout.prototype.applyAll = function () { var self = this; Object.keys(this.GRIDS).forEach(function (k) { self.apply(k); }); };
  GridLayout.prototype.bind = function () {
    var self = this, app = this.app, state = app.state;
    state.grid = state.grid || {};
    $$(".gridsel").forEach(function (box) {
      var key = box.dataset.grid;
      if (self.GRIDS[key] && self.GRIDS[key].sub) box.insertAdjacentHTML("afterbegin", '<b class="gk"></b>');
      self.syncSel(key);
      $$("select", box).forEach(function (sel) {
        sel.addEventListener("change", function () {
          var gk = self.key(key), c = state.grid[gk] = state.grid[gk] || {};
          c[sel.dataset.k] = sel.value ? +sel.value : 0; app.save(); self.apply(key); app.diag();
        });
      });
    });
    if ("ResizeObserver" in window) { var ro = new ResizeObserver(function () { self.applyAll(); }); ro.observe(app.main); $$(".dash-root .pane-body[id$='b-body']").forEach(function (b) { ro.observe(b); }); }
  };

  /* ================= 블록 키보드 이동 (영역 안에서만 ↑↓←→ / Home / End / Enter) ================= */
  function BlockKeyboard() { }
  BlockKeyboard.KB = [
    { c: ".rk-blocks", i: ":scope > .rk-block:not(.rk-hidden) > summary" },
    { c: ".stats",     i: ":scope > .stat" }
  ];                                                         // 분석·Check + 카드 목록은 대시보드가 키보드 이동을 직접 처리
  BlockKeyboard.prototype.items = function (container) { var spec = BlockKeyboard.KB.filter(function (k) { return container.matches(k.c); })[0]; return spec ? $$(spec.i, container) : []; };
  BlockKeyboard.prototype.init = function (root) {
    var self = this;
    BlockKeyboard.KB.forEach(function (k) {
      $$(k.c, root).concat(root && root.matches && root.matches(k.c) ? [root] : []).forEach(function (c) {
        c.dataset.kbnav = "1";
        var list = self.items(c), keep = c.dataset.kbLast && list.filter(function (x) { return x.dataset.kbid === c.dataset.kbLast; })[0];
        list.forEach(function (el, i) { el.dataset.kbitem = "1"; el.tabIndex = (keep ? el === keep : i === 0) ? 0 : -1; });
      });
    });
  };
  BlockKeyboard.prototype.scrollerOf = function (el) { for (var p = el.parentElement; p; p = p.parentElement) { var o = getComputedStyle(p).overflowY; if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p; } return null; };
  BlockKeyboard.prototype.reveal = function (el) {
    var sc = this.scrollerOf(el); if (!sc) return;
    var c = sc.getBoundingClientRect(), r = el.getBoundingClientRect(), pad = 6;
    if (r.top < c.top + pad) sc.scrollTop += r.top - c.top - pad;
    else if (r.bottom > c.bottom - pad) sc.scrollTop += r.bottom - c.bottom + pad;
  };
  BlockKeyboard.prototype.pickNext = function (list, cur, key) {
    if (key === "Home") return list[0]; if (key === "End") return list[list.length - 1];
    var r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, best = null, bs = Infinity;
    list.forEach(function (el) {
      if (el === cur) return;
      var q = el.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy, sameRow = Math.abs(dy) < r.height / 2, score;
      // 좌우: 같은 행에서 가장 가까운 칸 / 상하: 가장 가까운 행을 먼저, 그 안에서 가로로 가장 가까운 칸
      if (key === "ArrowRight") { if (!sameRow || dx <= 1) return; score = dx; }
      else if (key === "ArrowLeft") { if (!sameRow || dx >= -1) return; score = -dx; }
      else if (key === "ArrowDown") { if (dy <= r.height / 2) return; score = dy * 1000 + Math.abs(dx); }
      else { if (dy >= -r.height / 2) return; score = -dy * 1000 + Math.abs(dx); }
      if (score < bs) { bs = score; best = el; }
    });
    return best;
  };
  BlockKeyboard.prototype.move = function (el) {
    var c = el.closest("[data-kbnav]");
    this.items(c).forEach(function (x) { x.tabIndex = x === el ? 0 : -1; });
    c.dataset.kbLast = el.dataset.kbid || "";
    el.focus({ preventScroll: true }); this.reveal(el);
  };
  BlockKeyboard.prototype.bind = function () {
    var self = this;
    document.addEventListener("keydown", function (e) {
      var keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"];
      var item = e.target.closest && e.target.closest("[data-kbitem]");
      if (!item || e.target !== item || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "Enter" && !item.matches("summary")) { e.preventDefault(); item.click(); return; }
      if (keys.indexOf(e.key) < 0) return;
      var c = item.closest("[data-kbnav]"), next = self.pickNext(self.items(c), item, e.key);
      e.preventDefault();
      if (next) self.move(next);
    });
    document.addEventListener("focusin", function (e) {
      var item = e.target.closest && e.target.closest("[data-kbitem]");
      if (item && e.target === item) { var c = item.closest("[data-kbnav]"); self.items(c).forEach(function (x) { x.tabIndex = x === item ? 0 : -1; }); c.dataset.kbLast = item.dataset.kbid || ""; }
    });
  };

  /* ================= (샘플 전용) 폭 진단 ================= */
  function DiagPanel(app) { this.app = app; }
  DiagPanel.cols = function (sel) { var el = $(sel); if (!el || !el.offsetParent) return "-"; if (el.dataset.cols) return el.dataset.cols; return getComputedStyle(el).gridTemplateColumns.split(" ").length; };
  DiagPanel.prototype.render = function () {
    var cols = DiagPanel.cols, main = this.app.main;
    var docOver = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    var mainW = Math.round(main.getBoundingClientRect().width);
    var P = "#" + (D() ? D().pre() : ""), b = $(P + "b-body"), a = $(P + "a-body");
    var paneOver = [a, b].map(function (p) { return p.offsetParent ? p.scrollWidth - p.clientWidth : 0; });
    $("#diag-out").innerHTML = "viewport <b>" + innerWidth + "</b> · side <b>" + this.app.shell.dataset.side + "</b><br>main <b>" + mainW + "px</b><br>" +
      "A " + (a.offsetParent ? Math.round(a.clientWidth) + "px · <b>" + cols(P + "a-list") + "열</b>" : "-") + "<br>" +
      "B " + (b.offsetParent ? Math.round(b.clientWidth) + "px · <b>" + cols(P + "b-grid") + "열</b>" : "-") + "<br>" +
      "B 칸 " + (($(P + "b-grid").offsetParent && $(P + "b-grid").style.getPropertyValue("--cell-h")) || "auto") + "<br>" + "가로 오버플로 문서 " + (docOver > 0 ? '<span class="bad">' + docOver + "</span>" : "<b>0</b>") + " · 패널 " + paneOver.map(function (v) { return v > 0 ? '<span class="bad">' + v + "</span>" : "<b>0</b>"; }).join("/");
  };
  DiagPanel.prototype.bind = function () { var app = this.app; window.addEventListener("resize", function () { app.diag(); }); };

  /* ================= 요약 시트 통계: 판정 개수는 대시보드 상태에서 계산 ================= */
  function StatsPanel() { }
  StatsPanel.BADGES = [{ page: "sec-check", key: "check" }, { page: "sec-pass", key: "pass" }];   // 사이드바 시트 버튼 개수 배지
  StatsPanel.prototype.render = function () {
    var cnt = D().counts();
    $("#stats").innerHTML = [[D().totalLabel || "ITEM", D().total.toLocaleString()], ["PASS", String(cnt.pass)], ["CHECK", String(cnt.check)], ["PENDING", String(cnt.pending)],
      ["슬롯", D().slots.toLocaleString()], ["원천 행", D().rows.toLocaleString()]]
      .map(function (s, i) { return '<div class="stat" data-kbid="st' + i + '" aria-label="' + s[0] + " " + s[1] + '"><div class="l">' + s[0] + '</div><div class="v">' + s[1] + "</div></div>"; }).join("");
    StatsPanel.BADGES.forEach(function (b) { var el = $('.rk-navbtn[data-page="' + b.page + '"] .ckn'); if (el) el.textContent = cnt[b.key] ? String(cnt[b.key]) : ""; });
    StatsPanel.pills(cnt);
  };
  StatsPanel.pills = function (cnt) {                           // 메뉴 개수 알약(2026-12-09): 분석 = 전체 ITEM, Check + · Pass + = 0 도 표시(배지 칸이 없으면 만듦)
    var an = $('.rk-navbtn[data-page="sec-analysis"]');
    if (an) { var t = $(".rk-npill", an) || an.insertBefore(Object.assign(document.createElement("span"), { className: "rk-npill" }), $(".chev", an)); var hk = window.RK && RK.analysisPill && RK.analysisPill();   // 2026-12-09: 선별 결과가 있으면 남은 일(지금 단계 미검토) — 없으면 전체 ITEM
      t.textContent = hk ? hk[0] : D().total.toLocaleString(); t.title = hk ? hk[1] : ""; t.classList.toggle("todo", !!(hk && hk[2])); }
    StatsPanel.BADGES.forEach(function (b) {
      var btn = $('.rk-navbtn[data-page="' + b.page + '"]'); if (!btn) return;
      var el = $(".ckn", btn) || btn.insertBefore(Object.assign(document.createElement("span"), { className: "ckn" }), $(".chev", btn));
      el.textContent = String(cnt[b.key] || 0); el.classList.add("rk-npill", "n-" + b.key);
    });
  };

  /* ================= 구성 루트: 만들기 → 리스너 등록(순서 고정) → 공개(window.RK) → RK.start() 에서 화면 시작 ================= */
  function Shell() {
    this.st = new ShellState("rk-shell"); this.state = this.st.data;
    this.shell = $("#rk-shell"); this.main = $("#rk-main");
    this.side = new Sidebar(this); this.nav = new PageNav(this); this.search = new BlockSearch(this); this.actions = new GlobalActions(this);
    this.grid = new GridLayout(this); this.kb = new BlockKeyboard(); this.diagp = new DiagPanel(this); this.stats = new StatsPanel();
  }
  Shell.prototype.save = function () { this.st.save(); };
  Shell.prototype.diag = function () { this.diagp.render(); };
  Shell.prototype.boot = function () {
    this.side.bind(); this.nav.bind(); this.search.bind(); this.actions.bind();
    this.grid.bind(); this.kb.bind(); this.diagp.bind();
    this.publish();
  };
  Shell.prototype.publish = function () {
    var app = this;
    RK.$ = $; RK.$$ = $$; RK.esc = esc; RK.state = this.state; RK.save = function () { app.save(); }; RK.onSave = function (f) { app.st.onSave(f); };
    RK.syncOpts = function () { app.side.syncOpts(); }; RK.kbInit = function (root) { app.kb.init(root); }; RK.applyGrid = function (key) { app.grid.apply(key); }; RK.diag = function () { app.diag(); };
    RK.start = function () { app.start(); };
  };
  Shell.prototype.start = function () {
    var app = this, state = this.state;
    if (D()) { this.stats.render(); D().onStats(function () { app.stats.render(); }); }
    this.actions.applyTheme(); this.side.apply(); this.side.syncOpts(); this.kb.init(document);
    var start = location.hash.slice(1), el = start && document.getElementById(start);
    if (!el || !el.classList.contains("rk-page")) start = document.getElementById(state.page) ? state.page : "sec-summary";
    this.nav.show(start);
    window.RKS = { state: state, dstate: RK.dstate, showPage: function (id, f) { app.nav.show(id, f); }, diag: function () { app.diag(); }, setScrollMode: function (on) { app.nav.setScrollMode(on); } };   // 테스트·디버그용
    document.documentElement.classList.add("rk-ready");
  };
  new Shell().boot();
})();

