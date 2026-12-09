/* tables.js — tables 시트(행×열 매트릭스, 테이블별 하한·상한 판정, 좌우반전). shell.js 다음에 로드. 데이터 = #tb-data(JSON). */
  /* ================= tables 시트: 행×열 매트릭스 + 테이블별 하한·상한 판정 ================= */
  // 판정: 하한 <= 값 <= 상한 → 양호(초록) / 바깥 → 경고(빨강, ▲ 상한 초과 · ▼ 하한 미만). 빈 경계 = 그쪽 제한 없음.
  // 기본 경계 = 빌드 값(JSON). 사용자가 바꾼 값은 state.tlim[table_id] = {lo, hi} 로 이 브라우저에 저장.
(function () {
  "use strict";
  var RK = window.RK, $ = RK.$, $$ = RK.$$, esc = RK.esc, state = RK.state;

  /* 경계값 저장: 기본 = 빌드 값(t.lower · t.upper), 사용자 값 = state.tlim[table_id] = { lo, hi }(기본과 같으면 지움) */
  function LimitStore(state) { this.state = state; state.tlim = state.tlim && typeof state.tlim === "object" ? state.tlim : {}; }
  LimitStore.num = function (x) { return x === "" || x === null || x === undefined || isNaN(+x) ? null : +x; };
  LimitStore.prototype.of = function (t) {
    var u = this.state.tlim[t.id] || {};
    return { lo: u.hasOwnProperty("lo") ? u.lo : t.lower, hi: u.hasOwnProperty("hi") ? u.hi : t.upper };
  };
  LimitStore.prototype.modified = function (t) { return !!this.state.tlim[t.id]; };
  LimitStore.prototype.set = function (t, k, raw) {
    var tl = this.state.tlim, u = tl[t.id] = tl[t.id] || {};
    u[k] = LimitStore.num(raw);
    if (u.hasOwnProperty("lo") && u.lo === t.lower) delete u.lo;           // 기본값과 같으면 덮어쓰기 제거
    if (u.hasOwnProperty("hi") && u.hi === t.upper) delete u.hi;
    if (!Object.keys(u).length) delete tl[t.id];
  };
  LimitStore.prototype.reset = function (t) { delete this.state.tlim[t.id]; };

  /* 판정: 하한 <= 값 <= 상한 → 양호 / 바깥 → 경고(hi · lo). 빈 경계 = 그쪽 제한 없음. 경계 둘 다 없음 = none, 하한 > 상한 = invalid */
  function TableJudge(limits) { this.limits = limits; }
  TableJudge.cell = function (v, L) { return v === null ? "na" : L.lo !== null && v < L.lo ? "lo" : L.hi !== null && v > L.hi ? "hi" : "ok"; };
  TableJudge.prototype.eval = function (t) {                  // 반환: {mode, bad, ok, na, L}
    var L = this.limits.of(t), r = { L: L, bad: 0, ok: 0, na: 0, mode: "eval" };
    if (L.lo === null && L.hi === null) r.mode = "none";
    else if (L.lo !== null && L.hi !== null && L.lo > L.hi) r.mode = "invalid";
    t.v.forEach(function (row) { row.forEach(function (v) { var j = TableJudge.of(v, r); if (j === "na") r.na++; else if (j === "ok") r.ok++; else if (j !== "nl") r.bad++; }); });
    return r;
  };
  TableJudge.of = function (v, R) { return R.mode === "eval" ? TableJudge.cell(v, R.L) : v === null ? "na" : "nl"; };   // nl = 판정 없음

  /* 테이블 블록 HTML. 표시 자릿수 = 최대 절댓값 기준 유효숫자 약 4자리(칸 폭 절약), 툴팁은 원래 값.
     좌우반전(state.tbFlip): 값의 열 배치 순서만 뒤집음. 열 머리글은 값과 함께 이동, 행 머리글은 왼쪽 고정 */
  function TableView(state) { this.state = state; }
  TableView.MARK = { hi: "▲", lo: "▼" };
  TableView.WHY = { ok: "양호", hi: "경고 · 상한 초과", lo: "경고 · 하한 미만", na: "결측" };
  TableView.dp = function (t) { var m = 0; t.v.forEach(function (r) { r.forEach(function (v) { if (v !== null) m = Math.max(m, Math.abs(v)); }); }); return m ? Math.max(0, Math.min(4, 3 - Math.floor(Math.log10(m)))) : 2; };
  TableView.fmt = function (v, dp) { return v === null ? "—" : v.toFixed(dp); };
  TableView.tip = function (v) { if (v === null) return "—"; var a = Math.abs(v); return a !== 0 && (a >= 1e5 || a < 1e-3) ? v.toExponential(2) : String(+v.toPrecision(5)); };   // 툴팁용(유효숫자 5 · 아주 크거나 작으면 지수)
  TableView.prototype.colOrder = function (n) { var o = []; for (var k = 0; k < n; k++) o.push(this.state.tbFlip ? n - 1 - k : k); return o; };
  TableView.prototype.cells = function (t, R) {
    var u = t.unit ? " " + esc(t.unit) : "", ord = this.colOrder(t.cols.length), MARK = TableView.MARK, WHY = TableView.WHY;
    return "<thead><tr><th class=\"corner\" scope=\"col\">행＼열</th>" + ord.map(function (ci) { return "<th scope=\"col\">" + esc(t.cols[ci]) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      t.v.map(function (row, ri) {
        return "<tr><th scope=\"row\">" + esc(t.rows[ri]) + "</th>" + ord.map(function (ci) { var v = row[ci];
          var j = TableJudge.of(v, R);
          return "<td class=\"" + j + "\" title=\"(" + esc(t.rows[ri]) + ", " + esc(t.cols[ci]) + ") = " + TableView.tip(v) + u + (WHY[j] ? " · " + WHY[j] : "") + "\">" +
            (MARK[j] ? "<i>" + MARK[j] + "</i>" : "") + TableView.fmt(v, t.dp) + "</td>";
        }).join("") + "</tr>";
      }).join("") + "</tbody>";
  };
  TableView.sum = function (R) {
    if (R.mode === "none") return '<span class="tsum none">범위 미설정</span>';
    if (R.mode === "invalid") return '<span class="tsum bad">하한 &gt; 상한</span>';
    return '<span class="tsum"></span>';                       // 판정은 칸 색으로만 표시(개수 표시 없음)
  };
  TableView.prototype.block = function (t, i, R, modified) {
    var L = R.L;
    function inp(k, val, def) {
      var mod = val !== def;
      return '<label>' + (k === "lo" ? "하한" : "상한") + '<input type="number" step="any" data-k="' + k + '" value="' + (val === null ? "" : val) + '" placeholder="없음"' +
        (mod ? ' class="mod"' : "") + ' aria-label="' + esc(t.id) + (k === "lo" ? " 하한" : " 상한") + '" title="기본값: ' + (def === null ? "없음" : def) + '"></label>';
    }
    return '<details class="rk-block tcard" open data-title="' + esc(t.id) + '" data-tb="' + i + '">' +
      '<summary><span class="tname">' + esc(t.id) + "</span>" + (t.unit ? '<span class="tunit">' + esc(t.unit) + "</span>" : "") +
      '<span class="tdim">' + t.rows.length + "×" + t.cols.length + "</span>" + TableView.sum(R) + "</summary>" +
      '<div class="body"><div class="tlim">' + inp("lo", L.lo, t.lower) + inp("hi", L.hi, t.upper) +
      '<button type="button" class="treset"' + (modified ? "" : " disabled") + ' title="빌드 기본값으로 되돌리기">기본값</button>' +
      (t.dups ? '<span class="tnote" title="같은 좌표가 여러 번 들어와 마지막 값을 사용">중복 ' + t.dups + "</span>" : "") + "</div>" +
      '<div class="tscroll"><table class="mtx' + (R.mode === "invalid" ? " invalid" : "") + '">' + this.cells(t, R) + "</table></div></div></details>";
  };

  /* tables 시트: 데이터(#tb-data) · 경계 입력 · 기본값 버튼 · 좌우반전 */
  function TablesSheet() {
    var D = window.TB_DATA || JSON.parse($("#tb-data").textContent), T = D.tables;   // 외부 data/tables.js 우선, 없으면 내장
    this.T = T;
    this.limits = new LimitStore(state); this.judge = new TableJudge(this.limits); this.view = new TableView(state);
    this.T.forEach(function (t) { t.dp = TableView.dp(t); });
  }
  TablesSheet.prototype.card = function (i) { return $('.tcard[data-tb="' + i + '"]'); };
  TablesSheet.prototype.refresh = function (i) {             // 한 테이블만 다시 판정(입력 중 포커스 유지)
    var b = this.card(i), t = this.T[i], R = this.judge.eval(t);
    $("table.mtx", b).innerHTML = this.view.cells(t, R); $("table.mtx", b).classList.toggle("invalid", R.mode === "invalid");
    $(".tsum", b).outerHTML = TableView.sum(R);
    $$(".tlim input", b).forEach(function (x) { var def = x.dataset.k === "lo" ? t.lower : t.upper; x.classList.toggle("mod", LimitStore.num(x.value) !== def); x.classList.toggle("bad", R.mode === "invalid"); });
    $(".treset", b).disabled = !this.limits.modified(t);
    this.summary();
  };
  TablesSheet.prototype.summary = function () { $("#tb-summary").innerHTML = "테이블 <b>" + this.T.length + "</b>"; };
  TablesSheet.prototype.render = function () {
    var self = this;
    $("#tb-blocks").innerHTML = this.T.map(function (t, i) { return self.view.block(t, i, self.judge.eval(t), self.limits.modified(t)); }).join(""); this.summary(); RK.kbInit($("#tb-blocks"));
  };
  TablesSheet.prototype.applyFlip = function () {
    var self = this, b = $("#tb-flip"); b.setAttribute("aria-pressed", !!state.tbFlip); $(".st", b).textContent = state.tbFlip ? "ON" : "OFF";
    this.T.forEach(function (t, i) { var tb = $('.tcard[data-tb="' + i + '"] table.mtx'); if (tb) tb.innerHTML = self.view.cells(t, self.judge.eval(t)); });
  };
  TablesSheet.prototype.bind = function () {
    var self = this, T = this.T;
    $("#tb-blocks").addEventListener("input", function (e) {
      var x = e.target.closest(".tlim input"); if (!x) return;
      var i = +x.closest(".tcard").dataset.tb;
      self.limits.set(T[i], x.dataset.k, x.value);
      RK.save(); self.refresh(i);
    });
    $("#tb-blocks").addEventListener("click", function (e) {
      var r = e.target.closest(".treset"); if (!r) return;
      var b = r.closest(".tcard"), i = +b.dataset.tb; self.limits.reset(T[i]); RK.save();
      $$(".tlim input", b).forEach(function (x) { var d = x.dataset.k === "lo" ? T[i].lower : T[i].upper; x.value = d === null ? "" : d; });
      self.refresh(i);
    });
    $("#tb-flip").addEventListener("click", function () { state.tbFlip = !state.tbFlip; RK.save(); self.applyFlip(); });
  };
  TablesSheet.prototype.boot = function () { this.bind(); this.render(); this.applyFlip(); return { count: this.T.length }; };

  RK.tables = new TablesSheet().boot();
})();
