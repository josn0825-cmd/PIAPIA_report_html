# PIAPIA_report_html

`.js` 데이터 폴더 → 오프라인 분석 리포트 html 1개를 만드는 모듈(`report_html/`)과 도구(`tools/`).

**설계 원칙: 사내 참조본(report_html_ref 2026.12.07)의 배선을 한 곳도 바꾸지 않고 더하기만 한다.**
사내는 이 저장소의 `report_html/` 을 사내 패키지의 `report_html/` 에 그대로 덮어쓰면 된다.

```
report_html/      모듈(표준 라이브러리만, 상대 import). 통합 안내 = report_html/INTEGRATION.md
tools/
  check_wiring.py   사내 배선 무손상 검사(기준 = 브랜치 baseline/sanae-2026.12.07)
  sig_screen.py     data 폴더 → data/sig.js (numpy 필요) — 껍데기, 본체 = report_html/sigtool.py (python -m report_html.sigtool 도 같음)
  update_assets.py  assets/* 수정 뒤 ASSETS.json 다시 계산
  make_manual.py    시트 "매뉴얼"의 예시 그림 · 번호 위치 다시 찍기(개발용 — 화면이 바뀌었을 때만, playwright · Pillow 필요)
```

## 사내에서 받기

```
git clone https://github.com/josn0825-cmd/PIAPIA_report_html.git      # 처음 한 번
git -C PIAPIA_report_html pull                                         # 이후
python PIAPIA_report_html/tools/check_wiring.py                         # 0 = 사내 배선 그대로
```

그다음 `PIAPIA_report_html/report_html/` 을 `<사내패키지>/report_html/` 에 통째로 덮어씁니다
(폴더 밖 사내 코드 — `DocumentDecorator` 로 붙인 표 복사 · CSV 등 — 는 건드리지 않음).
사내 패키지도 git 이면 `git subtree` 로 이 폴더만 받아도 됩니다.

## 기준선과 무엇이 다른가

| 구분 | 내용 |
|---|---|
| 그대로 | `PGS.onTable` · `Table.prototype.tools()` · 빈 `.pg-ttools` · INTEGRATION.md 10장(사내 복사 · CSV) · `RK.diag` · `#rk-diag` · `DocumentDecorator` · 기존 인자 · 요소 id · 검증 규칙 이름 |
| 더함 | 시트 "PIAPIA 제안"(`sig.js` 가 있을 때만 — 없으면 html 에 아무것도 안 들어감), INTEGRATION.md 11장, manifest `status0`(선택) |
| 바뀜(표시만) | 화면 제목 · 안내 문구 단축, 스크롤 패널 성능 CSS. 기준 html 을 보관해 비교한다면 한 번 새로 뜬다(INTEGRATION.md 8장) |
| 넣지 않음 | 표 복사 · CSV 코드(사내 자체 구현, 10장) |

## 개발 쪽 규칙

1. `report_html/assets/` 를 고쳤으면 `python tools/update_assets.py`.
2. 커밋 전 `python tools/check_wiring.py` 가 0 이어야 한다. 기준 표면을 지우거나 인자를 바꾸지 않는다 — 새 인자는 기본값과 함께 뒤에.
3. 줄바꿈 변환 금지(`.gitattributes` `* -text`). 파일 sha256 이 ASSETS.json 과 맞아야 한다.
