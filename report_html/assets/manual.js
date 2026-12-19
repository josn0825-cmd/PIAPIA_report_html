/* manual.js — 시트 "매뉴얼": 리포트를 처음 여는 사람이 어떤 순서로 보고 어떤 기능을 쓰는지, 예시 화면에 번호를 붙여 안내.
   - sig.js 가 있을 때만 html 에 들어간다(sigscreen.js 다음, 대시보드 앞). 그림 · 번호 위치 = manualdata.js(window.RKM_DATA, tools/make_manual.py 가 만듦).
   - 화면에 덧붙이기만 한다: 사이드바 맨 아래에 시트 버튼 하나, main 끝에 section 하나. 다른 시트 · 저장 값 · 단축키는 건드리지 않음.
   - 글을 고치려면 아래 CHAPTERS 만 고치면 됨. 글 속 {E} · {F} 는 두 조건의 화면 이름(RK.terms — sigscreen.js 의 TERM_E · TERM_F)으로 바뀜(지금 글은 짧은 이름 E · F 를 직접 씀).
     번호(k)는 manualdata.js 의 같은 장 · 같은 열쇠 위치에 찍힌다. 화면이 바뀌어 그림을 다시 찍을 때만 tools/make_manual.py 를 돌림.
   - 끄기: 아래 ON = false (시트 버튼 · 시트를 만들지 않음) */
