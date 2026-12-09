# report_html — 사내 패키지 통합 안내

`.js` 데이터 폴더(manifest.js · tables.js · frame.js · b0000.js …)만으로 분석 리포트 html 1개를 만드는 모듈입니다.
참고 html 이 필요 없습니다. html 틀(앱 코드)은 `assets/` 안에 들어 있습니다.

- 의존성: 없음(파이썬 표준 라이브러리만). 파이썬 3.8 이상.
- 모듈 안의 import 는 모두 상대 import 라서, 폴더 이름이나 상위 패키지 이름을 바꿔도 동작합니다.

## 1. 폴더 복사

`report_html/` 폴더를 통째로 사내 패키지 안에 복사합니다. 예: `<사내패키지>/report_html/`.

```
<사내패키지>/report_html/
  __init__.py  __main__.py  api.py  errors.py  jsdata.py  datafolder.py  validation.py
  meta.py  assets.py  template.py  loader.py  document.py  writer.py
  pages.py  pagesrender.py  imageprobe.py                    ← 동적 페이지(pages.js)
  assets/  head.html  app.css  body.html  shell.js  widedash.js  tables.js  dynpages.css  dynpages.js  ASSETS.json
```

## 2. 패키지 설정에 assets 포함

`assets/*` 는 파이썬 파일이 아니라서 설정에 넣지 않으면 설치본에서 빠집니다.

setuptools(pyproject.toml) 예:

```toml
[tool.setuptools.package-data]
"<사내패키지>.report_html" = ["assets/*"]
```

`setup.cfg`/`MANIFEST.in` 을 쓰는 경우:

- `MANIFEST.in` 에 `recursive-include <사내패키지>/report_html/assets *` 를 넣습니다.
- `include_package_data = True` 를 켭니다.

빠졌는지는 실행하면 바로 드러납니다. 틀 파일이 없거나 바뀌었으면 `AssetError: 패키지 설치가 불완전하거나 틀이 손상됨 …` 이 나고, html 은 만들지 않습니다.

## 3. manifest 에 데이터 생성 시각 기록

manifest 를 쓰는 코드에 한 줄을 추가합니다.

```python
manifest["created"] = datetime.now().strftime("%Y-%m-%dT%H:%M:%S")   # 데이터 생성 시각(로컬, 시간대 없음)
```

- 리포트 id 와 제목은 `pipia_report_YYYYMMDD_HHMMSS` 이고, 이 시각으로 만듭니다.
- 브라우저는 판정과 제외 정보를 이 id 로 저장합니다(localStorage `rk-wdash:<id>`). 같은 데이터로 html 을 다시 만들어도 저장한 판정이 그대로 이어집니다.
- `created` 가 없어도 html 은 만들어집니다. 이때는 manifest.js 파일 시각을 대신 쓰고 경고를 남깁니다. 파일 시각이 바뀌면 id 도 바뀌어 저장한 판정이 이어지지 않을 수 있습니다.

## 4. .js 생성 직후 호출

```python
from .report_html import build_html, ReportHtmlError

result = build_html(data_dir)            # 기본 출력: data_dir 의 상위 폴더 / index.html
for w in result.warnings:
    log.warning(w)                       # 사내 로그로
# result.path · result.report_id · result.chunk_count
```

- 출력 위치를 바꾸려면 `build_html(data_dir, out="…/report.html")` 처럼 넘깁니다. 이때 manifest 의 `chunks[].src`(예: `data/b0000.js`)가 html 위치 기준으로 풀려야 합니다. 풀리지 않으면 `OutputLocationError` 가 납니다.
- 기존 파일을 덮어쓰지 않으려면 `overwrite=False` 를 넘깁니다. 파일이 이미 있으면 `OutputExistsError` 가 납니다.
- 쓰기는 원자적입니다. 쓰다가 실패해도 기존 html 은 그대로 남습니다.
- 데이터 폴더에 문제가 있으면 `DataFolderError` 가 납니다. 찾은 문제를 한 번에 모두 담고 있고(`e.issues`), 메시지에는 한 줄에 하나씩 나옵니다.
- 위 예외는 모두 `ReportHtmlError` 의 하위 클래스입니다.

명령줄에서는 다음처럼 씁니다.

```
python -m <사내패키지>.report_html <data_dir> [-o out.html] [--no-overwrite]
```

성공하면 종료 코드 0, 오류면 2 입니다.

