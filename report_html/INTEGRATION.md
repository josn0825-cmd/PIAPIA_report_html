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
2. `ASSETS.json` 을 다시 계산합니다. app 버전 = 날짜 + 파일 sha 목록 지문 앞 8자
   (지문 = sha256(`"<이름> <sha256>"` 줄들을 `ASSETS.json` files 순서대로 줄바꿈으로 이은 것)).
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
| fields(선택) | `status0` 가 있으면 객체(ITEM 키 → `"pending"` · `"check"` · `"pass"`, 아래) |
| pages-*(아래 7장) | `pages.js` 가 있을 때만 |
| sig-*(아래 10장) | `sig.js` 가 있을 때만 |

`status0` = 빌드 초기 판정. 대시보드의 ITEM 판정 = 브라우저에 저장된 판정 → `status0[키]` → PENDING 순이고, 세 값 밖은 PENDING 으로 봅니다.
엔지니어가 초기값과 같은 판정으로 되돌리면 저장 항목을 지웁니다(초기 CHECK 인 ITEM 을 PENDING 으로 바꾸면 그 PENDING 이 저장됨).
모든 시트(분석 · Check + · Pass + · 요약 개수)가 같은 규칙으로 읽습니다. 선별 도구(10.5)가 쓴 키 목록 `status0_auto` 는 도구 전용이며 모듈은 읽지 않습니다.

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
- 첫 페이지(`pageSize` 행)는 html 에 직접 들어갑니다. 나머지 행 · 검색 · 정렬 · 페이지 넘김 · 복사(TSV) · CSV(UTF-8 BOM) 는
  브라우저가 `pages.js` 를 읽어 처리합니다. 복사 · CSV = 지금 검색 · 정렬 조건의 전체 행, 화면 표시 글자 그대로.

### 7.4 오류 · 경고

- 오류는 기존 규칙과 함께 **전부 모아** `DataFolderError` 로(규칙 이름 `pages-readable` `pages-schema` `pages-refs` `pages-ids`
  `pages-fields` `pages-table` `pages-paths` `pages-images`). html 은 만들지 않습니다.
- 경고는 `result.warnings` 에(`pages-ignored` `pages-images-meta` `pages-table-format` 등). `scroll` 속성은 받지 않고 경고만 남깁니다.
- 브라우저에서 생기는 실패는 그 블록만 안내문으로 저하합니다(이미지 못 엶 · `pages.js` 못 읽음 · 표 데이터 불일치).

## 8. 기준 출력 비교(회귀)

`pages.js` · `sig.js` 가 없으면 결과 html 은 **원래 모듈(묶음)이 지금의 틀 파일(`assets/`)로 만든 출력과 바이트 단위로 같습니다**(새 CSS · JS 는 그 파일이 있을 때만 들어감).
즉 파이썬 쪽 변경(조립 · 검증 · 시트 끼우기)은 sig 없는 리포트를 바꾸지 않습니다. 틀 파일의 변경은 이 비교의 대상이 아닙니다.
- 바이트 비교: 원래 모듈의 `default_builder(source=PackageAssetSource("report_html"))` 출력 = 새 모듈 출력(`BaselineTest`, sample_v2 · 시험 데이터 · 표 페이지가 있는 `pages.js`).
- 동작 비교: `node tools/cdp_parity.mjs <old.html> <new.html>` — 대시보드 상태 5가지(기본 · 정렬 diff rank · 간략 트리 + 정상 접기 · 간략 서머리카드 · 전수 리스트)에서
  데이터 준비가 끝난 뒤 화면 글이 같아야 합니다(종료 코드 0). `widedash.js` 를 고친 뒤에는 고치기 전 모듈로 만든 html 과 비교합니다.
- 틀 파일의 변경 이력: 3단계(2026-12-08)에서 `widedash.js` 에 선별 결과가 있을 때의 동작을 더함(고친 곳은 모두 "선별 결과가 있으면 새 동작, 없으면 이전 식 그대로").
  화면 정리(2026-12-08)에서 모든 시트의 제목 · 안내 문구를 줄이고 설명은 도움말(마우스)로 옮김, 사이드바의 "(샘플 전용) 폭 진단" 상자를 없앰("스크롤 모드" 켜기만 남김),
  전수 모드에서 간략 모드 안내가 보이던 문제를 고침. 이때부터 sig 없는 리포트도 묶음 원본과 화면 문구가 다르며, 동작 비교는 의도한 문구 바꿈을 적용한 뒤 같습니다.
  같은 날 A 서머리 카드: "diff map" 옵션이 켜져 있으면 둘째 맵 = DIFF(gA − gB), 꺼져 있으면 gB(sig 유무와 무관 — 동작 비교의 차이는 둘째 맵 제목뿐).

