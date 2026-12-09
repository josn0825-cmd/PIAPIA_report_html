/* dynpages.js — 동적 페이지(pages.js) 런타임 보강. pages.js 가 있을 때만 html 에 들어간다.
   내용(nav · 페이지 · 블록 · 이미지 · 표 첫 페이지)은 빌드가 html 로 이미 써 넣었다. 여기서는 기능만 붙인다.
     - 탭(깊이 1): 클릭 · ←→/Home/End 로 전환
     - 표: 필터(전체 열) · 열 정렬 · 페이지 넘김 · 복사(TSV) · CSV 저장. 데이터 = window.PG_PAGES(pages.js 를 시작 뒤 비동기로 불러옴, 경로 = window.PG_SRC)
     - lightbox(←→ · Esc · 원본 해상도 열기) · 딥링크(#블록 id) · 브레드크럼 · nav 블록 수 배지 · 블록 단위 저하 안내
   셸 계약: RK.start(감싸서 시작 뒤 딥링크 처리), window.RKS.showPage(id) — 셸 코드는 바꾸지 않는다.
   숫자 표시 규칙은 pagesrender.py JsNumber 와 같다(정적 첫 페이지와 글자 단위로 같게). */
(function () {
  "use strict";
  var RK = window.RK = window.RK || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(x) { return String(x).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var FORMAT = /^(#,##)?0(?:\.(0{1,10}))?(%)?$/;                 // 천 단위 쉼표 · 소수 자릿수 · 백분율

  /* ================= 숫자 표시 (pagesrender.JsNumber 와 같은 규칙) ================= */
  function fmtNum(v, d, shift, group) {                     // v × 10^shift 를 소수 d 자리로, 0.5 는 0 에서 먼 쪽. 최단 표기 숫자열로 반올림(2^53 넘는 값도 정확)
    var e = Math.abs(v).toExponential().split("e"), digs = e[0].replace(".", ""), k = +e[1] + 1 + d + (shift || 0), s;
    if (v === 0 || k < 0) s = "0";
    else {
      s = (digs + new Array(Math.max(0, k - digs.length) + 1).join("0")).slice(0, k);
      if (k < digs.length && +digs.charAt(k) >= 5) {                  // 올림(자리 넘김 포함)
        var a = s.split(""), i = a.length - 1;
        while (i >= 0 && a[i] === "9") { a[i] = "0"; i--; }
        if (i < 0) a.unshift("1"); else a[i] = String(+a[i] + 1);
        s = a.join("");
      }
      s = s.replace(/^0+(?=\d)/, "") || "0";
    }
    while (s.length < d + 1) s = "0" + s;
    var ip = d ? s.slice(0, s.length - d) : s, fp = d ? s.slice(s.length - d) : "";
    if (group) ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (v < 0 && /[1-9]/.test(s) ? "-" : "") + ip + (fp ? "." + fp : "");
  }
  function fmtDec(v, d) { return fmtNum(v, d, 0, false); }
  function Col(c) {
    this.key = c.key; this.type = c.type === "num" ? "num" : "text";
    this.align = c.align || (this.type === "num" ? "right" : "left");
    var m = this.type === "num" && typeof c.format === "string" && FORMAT.exec(c.format);
    this.dec = m ? (m[2] || "").length : null; this.group = !!(m && m[1]); this.pct = !!(m && m[3]);
    this.label = c.label + (c.unit ? " (" + c.unit + ")" : "");
    this.own = c.hasOwnProperty("lower") || c.hasOwnProperty("upper"); this.lower = c.lower; this.upper = c.upper;   // 열 범위가 있으면 표 범위 대신
  }
  Col.prototype.text = function (v) {
    if (v === null || v === undefined) return "";
    if (typeof v === "string") return v;
    return this.dec !== null ? fmtNum(v, this.dec, this.pct ? 2 : 0, this.group) + (this.pct ? "%" : "") : String(v);
  };

  /* ================= 표 ================= */
  function Table(root, spec) {
    var self = this;
    this.root = root; this.spec = spec; this.ps = spec.pageSize || 50;
    this.cols = spec.columns.map(function (c) { return new Col(c); });
    this.rows = spec.rows;
    if (this.rows.length !== +root.dataset.rows) throw new Error("표 데이터 행 수가 html 과 다름(pages.js 가 바뀜)");
    this.txt = this.rows.map(function (r) { return r.map(function (v, k) { return self.cols[k].text(v); }); });
    this.hay = this.txt.map(function (t) { return t.join("\u0001").toLowerCase(); });
    this.q = ""; this.sc = -1; this.sd = 0; this.page = 0;
    this.view = this.rows.map(function (_, i) { return i; });
    this.tbody = $("tbody", root); this.info = $(".pg-tinfo", root); this.pager = $(".pg-pager", root);
    this.input = $(".pg-tq", root);
    this.bind();
  }
  Table.prototype.bind = function () {
    var self = this, timer = 0;
    this.input.disabled = false;
    this.input.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () { self.q = self.input.value.trim().toLowerCase(); self.page = 0; self.apply(); }, 120);
    });
    $$("thead th", this.root).forEach(function (th) {
      th.tabIndex = 0; th.title = "클릭: 정렬 (오름차순 → 내림차순 → 원래 순서)";
      var go = function () { var k = +th.dataset.col; if (self.sc !== k) { self.sc = k; self.sd = 1; } else if (self.sd === 1) self.sd = -1; else { self.sc = -1; self.sd = 0; } self.page = 0; self.apply(); };
      th.addEventListener("click", go);
      th.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
    if (this.pager) $$(".pg-pb", this.pager).forEach(function (b) {
      b.addEventListener("click", function () {
        var last = self.pages() - 1, g = b.dataset.go;
        self.page = g === "first" ? 0 : g === "prev" ? Math.max(0, self.page - 1) : g === "next" ? Math.min(last, self.page + 1) : last;
        self.render(); self.root.scrollIntoView({ block: "nearest" });
      });
    });
    $$(".pg-tbtn", this.root).forEach(function (b) {
      b.disabled = false;
      b.addEventListener("click", function () { if (b.dataset.act === "copy") self.copy(b); else self.csv(b); });
    });
    this.renderMeta();
  };
  Table.prototype.matrix = function () {                     // 보이는 조건(검색 · 정렬)의 전체 행, 표시 글자 그대로
    var self = this;
    return [this.cols.map(function (c) { return c.label; })].concat(this.view.map(function (r) { return self.txt[r]; }));
  };
  Table.prototype.say = function (btn, text) {
    var old = btn.dataset.label || (btn.dataset.label = btn.textContent);
    btn.textContent = text; clearTimeout(btn._t); btn._t = setTimeout(function () { btn.textContent = old; }, 1600);
  };
  Table.prototype.copy = function (btn) {
    var m = this.matrix(), self = this;
    var tsv = m.map(function (r) { return r.map(function (x) { return String(x).replace(/[\t\r\n]+/g, " "); }).join("\t"); }).join("\r\n");
    var done = function () { self.say(btn, "복사됨 " + (m.length - 1).toLocaleString() + "행"); };
    var fallback = function () {
      var ta = document.createElement("textarea"); ta.value = tsv; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) { }
      document.body.removeChild(ta); if (ok) done(); else self.say(btn, "복사 실패");
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tsv).then(done, fallback); else fallback();
  };
  Table.prototype.csv = function (btn) {
    var m = this.matrix();
    var body = m.map(function (r) { return r.map(function (x) { x = String(x); return /[",\r\n]/.test(x) || /^\s|\s$/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(","); }).join("\r\n") + "\r\n";
    var url = URL.createObjectURL(new Blob(["\ufeff" + body], { type: "text/csv;charset=utf-8" }));   // BOM: 엑셀에서 한글이 깨지지 않게
    var a = document.createElement("a"), rid = (document.querySelector('meta[name="rk-report-id"]') || {}).content || "report";
    a.href = url; a.download = rid + "_" + this.root.closest(".rk-block").id + ".csv";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    this.say(btn, "저장 " + (m.length - 1).toLocaleString() + "행");
  };
  Table.prototype.pages = function () { return Math.max(1, Math.ceil(this.view.length / this.ps)); };
  Table.prototype.cmp = function (k, dir) {
    var rows = this.rows, txt = this.txt, num = this.cols[k].type === "num";
    function rank(v) { return v === null || v === undefined || v === "" ? 2 : (num && typeof v !== "number" ? 1 : 0); }
    return function (a, b) {
      var va = rows[a][k], vb = rows[b][k], ra = rank(va), rb = rank(vb), c;
      if (ra !== rb) return ra - rb;                             // 빈 값은 항상 끝
      if (ra === 2) return a - b;
      c = ra === 0 && num ? va - vb : txt[a][k].localeCompare(txt[b][k], "ko", { numeric: true });
      return (c * dir) || (a - b);
    };
  };
  Table.prototype.apply = function () {
    var q = this.q, hay = this.hay, v = [];
    for (var i = 0; i < hay.length; i++) if (!q || hay[i].indexOf(q) >= 0) v.push(i);
    if (this.sc >= 0) v.sort(this.cmp(this.sc, this.sd));
    this.view = v; this.page = Math.min(this.page, this.pages() - 1);
    this.render();
  };
  Table.prototype.cellCls = function (v, k) {
    var c = this.cols[k], s = c.own ? c : this.spec, o = "";
    if (c.type === "num" && typeof v === "number") {
      if (s.lower !== null && s.lower !== undefined && v < s.lower) o = "lo";
      else if (s.upper !== null && s.upper !== undefined && v > s.upper) o = "hi";
    }
    return "a-" + c.align + (o ? " pg-out pg-" + o + '" title="' + (o === "hi" ? "상한 초과" : "하한 미만") : "");
  };
  Table.prototype.render = function () {
    var self = this, a = this.page * this.ps, b = Math.min(this.view.length, a + this.ps), h = [];
    for (var i = a; i < b; i++) {
      var r = this.view[i], row = this.rows[r], t = this.txt[r], tds = "";
      for (var k = 0; k < row.length; k++) tds += '<td class="' + this.cellCls(row[k], k) + '">' + esc(t[k]) + "</td>";
      h.push("<tr>" + tds + "</tr>");
    }
    this.tbody.innerHTML = h.join("") || '<tr class="pg-empty"><td colspan="' + this.cols.length + '">일치하는 행이 없습니다.</td></tr>';
    this.renderMeta(a, b);
    $$("thead th", this.root).forEach(function (th) {
      var k = +th.dataset.col;
      th.setAttribute("aria-sort", k === self.sc ? (self.sd > 0 ? "ascending" : "descending") : "none");
    });
  };
  Table.prototype.renderMeta = function (a, b) {
    var n = this.view.length, all = this.rows.length;
    if (a === undefined) { a = 0; b = Math.min(n, this.ps); }
    this.info.textContent = (this.q ? "일치 " + n.toLocaleString() + " / " : "") + all.toLocaleString() + "행" + (n ? " 중 " + (a + 1).toLocaleString() + "–" + b.toLocaleString() : "");
    if (!this.pager) return;
    var p = this.page, last = this.pages() - 1;
    this.pager.hidden = last === 0;
    $(".pg-pn", this.pager).textContent = (p + 1) + " / " + (last + 1);
    $$(".pg-pb", this.pager).forEach(function (btn) { var g = btn.dataset.go; btn.disabled = (g === "first" || g === "prev") ? p === 0 : p === last; });
  };

  /* ================= 블록 단위 저하 안내 ================= */
  function note(block, text) {
    if (!block || $(".pg-note", block)) return;
    var p = document.createElement("p"); p.className = "pg-note"; p.setAttribute("role", "note"); p.textContent = text;
    var body = $(".body", block) || block; body.insertBefore(p, body.firstChild);
  }

  /* ================= 표 데이터 불러오기 (pages.js, 필요할 때 한 번) ================= */
  var Data = { state: 0, waiters: [] };                         // 0 아직 · 1 요청 중 · 2 완료 · 3 실패
  Data.load = function () {
    if (Data.state) return;
    Data.state = 1;
    var s = document.createElement("script"); s.src = window.PG_SRC; s.async = true;
    s.onload = function () { Data.state = window.PG_PAGES && window.PG_PAGES.pages ? 2 : 3; Data.flush(); };
    s.onerror = function () { Data.state = 3; Data.flush(); };
    document.body.appendChild(s);
  };
  Data.flush = function () { var w = Data.waiters; Data.waiters = []; w.forEach(function (f) { f(); }); };
  Data.when = function (f) { if (Data.state >= 2) f(); else { Data.waiters.push(f); Data.load(); } };

  var tables = {};
  function initTables(page) {
    var roots = $$(".pg-tbl:not([data-ready])", page);
    if (!roots.length) return;
    Data.when(function () {
      roots.forEach(function (root) {
        if (root.dataset.ready) return;
        root.dataset.ready = "1";
        var block = root.closest(".rk-block");
        if (Data.state !== 2) { note(block, "표 데이터(pages.js)를 불러올 수 없어 첫 페이지만 표시합니다. 검색 · 정렬 · 페이지 넘김 · 복사 · CSV 를 쓸 수 없습니다."); return; }
        try {
          var ix = root.dataset.pg.split("."), spec = window.PG_PAGES.pages[+ix[0]].blocks[+ix[1]];
          if (ix.length === 4) spec = spec.tabs[+ix[2]].blocks[+ix[3]];          // 탭 안 표
          if (!spec || spec.id !== block.id) throw new Error("pages.js 와 html 의 블록이 다름");
          tables[block.id] = new Table(root, spec);
        } catch (e) {
          note(block, "표 기능을 쓸 수 없어 첫 페이지만 표시합니다 (" + (e && e.message || e) + ").");
        }
      });
    });
  }

  /* ================= lightbox ================= */
  function Lightbox() { this.list = []; this.i = 0; this.back = null; this.dlg = null; }
  Lightbox.prototype.build = function () {
    var d = document.createElement("dialog"), self = this;
    d.className = "pg-lb"; d.id = "pglb-dlg"; d.setAttribute("aria-label", "이미지 크게 보기");
    d.innerHTML = '<div class="pg-lb-bar"><span class="pg-lb-t"></span><span class="pg-lb-n"></span>' +
      '<a class="pg-lb-dl" download target="_blank" rel="noopener" title="원본 해상도 - 새 탭에서 열림, Ctrl+S 로 저장">원본 ↓</a><button type="button" class="pg-lb-x" aria-label="닫기 (Esc)">✕</button></div>' +
      '<div class="pg-lb-stage"><button type="button" class="pg-lb-prev" aria-label="이전 이미지 (←)">‹</button>' +
      '<img class="pg-lb-img" alt=""><p class="pg-lb-err" hidden>이미지를 열 수 없습니다.</p>' +
      '<button type="button" class="pg-lb-next" aria-label="다음 이미지 (→)">›</button></div>';
    document.body.appendChild(d);
    this.dlg = d; this.img = $(".pg-lb-img", d);
    $(".pg-lb-x", d).addEventListener("click", function () { d.close(); });
    $(".pg-lb-prev", d).addEventListener("click", function () { self.step(-1); });
    $(".pg-lb-next", d).addEventListener("click", function () { self.step(1); });
    d.addEventListener("click", function (e) { if (e.target === d || e.target.classList.contains("pg-lb-stage")) d.close(); });
    d.addEventListener("keydown", function (e) {
      e.stopPropagation();                                     // 대시보드 · 셸 단축키로 새지 않게
      if (e.key === "ArrowLeft") { e.preventDefault(); self.step(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); self.step(1); }
    });
    d.addEventListener("close", function () { self.img.removeAttribute("src"); if (self.back) self.back.focus({ preventScroll: true }); });
    this.img.addEventListener("error", function () { if (self.img.getAttribute("src")) $(".pg-lb-err", d).hidden = false; });
    this.img.addEventListener("load", function () { $(".pg-lb-err", d).hidden = true; });
  };
  Lightbox.prototype.open = function (a) {
    if (!this.dlg) this.build();
    var page = a.closest(".rk-page");
    this.list = $$(".pg-zoom", page); this.i = Math.max(0, this.list.indexOf(a)); this.back = a;
    this.show(); this.dlg.showModal();
  };
  Lightbox.prototype.step = function (d) { var n = this.list.length; if (n < 2) return; this.i = (this.i + d + n) % n; this.show(); };
  Lightbox.prototype.show = function () {
    var a = this.list[this.i], d = this.dlg, img = a.querySelector("img"), href = a.getAttribute("href");
    $(".pg-lb-err", d).hidden = true;
    this.img.src = href; this.img.alt = img ? img.alt : "";
    $(".pg-lb-t", d).textContent = a.dataset.title || "";
    $(".pg-lb-n", d).textContent = this.list.length > 1 ? (this.i + 1) + " / " + this.list.length : "";
    var dl = $(".pg-lb-dl", d); dl.href = href; dl.setAttribute("download", href.split("/").pop());
    $(".pg-lb-prev", d).hidden = $(".pg-lb-next", d).hidden = this.list.length < 2;
  };

  /* ================= 탭 ================= */
  function selectTab(btn, focus) {
    var bar = btn.parentElement, blk = bar.closest(".rk-block"), k = btn.dataset.tab;
    $$(":scope > .pg-tab", bar).forEach(function (b) { var on = b === btn; b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1; });
    $$(":scope > .body > .pg-tabpanel", blk).forEach(function (p) { p.hidden = p.dataset.tab !== k; });
    if (focus) btn.focus();
  }
  document.addEventListener("keydown", function (e) {
    var t = e.target;
    if (!t.classList || !t.classList.contains("pg-tab")) return;
    var list = $$(":scope > .pg-tab", t.parentElement), i = list.indexOf(t), n = list.length, j = -1;
    if (e.key === "ArrowRight") j = (i + 1) % n; else if (e.key === "ArrowLeft") j = (i - 1 + n) % n; else if (e.key === "Home") j = 0; else if (e.key === "End") j = n - 1;
    if (j < 0) return;
    e.preventDefault(); e.stopPropagation(); selectTab(list[j], true);
  });

  /* ================= 딥링크 · 브레드크럼 ================= */
  function trail(el, page) {                                 // 페이지 아래 → el 까지: 블록 제목 · 탭 제목
    var out = [];
    for (var n = el; n && n !== page; n = n.parentElement) {
      if (n.classList.contains("rk-block") || n.classList.contains("pg-tabpanel")) out.unshift(n.dataset.title || "");
    }
    return out.filter(Boolean);
  }
  function crumb(page, block) {
    if (!page || !page.classList.contains("pg-page")) return;
    var b = $(".pg-crumb-blk", page), t = block ? trail(block, page).join(" › ") : "";
    if (b) b.textContent = t ? "› " + t : "";
    var side = $(".rk-crumbs"); if (side) side.textContent = "현재: " + page.dataset.title + (t ? " › " + t : "");
  }
  function flash(el) { el.classList.remove("pg-flash"); void el.offsetWidth; el.classList.add("pg-flash"); setTimeout(function () { el.classList.remove("pg-flash"); }, 1700); }
  function reveal(id) {
    var el = id && document.getElementById(id), page = el && el.closest && el.closest(".rk-page");
    if (!page || el === page || !page.classList.contains("pg-page")) return false;
    if (window.RKS && RKS.showPage && page.hidden) RKS.showPage(page.id);
    var block = el.closest(".rk-block");
    for (var d = el.closest("details"); d; d = d.parentElement && d.parentElement.closest("details")) d.open = true;
    for (var tp = el.closest(".pg-tabpanel"); tp; tp = tp.parentElement && tp.parentElement.closest(".pg-tabpanel")) {   // 탭 안이면 그 탭을 연다
      var tb = $(':scope > .pg-tabs > .pg-tab[data-tab="' + tp.dataset.tab + '"]', tp.parentElement); if (tb) selectTab(tb, false);
    }
    if (block && block.classList.contains("rk-hidden")) { var s = $("#rk-search"); if (s) { s.value = ""; s.dispatchEvent(new Event("input")); } }
    try { history.replaceState(null, "", "#" + id); } catch (e) { }
    crumb(page, block);
    requestAnimationFrame(function () { el.scrollIntoView({ block: "start" }); flash(el); });
    initTables(page);
    return true;
  }

  /* ================= 연결 ================= */
  var lb = new Lightbox();
  document.addEventListener("click", function (e) {
    var tab = e.target.closest && e.target.closest(".pg-tab");
    if (tab) { selectTab(tab, false); var tpage = tab.closest(".rk-page"); crumb(tpage, $(':scope > .body > .pg-tabpanel[data-tab="' + tab.dataset.tab + '"]', tab.closest(".rk-block"))); return; }
    var a = e.target.closest && e.target.closest(".pg-zoom");
    if (a && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); lb.open(a); return; }
    var nb = e.target.closest && e.target.closest(".rk-navbtn");
    if (nb) { var pg = document.getElementById(nb.dataset.page); crumb(pg, null); if (pg) initTables(pg); return; }
    var sm = e.target.closest && e.target.closest(".pg-page .rk-block > summary");
    if (sm) crumb(sm.closest(".rk-page"), sm.parentElement);
  });
  document.addEventListener("error", function (e) {                // 이미지 로드 실패 → 그 칸만 안내(다른 블록 · 대시보드 영향 없음)
    var img = e.target;
    if (!img || img.tagName !== "IMG" || !img.closest(".pg-fig")) return;
    var fig = img.closest(".pg-fig");
    if (fig.classList.contains("pg-broken")) return;
    fig.classList.add("pg-broken");
    var p = document.createElement("p"); p.className = "pg-imgerr"; p.textContent = "이미지를 열 수 없음: " + img.getAttribute("src");
    fig.insertBefore(p, fig.firstChild);
  }, true);
  var search = $("#rk-search");
  if (search) search.addEventListener("input", function () {   // 셸 검색이 지운 블록 수 배지를 되살림(검색 중엔 일치 수)
    if (this.value.trim()) return;
    $$(".rk-navbtn .cnt[data-n]").forEach(function (c) { c.textContent = c.dataset.n; });
  });
  window.addEventListener("hashchange", function () {
    var id = location.hash.slice(1), el = id && document.getElementById(id);
    if (el && el.classList.contains("rk-page")) { if (window.RKS) RKS.showPage(id); crumb(el, null); initTables(el); }
    else reveal(id);
  });
  var start = RK.start;
  RK.start = function () {
    var id = location.hash.slice(1);                           // 셸 시작이 주소를 페이지 id 로 바꾸기 전에 읽어 둔다
    start.apply(this, arguments);
    if (!reveal(id)) { var cur = $("main .rk-page:not([hidden])"); if (cur) { crumb(cur, null); initTables(cur); } }
    var idle = window.requestIdleCallback || function (f) { return setTimeout(f, 1500); };
    if ($(".pg-tbl")) idle(function () { Data.load(); }, { timeout: 3000 });
  };
  window.PGS = { tables: tables, reveal: reveal, data: Data, lightbox: lb, fmtDec: fmtDec, fmtNum: fmtNum };   // 시험 · 디버그용
})();