## 5. 틀(앱 코드) 갱신 절차(개발 쪽)

> **2026.12.07 부터 바뀜.** 기준 원본은 `report_html/` 모듈 자체입니다. 개발망이 `assets/` 를 직접 고치고 `ASSETS.json`
> (파일별 sha256 · app 버전)을 다시 계산합니다. `ASSETS.json` 의 `source` = `"assets 직접 수정(개발 html 미동기)"`, `source_sha256` = `null`.
>
> ⚠ 옛 개발 html 로 `extract_assets.py` 를 실행하면 동적 페이지 기능이 사라진 옛 화면으로 덮어써집니다. **실행하지 마세요.**
> 개발 html 을 다시 원본으로 쓰려면 먼저 이 묶음 기준으로 개발 html 을 맞추고 `--check` 로 일치를 확인해야 합니다.

1. `report_html/assets/` 를 직접 수정합니다(개발망).
2. `ASSETS.json` 을 다시 계산합니다. app 버전 = 날짜 + 파일 sha 목록 지문 앞 8자.
3. 시험: 9장 가이드의 항목(개발망 시험 코드로 실행) · 기준 출력 비교(8장).
4. `report_html/` 전체를 묶음 .md 로 보냅니다. 받는 쪽은 아래 복원만 합니다.
   - 메일로 넘길 때: `python sim/tools/pack_md.py` → `dist/report_html_bundle_<app 버전>.md` 1개(모듈 전체 원문 + 복원 스크립트 + 파일별 sha256)를 첨부합니다. 왕복 시험을 통과할 때만 저장됩니다.
   - 받는 쪽: 묶음의 "복원 스크립트" 블록을 `unpack_bundle.py` 로 저장 → `python unpack_bundle.py <묶음.md> <사내패키지 폴더> [--force]`. 바이트 단위로 같을 때만 `report_html/` 을 씁니다.

## 6. 데이터 폴더 계약(검증 규칙)

| 규칙 | 내용 |
|---|---|
| files | manifest.js · tables.js · frame.js 가 있고, b*.js 가 1개 이상 있음 |
| readable | `window.MX_MANIFEST = JSON.parse("…");` 와 `window.TB_DATA = …` 로 읽힘. `tables` 가 리스트 |
| schema | `"wide-2"` |
| fields | chunks · metrics(1개 이상) · partitions(1개 이상) · groups(2개) · rows · frame · tiles · bundleSize(양의 정수) |
| chunks | `frame` 이 있음. 각 항목에 buffers(객체)와 src(문자열)가 있고, src 파일 이름이 `<id>.js` |
| chunk-files | 폴더의 청크 파일 = manifest chunks. b0000 부터 연속. 개수 = ceil(metrics / bundleSize) |
| chunk-header | 각 청크 파일 머리의 `MX.chunk("<id>"` 가 파일 이름과 같음. 머리 64바이트만 읽음 |
| src | 모든 `chunks[].src` 가 html 위치 기준으로 존재 |
| created | 있으면 `YYYY-MM-DDTHH:MM:SS` 형식 |
| fields(추가) | `factors` 는 길이 1 이상 리스트(대시보드가 `factors[0]` 을 S02 x축으로 씀). 1개면 정상 |
| pages-*(아래 7장) | `pages.js` 가 있을 때만 |

## 7. 동적 페이지 — `pages.js` (선택)

데이터 폴더에 `pages.js` 가 있으면 그 순서로 페이지를 놓고 동적 페이지를 넣습니다. 없으면 기존 5페이지 그대로입니다.

```js
window.PG_PAGES = { "schema": "pages-1", "pages": [ … ] };      // JSON 문법(주석 · 끝 쉼표 불가). JSON.parse("…") 형식도 됨
```

### 7.1 페이지

- `pages[]` = 표시 순서 전체. 내장 5페이지는 `{"ref": "sec-summary"}` 처럼 **각각 정확히 1번**(누락 · 중복 = 오류).
- 동적 페이지 = `{"id", "title", "icon", "blocks"}`. icon = `table` · `image` · `doc` · `chart` · `grid`(기본 `doc`). blocks 1개 이상.
- id(페이지 · 블록 · 갤러리 안 figure): `^[a-z][a-z0-9_-]{0,63}$`, 문서 전체 유일, 틀의 id(`sec-*` 5종 등)와 접두 `rk-` `mxc-` `pglb-` 금지. 권장 접두 `pg-`.
- 조건부 페이지(예: 데이터 없으면 생략)는 `pages.js` 에 넣고 빼서 처리합니다.
- nav 배지 = 블록 수(탭 블록은 1 + 탭 안 블록 수). 딥링크 `#id` = 페이지 · 블록 · 갤러리 칸 모두(탭 안이면 그 탭을 엽니다).

