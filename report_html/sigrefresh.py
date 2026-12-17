"""sig.js 자동 갱신 — 리포트를 만들 때 데이터 폴더의 sig.js 가 옛 판이면 선별 도구(tools/sig_screen.py)를 다시 돌린다.

왜: 저장소를 받은 뒤(pull) 리포트만 다시 만들면 되게. 선별 도구의 결과 형식이 바뀌어도 따로 도구를 돌릴 필요가 없다.
- 하는 때: 데이터 폴더에 sig.js 가 있고, 다음 중 하나일 때
    ① sig.js 의 logic 이 도구의 LOGIC 과 다름(도구가 새 판) · ② 데이터(manifest.js · frame.js · b*.js · must.js)가 sig.js 보다 새것
- sig.js 가 없으면 아무것도 하지 않는다(선별 결과를 넣지 않는 리포트).
- 같은 선택으로: sig.js 의 argv(결과를 바꾸는 선택만)를 그대로 넘긴다.
- 실패(도구 없음 · numpy 없음 · 오류)해도 리포트는 만든다 — 있던 sig.js 그대로 + 경고 한 줄.
- 끄기: build_html(..., sig_refresh=False) · 명령줄 --no-sig-refresh.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import List, Optional

def _find_tool() -> Path:
    """저장소의 tools/sig_screen.py — report_html 이 다른 패키지 안에 들어가 있어도 위로 몇 칸 찾아봄."""
    here = Path(__file__).resolve()
    for up in here.parents[:4]:
        t = up / "tools" / "sig_screen.py"
        if t.is_file():
            return t
    return here.parents[1] / "tools" / "sig_screen.py"


TOOL = _find_tool()
_LOGIC = re.compile(r'^LOGIC\s*=\s*"([^"]*)"', re.M)
_DATA = ("manifest.js", "frame.js", "must.js")


def tool_logic(tool: Path = TOOL) -> Optional[str]:
    """도구 파일에서 LOGIC 값만 읽음(도구를 import 하지 않음 — numpy 없이도)."""
    try:
        m = _LOGIC.search(tool.read_text(encoding="utf-8"))
    except OSError:
        return None
    return m.group(1) if m else None


def read_sig(path: Path) -> Optional[dict]:
    try:
        s = path.read_text(encoding="utf-8")
        return json.loads(s[s.index("{"):s.rindex("}") + 1])
    except (OSError, ValueError):
        return None


def why_stale(data_dir: Path, tool: Path = TOOL) -> Optional[str]:
    """다시 만들 이유(없으면 None)."""
    p = data_dir / "sig.js"
    if not p.is_file():
        return None
    want, d = tool_logic(tool), read_sig(p)
    if want and (d is None or d.get("logic") != want):
        return f"선별 결과 판이 옛것({(d or {}).get('logic') or '없음'} → {want})"
    t = p.stat().st_mtime
    for f in [data_dir / n for n in _DATA] + sorted(data_dir.glob("b[0-9]*.js")):
        if f.is_file() and f.stat().st_mtime > t + 1:
            return f"데이터({f.name})가 선별 결과보다 새것"
    return None


def refresh(data_dir, tool: Path = TOOL, timeout: float = 1800) -> List[str]:
    """필요하면 다시 만들고 경고 / 알림 문장들을 돌려줌(예외를 내지 않음)."""
    data_dir = Path(data_dir).resolve()
    try:
        why = why_stale(data_dir, tool)
    except OSError as e:
        return [f"[sig-refresh] 선별 결과를 확인하지 못함: {e}"]
    if not why:
        return []
    if not tool.is_file():
        return [f"[sig-refresh] {why} — 선별 도구({tool.name})가 없어 있던 sig.js 그대로 씀"]
    d = read_sig(data_dir / "sig.js") or {}
    argv = d.get("argv")
    if isinstance(argv, list):
        argv = [str(x) for x in argv]
    else:                                                    # argv 를 적기 전 판: 남아 있는 흔적으로 선택을 되살림
        argv = ["--must-only"] if (d.get("scope") or {}).get("kind") == "must" else []
    t0 = time.time()
    try:
        r = subprocess.run([sys.executable, str(tool), str(data_dir)] + argv, capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=timeout)
    except (OSError, subprocess.SubprocessError) as e:
        return [f"[sig-refresh] {why} — 선별 도구를 돌리지 못해 있던 sig.js 그대로 씀: {e}"]
    if r.returncode != 0:
        tail = (r.stderr or r.stdout or "").strip().splitlines()[-1:] or [""]
        return [f"[sig-refresh] {why} — 선별 도구 실패(코드 {r.returncode}), 있던 sig.js 그대로 씀: {tail[0][:200]}"]
    return [f"[sig-refresh] {why} → 선별 결과를 다시 만듦({time.time() - t0:.1f}초" + (", 선택 " + " ".join(argv) if argv else "") + ")"]