`sig.js` 가 있으면 `sig.js` 를 읽는 태그(로더 머리 다음) · 시트 버튼 · 시트 · CSS · 스크립트 조각만 더해지고 나머지 html 은 한 글자도 바뀌지 않습니다.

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

- 로컬 파일로 열어 확인: nav 순서 · 표 검색 · 정렬 · 페이지 넘김 · 복사 · CSV(UTF-8 BOM) · 탭 전환(클릭 · ←→) ·
  lightbox(←→ · Esc 후 포커스 복귀) · 원본 새 탭 · 블록 딥링크(새로 열기 · 주소 바꾸기, 탭 안 블록) · 제목 검색 배지 · 전체 접기.
- 저하: 빌드 뒤 이미지 1장 삭제 → 그 칸만 안내 / `pages.js` 삭제 → 표는 첫 페이지만, 도구 비활성 / `pages.js` 행 하나 삭제 → 그 표만 안내.
- 숫자 표시 일치: 같은 값들을 파이썬(`pagesrender.JsNumber`)과 브라우저(`PGS.fmtNum`)로 서식해 글자 단위로 비교.
- 성능: 새 브라우저 문맥마다 시작 주소(페이지 · 블록 딥링크)별 LCP · CLS 측정.

### 9.6 유의차 선별(`sig.js`)

- 시험 자료: partition 1 · 그룹 2 인 작은 데이터 폴더(ITEM 수십 개)와 그 `sig.js`.
- 정상: 시트 버튼 · 시트가 분석 바로 앞 · 경고 0 · `sig.js` 를 빼고 만든 html 과 비교하면 시트 버튼 · 시트 · CSS · 스크립트 조각만 다름 ·
  `pages.js` 로 순서를 바꿔도 분석 바로 앞 · 두 형식(객체 리터럴 · `JSON.parse("…")`).
- 오류(10.3 규칙마다 1건 이상): 읽기 실패 · 다른 전역 이름 · 옛 schema · 필수 필드 없음 · `created` / ITEM 수 / `keys_sha` 다름 · partition 2개 ·
  `state` 길이 · 글자 · `cnt` 불일치 · NaN · 음수 최소 · 배열 길이 · 정수 아님 · `fam` 번호 범위 · 단계 id 형식 · 겹침 · `level0` · `comp` 순서 · `STRONG`.
  여러 문제를 한 번에 넣으면(`pages.js` 오류 포함) 모두 한 번에 보고되고 html 은 만들어지지 않아야 합니다. `pages.js` 의 id `sec-sig` · `sg-…` 는 `pages-ids` 오류.
- 브라우저: 단계별 개수 = `cnt` · 시트 버튼 배지 = 기본 단계 추천 수 · 대시보드에서 판정을 바꾸면 목록 · 카드의 검토 판정이 바로 바뀜 ·
  [분석에서 보기](PASS 면 Pass +) · 테마 전환 · 빌드 뒤 `sig.js` 삭제나 `created` 변경 → 시트에 안내, 대시보드는 패턴차(이전 동작) · 콘솔 오류 0
  (삭제는 브라우저가 "파일 못 읽음" 1건을 남김).
- 대시보드(10.4): 정렬 "유의차 큰 순" 첫 카드들 = `RK.sig.level("std").ord` 순서 · 번호 #1… · 세 시트 화면에 "패턴차" 없음 · 카드 ① 줄 글 = `SGS.line(key)`(숫자 없음) ·
  간략 트리 정상 접기 개수(sample_v2 분석 1단 189) · `RK.dash.treeAudit()` 이상 없음 · 판정 탭(막대 5개) · 새로고침 뒤 탭 유지.
