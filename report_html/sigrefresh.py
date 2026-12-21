"""sig.js 자동 갱신 — 리포트를 만들 때 데이터 폴더의 sig.js 가 옛 판이면 선별 도구(이 패키지의 sigtool.py)를 다시 돌린다.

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
    """선별 도구 = 이 패키지 안의 sigtool.py (2026-12-17 — 패키지가 어디에 복사돼 있어도 같이 다닌다. 이전: 저장소의 tools/sig_screen.py)."""
    return Path(__file__).resolve().with_name("sigtool.py")


def _run_here(args: List[str]):
    """같은 프로세스에서 돌림 — 파이썬 실행 파일을 따로 띄울 수 없는 곳(묶음 실행 파일 등)에서. (코드, 마지막 출력 줄)"""
    import contextlib
    import io
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            from . import sigtool
            sigtool.main(args)
        return 0, ""
    except SystemExit as e:
        ok = e.code in (None, 0)
        return (0 if ok else 1), ("" if ok else str(e.code))
    except Exception as e:  # noqa: BLE001 — 리포트는 계속 만든다
        return 1, f"{type(e).__name__}: {e}"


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


def needs_run(data_dir, argv=None, tool: Path = TOOL) -> Optional[str]:
    """선별 도구를 돌려야 하는 이유(없으면 None) — 리포트를 만들기 전에 선별 도구를 직접 돌리는 스크립트용(2026-12-21).
    why_stale 은 "있는 sig.js 가 옛것인가"만 본다(sig.js 가 없으면 None). 이 함수는 그 위에
    ① sig.js 가 아직 없음 · ② 넘긴 선택(argv — 결과를 바꾸는 선택만 비교)이 sig.js 를 만들 때와 다름 도 알려 준다.

        why = sigrefresh.needs_run(DATA, ARGV)
        if why:
            sigtool.main([str(DATA)] + ARGV)      # 이유가 있을 때만 계산. 그 뒤 build_html 은 다시 돌리지 않음
    """
    data_dir = Path(data_dir).resolve()
    p = data_dir / "sig.js"
    if not p.is_file():
        return "sig.js 가 없음"
    why = why_stale(data_dir, tool)
    if why or argv is None:
        return why
    want = [str(x) for x in argv]
    try:
        from .sigtool import keep_argv
        want = keep_argv(want, None)
    except Exception:  # noqa: BLE001 — 도구를 못 불러와도(numpy 없음 등) 넘긴 그대로 비교
        pass
    have = (read_sig(p) or {}).get("argv")
    have = [str(x) for x in have] if isinstance(have, list) else []
    if want != have:
        return f"선택이 다름({' '.join(have) or '없음'} → {' '.join(want) or '없음'})"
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
    code, tail = None, ""
    if not getattr(sys, "frozen", False):
        try:
            r = subprocess.run([sys.executable, str(tool), str(data_dir)] + argv, capture_output=True, text=True,
                               encoding="utf-8", errors="replace", timeout=timeout)
            code = r.returncode
            tail = ((r.stderr or r.stdout or "").strip().splitlines()[-1:] or [""])[0]
        except subprocess.TimeoutExpired as e:
            return [f"[sig-refresh] {why} — 선별 도구를 돌리지 못해 있던 sig.js 그대로 씀: {e}"]
        except (OSError, subprocess.SubprocessError):
            code = None
    if code is None:
        code, tail = _run_here([str(data_dir)] + argv)
    if code != 0:
        return [f"[sig-refresh] {why} — 선별 도구 실패(코드 {code}), 있던 sig.js 그대로 씀: {tail[:200]}"]
    return [f"[sig-refresh] {why} → 선별 결과를 다시 만듦({time.time() - t0:.1f}초" + (", 선택 " + " ".join(argv) if argv else "") + ")"]
