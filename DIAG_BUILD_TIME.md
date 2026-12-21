# 리포트 생성이 느려졌을 때 — 원인 찾기 (주피터용)

리포트 생성 시간이 이전(1~2분)보다 크게 늘었을 때, 어느 단계가 느린지 좁히는 순서입니다.
아래 코드 블록을 주피터 셀에 그대로 붙여 넣고 `DATA` 경로만 바꿔 실행합니다.

> **0. 먼저 커널 재시작** — `git pull` 뒤에는 주피터 메뉴 **Kernel → Restart Kernel** 을 한 번 합니다.
> 커널이 켜져 있던 동안 이미 불러온 `report_html` 은 pull 전 코드 그대로라, 재시작하지 않으면 옛 코드로 돕니다.

> **윈도우 경로** — `"C:\Users\..."` 처럼 쓰면 `\U` 때문에 `unicodeescape` 오류가 납니다.
> 앞에 `r` 을 붙여 `r"C:\Users\..."` 로 쓰거나 `\` 대신 `/` 를 씁니다.

---

## 1. 상태 점검 (몇 초 · 파일을 바꾸지 않음)

```python
import time, json
from pathlib import Path
import report_html
from report_html import sigrefresh

DATA = Path(r"C:\경로\data")            # ← 데이터 폴더(manifest.js 가 있는 폴더)

pkg  = Path(report_html.__file__).resolve().parent
repo = pkg.parent
sig  = DATA / "sig.js"
d    = sigrefresh.read_sig(sig) or {}

print("① 불러온 패키지 위치 :", pkg)
print("② sig.js 있음        :", sig.is_file())
print("③ 패키지 선별 도구 판:", sigrefresh.tool_logic())
print("④ sig.js 판          :", d.get("logic"))
print("⑤ sig.js 선택        :", d.get("argv"))
print("⑥ 빌드가 다시 계산할 이유:", sigrefresh.why_stale(DATA))

tool = repo / "tools" / "sig_screen.py"
if tool.is_file():
    t = tool.read_text(encoding="utf-8", errors="replace")
    wrapper = "from report_html.sigtool import main" in t
    print("⑦ tools/sig_screen.py :", "껍데기(패키지 도구를 부름)" if wrapper else "직접 고친 전체 도구", f"· {len(t.splitlines())}줄",
          "· 판", sigrefresh.tool_logic(tool))
else:
    print("⑦ tools/sig_screen.py : 없음")

if sig.is_file():
    st = sig.stat().st_mtime
    newer = [f.name for f in [DATA / n for n in ("manifest.js", "frame.js", "must.js")] + sorted(DATA.glob("b[0-9]*.js"))
             if f.is_file() and f.stat().st_mtime > st + 1]
    print("⑧ sig.js 보다 나중에 저장된 데이터 파일:", newer[:5], f"(총 {len(newer)}개)" if newer else "")
chunks = sorted(DATA.glob("b[0-9]*.js"))
print("⑨ 데이터 조각:", len(chunks), "개 ·", round(sum(f.stat().st_size for f in chunks) / 1e6, 1), "MB")
```

### 결과 읽기

| 항목 | 이렇게 나오면 | 뜻 |
|---|---|---|
| ① | pull 한 저장소가 아닌 다른 위치 | 다른 곳(예전 복사본)의 패키지를 쓰는 중. 그 위치를 지우거나 `sys.path` 를 확인 |
| ② | `False` | 경로가 데이터 폴더가 아니거나 선별 결과가 없음 → 제안 시트가 빠진 리포트가 만들어짐 |
| ⑥ | `선별 결과 판이 옛것(A → B)` | **빌드할 때마다 선별 도구가 다시 돎.** ③ 과 ④ 가 다름 — 대개 ⑦ 이 "직접 고친 전체 도구" 일 때 |
| ⑥ | `데이터(…)가 선별 결과보다 새것` | sig.js 를 만든 **뒤에** 데이터를 다시 씀 → 빌드가 선별 도구를 다시 돌림(⑧ 에 파일 이름) |
| ⑥ | `None` (주피터에서는 빈칸) | 빌드가 선별 도구를 다시 돌리지 않음 → 느린 곳은 빌드 밖(2단계로) |

---

## 2. 단계별 시간 재기

느린 단계를 찾습니다. 셀을 나눠 각 셀 **맨 첫 줄**에 `%%time` 을 둡니다.

**(가) 빌드만 — 선별 도구를 다시 돌리지 않음**

```python
%%time
from report_html import build_html
r = build_html(DATA, sig_refresh=False)
print(r.path)
```

**(나) 빌드 — 기본(필요하면 선별 도구를 다시 돌림)**

```python
%%time
r = build_html(DATA)
print([w for w in r.warnings if "sig-refresh" in w])   # 다시 돌았으면 걸린 초가 찍힘
```

**(다) 선별 도구만** — ⚠️ `sig.js` 를 새로 씀(직접 고친 도구의 결과가 있다면 덮어씀)

```python
%%time
from report_html import sigtool
sigtool.main([str(DATA)] + [str(x) for x in (d.get("argv") or [])])
```

| 결과 | 뜻 |
|---|---|
| (가) 가 빠르고 (나) 가 느림 | 빌드가 선별 도구를 다시 돌리는 것이 원인 → 3단계 |
| (가) 도 느림 | html 조립 자체가 느림(데이터 크기 · 이미지 수) → ⑨ 와 (가) 시간을 공유 |
| (다) 가 몇 분 | 선별 도구 계산이 무거움 → 데이터 규모(⑨)와 (다) 시간을 공유 |

---

## 3. 대처

- **직접 고친 `tools/sig_screen.py` 를 쓰는 경우(⑦)**
  - 당장: 고친 도구로 `sig.js` 를 만든 뒤 `build_html(DATA, sig_refresh=False)` — 계산 한 번 · 고친 결과 그대로 반영.
  - 근본: 고친 내용을 `report_html/sigtool.py` 로 옮기고 `tools/sig_screen.py` 는 껍데기로 둠. 그러면 ③ 과 ④ 가 같아져 다시 돌지 않음.
- **데이터를 sig.js 뒤에 다시 쓰는 경우(⑧)**: 스크립트 순서를 "데이터 쓰기 → 선별 도구 → 빌드" 로. 빌드 전에 데이터를 다시 건드리지 않음.
- **선별 도구 자체가 느린 경우((다))**: (다) 시간 · ⑨ 결과를 알려 주면 계산을 줄이는 쪽으로 손봄.

---

*임시 문서 — 원인을 찾은 뒤 지워도 됩니다.*