- 판정 카드: 키 3 → 대시보드 판정 PASS · Check + 개수 −1 · 알림 · 다음 ITEM · Z → 원래대로 · 검색칸에서 숫자는 판정 안 함 ·
  A1 튀는 슬롯 수(`SGS.a1(key)`) = `sig.js` `cA` · `cB`(반올림), 분포 개수 합 = `nA` · `nB`.

## 10. 유의차 선별 결과 — `sig.js` (선택)

데이터 폴더에 `sig.js` 가 있으면 분석 시트 바로 앞에 시트 **"분석 by PIAPIA"** 를 넣습니다. 없으면 아무것도 바뀌지 않습니다(8장).
두 그룹(gA 비교군 · gB 대조군)의 차이를 ITEM 마다 지표 다섯 개로 재고 판정한 결과를 보여 주는 시트입니다.
계산은 데이터를 만드는 쪽에서 하고(10.5), 모듈과 화면은 결과를 보여 주기만 합니다(판정 규칙 사본 없음).

```js
window.SG_SCREEN = { "schema": "sig-1", … };      // JSON 문법(주석 · 끝 쉼표 불가). JSON.parse("…") 형식도 됨
```

### 10.1 짝 · 적용 범위

- partition 1개(ITEM 모드) · 그룹 2개 데이터에만 씁니다.
- ITEM 순서 = manifest `metrics` 순서. `created` = manifest `created`, `n` = ITEM 수,
  `keys_sha` = ITEM 키를 줄바꿈으로 이은 문자열(UTF-8)의 sha256 앞 16자(소문자 16진수). 하나라도 다르면 `sig-match` 오류입니다
  (데이터를 다시 만든 뒤 선별을 다시 돌리지 않은 경우 — 다시 돌리거나 `sig.js` 를 지우면 됩니다).
- html 은 로더 머리의 동기 `<script src="data/sig.js">` 로 `sig.js` 를 읽습니다(manifest 처럼, 대시보드보다 먼저). html 을 만든 뒤 `sig.js` 만 새로 써도 열 때 반영됩니다.
  열 때 `created` · ITEM 수 · partition 1 · 그룹 2 를 다시 확인해 맞지 않으면 시트에 안내만 보이고 대시보드는 이전 동작(패턴차)입니다.

### 10.2 필드

| 필드 | 내용 |
|---|---|
| `schema` | `"sig-1"` |
| `created` · `n` · `keys_sha` | 짝 확인(10.1) |
| `comp` | `["L","S","T","P","F"]` 고정 — 수준 · 산포 · 꼬리 · 패턴 · 인자 |
| `rule` | 판정 상수. `STRONG`(강한 차이 = 기준의 몇 배, 1 초과) 필수. 나머지(`MIN_N` 등)는 표시용 |
| `levels` | 민감도 단계 `[{id, label, x, T, cnt}]` — `id` 영문 소문자로 시작하는 32자 이하(겹치지 않음), `label` 화면 이름, `x` 실무 기준 배수(>0), `T` 지표별 기준(>0), `cnt` 판정별 ITEM 수 `{na, none, border, sig, strong}` |
| `level0` | 기본 단계 id. 시트 버튼 배지 = 이 단계의 추천(강한 차이 + 차이 있음) 수 |
| `state` | 단계 id → 길이 5n 숫자열. ITEM i 의 지표 판정 = `[5i, 5i+5)` 글자: 0 판정 불가 · 1 차이 없음 · 2 경계 · 3 차이 있음 · 4 강한 차이. ITEM 판정 = 다섯 글자 중 최댓값. 단계마다 `cnt` 와 맞아야 함 |
| `e` · `lo` · `hi` | 지표별 길이 n 배열: 추정 크기(부호 있음) · 확실한 최소(≥0) · 최대(≥0). 기준 `T` 와 같은 눈금. 값 없음 = `null` |
| `nA` `nB` `nP` · `ptype` `psign` | 정수 배열: 그룹별 값 개수 · 같은 슬롯 짝 수 · 패턴 모양(1 x 기울기 · 2 y 기울기 · 3 중심–가장자리 · 4 국소 · 복합) · 부호 |
| `sw` `medA` `medB` `sA` `sB` `dL` `psup` `cA` `cB` | 수 배열(`null` 가능): 판정 문장 · 수치 표용 |
| 선택 `fam` | `{names: [계열 이름…], idx: [ITEM 별 계열 번호…]}` — 목록을 계열로 묶음. 없으면 ITEM 마다 따로 |
| 선택 `name` · `T0` · `bg` | 지표 이름 · 실무 기준 · 평소 변동 상한 (표시용) |
| 선택 `made` · `by` · `factor` · `pairs` · `window` | 계산 시각 · 만든 도구 · 구분인자 1번 이름 · 같은 슬롯 짝 수 · 패턴 평활 창 (표시용) |

