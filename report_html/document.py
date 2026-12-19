"""html 조립. 구체 클래스(틀 보관처 · 로드 방식)를 모른다 — 주입받은 객체의 계약만 쓴다(DIP)."""
from __future__ import annotations

import json
from abc import ABC, abstractmethod
from dataclasses import dataclass, replace
from typing import Sequence

from .loader import LoaderStrategy, LoadPlan
from .template import SlotFiller


@dataclass(frozen=True)
class DocumentParts:
    head: str
    css: str
    body: str
    loader_head: str
    shell: str
    dash: str
    tables: str
    start: str
    loader_tail: str
    pages_css: str = ""                # pages.js 가 있을 때만(없으면 빈 문자열 → 기존과 같은 html)
    pages_js: str = ""
    sig_css: str = ""                  # sig.js 가 있을 때만(없으면 빈 문자열 → 기존과 같은 html)
    sig_js: str = ""
    sig_head: str = ""                 # sig.js 동기 읽기 태그(로더 머리 다음) — sig.js 가 있을 때만

    def with_(self, **changes) -> "DocumentParts":
        return replace(self, **changes)


class DocumentDecorator(ABC):
    """조립 직전 조각을 바꾸는 확장점(시험용 계측 등). 배포 기본 = 없음. 조각 구조(필드)는 유지해야 한다."""

    @abstractmethod
    def apply(self, parts: DocumentParts) -> DocumentParts:
        """바뀐 조각."""


class HtmlComposer:
    """조각을 정해진 순서로 이어 붙임(= 추출 절단의 역)."""
    START = "<script>RK.start();</script>"
    END = "\n</body>\n</html>\n"
    MANUAL = True                      # False 면 시트 "매뉴얼"을 넣지 않음(sig 가 있어도 이전과 같은 html)

    def __init__(self, assets, loader: LoaderStrategy, filler: SlotFiller, decorators: Sequence[DocumentDecorator] = (),
                 pages_renderer=None, sig_renderer=None):
        """assets = get(name) -> str 를 가진 틀 묶음(AssetBundle). pages_renderer = body(body, model) -> str.
        sig_renderer = body(body, template) -> str (시트 "SenPIA 제안" 넣기)."""
        self.assets, self.loader, self.filler, self.decorators = assets, loader, filler, tuple(decorators)
        self.pages_renderer, self.sig_renderer = pages_renderer, sig_renderer

    def parts(self, meta, plan: LoadPlan, pages=None, sig=None) -> DocumentParts:
        values = {"id": meta.report_id, "title": meta.title, "product": meta.product, "created": meta.created_label}
        a = self.assets
        body = self.filler.fill(a.get("body.html"), values)
        pages_css = pages_js = ""
        if pages is not None:
            body = self.pages_renderer.body(body, pages)
            pages_css = a.get("dynpages.css")
            pages_js = "window.PG_SRC = " + json.dumps(pages.script_src).replace("</", "<\\/") + ";\n" + a.get("dynpages.js")
        sig_css = sig_js = sig_head = ""
        if sig is not None:                                     # 순서를 정한 뒤(pages) 넣는다 — 위치 기준 = 분석 시트
            body = self.sig_renderer.body(body, a.get("sigscreen.html"))
            sig_css = a.get("sigscreen.css")
            sig_head = LoaderStrategy.tags([sig.script_src] + [x for x in (getattr(sig, "must_src", None), getattr(sig, "summary_src", None)) if x]) + "\n"   # sig.js 동기 읽기(manifest 처럼, 대시보드보다 먼저)
            sig_js = a.get("sigscreen.js")
            if self.MANUAL:                                     # 시트 "매뉴얼"(2026-12-19): 그림 · 번호 위치 → 화면 코드 순서. 조각 구조(필드)는 그대로
                sig_css += a.get("manual.css")
                sig_js += "\n" + a.get("manualdata.js") + a.get("manual.js")
        p = DocumentParts(head=self.filler.fill(a.get("head.html"), values), css=a.get("app.css"),
                          body=body, loader_head=self.loader.head(plan),
                          shell=a.get("shell.js"), dash=a.get("widedash.js"), tables=a.get("tables.js"),
                          start=self.START, loader_tail=self.loader.tail(plan), pages_css=pages_css, pages_js=pages_js,
                          sig_css=sig_css, sig_js=sig_js, sig_head=sig_head)
        for d in self.decorators:
            p = d.apply(p)
        return p

    def compose(self, meta, plan: LoadPlan, pages=None, sig=None) -> str:
        """pages = 검증된 PagesModel 또는 None, sig = 검증된 SigModel 또는 None.
        둘 다 None 이면 원래 모듈이 같은 틀 파일로 만든 5페이지 html 과 바이트 단위로 같음(INTEGRATION.md §8).
        sig 가 있으면 sig.js 동기 태그(로더 머리 다음)와 sigscreen.js(셸 다음 · 대시보드 앞 — 대시보드가 만들어질 때 RK.sig 가 있게)."""
        p = self.parts(meta, plan, pages, sig)
        return (p.head + "<style>\n" + p.css + p.pages_css + p.sig_css + "</style>\n</head>\n" + p.body + p.loader_head + p.sig_head +
                "<script>\n" + p.shell + "</script>\n" +
                ("<script>\n" + p.sig_js + "</script>\n" if p.sig_js else "") +
                "<script>\n" + p.dash + "</script>\n<script>\n" + p.tables + "</script>\n" +
                ("<script>\n" + p.pages_js + "</script>\n" if p.pages_js else "") +
                p.start + p.loader_tail + self.END)