### 7.2 블록 (공통: `kind`, `id`, `title`, `open`(기본 true))

| kind | 필드 |
|---|---|
| `figure` | `src`(필수) · `alt`(권장, 없으면 경고) · `caption` · `w` · `h` · `thumb` |
| `gallery` | `columns`(1~6, 기본 4) · `figures[]`(각 항목 = `id` · `title` + figure 필드) |
| `table` | `columns[]` · `rows[][]` · `pageSize`(1~1000, 기본 50) · `lower` · `upper` · `dups` · `n` |
| `tabs` | `tabs[] = {"title", "blocks": [figure · gallery · table]}` — 탭 안 탭 금지(깊이 1) |

- `text` 는 Phase 2(지금은 오류).
- 이미지: `data/img/` 아래, html 기준 상대경로(예 `data/img/ab12.png`). 확장자 `.png` `.jpg` `.jpeg` `.webp`.
  상위 폴더 조각 · 절대경로 · URL 스킴(웹 주소 · 내장 데이터 · 로컬 파일 주소 등) · 역슬래시 · `?` `#` `%` · 빈 조각 = 오류. 심볼릭 링크로 밖을 가리켜도 오류.
- `w` · `h` 가 없으면 빌드가 파일 머리만 읽어 채웁니다(PNG · JPEG · WebP). 표시 = figure 최대 960px · 갤러리 열 폭 · lightbox 화면 맞춤.
- 원본 해상도: 각 이미지의 ↓ 와 lightbox "원본 ↓" = 원본을 **새 탭**으로 엽니다(Ctrl+S 로 저장). 로컬 파일로 연 리포트에서는 브라우저가
  `download` 지정을 무시하고 리포트 화면을 이미지로 바꿔 버리기 때문입니다.
- 상한: 장당 2MB 초과 경고(thumb 권장) · 20MB 초과 오류 / 24MP 초과 경고 · 100MP 초과 오류 / 리포트당 1,000장 · 500MB 초과 경고.

### 7.3 표

```json
{ "kind": "table", "id": "pg-rank-t", "title": "[상관순위]", "pageSize": 50, "n": 400, "dups": 0,
  "columns": [ { "key": "rank", "label": "순위", "type": "num", "format": "0" },
               { "key": "item", "label": "ITEM", "type": "text" },
               { "key": "r",    "label": "상관계수", "type": "num", "format": "0.000", "lower": -0.9, "upper": 0.9 },
               { "key": "v",    "label": "측정값", "type": "num", "format": "#,##0.0", "unit": "mV" },
               { "key": "y",    "label": "수율", "type": "num", "format": "0.0%" } ],
  "rows": [ [1, "EV_A", 0.9213, 1234.56, 0.9812] ] }
```

- **num 열은 숫자 원값을 그대로** 주세요("1,234" "92.0%" 같은 문자열 금지). 표시는 `format` 이 하고, 정렬은 원값으로 합니다.
  num 열에 문자열이 오면 받은 그대로 표시하고 정렬에서는 숫자 뒤로 갑니다.
- `format`: `0` · `0.0` · `0.00` …(소수 자릿수) · 앞에 `#,##` = 천 단위 쉼표 · 끝에 `%` = 값 × 100 + `%`. 반올림 = 0.5 에서 0 에서 먼 쪽.
  그 밖의 값은 경고 후 받은 값 그대로. 빈 값 = 받은 값 그대로(JS 숫자 표기).
- `unit` = 머리글 뒤 괄호. `lower`/`upper` = num 셀이 범위를 벗어나면 경고색(null = 그쪽 한계 없음).
  **열 객체의 `lower`/`upper` 가 우선**이고, 없으면 표 단위 값을 씁니다(표 단위가 num 열 2개 이상에 걸리면 경고).
- `dups` · `n` = 블록 제목 옆 메타. 셀 = 문자열 · 유한한 숫자 · null. 행 길이 = 열 수. 빈 rows · 중복 key = 오류.
- 첫 페이지(`pageSize` 행)는 html 에 직접 들어갑니다. 나머지 행 · 검색 · 정렬 · 페이지 넘김은 브라우저가 `pages.js` 를 읽어 처리합니다.
- 표 복사(TSV) · CSV 저장은 **사내 자체 구현**입니다. report_html 은 데이터와 버튼 자리만 줍니다(10장).