(function () {
  "use strict";
  var ON = true;
  var DATA = window.RKM_DATA, RK = window.RK;
  if (!ON || !DATA || !RK || document.getElementById("sec-manual")) return;
  var ID = "sec-manual", TITLE = "매뉴얼";
  var TERMS = RK.terms || {}, TE = TERMS.E || "EEE", TF = TERMS.F || "FFF";

  /* 장 = { t(제목), toc(차례에 쓸 짧은 이름 · 없으면 제목 앞부분), lead(한 줄 목적), go(그 시트 id · 없으면 단추 없음), parts[ 장면 ] }
     장면 = { id(manualdata 의 장면 이름), sub(작은 제목 · 없어도 됨), steps[{k, t(굵은 이름), d(설명)}], tip } */
  var CHAPTERS = [
    { t: "화면 구성", lead: "왼쪽 사이드바의 시트를 위에서 아래로 따라가면 그대로 분석 순서가 됩니다.", go: "sec-summary", parts: [
      { id: "layout", steps: [
        { k: "a", t: "시트 목록", d: "요약 → SenPIA 제안 → USER 분석 → Check + · Pass + 순서로 봅니다. 오른쪽 숫자는 그 시트에 모인 ITEM 수입니다." },
        { k: "b", t: "단계 줄", d: "0 요약 → 1 제안 → 2 T 분석(제품별 스크린 Item 분석) → 3 그 외(스크린 Item 이 아닌 항목). 지금 단계가 진하게 보이고, 숫자는 검토한 수 / 전체 수입니다. 눌러서 그 단계로 갑니다." },
        { k: "c", t: "Excel 추출", d: "어느 시트에서나 같은 창이 열립니다(Excel 추출 장)." },
        { k: "d", t: "단축키 · 테마", d: "단축키 목록(<kbd>?</kbd>)과 밝은 · 어두운 화면 전환." },
        { k: "e", t: "사이드바 접기", d: "<kbd>[</kbd> 키로도 접고 폅니다. 창이 좁으면 저절로 접힙니다." }
      ], tip: "<b>검토 결과는 이 PC 의 브라우저에 저장</b>됩니다. 리포트를 닫았다 열어도 남고, 다른 사람에게 전하려면 Excel 로 추출합니다." }
    ] },

    { t: "요약 — 전체를 먼저 훑어보기", lead: "세부로 들어가기 전에 얼마나 많은 ITEM 에 차이가 있는지, 어느 묶음이 어느 조건에 반응하는지, 어디가 안정적인지 봅니다.", go: "sec-summary", parts: [
      { id: "sum_top", sub: "숫자 · Map · Sweet spot", steps: [
        { k: "a", t: "숫자 네 개", d: "전체 ITEM · 유의차(강한 차이 + 차이 있음) · SenPIA 제안(유의차 중 묶음마다 상위 3개) · 미검토(아직 CHECK · PASS 를 정하지 않은 것)." },
        { k: "b", t: "검토 진행", d: "Check + · Pass + 로 검토를 마친 비율입니다." },
        { k: "c", t: "Map 대표 이미지", d: "이번 데이터의 대표 그림. 누르면 새 탭에서 원본이 열립니다." },
        { k: "d", t: "Sweet spot Map", d: "평가그룹의 슬롯 배치입니다. ★ = 제안 위치(진한 테두리 = ★ 을 중심으로 한 샷 크기 범위 — 샷 경계와 어긋날 수 있음), 파란 칸 = 센터 샷(처음에는 가운데), 회색 = 제안 위치에서 볼 때 안전 범위 밖인 샷. 샷을 누르면 센터 샷이 바뀝니다." },
        { k: "e", t: "제안 위치", d: "제안 ITEM 들의 예측 변화가 모두 기준 안에 드는 '안전 범위'가 가장 넓은 지점 — E · F 조건이 조금 흔들려도 값이 가장 덜 변하는 곳입니다. 아래 줄은 센터 샷에서 어느 쪽으로 몇 샷인지입니다." },
        { k: "f", t: "센터 샷 값 넣기", d: "센터 샷의 E · F 값과 샷 하나마다 더해지는 값(E = 오른쪽 샷마다, F = 위쪽 샷마다)을 넣으면 제안 위치를 실제 E · F 값으로 바꿔 보여 줍니다." }
      ] },
      { id: "sum_bottom", sub: "묶음별 반응 · 가장 민감한 ITEM", steps: [
        { k: "a", t: "세 지표", d: "E = 좌우 샷 단계에 따른 변화, F = 상하 샷 단계에 따른 변화, E×F = E 에 따라 F 반응이 달라지는 정도." },
        { k: "b", t: "칸 숫자와 색", d: "그 묶음 · 그 지표에서 유의차가 있는 ITEM 수입니다. 칸이 진할수록 그중 가장 큰 차이가 큽니다. 칸을 누르면 그 지표에서 가장 큰 ITEM 의 자세히 보기가 열립니다." },
        { k: "c", t: "가장 큰 ITEM", d: "그 묶음에서 가장 크게 변한 ITEM 의 작은 Map 과 반응 요약(예: E 반응 · 오른쪽으로 갈수록 증가). 누르면 자세히 보기." },
        { k: "d", t: "크기", d: "막대 다섯 칸 = 기준 대비 ×1 · ×2.5 · ×5 · ×10 · ×20 단계, 숫자 = 기준 대비 배수." },
        { k: "e", t: "가장 민감한 ITEM", d: "★ 제안 위치에서 한 샷 벗어날 때 변하는 크기가 기준의 몇 % 인지, 큰 순서입니다. 100% 에 가까울수록 위치가 조금만 어긋나도 차이가 납니다. 이름을 누르면 자세히 보기." }
      ], tip: "<b>묶음</b> = 이름 앞부분이 같은 ITEM 들. 리포트 전체에서 같은 묶음은 같은 색 알약으로 표시됩니다. 다 봤으면 위 단계 줄의 [1 제안 →] 으로 넘어갑니다." }
    ] },

    { t: "SenPIA 제안 — 먼저 볼 ITEM 검토", lead: "SenPIA 가 E · F 조건 변화에 뚜렷하게 반응한 ITEM 을 묶음마다 상위 3개씩 골라 둔 목록입니다. 처음에는 CHECK 로 들어 있으니, 볼 필요가 없는 것만 PASS 로 바꿉니다.", go: "sec-sig", parts: [
      { id: "sig_list", sub: "왼쪽 — 목록 읽는 법", steps: [
        { k: "a", t: "범위", d: "제안(강한 차이 + 차이 있음 중 묶음마다 상위 3개) · 유의차(강한 차이 + 차이 있음 전부) · 전체. 숫자는 ITEM 수입니다." },
        { k: "b", t: "정렬 · 옵션", d: "유의차 큰 순(평균 차이가 큰 묶음부터, 묶음 안에서는 큰 순) / 이름순. ⋮ = 목록 초기화 · 더 거르기." },
        { k: "c", t: "열", d: "ITEM(묶음 · 이름) / 반응(E · F · E×F) / 크기(기준 대비 배수) / 검토." },
        { k: "d", t: "묶음 알약", d: "같은 색 = 같은 묶음. 마우스를 올리면 같은 묶음 줄이 함께 표시됩니다." },
        { k: "e", t: "T", d: "제품별 스크린 Item(T ITEM) 표시. 묶음 안에서 유의차 순서보다 먼저 뽑힙니다." },
        { k: "f", t: "반응 칸", d: "왼쪽부터 E · F · E×F. 색 = 판정 등급(옅은 회색 = 차이 없음 → 경계 → 차이 있음 → 가장 진한 색 = 강한 차이), 칸 안 무늬 = 반응 모양(한쪽으로 갈수록 증가 · 감소, 가운데가 높음 · 낮음). 마우스를 올리면 글로 보입니다." },
        { k: "g", t: "크기", d: "막대 = ×1 · ×2.5 · ×5 · ×10 · ×20 단계, 숫자 = 기준 대비 배수(확실한 최소값 기준 — 아무리 적게 잡아도 이만큼)." },
        { k: "h", t: "검토", d: "깃발 = CHECK. 고른 줄에서는 단추로 보이고 눌러서 바꿉니다. <kbd>↑</kbd> <kbd>↓</kbd> 로 줄을 옮깁니다." }
      ] },
      { id: "sig_why", sub: "오른쪽 위 — 판정과 반응 그림", steps: [
        { k: "a", t: "판정 등급", d: "강한 차이 · 차이 있음 · 경계 · 차이 없음. 기준을 넘으면 차이 있음, 기준의 2.5배를 넘으면 강한 차이입니다." },
        { k: "b", t: "기준 대비 배수", d: "가장 크게 반응한 지표가 기준의 몇 배인지. 클수록 뚜렷한 차이입니다." },
        { k: "c", t: "한 줄 요약", d: "어느 조건에 어떻게 반응하는지(예: E 반응 · 오른쪽으로 갈수록 감소). 마우스를 올리면 전체 변화량과 한 칸당 변화가 보입니다." },
        { k: "d", t: "그림 머리", d: "지표 이름 · 크기 막대 · 배수 · 반응 모양." },
        { k: "e", t: "E 반응 그림", d: "가로 = E 단계(왼쪽 샷 · 센터 · 오른쪽 샷), 세로 = 평가그룹 − 대조그룹. 점 = F 가 센터 줄인 샷만 골라 단계마다 모은 값, 선 = 판정에 쓴 반응 곡선(추세), 세로 점선 = 센터 조건. 선이 기울거나 휘어 있으면 E 에 반응한다는 뜻입니다. 점에 마우스를 올리면 그 단계의 값과 샷 수가 보입니다." },
        { k: "f", t: "F 반응 그림", d: "같은 방식으로 F 단계(아래 샷 · 센터 · 위 샷). 두 그림은 세로축 범위가 같아 높낮이를 바로 비교할 수 있습니다. 평평하면 '반응 없음'." },
        { k: "g", t: "E×F 반응", d: "E 에 따라 F 반응이 달라지는지 — 두 조건이 함께 작용하는 정도입니다." }
      ] },
      { id: "sig_map", sub: "오른쪽 아래 — Map 과 검토", steps: [
        { k: "a", t: "평가그룹 원값", d: "평가그룹의 슬롯 값 그대로. 파랑 = 낮음, 빨강 = 높음." },
        { k: "b", t: "대조그룹 원값", d: "같은 색 범위로 그린 대조그룹. 두 Map 을 나란히 놓고 무늬가 다른 곳을 찾습니다." },
        { k: "c", t: "평가그룹 − 대조그룹 (차이 Map)", d: "같은 슬롯끼리 뺀 값을 주변 7×7 로 평균해 σ 로 나눈 것. 주황 = 평가그룹이 높음, 보라 = 대조그룹이 높음, 흰색 = 차이 없음. 색이 한쪽으로 치우쳐 띠나 덩어리를 이루면 위치(조건)에 따라 차이가 난다는 뜻이고, 점점이 흩어져 있으면 우연한 변동에 가깝습니다." },
        { k: "d", t: "원값 색 범위", d: "평가그룹 · 대조그룹이 함께 쓰는 범위(두 그룹 값의 p1 ~ p99)." },
        { k: "e", t: "차이 색 범위", d: "왼쪽 끝 = 대조그룹이 1σ 이상 높음, 가운데 = 0, 오른쪽 끝 = 평가그룹이 1σ 이상 높음." },
        { k: "f", t: "검토", d: "PENDING(아직 안 봄) · CHECK(확인 필요) · PASS(양호). 키 <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> — 키로 검토하면 다음 ITEM 으로 넘어갑니다. 되돌리기는 <kbd>Z</kbd>." },
        { k: "g", t: "자세히 보기", d: "그림을 크게 보는 창을 엽니다(다음 장)." },
        { k: "h", t: "판정 수치", d: "펼치면 지표별 추정 크기 · 확실한 최소 · 최대 · 기준 값과 튀는 슬롯 수가 나옵니다." }
      ] }
    ] },

    { t: "자세히 보기 — 크게 보며 넘기기", lead: "목록을 떠나지 않고 한 ITEM 의 그림을 모두 크게 봅니다. 요약 시트에서 ITEM 을 눌러도 같은 창이 열립니다.", parts: [
      { id: "detail", steps: [
        { k: "a", t: "이전 · 다음", d: "‹ › 또는 <kbd>←</kbd> <kbd>→</kbd>. 지금 몇 번째인지 함께 보입니다." },
        { k: "b", t: "그림", d: "평가그룹 Map · 차이 Map · E · F 반응 · Metro - Item · Dist. 를 한 화면에서 봅니다. 읽는 법은 앞 장 · 뒤의 B 패널 장과 같습니다." },
        { k: "c", t: "검토", d: "창을 닫지 않고 <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> 으로 검토합니다." },
        { k: "d", t: "분석 시트에서 도구로 보기", d: "강조 · 제외 같은 도구가 필요하면 그 ITEM 의 분석 화면으로 이동합니다." },
        { k: "e", t: "닫기", d: "× 또는 <kbd>Esc</kbd>." }
      ] }
    ] },

    { t: "USER 분석 — 화면과 흐름", toc: "USER 분석", lead: "제안에 없는 ITEM 까지 직접 봅니다. 왼쪽 A 는 ITEM 을 고르는 곳, 오른쪽 B 는 고른 그림 형식으로 크게 보는 곳이고 둘은 서로 따라 움직입니다.", go: "sec-analysis", parts: [
      { id: "analysis", sub: "전체 화면", steps: [
        { k: "a", t: "분석 대상", d: "1 제안 → 2 <b>T 분석 = 제품별 스크린 Item 분석</b>(T 표시가 붙은 ITEM) → 3 <b>그 외 분석 = 스크린 Item 이 아닌 항목</b>. 숫자 = 검토한 수 / 전체 수. 눌러서 대상을 바꿉니다." },
        { k: "b", t: "검토 거르기", d: "미검토(아직 검토하지 않은 ITEM 만) / 전체(CHECK 포함 — PASS 는 Pass + 시트에서)." },
        { k: "c", t: "ITEM 검색", d: "이름 일부로 찾습니다. <kbd>,</kbd> 또는 <kbd>&amp;</kbd> = 모두 포함, <kbd>@</kbd> 또는 <kbd>|</kbd> = 하나라도 포함. A · B 양쪽에 적용됩니다." },
        { k: "d", t: "A 보기 · 정렬", d: "[카드 | 목록] 을 고르고, 오른쪽에서 정렬(유의차 큰 순 · 이름순)을 바꿉니다." },
        { k: "e", t: "A 카드", d: "ITEM 하나의 요약입니다. 누르면 선택되고 <b>B 가 같은 ITEM 의 카드로 스크롤</b>됩니다." },
        { k: "f", t: "B 카드", d: "같은 ITEM 을 탭에서 고른 그림으로 크게 보여 줍니다. <b>B 카드를 누르면 A 가 그 ITEM 으로 따라옵니다.</b>" },
        { k: "g", t: "분할선", d: "끌어서 A · B 너비를 조절합니다. 좁아지면 덜 급한 칸부터 접힙니다." }
      ], tip: "<kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> 로 A 의 카드를 옮기고 <kbd>Enter</kbd> 를 누르면 B 가 짝 카드로 이동합니다. <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> 으로 검토하면 다음 카드로 넘어가고 B 도 함께 따라옵니다." },
      { id: "an_card", sub: "A 카드 읽는 법", steps: [
        { k: "a", t: "순위", d: "유의차 순위(#17 = 전체에서 17번째로 큼). 마우스를 올리면 판정과 배수가 보입니다." },
        { k: "b", t: "검토 단추", d: "눌러서 PENDING · CHECK · PASS 를 고릅니다." },
        { k: "c", t: "이상치 숨김 표식", d: "이 카드에서 자동으로 숨긴 타점이 있다는 뜻입니다(올리면 개수)." },
        { k: "d", t: "근거 · 복사", d: "근거 = B 의 근거 탭으로, 복사 = 카드 그림을 클립보드로(<kbd>D</kbd>)." },
        { k: "e", t: "지표 줄", d: "E · F · E×F 반응 칸, 판정, 주로 반응한 조건." },
        { k: "f", t: "평가그룹 Map", d: "평가그룹의 슬롯 값. 파랑 = 낮음, 빨강 = 높음." },
        { k: "g", t: "차이 Map", d: "평가그룹 − 대조그룹. 주황 = 평가그룹이 높음, 보라 = 대조그룹이 높음." },
        { k: "h", t: "반응 그림", d: "E · F 반응을 작게. 오른쪽 위 숫자 = 기준 대비 배수." },
        { k: "i", t: "Metro - Item", d: "가로 = Metro 구분인자, 세로 = ITEM 값. 주황 = 평가그룹, 회색 = 대조그룹, 선 = 추세." },
        { k: "j", t: "Dist.", d: "값의 누적 분포. 실선 = 평가그룹, 점선 = 대조그룹. 두 선이 벌어질수록 분포가 다릅니다." },
        { k: "k", t: "아래 줄", d: "평균과 기준 대비 배수." }
      ] }
    ] },

    { t: "USER 분석 — B 패널의 그림과 도구", toc: "B 패널 그림 · 도구", lead: "탭을 바꾸면 B 의 모든 카드가 그 그림으로 바뀝니다. 같은 ITEM 을 여러 각도에서 확인합니다.", go: "sec-analysis", parts: [
      { id: "b_map", sub: "Map 탭", steps: [
        { k: "a", t: "탭", d: "Map / E · F 반응 / Metro - Item / Dist. / 근거." },
        { k: "b", t: "원값 · 샷 중앙값", d: "원값 = 슬롯 값 그대로, 샷 중앙값 = 같은 샷 슬롯들의 중앙값(샷 단위 무늬가 또렷해짐)." },
        { k: "c", t: "그리드", d: "한 화면에 카드를 몇 열 × 몇 행 놓을지(자동 또는 직접)." },
        { k: "d", t: "평가그룹 Map", d: "평가그룹의 값. 격자선 = 샷 경계." },
        { k: "e", t: "대조그룹 Map", d: "같은 색 범위로 그린 대조그룹." },
        { k: "f", t: "색 범위", d: "평가그룹 · 대조그룹 공통, 원값 p1 ~ p99(밖은 끝 색)." },
        { k: "g", t: "DIFF", d: "평가그룹 − 대조그룹을 σ 로 나눈 차이 Map. 주황 = 평가그룹이 높음, 보라 = 대조그룹이 높음." },
        { k: "h", t: "차이 색", d: "7단계. −1σ 아래(대조그룹 높음) · +1σ 위(평가그룹 높음)는 끝 색." }
      ] },
      { id: "b_xy", sub: "E · F 반응 탭", steps: [
        { k: "a", t: "머리", d: "지표 · 크기 막대 · 배수 · 반응 모양. 마우스를 올리면 추정 크기 · 확실한 최소 · 최대 · 기준이 보입니다." },
        { k: "b", t: "E 반응", d: "가로 = E 단계, 세로 = 평가그룹 − 대조그룹. 점 = 단계마다 모은 값, 선 = 반응 곡선, 세로 점선 = 센터. 기울거나 휘어 있으면 E 에 반응합니다." },
        { k: "c", t: "F 반응", d: "같은 방식으로 F 단계. 세로축 범위가 E 그림과 같아 바로 비교됩니다." }
      ] },
      { id: "b_mi", sub: "Metro - Item 탭", steps: [
        { k: "a", t: "x축 고르기", d: "가로축에 놓을 Metro 구분인자를 바꿉니다(A 카드의 작은 Metro - Item 도 함께 바뀜)." },
        { k: "b", t: "평가그룹 · 대조그룹", d: "가로 = Metro 구분인자 값, 세로 = ITEM 값. 주황 = 평가그룹, 회색 = 대조그룹, 선 = 추세, 회색 띠 = 기준(대조그룹) 범위. 평가그룹 점이 띠 밖으로 나가는 구간이 차이가 나는 곳입니다. 마우스를 올리면 기준 밖 점 수와 기울기가 보입니다." },
        { k: "c", t: "중심 맞춤 비교", d: "평가그룹을 대조그룹 중심에 맞춰 옮긴 뒤 모양만 비교합니다. 아래 띠 = 구간별 평가그룹 − 대조그룹: 회색 = 대조그룹 1σ 안(정상), 주홍 = 1σ 밖, ◆ = 퍼짐(산포)이 다른 구간." }
      ] },
      { id: "b_dist", sub: "Dist. 탭", steps: [
        { k: "a", t: "누적 분포", d: "가로 = ITEM 값, 세로 = 그 값 이하인 타점의 비율. 주황 실선 = 평가그룹, 회색 점선 = 대조그룹." },
        { k: "b", t: "읽는 법", d: "두 선이 좌우로 벌어지면 값의 수준이 다르고, 가파른 정도가 다르면 퍼짐이 다릅니다. 겹치면 차이가 없습니다." }
      ] },
      { id: "b_why", sub: "근거 탭", steps: [
        { k: "a", t: "판정 문장", d: "어느 조건에 어떻게 반응했는지 글로 적혀 있습니다." },
        { k: "b", t: "지표별 크기", d: "E · F · E×F 각각의 막대와 배수. 마우스를 올리면 추정 크기 · 확실한 최소 · 최대 · 기준이 보입니다." }
      ] },
      { id: "b_tools", sub: "그림 도구", steps: [
        { k: "a", t: "선택", d: "기본 커서. 끌어도 아무 일이 없습니다(<kbd>Esc</kbd> 로도 돌아옴)." },
        { k: "b", t: "강조", d: "그림 위를 끌어 상자로 고른 타점을 강조합니다. ⌄ 에서 범위를 고릅니다 — 이 ITEM 만 / 모든 ITEM(같은 슬롯 위치를 모든 ITEM 에서 강조). 한 ITEM 에서 이상한 위치가 다른 ITEM 에서도 이상한지 볼 때 씁니다." },
        { k: "c", t: "제외", d: "끌어 고른 타점을 그림과 계산에서 뺍니다(Metro - Item · Dist. 탭에서 보임). 범위는 강조와 같습니다." },
        { k: "d", t: "이상치 자동 숨김", d: "카드마다 중앙값 ± 5σ 밖 타점을 숨기고 축과 추세선을 다시 맞춥니다. A 의 작은 그림과 B 의 Map · Metro - Item · Dist. 에 함께 적용됩니다." },
        { k: "e", t: "⋮", d: "선택 해제 · 제외 초기화." },
        { k: "f", t: "그리드", d: "카드 배치(열 × 행)." }
      ] }
    ] },

    { t: "목록 — 훑어보고 한 번에 검토", toc: "목록", lead: "ITEM 이 많을 때는 A 를 목록으로 바꿔 숫자로 훑어보고, 비슷한 것은 여러 줄을 골라 한 번에 검토합니다.", go: "sec-analysis", parts: [
      { id: "list_cols", sub: "목록의 칸", steps: [
        { k: "a", t: "#", d: "지금 정렬에서의 순서. 고른 줄에는 ✓ 가 붙습니다." },
        { k: "b", t: "ITEM", d: "묶음 알약 + 나머지 이름. 같은 묶음끼리 모여 있습니다." },
        { k: "c", t: "검토", d: "눌러서 그 줄만 바꿉니다." },
        { k: "d", t: "유의차", d: "기준 대비 배수. 앞의 막대 아이콘 색 = 판정 등급." },
        { k: "e", t: "이탈", d: "가로 위치로 나눈 구간 가운데 평가그룹이 대조그룹 ±1σ 밖으로 나간 구간 수 / 전체 구간 수." },
        { k: "f", t: "diff 그림", d: "구간별 평가그룹 − 대조그룹을 작은 막대로. 주홍 막대 = 대조그룹 1σ 밖(이탈 수와 같음)." },
        { k: "g", t: "B 패널", d: "줄을 누르면 B 가 그 ITEM 으로 바뀝니다." }
      ], tip: "A 가 좁으면 diff 그림 → 이탈 → 유의차 순으로 칸이 접힙니다. 분할선을 끌어 넓히면 다시 보입니다." },
      { id: "list", sub: "여러 줄을 골라 한 번에 검토", steps: [
        { k: "a", t: "목록 보기", d: "A 머리에서 [목록] 을 고릅니다." },
        { k: "b", t: "묶음 알약", d: "누르면 그 묶음만 봅니다(A · B 모두). 머리의 「묶음 … ✕」 로 풉니다." },
        { k: "c", t: "여러 줄 고르기", d: "누른 채 훑기 · <kbd>Shift</kbd> 클릭(범위) · <kbd>Ctrl</kbd> 클릭(하나씩) · <kbd>Ctrl</kbd> <kbd>A</kbd>(지금 목록 전부)." },
        { k: "d", t: "선택 막대", d: "고른 줄 전부를 한 번에 PENDING · CHECK · PASS(키 <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>). 잘못 눌렀으면 <kbd>Z</kbd> 한 번으로 전부 되돌립니다. 줄 안의 검토 단추는 그 줄만 바꿉니다." }
      ] }
    ] },

    { t: "Check + · Pass + — 검토한 것 모아 보기", lead: "검토한 ITEM 은 결과에 따라 두 시트에 모입니다. 마지막에 Check + 만 다시 훑어보면 됩니다.", go: "sec-check", parts: [
      { id: "check", steps: [
        { k: "a", t: "모음 시트", d: "CHECK 한 ITEM 은 Check +, PASS 한 ITEM 은 Pass + 에 모입니다. 숫자는 모인 수입니다." },
        { k: "b", t: "같은 화면", d: "USER 분석과 같은 화면 · 같은 탭 · 같은 도구로 다시 살펴봅니다." },
        { k: "c", t: "검토 바꾸기", d: "여기서 검토를 바꾸면 그에 맞는 시트로 옮겨집니다." }
      ] }
    ] },

    { t: "Excel 추출 — 결과 내보내기", lead: "검토 결과와 그림을 Excel 파일로 저장합니다.", parts: [
      { id: "excel", steps: [
        { k: "a", t: "기본 시트", d: "요약 · Map 은 항상 들어갑니다." },
        { k: "b", t: "ITEM 그룹", d: "넣을 그룹을 고릅니다(그룹마다 시트 1개). 같은 ITEM 이 여러 그룹에 있으면 위쪽 그룹 시트에만 넣습니다." },
        { k: "c", t: "저장 위치 고르기", d: "켜 두면 추출을 누를 때 저장 창이 뜹니다. 끄면 다운로드 폴더에 저장됩니다." },
        { k: "d", t: "추출", d: "ITEM 수가 많으면 시간이 걸립니다. 끝날 때까지 창을 닫지 않습니다." }
      ] }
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

  /* ── 그림 한 장 + 번호. marks.crop = [x, y, w, h] 면 그림의 그 부분만 보여 준다(같은 그림을 여러 장면이 나눠 씀).
        번호 · 영역 위치는 보이는 부분 안의 비율(%). 같은 번호의 설명 줄(li)과 서로 강조 */
  function figure(part, marks, onHover, title) {
    var size = DATA.size[marks.img] || DATA.view, W = size[0], H = size[1], c = marks.crop || [0, 0, W, H], cw = c[2], chh = c[3];
    var fig = el("button", "mn-fig"); fig.type = "button"; fig.title = "눌러서 크게 보기"; fig.style.maxWidth = cw + "px";
    var view = el("span", "mn-view"); view.style.aspectRatio = cw + " / " + chh;
    var img = el("img"); img.alt = title + " 예시 화면"; img.decoding = "async"; img.src = DATA.img[marks.img];
    img.style.cssText = "width:" + (W / cw * 100) + "%;left:" + (-c[0] / cw * 100) + "%;top:" + (-c[1] / chh * 100) + "%";
    view.appendChild(img); fig.appendChild(view);
    var pins = {}, boxes = {};
    part.steps.forEach(function (st, i) {
      var r = marks[st.k]; if (!r) return;
      var x = r[0] - c[0], y = r[1] - c[1], w = Math.min(r[2], cw - x), h = Math.min(r[3], chh - y);
      var box = el("span", "mn-box"); box.style.cssText = "left:" + (x / cw * 100) + "%;top:" + (y / chh * 100) + "%;width:" + (w / cw * 100) + "%;height:" + (h / chh * 100) + "%";
      var px = Math.min(cw - 13, Math.max(13, x - 3)), py = Math.min(chh - 13, Math.max(13, y - 3));
      var pin = el("span", "mn-pin", String(i + 1)); pin.style.cssText = "left:" + (px / cw * 100) + "%;top:" + (py / chh * 100) + "%";
      pin.addEventListener("mouseenter", function () { onHover(st.k, true); }); pin.addEventListener("mouseleave", function () { onHover(st.k, false); });
      view.appendChild(box); view.appendChild(pin); pins[st.k] = pin; boxes[st.k] = box;
    });
    return { el: fig, pins: pins, boxes: boxes, W: cw, H: chh };
  }

  /* ── 크게 보기(보이는 부분을 원래 크기로 · 번호 포함). 바깥 · × · Esc = 닫기 */
  var zoom = null, zoomPrev = null;
  function zoomClose() { if (!zoom || zoom.hidden) return; zoom.hidden = true; zoom.querySelector(".in").textContent = ""; if (zoomPrev && zoomPrev.focus) zoomPrev.focus({ preventScroll: true }); zoomPrev = null; }
  function zoomOpen(part, marks, title) {
    if (!zoom) {
      zoom = el("div", "mn-zoom"); zoom.hidden = true; zoom.setAttribute("role", "dialog"); zoom.setAttribute("aria-modal", "true"); zoom.setAttribute("aria-label", "예시 화면 크게 보기");
      zoom.appendChild(el("div", "in")); var x = el("button", "x", "×"); x.type = "button"; x.setAttribute("aria-label", "닫기"); zoom.appendChild(x);
      zoom.addEventListener("click", zoomClose); document.body.appendChild(zoom);
      document.addEventListener("keydown", function (e) { if (e.key === "Escape" && zoom && !zoom.hidden) { e.stopImmediatePropagation(); e.preventDefault(); zoomClose(); } }, true);
    }
    var f = figure(part, marks, function () { }, title), inn = zoom.querySelector(".in"), k = Math.max(1, Math.min(2, (window.innerWidth - 80) / f.W, 1600 / f.W));   // 작은 장면은 2배까지 키워 보여 줌
    f.el.style.cssText = "width:" + Math.round(f.W * k) + "px;max-width:none;border:0;border-radius:0;cursor:zoom-out"; f.el.title = "";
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
    function chapter(title, lead, goPage, fill, short) {
      var no = ++n, box = el("article", "mn-ch"), hd = el("header"); box.id = "mn-ch" + no;
      hd.appendChild(el("span", "n", String(no))); hd.appendChild(el("h3", null, term(title))); hd.appendChild(el("p", "lead", term(lead)));
      if (goPage && document.getElementById(goPage)) { var g = el("button", "mn-go", "이 시트 열기 →"); g.type = "button"; g.addEventListener("click", function () { go(goPage); }); hd.appendChild(g); }
      box.appendChild(hd); var body = el("div", "mn-body"); fill(body); box.appendChild(body); sec.appendChild(box);
      var tb = el("button", null, '<span class="n">' + no + "</span>" + term(short || title.split(" — ")[0])); tb.type = "button";
      tb.addEventListener("click", function () { box.scrollIntoView({ block: "start", behavior: "smooth" }); }); toc.appendChild(tb);
    }
    CHAPTERS.forEach(function (ch) {
      var parts = ch.parts.filter(function (pt) { var m = DATA.marks[pt.id]; return m && DATA.img[m.img]; });
      if (!parts.length) return;
      chapter(ch.t, ch.lead, ch.go, function (body) {
        parts.forEach(function (pt) {
          var marks = DATA.marks[pt.id], title = term(ch.t.split(" — ")[0] + (pt.sub ? " · " + pt.sub : ""));
          var wrap = el("section", "mn-part"), rows = {}, f = figure(pt, marks, hover, title);
          function hover(k, on) { if (f.pins[k]) f.pins[k].classList.toggle("on", on); if (f.boxes[k]) f.boxes[k].classList.toggle("on", on); if (rows[k]) rows[k].classList.toggle("on", on); }
          if (f.W < 900) { wrap.classList.add("side"); wrap.style.setProperty("--mn-fw", f.W + "px"); }   // 좁은 장면 = 그림 왼쪽(원래 폭) · 설명 오른쪽
          if (f.H < 180) f.el.classList.add("short");
          if (pt.sub) wrap.appendChild(el("h4", "mn-sub", term(pt.sub)));
          f.el.appendChild(el("span", "cap", "눌러서 크게 보기")); f.el.addEventListener("click", function () { zoomOpen(pt, marks, title); });
          var fw = el("div", "mn-figw"); fw.appendChild(f.el); wrap.appendChild(fw);
          var txt = el("div", "mn-txt"), ol = el("ol", "mn-steps");
          pt.steps.forEach(function (st, i) {
            if (!marks[st.k]) return;
            var r = el("li", null, '<span class="n">' + (i + 1) + "</span><span><b>" + term(st.t) + '</b> <span class="d">— ' + term(st.d) + "</span></span>");
            r.addEventListener("mouseenter", function () { hover(st.k, true); }); r.addEventListener("mouseleave", function () { hover(st.k, false); });
            rows[st.k] = r; ol.appendChild(r);
          });
          txt.appendChild(ol);
          if (pt.tip) txt.appendChild(el("p", "mn-tip", term(pt.tip)));
          wrap.appendChild(txt); body.appendChild(wrap);
        });
      }, ch.toc);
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