### 10.3 오류 · 경고

- 오류는 다른 규칙과 함께 **전부 모아** `DataFolderError` 로(규칙 이름 `sig-readable` 읽기 · `sig-schema` 형식 · `sig-match` 짝 · `sig-values` 값). html 은 만들지 않습니다.
  `sig-schema` 에 걸리면 짝 · 값은 보지 않습니다(같은 원인을 두 번 보고하지 않음). `sig-values` 는 필드마다 1건(개수 · 처음 위치 · 값).
- 경고는 `result.warnings` 에: `sig-ignored`(모르는 필드).

### 10.4 화면 "분석 by PIAPIA"

- 시트 버튼과 시트는 분석 시트 바로 앞(`pages.js` 가 순서를 바꿔도 분석 바로 앞). 다른 시트는 그대로입니다.
  시트 이름(메뉴 버튼 · 시트 제목) 오른쪽에 PIAPIA 아이콘(칩) — 간략 트리의 추천 수 앞 아이콘과 같은 그림입니다.
- 시트 제목 옆 한 줄: `ITEM 3,000 · 짝 1,985 · 계산 시각` (도움말: 비교군 · 대조군 이름 등 전체 문장).
- 블록 "선별 개요"(접지 않는 블록 — [전체 접기]에도 그대로): 보기 조건(민감도 · 판정 · 사유 · ITEM 검색 — 아래 모두에 적용), 판정별 ITEM 수(누르면 그 판정만).
  단계별 기준(지표별 기준, 평소 변동 상한으로 올라간 지표 표시)과 리포트 기본 CHECK 수는 민감도 버튼의 도움말에 있습니다(화면 정리 2026-12-08에서 적용 기준 문단 · 전체 ITEM 점 그림을 없앰).
- 블록 "목록 · ITEM 판정": 목록(추천은 계열로 묶음 — 계열마다 3개, [나머지 n개 펼치기], 펼친 계열이 있으면 [접기 초기화]로 모두 처음처럼, 크기순 · 이름순, ITEM 마다 판정 · 배수 · 사유 · 현재 검토 판정)과 판정 카드(판정 문장 · 지표 5개 막대 · 수치 표 · [분석에서 보기]).
- 현재 검토 판정은 대시보드와 같은 규칙(6장 `status0`)으로 읽고, 대시보드에서 판정을 바꾸면 바로 반영됩니다.
- [분석에서 보기] = 그 ITEM 이 PASS 면 Pass + 시트, 아니면 분석 시트로 가서 항목 검색창에 ITEM 이름을 넣습니다.
- 민감도 버튼은 이 시트의 보기만 바꿉니다(기본 CHECK 는 그대로). 보기 상태는 브라우저에 리포트별로 저장됩니다(`rk-sig:<리포트 id>`).
- 판정 카드의 판정 버튼 [PENDING] [CHECK] [PASS](지금 판정이 눌린 모양)와 단축키: 시트 안(목록 · 판정 카드)에서 1 · 2 · 3(C · P), Z · Ctrl+Z 되돌리기.
  대시보드와 같은 저장 · 판정 기록 · 알림을 씁니다. 키로 판정하면 목록의 다음 ITEM 으로 갑니다. 검색칸에 입력 중일 때는 판정하지 않습니다.
- 판정 카드 아래 맵 · 값의 분포(선택 ITEM 의 원값, 대시보드와 같은 데이터): gA · gB 원값 맵(metric 별 p1 ~ p99 눈금),
  차이 맵(gA − gB, 같은 슬롯 짝, 사분위 울타리로 자른 뒤 주변 `window`×`window` 평균 ÷ `sw`, −1σ ~ +1σ),
  튀는 슬롯 점(선별 도구와 같은 식 — 수는 판정 문장의 `cA` · `cB` 와 같음), 두 그룹 값의 분포(56 구간, ▲ 중앙값).
  값을 읽지 못하면 그림 대신 오류 문장만 보입니다.