### 7.4 오류 · 경고

- 오류는 기존 규칙과 함께 **전부 모아** `DataFolderError` 로(규칙 이름 `pages-readable` `pages-schema` `pages-refs` `pages-ids`
  `pages-fields` `pages-table` `pages-paths` `pages-images`). html 은 만들지 않습니다.
- 경고는 `result.warnings` 에(`pages-ignored` `pages-images-meta` `pages-table-format` 등). `scroll` 속성은 받지 않고 경고만 남깁니다.
- 브라우저에서 생기는 실패는 그 블록만 안내문으로 저하합니다(이미지 못 엶 · `pages.js` 못 읽음 · 표 데이터 불일치).

## 8. 기준 출력 비교(회귀)

`pages.js` 가 없으면 결과 html 은 이전 버전과 **app 버전 문구 1곳만** 다릅니다(새 CSS · JS 는 `pages.js` 가 있을 때만 들어감).
같은 데이터 폴더로 이전 · 새 모듈 출력을 만든 뒤 각 `ASSETS.json` 의 `app` 값을 같은 글자로 바꿔 비교하면 바이트 단위로 같아야 합니다.

## 9. 시험 방법(가이드)

시험 코드는 묶음에 넣지 않았습니다. 개발망이 보관 · 실행하고 결과는 묶음 5장(시험 증빙)에 글로 남깁니다.
귀 팀이 직접 확인할 때는 아래 순서로 같은 내용을 재현할 수 있습니다.

### 9.1 시험 자료 만들기

- 최소 wide-2 데이터 폴더를 만듭니다: `manifest.js`(필수 필드 + `factors` 1개 + `chunks` 에 frame · b0000) · `tables.js`(`tables` 빈 리스트) ·
  `frame.js` · `b0000.js`(머리에 `MX.chunk("<id>",` 만 있으면 됨 — 검증은 내용을 풀지 않음).
- `data/img/` 에 작은 이미지를 둡니다: PNG · JPEG · WebP 각 1장과 하위 폴더 안 PNG 1장. 표준 라이브러리만으로 만들 수 있습니다
  (PNG 는 zlib 로 IHDR · IDAT · IEND 를 쓰고, JPEG · WebP 는 크기 정보가 든 머리 바이트만 있어도 크기 읽기 시험에는 충분합니다).
- `pages.js` 는 내장 5페이지 ref + 동적 페이지 2~3개(표 · figure · gallery · tabs)로 만듭니다.

### 9.2 정상 동작

| 항목 | 확인 내용 |
|---|---|
| 회귀 | `pages.js` 를 빼고 빌드 → 경고 0 · 섹션 순서가 기존 5페이지 · 새 CSS · JS 가 html 에 없음 |
| 순서 · 배지 | 동적 페이지를 끼운 순서대로 nav 와 섹션이 놓임 · 배지 = 블록 수(탭 블록 = 1 + 탭 안 블록 수) |
| 두 형식 | `pages.js` 를 객체 리터럴과 `JSON.parse("…")` 두 형식으로 각각 빌드 |
| 이스케이프 | 제목 · 캡션 · 셀에 html 태그와 `&` 를 넣고 빌드 → html 에는 `&lt;` `&amp;` 로만 나타나야 함 |
| 표 | 첫 페이지 행 수 = `pageSize` · `format` 별 표시(자릿수 · 쉼표 · %) · 0.5 반올림(예: 1.005 → 1.01) · 범위 밖 셀에 경고색 클래스 · 열 범위가 표 범위보다 우선 |
| 이미지 | `width` · `height` 가 파일 머리 값으로 채워짐 · `loading="lazy"` · thumb 가 있으면 화면은 thumb, 원본 링크는 src · `w`·`h` 를 주면 그 값이 우선(실제와 다르면 경고) |
| 탭 | 첫 탭만 보이고 나머지 패널은 `hidden` · 탭 안 표의 위치 값이 `페이지.블록.탭.블록` |

### 9.3 오류 · 경고(전부 한 번에 보고되는지)

