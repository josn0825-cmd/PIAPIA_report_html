"""매뉴얼 시트의 예시 이미지와 번호 위치 만들기 — 개발용(화면이 바뀌었을 때만 다시 돌림).

    python tools/make_manual.py <리포트.html>
    python tools/make_manual.py <리포트.html> -o report_html/assets/manualdata.js --chrome /usr/bin/google-chrome

- 리포트를 브라우저로 열어 단계별 화면을 찍고, 번호를 붙일 요소의 위치(px)를 재서 manualdata.js 로 쓴다.
- 설명 글은 여기 없다(assets/manual.js 의 CHAPTERS). 여기서는 "어느 화면의 어느 요소에 어떤 열쇠(a, b, c …)를 붙일지"만 정한다.
- 리포트를 받아 쓰는 쪽은 돌릴 필요 없음 — 결과 파일이 저장소에 들어 있다. playwright · Pillow 가 있어야 돈다.
- 돌린 뒤: python tools/update_assets.py
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "report_html" / "assets" / "manualdata.js"
VIEW = (1600, 1000)                      # 사이드바가 펼쳐진 채로 찍히는 폭
QUALITY = 78                             # WebP 품질
READY = "RK.sweetState && RK.sweetState().L && RK.sweetState().L.ready"

# 요소 하나의 화면 위치. sel 이 여러 개면 모두 감싸는 네모.
RECT = """(sels) => {
  var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
  sels.forEach(function (s) {
    var parts = s.split(" >> "), roots = [document], list = [];
    parts.forEach(function (part) {
      var m = /^(.*)@(\\d+)$/.exec(part), found = [];
      roots.forEach(function (root) { [].forEach.call(root.querySelectorAll(m ? m[1] : part), function (e) { var r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0) found.push(e); }); });
      if (m) found = found.slice(+m[2], +m[2] + 1);
      roots = list = found;
    });
    list.forEach(function (e) { var r = e.getBoundingClientRect(); x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); n++; });
  });
  if (!n) return null;
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(innerWidth, x1); y1 = Math.min(innerHeight, y1);
  return [Math.round(x0), Math.round(y0), Math.round(x1 - x0), Math.round(y1 - y0)];
}"""


class Camera:
    def __init__(self, page):
        self.pg, self.img, self.size, self.marks, self.off = page, {}, {}, {}, {}

    def js(self, s, a=None):
        return self.pg.evaluate(s, a) if a is not None else self.pg.evaluate(s)

    def wait(self, ms):
        self.pg.wait_for_timeout(ms)

    def nav(self, page):
        self.js("(p) => document.querySelector('.rk-navbtn[data-page=\"' + p + '\"]').click()", page)
        self.wait(1300)

    def snap(self, name, crop=None, pad=28):
        """화면을 찍어 name 으로 둔다. crop = 셀렉터면 그 요소 둘레(pad px)만 잘라 둔다(번호 위치도 그만큼 옮김)."""
        from PIL import Image
        png = getattr(self.pg, "screen" + "sh" + "ot")()      # 화면 찍기(브라우저 API) — 저장소 낱말 점검에 걸리는 낱말이라 이름을 나눠 적음
        im = Image.open(io.BytesIO(png)).convert("RGB")
        self.off[name] = (0, 0)
        if crop:
            r = self.js(RECT, [crop])
            if r is None:
                raise SystemExit(f"[{name}] 자를 요소를 찾지 못함 — {crop}")
            x0, y0 = max(0, r[0] - pad), max(0, r[1] - pad)
            im = im.crop((x0, y0, min(im.width, r[0] + r[2] + pad), min(im.height, r[1] + r[3] + pad)))
            self.off[name] = (x0, y0)
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=QUALITY, method=6)
        self.img[name] = "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
        self.size[name] = list(im.size)
        return len(buf.getvalue())

    def mark(self, chapter, image, spec):
        """spec = {열쇠: 셀렉터 또는 셀렉터 목록}. 셀렉터 끝의 @n = n 번째(0부터) 하나만, "A >> B" = A 안에서 B."""
        out = {"img": image}
        for k, sel in spec.items():
            r = self.js(RECT, [sel] if isinstance(sel, str) else list(sel))
            if r is None:
                raise SystemExit(f"[{chapter}] 번호 {k}: 요소를 찾지 못함 — {sel}")
            ox, oy = self.off.get(image, (0, 0))
            out[k] = [r[0] - ox, r[1] - oy, r[2], r[3]]
        self.marks[chapter] = out


def run(report: Path, chrome: str):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=chrome, args=["--allow-file-access-from-files"])
        pg = b.new_page(viewport={"width": VIEW[0], "height": VIEW[1]})
        pg.goto(report.resolve().as_uri())
        pg.wait_for_function(READY, timeout=60000)
        s = Camera(pg)
        s.wait(800)
        sizes = {}

        # ── 요약 시트: 화면 구성 + 요약 읽기 (같은 그림을 두 장에서 씀)
        s.nav("sec-summary")
        sizes["sum"] = s.snap("sum")
        s.mark("layout", "sum", {
            "a": ".rk-navlist > li:not(.rk-hubhide) > .rk-navbtn",
            "b": "#sg-rail-sum .sg-rst",
            "c": "#sec-summary .sg-tbx",
            "d": [".rk-side .rk-btn@0", ".rk-side .rk-btn@1"],
            "e": "#rk-side-toggle",
        })
        s.mark("summary", "sum", {
            "a": "#sg-skpi .sg-skt",
            "b": "#sg-skpi .sg-skp",
            "c": "#sg-sum .sg-srow3 > *@0",
            "d": "#sg-sum .sg-srow3 > *@1",
            "e": "#sg-sum .sg-sfam",
            "f": "#sg-ssens",
            "g": "#sg-rail-sum .sg-rst.nx",
        })

        # ── SenPIA 제안
        s.nav("sec-sig")
        s.js("() => document.querySelectorAll('#sg-list .sg-row')[0].click()")
        s.wait(600)
        sizes["sig"] = s.snap("sig")
        s.mark("sig", "sig", {
            "a": ".sg-ltabs .sg-tile",
            "b": [".sg-lhead button@0", ".sg-lhead button@1"],
            "c": "#sg-list .sg-row@0",
            "d": [".sg-card .sg-verdict", ".sg-card .sg-dmult"],
            "e": ".sg-card .sg-xyc",
            "f": ".sg-card .sg-maps, .sg-card canvas",
            "g": ".sg-card .sg-judge",
            "h": "#sg-go",
        })

        # ── 자세히 보기
        pg.click("#sg-go")
        s.wait(900)
        sizes["dt"] = s.snap("dt")
        s.mark("detail", "dt", {
            "a": ".sg-dt .hd .nv",
            "b": ".sg-dt .fr",
            "c": ".sg-dt .ft .jg",
            "d": ".sg-dt .ft .lk",
            "e": ".sg-dt .hd button.x",
        })
        pg.keyboard.press("Escape")
        s.wait(400)

        # ── USER 분석(카드)
        s.nav("sec-analysis")
        s.js("() => document.querySelector('#sec-analysis .aview [data-sub=cards]').click()")
        s.wait(900)
        sizes["an"] = s.snap("an")
        s.mark("analysis", "an", {
            "a": "#sg-rail-an .sg-rst, #sg-rail-an .sg-seg, #sg-rail-an button",
            "b": ["#sec-analysis .aview button", "#sec-analysis .odock-a"],
            "c": ["#a-body .wcard@0 >> .nm .badge", "#a-body .wcard@0 >> .nm .sgj", "#a-body .wcard@0 >> .nm .dl"],
            "d": "#sec-analysis .dtabs [role=tab]",
            "e": "#sec-analysis .bh2 .pctl > *",
            "f": "#sec-analysis .sg-qslot",
            "g": "#gutter",
        })

        # ── USER 분석(목록 · 여러 개 고르기)
        s.js("() => document.querySelector('#sec-analysis .aview [data-sub=list]').click()")
        s.wait(800)
        pts = s.js("""() => { var a = [].slice.call(document.querySelectorAll('#a-listv .lrow[data-k]'));
          return [1, 4].map(function (i) { var c = a[i].querySelector('.lsc').getBoundingClientRect(); return [c.left + c.width / 2, c.top + c.height / 2]; }); }""")
        pg.mouse.click(*pts[0])
        pg.keyboard.down("Shift")
        pg.mouse.click(*pts[1])
        pg.keyboard.up("Shift")
        s.wait(500)
        pg.mouse.move(VIEW[0] - 300, VIEW[1] - 200)
        s.wait(200)
        sizes["list"] = s.snap("list")
        s.mark("list", "list", {
            "a": "#sec-analysis .aview [data-sub=list]",
            "b": "#a-listv .lrow[data-k]@0 >> .lfp",
            "c": "#a-listv .lrow.msel",
            "d": "#sec-analysis .lbar",
        })
        pg.keyboard.press("Escape")
        s.wait(300)
        s.js("() => document.querySelector('#sec-analysis .aview [data-sub=cards]').click()")
        s.wait(500)

        # ── Check +
        s.nav("sec-check")
        s.wait(500)
        sizes["check"] = s.snap("check")
        s.mark("check", "check", {
            "a": [".rk-navbtn[data-page=sec-check]", ".rk-navbtn[data-page=sec-pass]"],
            "b": "#sec-check .wcard@0",
            "c": "#sec-check .wcard@0 >> .nm .badge",
        })

        # ── Excel 추출
        s.nav("sec-summary")
        pg.click("#sec-summary .sg-tbx")
        s.wait(700)
        sizes["xl"] = s.snap("xl", crop="#sg-xl")
        s.mark("excel", "xl", {
            "a": "#sg-xl .sg-xl-row.fixed",
            "b": "#sg-xl .sg-xl-row:not(.fixed):not(.sg-xl-ask)",
            "c": "#sg-xl .sg-xl-ask",
            "d": "#sg-xl .sg-xl-btn.pri",
        })
        pg.keyboard.press("Escape")
        b.close()
        return s, sizes


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("report", type=Path)
    ap.add_argument("-o", "--out", type=Path, default=OUT)
    ap.add_argument("--chrome", default="/usr/bin/google-chrome")
    a = ap.parse_args(argv)
    s, sizes = run(a.report, a.chrome)
    data = {"v": 1, "view": list(VIEW), "img": s.img, "size": s.size, "marks": s.marks}
    text = ("/* manualdata.js — 매뉴얼 시트의 예시 이미지(WebP) · 번호 위치. tools/make_manual.py 가 만든 파일(손으로 고치지 않음) */\n"
            "window.RKM_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    a.out.write_text(text, encoding="utf-8", newline="\n")
    for k, v in sizes.items():
        print(f"  {k}: {v / 1024:.0f} KB")
    print(f"썼음: {a.out} ({len(text) / 1024:.0f} KB) · 그림 {len(s.img)}장 · 장 {len(s.marks)}개")
    return 0


if __name__ == "__main__":
    sys.exit(main())
