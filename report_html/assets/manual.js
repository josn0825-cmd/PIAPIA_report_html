/* manual.js — 시트 "매뉴얼": 리포트를 처음 여는 사람이 어떤 순서로 보고 어떤 기능을 쓰는지, 예시 화면에 번호를 붙여 안내.
   - sig.js 가 있을 때만 html 에 들어간다(sigscreen.js 다음, 대시보드 앞). 그림 · 번호 위치 = manualdata.js(window.RKM_DATA, tools/make_manual.py 가 만듦).
   - 화면에 덧붙이기만 한다: 사이드바 맨 아래에 시트 버튼 하나, main 끝에 section 하나. 다른 시트 · 저장 값 · 단축키는 건드리지 않음.
   - 글을 고치려면 아래 CHAPTERS 만 고치면 됨. {E} · {F} = 두 조건의 화면 이름(RK.terms — sigscreen.js 의 TERM_E · TERM_F).
     번호(k)는 manualdata.js 의 같은 장 · 같은 열쇠 위치에 찍힌다. 화면이 바뀌어 그림을 다시 찍을 때만 tools/make_manual.py 를 돌림.
   - 끄기: 아래 ON = false (시트 버튼 · 시트를 만들지 않음) */
(function () {
  "use strict";
  var ON = true;
  var DATA = window.RKM_DATA, RK = window.RK;
  if (!ON || !DATA || !RK || document.getElementById("sec-manual")) return;
  var ID = "sec-manual", TITLE = "매뉴얼";
  var TERMS = RK.terms || {}, TE = TERMS.E || "EEE", TF = TERMS.F || "FFF";

  /* 장 = { id(manualdata 의 장 이름), t(제목), lead(한 줄 목적), go(그 시트 id · 없으면 단추 없음), steps[{k, t(굵은 이름), d(설명)}], tip } */
  var CHAPTERS = [
    { id: "layout", t: "화면 구성", lead: "왼쪽 사이드바의 시트를 위에서 아래로 따라가면 그대로 분석 순서가 됩니다.", go: "sec-summary", steps: [
      { k: "a", t: "시트 목록", d: "요약 → SenPIA 제안 → USER 분석 → Check + · Pass + 순서로 봅니다. 오른쪽 숫자는 그 시트에 모인 ITEM 수입니다." },
      { k: "b", t: "단계 줄", d: "0 요약 → 1 제안 → 2 T 분석 → 3 그 외. 지금 단계가 진하게 보이고, 숫자는 검토한 수 / 전체 수입니다. 눌러서 그 단계로 갑니다." },
      { k: "c", t: "Excel 추출", d: "어느 시트에서나 같은 창이 열립니다(마지막 장)." },
      { k: "d", t: "단축키 · 테마", d: "단축키 목록(<kbd>?</kbd>)과 밝은 · 어두운 화면 전환." },
      { k: "e", t: "사이드바 접기", d: "<kbd>[</kbd> 키로도 접고 폅니다. 창이 좁으면 저절로 접힙니다." }
    ], tip: "<b>검토 결과는 이 PC 의 브라우저에 저장</b>됩니다. 리포트를 닫았다 열어도 남고, 다른 사람에게 전하려면 Excel 로 추출합니다." },

    { id: "summary", t: "요약 — 전체를 먼저 훑어보기", lead: "세부로 들어가기 전에 얼마나 많은 ITEM 에 차이가 있는지, 어디가 안정적인지 봅니다.", go: "sec-summary", steps: [
      { k: "a", t: "숫자 네 개", d: "전체 ITEM · 유의차가 있는 ITEM · SenPIA 가 먼저 보라고 고른 제안 · 아직 검토하지 않은 미검토." },
      { k: "b", t: "검토 진행", d: "Check + · Pass + 로 검토를 마친 비율입니다." },
      { k: "c", t: "원판 대표 이미지", d: "이번 데이터의 대표 그림." },
      { k: "d", t: "Sweet Tile 제안", d: "제안 ITEM 을 종합해 {E} · {F} 조건이 흔들려도 값이 가장 덜 변하는 위치를 ★ 로 표시합니다. 기준 타일의 값과 타일당 변화량을 넣으면 제안 위치를 실제 {E} · {F} 값으로 바꿔 보여 줍니다. 기준 타일은 Map 에서 눌러 바꿉니다." },
      { k: "e", t: "묶음별 반응", d: "이름 앞부분이 같은 ITEM 을 한 묶음으로 보고, {E} · {F} · {E}×{F} 에 반응한 ITEM 수를 칸에 적었습니다. 칸이 진할수록 강한 차이. 오른쪽은 그 묶음에서 가장 크게 변한 ITEM — 누르면 자세히 보기가 열립니다." },
      { k: "f", t: "가장 민감한 ITEM", d: "★ 제안 위치에서 한 타일 벗어날 때 가장 크게 변하는 ITEM 순서입니다." },
      { k: "g", t: "다음 단계", d: "[1 제안 →] 을 눌러 SenPIA 제안으로 넘어갑니다." }
    ] },

    { id: "sig", t: "SenPIA 제안 — 먼저 볼 ITEM 검토", lead: "SenPIA 가 {E} · {F} 조건 변화에 뚜렷하게 반응한 ITEM 을 묶음마다 상위 3개씩 골라 둔 목록입니다. 처음에는 CHECK 로 들어 있으니, 볼 필요가 없는 것만 PASS 로 바꿉니다.", go: "sec-sig", steps: [
      { k: "a", t: "범위", d: "제안(묶음마다 상위 3개) · 유의차(차이가 있는 전부) · 전체 중에서 고릅니다." },
      { k: "b", t: "정렬", d: "유의차 큰 순 / 이름순. 옆의 ⋮ 는 목록 초기화 · 더 거르기." },
      { k: "c", t: "한 줄 = ITEM 하나", d: "묶음 알약 + 이름, 반응 칸({E} · {F} · {E}×{F}, 진할수록 강한 반응), 크기(기준 대비 몇 배), 검토 상태. <kbd>↑</kbd> <kbd>↓</kbd> 로 이동합니다. 이름 옆 T 는 T ITEM 표시입니다." },
      { k: "d", t: "판정과 배수", d: "강한 차이 · 차이 있음 · 경계 같은 판정과, 기준 대비 몇 배인지(클수록 큰 차이)." },
      { k: "e", t: "반응 그림", d: "{E} 방향 · {F} 방향으로 타일을 옮길 때 값이 어떻게 변하는지 보여 줍니다. 기울기가 뚜렷할수록 그 조건에 민감합니다." },
      { k: "f", t: "Map", d: "gA 원값 · gB 원값 · 두 그룹의 차이(gA − gB)." },
      { k: "g", t: "검토", d: "PENDING(아직 안 봄) · CHECK(확인 필요) · PASS(양호). 키 <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> — 키로 검토하면 다음 ITEM 으로 넘어갑니다. 되돌리기는 <kbd>Z</kbd>." },
      { k: "h", t: "자세히 보기", d: "그림을 크게 보는 창을 엽니다(다음 장)." }
    ] },

    { id: "detail", t: "자세히 보기 — 크게 보며 넘기기", lead: "목록을 떠나지 않고 한 ITEM 의 그림을 모두 크게 봅니다. 요약 시트에서 ITEM 을 눌러도 같은 창이 열립니다.", steps: [
      { k: "a", t: "이전 · 다음", d: "‹ › 또는 <kbd>←</kbd> <kbd>→</kbd>. 지금 몇 번째인지 함께 보입니다." },
      { k: "b", t: "그림", d: "Map · 차이 Map · {E} · {F} 반응 · M - Item · 분포를 한 화면에서 봅니다." },
      { k: "c", t: "검토", d: "창을 닫지 않고 <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> 으로 검토합니다." },
      { k: "d", t: "분석 시트에서 도구로 보기", d: "타점 제외 · 영역 선택 같은 도구가 필요하면 그 ITEM 의 분석 화면으로 이동합니다." },
      { k: "e", t: "닫기", d: "× 또는 <kbd>Esc</kbd>." }
    ] },

    { id: "analysis", t: "USER 분석 — 직접 살펴보기", lead: "제안에 없는 ITEM 까지 직접 봅니다. 왼쪽 A 에서 ITEM 을 고르면 오른쪽 B 가 그 ITEM 을 크게 보여 줍니다.", go: "sec-analysis", steps: [
      { k: "a", t: "단계와 범위", d: "2 T 분석(T ITEM) → 3 그 외(나머지) 순서로 봅니다. [미검토 | 전체] 로 아직 안 본 것만 볼지 고릅니다." },
      { k: "b", t: "A 패널 보기", d: "[카드 | 목록] 을 고르고, 오른쪽에서 정렬(유의차 큰 순 · 이름순)을 바꿉니다." },
      { k: "c", t: "카드 머리", d: "검토 단추(눌러서 PENDING · CHECK · PASS), 근거(SenPIA 판정 이유), 복사(그림을 클립보드로 — <kbd>D</kbd>)." },
      { k: "d", t: "B 패널 탭", d: "Map / {E} · {F} 반응 / M - Item / Dist.(누적 분포) / 근거." },
      { k: "e", t: "B 도구", d: "원값 · 타일 중앙값 전환, 선택 · 강조(끌어서 고른 타점을 강조), 이상치 자동 숨김(중앙값에서 크게 벗어난 타점을 숨김), ⋮ 는 선택 해제 · 제외 초기화." },
      { k: "f", t: "ITEM 검색", d: "이름 일부로 찾습니다." },
      { k: "g", t: "분할선", d: "끌어서 A · B 너비를 조절합니다." }
    ], tip: "카드를 고른 상태에서 <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> 으로 검토하면 자동으로 다음 카드로 넘어갑니다." },

    { id: "list", t: "목록 — 여러 ITEM 을 한 번에 검토", lead: "비슷한 ITEM 이 많을 때는 목록에서 여러 줄을 골라 한 번에 검토합니다.", go: "sec-analysis", steps: [
      { k: "a", t: "목록 보기", d: "한 줄에 ITEM 하나, 같은 묶음끼리 모여 있습니다. 줄을 누르면 B 가 그 ITEM 으로 바뀝니다." },
      { k: "b", t: "묶음 알약", d: "누르면 그 묶음만 봅니다. 머리의 「묶음 … ✕」 로 풉니다." },
      { k: "c", t: "여러 줄 고르기", d: "누른 채 훑기 · <kbd>Shift</kbd> 클릭(범위) · <kbd>Ctrl</kbd> 클릭(하나씩) · <kbd>Ctrl</kbd> <kbd>A</kbd>(지금 목록 전부)." },
      { k: "d", t: "선택 막대", d: "고른 줄 전부를 한 번에 PENDING · CHECK · PASS(키 <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>). 잘못 눌렀으면 <kbd>Z</kbd> 한 번으로 전부 되돌립니다. 줄 안의 검토 단추는 그 줄만 바꿉니다." }
    ] },

    { id: "check", t: "Check + · Pass + — 검토한 것 모아 보기", lead: "검토한 ITEM 은 결과에 따라 두 시트에 모입니다. 마지막에 Check + 만 다시 훑어보면 됩니다.", go: "sec-check", steps: [
      { k: "a", t: "모음 시트", d: "CHECK 한 ITEM 은 Check +, PASS 한 ITEM 은 Pass + 에 모입니다. 숫자는 모인 수입니다." },
      { k: "b", t: "같은 화면", d: "USER 분석과 같은 화면 · 같은 도구로 다시 살펴봅니다." },
      { k: "c", t: "검토 바꾸기", d: "여기서 검토를 바꾸면 그에 맞는 시트로 옮겨집니다." }
    ] },

    { id: "excel", t: "Excel 추출 — 결과 내보내기", lead: "검토 결과와 그림을 Excel 파일로 저장합니다.", steps: [
      { k: "a", t: "기본 시트", d: "요약 · Map 은 항상 들어갑니다." },
      { k: "b", t: "ITEM 그룹", d: "넣을 그룹을 고릅니다(그룹마다 시트 1개). 같은 ITEM 이 여러 그룹에 있으면 위쪽 그룹 시트에만 넣습니다." },
      { k: "c", t: "저장 위치 고르기", d: "켜 두면 추출을 누를 때 저장 창이 뜹니다. 끄면 다운로드 폴더에 저장됩니다." },
      { k: "d", t: "추출", d: "ITEM 수가 많으면 시간이 걸립니다. 끝날 때까지 창을 닫지 않습니다." }
    ] }
  ];

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function term(s) { return String(s).replace(/\{E\}/g, TE).replace(/\{F\}/g, TF); }
  function go(page) { var b = document.querySelector('.rk-navbtn[data-page="' + page + '"]'); if (b) b.click(); }

  /* ── 시트 버튼(사이드바 맨 아래) + 시트(main 끝). RK.start() 전에 만들어야 셸이 버튼을 묶는다 */
  var list = document.querySelector(".rk-navlist"), main = document.getElementById("rk-main") || document.querySelector("main");
  if (!list || !main) return;
  var li = el("li", "mn-navli"), nb = el("button", "rk-navbtn");
  nb.type = "button"; nb.dataset.page = ID; nb.setAttribute("aria-controls", ID); nb.title = TITLE + " — 처음 보는 사람을 위한 순서 안내";
  nb.innerHTML = '<svg class="ico" viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M9 8h7M9 12h5"/></svg><span class="lbl">' + TITLE + '</span><span class="cnt"></span>';
  nb.addEventListener("click", function () { if (window.RKS && window.RKS.showPage) window.RKS.showPage(ID, "user"); });   // 셸은 로드 때 있던 버튼만 묶으므로 직접 연다(셸 계약 RKS.showPage)
  li.appendChild(nb); list.appendChild(li);
  var sec = el("section", "rk-page mn-page"); sec.id = ID; sec.dataset.title = TITLE; sec.hidden = true; sec.setAttribute("aria-label", TITLE);
  main.appendChild(sec);

  /* ── 그림 한 장 + 번호. host = 번호를 올릴 상자, 같은 번호의 설명 줄(li)과 서로 강조 */
  function figure(ch, marks, onHover) {
    var size = DATA.size[marks.img] || DATA.view, W = size[0], H = size[1];
    var fig = el("button", "mn-fig"); fig.type = "button"; fig.title = "눌러서 크게 보기";
    fig.style.maxWidth = W + "px";                               // 잘라 낸 그림(창 하나)은 제 크기보다 커지지 않게
    var img = el("img"); img.alt = ch.t + " 예시 화면"; img.width = W; img.height = H; img.decoding = "async"; img.src = DATA.img[marks.img]; fig.appendChild(img);
    var pins = {}, boxes = {};
    ch.steps.forEach(function (st, i) {
      var r = marks[st.k]; if (!r) return;
      var box = el("span", "mn-box"); box.style.cssText = "left:" + (r[0] / W * 100) + "%;top:" + (r[1] / H * 100) + "%;width:" + (r[2] / W * 100) + "%;height:" + (r[3] / H * 100) + "%";
      var px = Math.min(W - 14, Math.max(14, r[0])), py = Math.min(H - 14, Math.max(14, r[1]));
      var pin = el("span", "mn-pin", String(i + 1)); pin.style.cssText = "left:" + (px / W * 100) + "%;top:" + (py / H * 100) + "%";
      pin.addEventListener("mouseenter", function () { onHover(st.k, true); }); pin.addEventListener("mouseleave", function () { onHover(st.k, false); });
      fig.appendChild(box); fig.appendChild(pin); pins[st.k] = pin; boxes[st.k] = box;
    });
    return { el: fig, pins: pins, boxes: boxes, W: W, H: H };
  }

  /* ── 크게 보기(그림 원래 크기 · 번호 포함). 바깥 · × · Esc = 닫기 */
  var zoom = null, zoomPrev = null;
  function zoomClose() { if (!zoom || zoom.hidden) return; zoom.hidden = true; zoom.querySelector(".in").textContent = ""; if (zoomPrev && zoomPrev.focus) zoomPrev.focus({ preventScroll: true }); zoomPrev = null; }
  function zoomOpen(ch, marks) {
    if (!zoom) {
      zoom = el("div", "mn-zoom"); zoom.hidden = true; zoom.setAttribute("role", "dialog"); zoom.setAttribute("aria-modal", "true"); zoom.setAttribute("aria-label", "예시 화면 크게 보기");
      zoom.appendChild(el("div", "in")); var x = el("button", "x", "×"); x.type = "button"; x.setAttribute("aria-label", "닫기"); zoom.appendChild(x);
      zoom.addEventListener("click", zoomClose); document.body.appendChild(zoom);
      document.addEventListener("keydown", function (e) { if (e.key === "Escape" && zoom && !zoom.hidden) { e.stopImmediatePropagation(); e.preventDefault(); zoomClose(); } }, true);
    }
    var f = figure(ch, marks, function () { }), inn = zoom.querySelector(".in");
    f.el.style.cssText = "width:" + f.W + "px;max-width:none;border:0;border-radius:0;cursor:zoom-out"; f.el.title = "";
    inn.textContent = ""; inn.appendChild(f.el); zoomPrev = document.activeElement; zoom.hidden = false; zoom.querySelector(".x").focus();
  }

  /* ── 단축키 표: 대시보드의 단축키 도움말(.rk-keyhelp)을 그대로 옮겨 와 늘 같은 내용 */
  function keys() {
    var src = document.querySelector(".rk-keyhelp .kh"), wrap = el("div", "mn-keys"); if (!src) return null;
    var cur = null;
    [].forEach.call(src.children, function (c) {
      if (c.tagName === "H4") { cur = el("div"); cur.appendChild(el("h4", null, c.innerHTML)); wrap.appendChild(cur); }
      else if (c.tagName === "TABLE" && cur) cur.appendChild(c.cloneNode(true));
    });
    return wrap.children.length ? wrap : null;
  }

  var built = false;
  function build() {
    if (built) return; built = true;
    var head = el("div", "mn-head"); head.appendChild(el("h2", null, TITLE)); head.appendChild(el("p", null, "처음 보는 사람을 위한 순서 안내 — 위에서 아래로 따라 하면 됩니다. 그림의 번호와 아래 설명의 번호가 같습니다.")); sec.appendChild(head);
    var toc = el("div", "mn-toc"); toc.setAttribute("role", "navigation"); toc.setAttribute("aria-label", "매뉴얼 차례"); sec.appendChild(toc);
    var note = "<b>예시 그림은 샘플 데이터</b>로 찍은 것이라 ITEM 이름과 숫자는 실제 화면과 다릅니다.";
    if (TE !== "EEE" || TF !== "FFF") note += " 그림 속 <b>EEE · FFF</b> 는 이 리포트의 <b>" + TE + " · " + TF + "</b> 입니다.";
    sec.appendChild(el("p", "mn-note", note));
    var n = 0;
    function chapter(title, lead, goPage, fill) {
      var no = ++n, box = el("article", "mn-ch"), hd = el("header"); box.id = "mn-ch" + no;
      hd.appendChild(el("span", "n", String(no))); hd.appendChild(el("h3", null, term(title))); hd.appendChild(el("p", "lead", term(lead)));
      if (goPage && document.getElementById(goPage)) { var g = el("button", "mn-go", "이 시트 열기 →"); g.type = "button"; g.addEventListener("click", function () { go(goPage); }); hd.appendChild(g); }
      box.appendChild(hd); var body = el("div", "mn-body"); fill(body); box.appendChild(body); sec.appendChild(box);
      var tb = el("button", null, '<span class="n">' + no + "</span>" + term(title).split(" — ")[0]); tb.type = "button";
      tb.addEventListener("click", function () { box.scrollIntoView({ block: "start", behavior: "smooth" }); }); toc.appendChild(tb);
    }
    CHAPTERS.forEach(function (ch) {
      var marks = DATA.marks[ch.id]; if (!marks || !DATA.img[marks.img]) return;
      chapter(ch.t, ch.lead, ch.go, function (body) {
        var rows = {}, f = figure(ch, marks, hover);
        function hover(k, on) { if (f.pins[k]) f.pins[k].classList.toggle("on", on); if (f.boxes[k]) f.boxes[k].classList.toggle("on", on); if (rows[k]) rows[k].classList.toggle("on", on); }
        f.el.appendChild(el("span", "cap", "눌러서 크게 보기")); f.el.addEventListener("click", function () { zoomOpen(ch, marks); });
        body.appendChild(f.el);
        var ol = el("ol", "mn-steps");
        ch.steps.forEach(function (st, i) {
          if (!marks[st.k]) return;
          var r = el("li", null, '<span class="n">' + (i + 1) + "</span><span><b>" + term(st.t) + '</b> <span class="d">— ' + term(st.d) + "</span></span>");
          r.addEventListener("mouseenter", function () { hover(st.k, true); }); r.addEventListener("mouseleave", function () { hover(st.k, false); });
          rows[st.k] = r; ol.appendChild(r);
        });
        body.appendChild(ol);
        if (ch.tip) body.appendChild(el("p", "mn-tip", term(ch.tip)));
      });
    });
    (function addKeys(left) {                                   // 단축키 도움말은 대시보드가 만든다 — 아직 없으면 조금 뒤 다시(시작 시트가 매뉴얼일 때)
      var kt = keys();
      if (kt) chapter("단축키", "화면 어디서나 사이드바 아래의 [단축키] 단추나 ? 키로 같은 표를 볼 수 있습니다.", null, function (body) { body.appendChild(kt); });
      else if (left > 0) setTimeout(function () { addKeys(left - 1); }, 300);
    })(10);
  }

  /* 시트가 처음 보일 때 만든다(그림 디코딩을 그때까지 미룸). 스크롤 모드처럼 처음부터 보이는 경우도 같은 길 */
  new MutationObserver(function () { if (!sec.hidden) build(); }).observe(sec, { attributes: true, attributeFilter: ["hidden"] });
  RK.manual = { build: build, chapters: CHAPTERS };   // 점검용
})();