- 한 `pages.js` 에 여러 문제를 동시에 넣고 빌드 → `DataFolderError` 하나에 모두 담기고 html 이 만들어지지 않아야 합니다.
  넣을 문제: 내장 ref 중복 · 누락 · 모르는 ref, 모르는 icon · 빈 blocks, Phase 2 kind(`text`) · 모르는 kind · 탭 안 탭,
  id 중복 · 틀 예약 id · 형식 위반, 빈 제목, gallery 열 수 7, 빈 rows · 행 길이 불일치 · 허용되지 않는 셀 타입 · 열 key 중복.
- 경고 확인: `scroll` 속성 · 모르는 속성 · alt 없음 · 해석 못 하는 `format` · 쓰이지 않는 이미지 · 표 범위가 num 열 2개 이상에 걸림.
- `manifest.js` 오류와 `pages.js` 오류를 같이 넣으면 둘 다 한 번에 보고되어야 합니다. `factors` 를 빈 리스트로 하면 `fields` 오류.

### 9.4 보안(경로)

- 이미지 경로 규칙(7.2)의 거부 항목마다 하나씩 경로를 만들어 넣고 빌드합니다: 상위 폴더 조각, 루트 절대경로, 드라이브 문자 경로,
  웹 주소 · 내장 데이터 · 로컬 파일 · 스크립트 스킴, 역슬래시, `?` · `#` · 퍼센트 인코딩, 빈 조각 · `.` 조각,
  `data/` 바로 아래 파일, `data/manifest.js`. 모두 `pages-paths` 오류이고 하나도 빠지지 않아야 합니다.
- `data/img/` 안에 바깥 파일을 가리키는 심볼릭 링크를 두고 그 경로를 쓰면 오류여야 합니다.
- GIF 확장자 · 없는 파일 · 파일 크기 상한 초과 · 픽셀 상한 초과 → 오류(상한은 `PagesAnalyzer(ImageLimits(…))` 로 작게 바꿔 시험).

### 9.5 브라우저

- 로컬 파일로 열어 확인: nav 순서 · 표 검색 · 정렬 · 페이지 넘김 · 탭 전환(클릭 · ←→) ·
  lightbox(←→ · Esc 후 포커스 복귀) · 원본 새 탭 · 블록 딥링크(새로 열기 · 주소 바꾸기, 탭 안 블록) · 제목 검색 배지 · 전체 접기.
- 저하: 빌드 뒤 이미지 1장 삭제 → 그 칸만 안내 / `pages.js` 삭제 → 표는 첫 페이지만, 도구 비활성 / `pages.js` 행 하나 삭제 → 그 표만 안내.
- 숫자 표시 일치: 같은 값들을 파이썬(`pagesrender.JsNumber`)과 브라우저(`PGS.fmtNum`)로 서식해 글자 단위로 비교.
- 성능: 새 브라우저 문맥마다 시작 주소(페이지 · 블록 딥링크)별 LCP · CLS 측정.

## 10. 표 복사 · CSV — 사내 자체 구현 가이드

표의 "복사(TSV)" 와 "CSV 저장" 은 이 묶음에 들어 있지 않습니다. 이 기능 코드는 사내 메일 보안 검사에 걸릴 수 있는 유형이라,
**사내에서 직접 만들어 붙이는 것**으로 정했습니다. report_html 은 필요한 데이터 · 버튼 자리 · 연결 지점만 줍니다.
아래 순서대로 만들면 개발망이 시험한 동작과 같아집니다(개발망에서 같은 구조로 붙여 동작 확인함).

### 10.1 원칙

- `report_html/` 안의 파일은 고치지 않습니다. 틀 파일은 sha256 으로 검사되고, 다음 묶음을 복원하면 덮어써집니다.
- 사내 코드는 **사내 패키지 쪽 별도 파일**에 둡니다. 예: `<사내패키지>/report_ext/table_tools.py` 와 `table_tools.js`.
- 리포트 보안 원칙은 그대로 지킵니다: 외부 전송 없음(CSP `connect-src 'none'` 유지) · 외부 라이브러리 없음 · 결과가 매번 같음.

### 10.2 html 에 붙이는 방법 — `DocumentDecorator`

report_html 의 확장점 `DocumentDecorator` 로, 동적 페이지 스크립트 조각(`pages_js`) **뒤에** 사내 JS 를 덧붙입니다.
`pages.js` 가 없는 리포트에는 표가 없으므로 아무것도 붙이지 않습니다.

