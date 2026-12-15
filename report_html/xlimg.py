"""Excel 추출용 이미지 곁파일(2026-12-15): 데이터 폴더의 xlimg.js = `window.RK_XLIMG = {"html 기준 경로": "data:…;base64,…"}`.

리포트를 file:// 로 열면 브라우저가 <img> 그림을 캔버스로 읽지 못하게 막는다(보안 — 캔버스 오염). 그래서 Excel 에 넣을
그림(요약 시트의 summary.js · Map 페이지의 pages.js 가 가리키는 이미지 파일)을 빌드 때 data URL 로 모아 둔다.
리포트는 Excel 추출을 누를 때만 이 파일을 <script> 로 읽는다(평소 로딩 · 메모리에 영향 없음).
선별 결과(sig.js)가 있을 때만 만든다(Excel 추출 버튼이 그때만 보임). 이미지가 하나도 없으면 만들지 않고, 있던 곁파일은 지운다.
"""
from __future__ import annotations

import base64
import json
from pathlib import Path

from .jsdata import JsGlobalReader

XLIMG_FILE, XLIMG_NAME = "xlimg.js", "RK_XLIMG"
XLIMG_MAX = 64 * 1024 * 1024                                     # 모은 원본 합계 상한 — 넘으면 넘는 그림부터 뺌(경고)
MIME = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp"}


class XlImageSidecar:
    SOURCES = (("pages.js", "PG_PAGES"), ("summary.js", "SG_SUMMARY"))

    def __init__(self, reader: JsGlobalReader = None):
        self.reader = reader or JsGlobalReader()

    def srcs(self, data_root: Path) -> list:
        """pages.js · summary.js 안의 모든 "src" 값(문서 순서, 중복 없이)."""
        out = []

        def walk(v):
            if isinstance(v, dict):
                for k, x in v.items():
                    if k == "src" and isinstance(x, str):
                        if x not in out:
                            out.append(x)
                    else:
                        walk(x)
            elif isinstance(v, list):
                for x in v:
                    walk(x)

        for fname, gname in self.SOURCES:
            p = data_root / fname
            if p.is_file():
                try:
                    walk(self.reader.read(p, gname))
                except Exception:                              # 형식 오류는 각 단계 검증이 보고 — 곁파일은 건너뜀
                    pass
        return out

    def write(self, data_root: Path, out_dir: Path) -> list:
        """곁파일을 쓰고 경고 목록을 돌려줌."""
        warns, items, total = [], {}, 0
        for src in self.srcs(data_root):
            if "://" in src or src.startswith("data:"):
                continue
            f = (out_dir / src).resolve()
            mime = MIME.get(f.suffix.lower())
            if not mime or not f.is_file():
                continue
            b = f.read_bytes()
            if total + len(b) > XLIMG_MAX:
                warns.append(f"[xlimg-size] Excel 추출용 이미지 합계가 {XLIMG_MAX >> 20}MB 를 넘어 {src} 부터는 넣지 않음")
                break
            total += len(b)
            items[src] = f"data:{mime};base64," + base64.b64encode(b).decode("ascii")
        target = data_root / XLIMG_FILE
        if not items:
            if target.exists():
                target.unlink()
            return warns
        tmp = target.with_suffix(".js.tmp")
        tmp.write_text(f"window.{XLIMG_NAME} = " + json.dumps(items, ensure_ascii=False) + ";\n", encoding="utf-8")
        tmp.replace(target)
        return warns
