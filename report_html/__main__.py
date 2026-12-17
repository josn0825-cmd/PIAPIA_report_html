"""python -m <패키지>.report_html <data_dir> [-o out.html] [--no-overwrite] [--no-sig-refresh]  — 성공 0, ReportHtmlError 2."""
from __future__ import annotations

import argparse
import sys

from .api import build_html
from .errors import ReportHtmlError


def main(argv=None) -> int:
    for s in (sys.stdout, sys.stderr):
        if hasattr(s, "reconfigure"):
            s.reconfigure(errors="replace")                     # 콘솔 코드 페이지에 없는 글자로 죽지 않게
    ap = argparse.ArgumentParser(prog="report_html", description=".js 데이터 폴더 → 분석 리포트 html")
    ap.add_argument("data_dir", help="manifest.js · tables.js · frame.js · b0000.js … 가 있는 폴더")
    ap.add_argument("-o", "--out", help="출력 html(기본: data_dir 의 상위 폴더/index.html)")
    ap.add_argument("--no-overwrite", action="store_true", help="출력 파일이 있으면 오류")
    ap.add_argument("--no-sig-refresh", action="store_true", help="sig.js 가 옛 판이어도 선별 도구를 다시 돌리지 않음")
    a = ap.parse_args(argv)
    try:
        r = build_html(a.data_dir, a.out, overwrite=not a.no_overwrite, sig_refresh=not a.no_sig_refresh)
    except ReportHtmlError as e:
        print(f"오류: {type(e).__name__}: {e}", file=sys.stderr)
        return 2
    print(f"생성: {r.path}\nid: {r.report_id}\n청크: {r.chunk_count}")
    for w in r.warnings:
        print(f"경고: {w}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