```python
from pathlib import Path
from <사내패키지>.report_html import default_builder
from <사내패키지>.report_html.document import DocumentDecorator


class TableToolsDecorator(DocumentDecorator):
    """동적 페이지 스크립트 뒤에 사내 표 도구(복사 · CSV) JS 를 붙인다."""

    def __init__(self, js_path: Path):
        self.js = Path(js_path).read_text(encoding="utf-8")

    def apply(self, parts):
        if not parts.pages_js:                      # pages.js 없는 리포트 = 표 없음
            return parts
        return parts.with_(pages_js=parts.pages_js + "\n" + self.js)


def build_report(data_dir, out=None):
    deco = TableToolsDecorator(Path(__file__).with_name("table_tools.js"))
    return default_builder(decorators=[deco]).build(data_dir, out)    # build_html 대신 이것을 호출
```

- `build_html(data_dir)` 대신 위 `build_report(data_dir)` 를 부르면 됩니다. 반환값(`BuildResult`) · 예외는 같습니다.
- 사내 JS 파일 안에 `</script>` 글자가 있으면 html 이 깨집니다. 문자열로 써야 하면 `<\/script>` 로 씁니다.

### 10.3 report_html 이 주는 것(연결 계약)

| 이름 | 내용 |
|---|---|
| `PGS.onTable(fn)` | 표가 준비될 때마다(표 데이터 `pages.js` 를 읽은 뒤) `fn(표)` 를 부릅니다. 이미 준비된 표에는 등록 즉시 부릅니다. 탭 안 표 · 숨은 페이지의 표도 포함 |
| `표.matrix()` | `[[머리글…], [셀…], …]` — 첫 줄 = 열 이름(단위가 있으면 `이름 (단위)`), 나머지 = **지금 검색 · 정렬 조건의 전체 행**(페이지 넘김과 무관). 셀은 화면에 보이는 글자 그대로(서식 적용 후) |
| `표.tools()` | 표 도구줄 오른쪽 끝의 빈 자리(`span.pg-ttools`). 사내 버튼을 여기에 넣습니다 |
| `표.root` | 표 전체 요소(`div.pg-tbl`). 블록 id = `표.root.closest(".rk-block").id` |
| `표.rows` · `표.cols` | 원값 행 · 열 정의(읽기 전용). 서식 전 숫자가 필요할 때만 |
| 리포트 id | `document.querySelector('meta[name="rk-report-id"]').content` (예 `pipia_report_20261207_100000`) |
| 버튼 모양 | CSS 클래스 `pg-tbtn` 을 쓰면 다른 표 버튼과 같은 모양 |
| 오류 처리 | `fn` 안에서 예외가 나면 그 표 위에 "확장 기능 오류: …" 안내만 뜨고, 다른 표 · 블록 · 대시보드는 그대로 동작 |

- 표 데이터를 못 읽은 경우(`pages.js` 없음 · 행 수 불일치)에는 `fn` 이 불리지 않습니다 → 버튼이 생기지 않는 것이 정상입니다.
- 위 이름들은 `pages-1` 계약 동안 바꾸지 않습니다. 바꿀 일이 생기면 묶음 변경 요약에 미리 적습니다.

### 10.4 복사(TSV) 만드는 순서

1. `PGS.onTable` 에 함수를 등록하고, 그 안에서 `button` 하나를 만듭니다(type="button", 클래스 `pg-tbtn`, 글자 "복사",
   설명 "보이는 조건(검색 · 정렬)의 전체 행을 탭 구분 텍스트로 복사"). `표.tools()` 에 넣습니다.
2. 클릭하면 `표.matrix()` 를 받습니다(클릭 때마다 새로 받아야 그때의 검색 · 정렬이 반영됩니다).
3. 각 셀 글자 안의 탭 · 줄바꿈을 공백 하나로 바꿉니다(그대로 두면 엑셀에 붙일 때 칸이 밀립니다).
4. 셀은 탭으로, 행은 CRLF(`\r\n`)로 이어 문자열 하나를 만듭니다. 첫 줄은 머리글입니다.
5. 브라우저의 **비동기 클립보드 쓰기 API** 로 넣습니다. 이 API 가 없거나 거부되면(권한 · 브라우저 설정) 대체 방법으로
   화면 밖에 숨긴 읽기 전용 textarea 에 문자열을 넣고 선택한 뒤 **문서 복사 명령** 을 실행하고, textarea 를 지웁니다.
   - 두 방법 모두 **사용자 클릭 처리 안에서** 바로 불러야 합니다(타이머 · 비동기 뒤로 미루면 브라우저가 거부).
   - 개발망 시험: 로컬 파일로 연 리포트에서 두 방법 모두 동작.
