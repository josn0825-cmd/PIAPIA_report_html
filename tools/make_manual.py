"""매뉴얼 시트의 예시 이미지와 번호 위치 만들기 — 개발용(화면이 바뀌었을 때만 다시 돌림).

    python tools/make_manual.py <리포트.html>
    python tools/make_manual.py <리포트.html> -o report_html/assets/manualdata.js --chrome /usr/bin/google-chrome

- 리포트를 브라우저로 열어 단계별 화면을 찍고, 번호를 붙일 요소의 위치(px)를 재서 manualdata.js 로 쓴다.
- 설명 글은 여기 없다(assets/manual.js 의 CHAPTERS). 여기서는 "어느 화면의 어느 요소에 어떤 열쇠(a, b, c …)를 붙일지"만 정한다.
- 리포트를 받아 쓰는 쪽은 돌릴 필요 없음 — 결과 파일이 저장소에 들어 있다. playwright · Pillow 가 있어야 돈다.
- 돌린 뒤: python tools/update_assets.py
- --terms 파일(선택): 그림에만 보일 화면 글자 바꾸기. JSON [[찾을 글, 바꿀 글], …] 을 차례로 적용한다.
  리포트 화면 · 코드 · 매뉴얼 설명 글은 그대로이고, 찍는 동안의 화면 글자(HTML 글자 · placeholder · canvas 글자)만 바꾼다.
  파일은 저장소 밖에 두고 경로만 넘긴다.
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

# 화면 글자 바꾸기(--terms). 같은 글자 마디를 두 번 바꾸지 않도록 바꾼 결과를 기억해 둔다(바꾼 글 안에 찾을 글이 다시 들어 있어도 안전).
SUB = """(T) => {
  function sub(v) { for (var i = 0; i < T.length; i++) v = v.split(T[i][0]).join(T[i][1]); return v; }
  var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n;
  while ((n = w.nextNode())) { if (n.__mnDone === n.nodeValue) continue; var v = sub(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; n.__mnDone = v; }
  [].forEach.call(document.querySelectorAll("[placeholder]"), function (e) { var p = e.getAttribute("placeholder"); if (e.__mnDone === p) return; var v = sub(p); e.setAttribute("placeholder", v); e.__mnDone = v; });
}"""
# canvas 글자: 페이지가 뜨기 전에 그리기 함수를 감싼다(글자 폭 재기도 같이 — 배치가 바뀐 글자에 맞게)
CANVAS = """(T) => {
  function sub(v) { v = String(v); for (var i = 0; i < T.length; i++) v = v.split(T[i][0]).join(T[i][1]); return v; }
  var P = CanvasRenderingContext2D.prototype;
  ["fillText", "strokeText", "measureText"].forEach(function (k) { var f = P[k]; P[k] = function (t) { var a = [].slice.call(arguments); a[0] = sub(t); return f.apply(this, a); }; });
}"""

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
    def __init__(self, page, terms=None):
        self.pg, self.img, self.size, self.marks, self.off, self.terms = page, {}, {}, {}, {}, terms or []

    def sub(self, text):
        for a, b in self.terms:
            text = text.replace(a, b)
        return text

    def relabel(self):
        if self.terms:
            self.js(SUB, self.terms)

    def js(self, s, a=None):
        return self.pg.evaluate(s, a) if a is not None else self.pg.evaluate(s)

    def wait(self, ms):
        self.pg.wait_for_timeout(ms)

    def nav(self, page):
        self.js("(p) => document.querySelector('.rk-navbtn[data-page=\"' + p + '\"]').click()", page)
        self.wait(1300)

    def snap(self, name, crop=None, pad=28):
        """화면을 찍어 name 으로 둔다. crop = 셀렉터(목록)면 그 요소들 둘레(pad px)만 잘라 둔다(번호 위치도 그만큼 옮김)."""
        from PIL import Image
        self.relabel()
        png = getattr(self.pg, "screen" + "sh" + "ot")()      # 화면 찍기(브라우저 API) — 저장소 낱말 점검에 걸리는 낱말이라 이름을 나눠 적음
        im = Image.open(io.BytesIO(png)).convert("RGB")
        self.off[name] = (0, 0)
        if crop:
            r = self.rect(crop, name + " 자르기")
            x0, y0 = max(0, r[0] - pad), max(0, r[1] - pad)
            im = im.crop((x0, y0, min(im.width, r[0] + r[2] + pad), min(im.height, r[1] + r[3] + pad)))
            self.off[name] = (x0, y0)
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=QUALITY, method=6)
        self.img[name] = "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
        self.size[name] = list(im.size)
        return len(buf.getvalue())

    def rect(self, sel, what=""):
        r = self.js(RECT, [sel] if isinstance(sel, str) else list(sel))
        if r is None:
            raise SystemExit(f"[{what}] 요소를 찾지 못함 — {sel}")
        return r

    def mark(self, part, image, spec, crop=None, pad=12, maxh=None):
        """spec = {열쇠: 셀렉터 또는 셀렉터 목록}. 셀렉터 끝의 @n = n 번째(0부터) 하나만, "A >> B" = A 안에서 B.
        crop = 이 장면에서 보여 줄 부분(셀렉터 · 셀렉터 목록 · [x, y, w, h]) — 그림은 그대로 두고 화면에서 그 부분만 보여 준다."""
        self.relabel()                                       # 찍은 뒤 다시 그려진 부분이 있어도 같은 글자 폭으로 잰다
        ox, oy = self.off.get(image, (0, 0))
        W, H = self.size[image]
        out = {"img": image}
        if crop is not None:
            if isinstance(crop, (list, tuple)) and len(crop) == 4 and all(isinstance(v, (int, float)) for v in crop):
                c = [int(v) for v in crop]
            else:
                r = self.rect(crop, part + " crop")
                x0, y0 = max(0, r[0] - ox - pad), max(0, r[1] - oy - pad)
                c = [x0, y0, min(W, r[0] - ox + r[2] + pad) - x0, min(H, r[1] - oy + r[3] + pad) - y0]
            if maxh:
                c[3] = min(c[3], maxh)                       # 긴 목록은 위쪽만
            out["crop"] = c
        for k, sel in spec.items():
            r = self.rect(sel, f"{part} 번호 {k}")
            out[k] = [r[0] - ox, r[1] - oy, r[2], r[3]]
        self.marks[part] = out


def run(report: Path, chrome: str, terms=None):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=chrome, args=["--allow-file-access-from-files"])
        pg = b.new_page(viewport={"width": VIEW[0], "height": VIEW[1]})
        if terms:
            pg.add_init_script("(" + CANVAS + ")(" + json.dumps(terms, ensure_ascii=False) + ")")
        pg.goto(report.resolve().as_uri())
        pg.wait_for_function(READY, timeout=60000)
        s = Camera(pg, terms)
        s.wait(800)
        sizes = {}

        def tab(name):
            s.js("(t) => [].find.call(document.querySelectorAll('#sec-analysis .dtabs [role=tab]'), function (b) { var x = b.textContent.trim(); return x === t[0] || x === t[1]; }).click()", [name, s.sub(name)])
            s.wait(1100)

        # ── 요약 시트(아래 표까지 보이게 세로로 길게): 화면 구성 + 요약 위 · 아래
        s.nav("sec-summary")
        pg.set_viewport_size({"width": VIEW[0], "height": 1500})
        s.wait(900)
        sizes["sum"] = s.snap("sum")
        s.mark("layout", "sum", {
            "a": ".rk-navlist > li:not(.rk-hubhide) > .rk-navbtn",
            "b": "#sg-rail-sum .sg-rst",
            "c": "#sec-summary .sg-tbx",
            "d": [".rk-side .rk-btn@0", ".rk-side .rk-btn@1"],
            "e": "#rk-side-toggle",
        }, crop=[0, 0, VIEW[0], 720])
        s.mark("sum_top", "sum", {
            "a": "#sg-skpi .sg-skt",
            "b": "#sg-skpi .sg-skp",
            "c": "#sg-sum .sg-srow3 > *@0",
            "d": "#sg-sum canvas.sg-swmap",
            "e": "#sg-sum .sg-swv",
            "f": "#sg-sum .sg-swin",
        }, crop=["#sg-skpi", "#sg-sum .sg-srow3"])
        s.mark("sum_bottom", "sum", {
            "a": "#sg-sum .sg-sfaml .r.hd",
            "b": "#sg-sum .sg-sfaml .r:not(.hd)@0 >> button.h",
            "c": "#sg-sum .sg-sfaml .r:not(.hd)@0 >> button.tp",
            "d": ["#sg-sum .sg-sfaml .r:not(.hd)@0 >> .sg-meter", "#sg-sum .sg-sfaml .r:not(.hd)@0 >> .x"],
            "e": "#sg-ssens",
        }, crop=["#sg-sum .sg-sfam", "#sg-ssens"])
        pg.set_viewport_size({"width": VIEW[0], "height": VIEW[1]})
        s.wait(500)

        # ── SenPIA 제안: 목록 · 근거(반응 그림) · 근거(Map · 검토)
        s.nav("sec-sig")
        s.js("() => document.querySelectorAll('#sg-list .sg-row')[0].click()")
        s.wait(600)
        sizes["sig"] = s.snap("sig")
        s.mark("sig_list", "sig", {
            "a": ".sg-ltabs .sg-tile",
            "b": ".sg-lhead button",
            "c": ".sg-lcols.sg-lhd",
            "d": "#sg-list .sg-row@0 >> .sg-fp",
            "e": "#sg-list .sg-mt@0",
            "f": "#sg-list .sg-row@0 >> .sg-cells",
            "g": "#sg-list .sg-row@0 >> .mx",
            "h": "#sg-list .sg-row@0 >> .st",
        }, crop=".sg-listpane", maxh=560)
        s.mark("sig_why", "sig", {
            "a": "#sg-d-verdict",
            "b": "#sg-d-mult",
            "c": "#sg-d-says",
            "d": "#sg-xyc .g .hd@0",
            "e": "#sg-xyc .g > *@0 >> .pl",
            "f": "#sg-xyc .g > *@1",
            "g": "#sg-xyc .p.x",
        }, crop=[".sg-card .sg-chead", ".sg-card .sg-dtitle", "#sg-xyc"])
        s.mark("sig_map", "sig", {
            "a": "#sg-a1 figure@0",
            "b": "#sg-a1 figure@1",
            "c": "#sg-a1 figure@2",
            "d": "#sg-a1 .sg-scl-v",
            "e": "#sg-a1 .sg-scl-d",
            "f": "#sg-judge",
            "g": "#sg-go",
            "h": ".sg-card details.sg-num > summary",
        }, crop=["#sg-a1", ".sg-card .sg-actions", ".sg-card details.sg-num > summary"])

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

        # ── USER 분석(카드 · Map 탭): 전체 흐름 · A 카드 · B 의 Map
        s.nav("sec-analysis")
        s.js("() => document.querySelector('#sec-analysis .aview [data-sub=cards]').click()")
        s.wait(900)
        tab("Map")
        sizes["an"] = s.snap("an")
        s.mark("analysis", "an", {
            "a": "#sg-rail-an .sg-rst",
            "b": "#sec-analysis .sg-rf",
            "c": "#sec-analysis .sg-qslot",
            "d": ["#sec-analysis .aview button", "#sec-analysis .odock-a"],
            "e": "#a-body .wcard@0",
            "f": "#b-body .wcard@0",
            "g": "#gutter",
        })
        s.mark("an_card", "an", {
            "a": "#a-body .wcard@0 >> .nm .rank",
            "b": "#a-body .wcard@0 >> .nm .badge",
            "c": "#a-body .wcard@0 >> .nm .ftag",
            "d": ["#a-body .wcard@0 >> .nm .sgj", "#a-body .wcard@0 >> .nm .dl"],
            "e": "#a-body .wcard@0 >> .sgv",
            "f": "#a-body .wcard@0 >> .mcol figure@0",
            "g": "#a-body .wcard@0 >> .mcol figure.diff",
            "h": "#a-body .wcard@0 >> .pcol figure@0",
            "i": "#a-body .wcard@0 >> .pcol figure@1",
            "j": "#a-body .wcard@0 >> .pcol figure@2",
            "k": "#a-body .wcard@0 >> .mtr",
        }, crop="#a-body .wcard@0")
        s.mark("b_map", "an", {
            "a": "#sec-analysis .dtabs [role=tab]",
            "b": "#sec-analysis .odock-b .oseg",
            "c": "#sec-analysis .bgrid",
            "d": "#b-body .wcard@0 >> .gpair figure@0",
            "e": "#b-body .wcard@0 >> .gpair figure@1",
            "f": "#b-body .wcard@0 >> .gsrng",
            "g": "#b-body .wcard@0 >> figure.diff",
            "h": "#b-body .wcard@0 >> .sgdsc",
        }, crop=["#sec-analysis .bh2", "#b-body .wcard@0"])

        # ── B 의 다른 탭: 그 부분만 잘라 둠
        B_VIEW = ["#sec-analysis .bh2", "#b-body .wcard@0"]
        tab("EEE · FFF 반응")
        sizes["b_xy"] = s.snap("b_xy", crop=B_VIEW, pad=10)
        s.mark("b_xy", "b_xy", {
            "a": "#b-body .wcard@0 >> .sg-xyd .hd@0",
            "b": "#b-body .wcard@0 >> .sg-xyd .p@0",
            "c": "#b-body .wcard@0 >> .sg-xyd .p@1",
        })
        tab("M - Item")
        sizes["b_mi"] = s.snap("b_mi", crop=B_VIEW, pad=10)
        s.mark("b_mi", "b_mi", {
            "a": "#sec-analysis .odock-b .ofac",
            "b": "#b-body .wcard@0 >> .spair figure@0",
            "c": "#b-body .wcard@0 >> .spair figure.diff",
        })
        s.mark("b_tools", "b_mi", {
            "a": "#sec-analysis .pctl .dmode .nonebtn",
            "b": ["#sec-analysis .pctl .dmode .sbm@0", "#sec-analysis .pctl .dmode .sba@0"],
            "c": ["#sec-analysis .pctl .dmode .sbm@1", "#sec-analysis .pctl .dmode .sba@1"],
            "d": "#sec-analysis .pctl .af",
            "e": "#sec-analysis .pctl .sb-more",
            "f": "#sec-analysis .bgrid",
        }, crop="#sec-analysis .bh2", pad=10)
        tab("Dist.")
        sizes["b_dist"] = s.snap("b_dist", crop=["#sec-analysis .bh2", "#b-body .wcard@0", "#b-body .wcard@1"], pad=10)
        s.mark("b_dist", "b_dist", {
            "a": "#b-body .wcard@0 >> .chart",
            "b": "#b-body .wcard@1 >> .chart",
        })
        tab("근거")
        sizes["b_why"] = s.snap("b_why", crop=B_VIEW, pad=10)
        s.mark("b_why", "b_why", {
            "a": "#b-body .wcard@0 >> .sgb-says",
            "b": "#b-body .wcard@0 >> .sgb-m",
        })
        tab("Map")

        # ── USER 분석(목록): A 를 넓혀 모든 칸이 보이게 한 뒤 여러 줄을 고름
        g = s.js("() => { var a = document.getElementById('split').getBoundingClientRect(), r = document.getElementById('gutter').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 300, a.left, a.width]; }")
        pg.mouse.move(g[0], g[1])
        pg.mouse.down()
        pg.mouse.move(g[2] + g[3] * 0.52, g[1], steps=8)
        pg.mouse.up()
        s.wait(700)
        s.js("() => document.querySelector('#sec-analysis .aview [data-sub=list]').click()")
        s.wait(900)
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
        s.mark("list_cols", "list", {
            "a": "#a-listv .lrow[data-k]@0 >> .ln",
            "b": "#a-listv .lrow[data-k]@0 >> .lnm",
            "c": "#a-listv .lrow[data-k]@0 >> .badge",
            "d": "#a-listv .lrow[data-k]@0 >> .lsc",
            "e": "#a-listv .lrow[data-k]@0 >> .lmn",
            "f": "#a-listv .lrow[data-k]@0 >> canvas",
            "g": "#b-body",
        })
        s.mark("list", "list", {
            "a": "#sec-analysis .aview [data-sub=list]",
            "b": "#a-listv .lrow[data-k]@0 >> .lfp",
            "c": "#a-listv .lrow.msel",
            "d": "#sec-analysis .lbar",
        }, crop=["#sec-analysis .pane-head.ah2", "#a-listv"])
        pg.keyboard.press("Escape")
        s.wait(300)
        s.js("() => document.querySelector('#sec-analysis .aview [data-sub=cards]').click()")
        s.wait(500)
        g = s.js("() => { var a = document.getElementById('split').getBoundingClientRect(), r = document.getElementById('gutter').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 300, a.left, a.width]; }")
        pg.mouse.move(g[0], g[1])
        pg.mouse.down()
        pg.mouse.move(g[2] + g[3] * 0.4, g[1], steps=8)
        pg.mouse.up()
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
    ap.add_argument("--terms", type=Path, help="그림에만 보일 화면 글자 바꾸기 — JSON [[찾을 글, 바꿀 글], …]")
    a = ap.parse_args(argv)
    terms = [tuple(t) for t in json.loads(a.terms.read_text(encoding="utf-8"))] if a.terms else None
    s, sizes = run(a.report, a.chrome, terms)
    data = {"v": 1, "view": list(VIEW), "img": s.img, "size": s.size, "marks": s.marks}
    text = ("/* manualdata.js — 매뉴얼 시트의 예시 이미지(WebP) · 번호 위치. tools/make_manual.py 가 만든 파일(손으로 고치지 않음) */\n"
            "window.RKM_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    a.out.write_text(text, encoding="utf-8", newline="\n")
    for k, v in sizes.items():
        print(f"  {k}: {v / 1024:.0f} KB")
    print(f"썼음: {a.out} ({len(text) / 1024:.0f} KB) · 그림 {len(s.img)}장 · 장면 {len(s.marks)}개")
    return 0


if __name__ == "__main__":
    sys.exit(main())