대시보드(분석 · Check + · Pass +)도 선별 결과를 씁니다(`sig.js` 가 맞을 때만, 없으면 이전 동작 그대로).
- 패턴차 대신 유의차: 정렬 "diff rank" 자리 = "유의차 큰 순"(판정 → 확실한 최소 배수 → 추정 배수 → 이름), 간략 모드 자동 정렬도 같음.
  카드 순위 #n = 전체 ITEM 중 유의차 순위(판정 불가 = 번호 없음), A 카드 아래 "기준 대비 n.n배", 리스트 보기 "유의차" 열.
- B 패널 그리드 탭의 DIFF 맵 = 이 시트의 차이 맵과 같은 그림(같은 계산 한 곳 `RK.sig.dsmooth`, 같은 7단계 색): 원값 기준이라 "맵 표시" · "색 스케일" 옵션은
  gA · gB 맵에만 적용됩니다. 범례 = 7단계 + "diff ±1σ"(계산 설명은 범례 도움말), 툴팁에 그 칸의 평균 차이(σ).
  카드마다 DIFF 맵 아래 색 눈금 `gB 높음 −1σ [7단계] +1σ gA 높음`(PIAPIA 차이 맵과 같음, PNG 다운로드에도 들어감). 판정 불가(σ 없음) ITEM 은 맵 전체가 결측 빗금.
  제외한 슬롯은 칸만 비우고 평균에는 그대로 들어갑니다(판정과 같은 값). `sig.js` 가 없으면 이전 그림(±p98|gA − gB|) 그대로.
- 카드마다 판정 한 줄(예: `● 강한 차이 · 수준 · 산포`, 숫자는 도움말에만). B 패널 탭 "판정"(판정 문장 · 지표 5개 막대).
  A 카드 머리 [판정](다운로드 버튼 옆) = B 패널을 "판정" 탭으로 바꾸고 같은 ITEM 카드로 이동 · 잠깐 강조(카드 누르기와 같은 이동).
- 간략 트리: 노드 숫자 칸 = PIAPIA 아이콘(칩) + 추천 수(추천 있으면 강조색, 0 이면 옅게 · 가장 강한 판정은 도움말), B 경로 표시도 같은 아이콘 + 추천 수, 정렬 "유의차 순", 대표 카드 = 가장 강한 차이 · 전형(유의차 순서 가운데).
  정상 접기 = 볼 것(CHECK, 또는 추천인데 PASS 아님)이 없는 노드를 접음. Pass + 에서는 추천 ITEM 이 없는 노드를 접음.
- 운영: 검토 도중 선별을 다른 기준으로 다시 돌리면, 엔지니어가 바꾸지 않은(초기값 그대로인) ITEM 은 새 기본 CHECK 를 따릅니다(6장 `status0` 규칙).
  바꾼 판정은 그대로입니다. 기준을 바꿀 때는 검토 시작 전에 돌리세요.
- 저하: `sig.js` 를 못 읽거나 짝이 안 맞으면 시트에 안내만 보이고, 대시보드는 이전 동작(패턴차)입니다. 저장된 B 탭이 "판정" 이면 그리드로 돌아갑니다.
- 색: 시트의 버튼 · 타일 · 선택 줄 · 도움말 상자는 분석 시트와 같은 테마 색(강조색 `--accent`, 선택 = 옅은 강조 + 왼쪽 강조선, 도움말 = 반전색)을 씁니다.
  판정 색(강함 · 유의 · 경계 · 없음 · 불가)과 차이 맵 7단계 색은 그대로입니다.

### 10.5 만드는 쪽(참고)

- 시뮬 저장소의 `tools/sig_screen.py <data 폴더> [--default-check]`(numpy, 모듈 밖)가 `data/sig.js` 를 씁니다. 사내 파이프라인에 넣을 때는 10.1 · 10.2 계약만 지키면 됩니다.
- `--default-check` = 기본 단계 추천을 manifest `status0` 에 `"check"` 로 기록(6장). 데이터 쪽이 이미 정한 `status0` 는 건드리지 않습니다.