6. 결과를 버튼 글자로 1.6초 보여 주고 원래 글자로 되돌립니다: 성공 "복사됨 N행"(N = 머리글 제외 행 수), 실패 "복사 실패".

### 10.5 CSV 저장 만드는 순서

1. 10.4 의 1~2 와 같이 버튼(글자 "CSV")을 만들고 클릭 때 `표.matrix()` 를 받습니다.
2. 셀마다 RFC 4180 규칙으로 감쌉니다: 쉼표 · 큰따옴표 · 줄바꿈이 있거나 앞뒤에 공백이 있으면 큰따옴표로 감싸고,
   안의 큰따옴표는 두 번(`""`) 씁니다. 그 밖의 셀은 그대로 둡니다.
   - 셀은 화면 글자 그대로라 `1,234` 같은 쉼표 서식 숫자도 따옴표로 감싸집니다(엑셀에서 정상으로 열림).
3. 셀은 쉼표, 행은 CRLF 로 잇고 마지막 행 뒤에도 CRLF 를 붙입니다.
4. 맨 앞에 **UTF-8 BOM**(`\ufeff`)을 붙입니다. 없으면 한글 윈도우 엑셀에서 한글이 깨집니다.
5. 이 문자열로 브라우저 메모리 안 파일(**Blob**, 형식 `text/csv;charset=utf-8`)을 만들고, 그 파일의 **임시 주소(object URL)** 를 만듭니다.
6. 화면에 보이지 않는 링크(`a`)를 만들어 `href` = 임시 주소, `download` = 파일 이름으로 두고 클릭한 뒤 링크를 지웁니다.
   - 파일 이름 = `<리포트 id>_<블록 id>.csv` (예 `pipia_report_20261207_100000_grid-tbl.csv`).
   - 개발망 시험: 로컬 파일로 연 리포트에서 바로 저장됨. (이미지 원본은 저장 대신 새 탭으로 여는 것과 다릅니다 —
     이미지는 디스크 파일이라 브라우저가 `download` 를 무시하지만, CSV 는 메모리에서 만든 파일이라 허용됩니다.)
7. 몇 초 뒤(예 4초) 임시 주소를 해제해 메모리를 돌려줍니다. 버튼 글자로 "저장 N행" 을 1.6초 보여 줍니다.

### 10.6 지켜야 할 것

- 데이터는 **화면 표시 글자** 기준으로 내보냅니다(검색 결과와 같은 글자). 원값이 꼭 필요하면 `표.rows` 를 쓰되,
  행 순서는 화면과 맞춰야 합니다(`matrix()` 와 같은 순서를 원하면 화면 글자를 쓰는 것이 안전).
- 숫자 서식을 다시 만들 필요가 있으면 `PGS.fmtNum(값, 소수자리, 이동(백분율=2), 쉼표여부)` 를 씁니다(화면과 같은 규칙).
- 큰 표(수천 행)도 한 번에 만들어도 됩니다(개발망 1,200행 표 즉시). 수만 행이면 버튼을 누른 동안 잠깐 멈출 수 있습니다.
- 사내 JS 는 전역 변수를 만들지 않도록 즉시 실행 함수로 감쌉니다. 셸 · 대시보드 단축키와 겹치는 키 처리는 넣지 않습니다.

### 10.7 확인 목록

| 확인 | 기대 |
|---|---|
| 표 검색 후 복사 · CSV | 줄 수 = 일치 행 수 + 1(머리글) |
| 열 정렬 후 | 내보낸 순서 = 화면 순서 |
| CSV 를 엑셀로 열기 | 한글 정상 · 쉼표 든 값이 한 칸 · 백분율 · 단위 글자 유지 |
| 탭 안 표 · 두 번째 이후 페이지의 표 | 버튼 생김 · 동작 |
| `pages.js` 를 지우고 연 리포트 | 버튼 없음(표 첫 페이지만 보임 안내) |
| 사내 JS 에 일부러 오류 | 그 표 위에 "확장 기능 오류" 안내, 다른 표 · 대시보드 정상 |
| `pages.js` 없는 리포트 빌드 | 사내 JS 가 들어가지 않음(데코레이터가 그대로 반환) |
