"""유의차 선별 — 이전 명령 그대로 쓰기 위한 껍데기. 본체 = report_html/sigtool.py (설명 · 선택도 거기).

    python tools/sig_screen.py <data 폴더> [선택…]      =      python -m report_html.sigtool <data 폴더> [선택…]
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from report_html.sigtool import main  # noqa: E402

if __name__ == "__main__":
    main()
