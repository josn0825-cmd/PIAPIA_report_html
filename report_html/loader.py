"""데이터 연결 스크립트(로드 계획 + 로드 방식 전략)."""
from __future__ import annotations

import html
import json
import os
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

from .errors import OutputLocationError


@dataclass(frozen=True)
class LoadPlan:
    """html 위치 기준 상대 경로('/' 구분)."""
    meta_files: tuple                  # ("data/manifest.js", "data/tables.js")
    chunk_ids: tuple                   # ("frame", "b0000", …)
    chunk_files: tuple                 # ("data/frame.js", "data/b0000.js", …) — frame 먼저, 이후 이름순


class LoadPlanFactory:
    """DataFolder(files() 를 가진 객체) + 출력 폴더 → LoadPlan."""

    @staticmethod
    def rel(path: Path, out_dir: Path) -> str:
        try:
            r = os.path.relpath(str(path), str(out_dir))
        except ValueError as e:                                   # 다른 드라이브
            raise OutputLocationError(f"데이터 파일을 html 위치 기준 상대 경로로 만들 수 없음: {path}") from e
        return str(PurePosixPath(*Path(r).parts))

    def create(self, folder, out_dir: Path) -> LoadPlan:
        f = folder.files()
        chunks = (f.frame,) + f.bundles
        return LoadPlan(tuple(self.rel(p, out_dir) for p in (f.manifest, f.tables)),
                        tuple(p.stem for p in chunks), tuple(self.rel(p, out_dir) for p in chunks))


class LoaderStrategy(ABC):
    """로드 태그 문자열 만들기(부작용 없음)."""

    @abstractmethod
    def head(self, plan: LoadPlan) -> str:
        """셸 스크립트 앞에 들어갈 문자열."""

    @abstractmethod
    def tail(self, plan: LoadPlan) -> str:
        """RK.start() 뒤에 들어갈 문자열."""

    @staticmethod
    def tags(files) -> str:
        return "\n".join(f'<script src="{html.escape(f, quote=True)}"></script>' for f in files)

    @staticmethod
    def js_list(items) -> str:
        return json.dumps(list(items)).replace("</", "<\\/")


class DeferredLoader(LoaderStrategy):
    """manifest · tables 는 동기 <script src>, 데이터 청크는 RK.start() 직후 한꺼번에 요청(실행 순서 유지)."""
    COMMENT = "<!-- 데이터: manifest·tables 는 동기, 청크는 시작 직후 한꺼번에 요청 -->\n"

    def head(self, plan):
        pending = json.dumps({cid: 1 for cid in plan.chunk_ids}).replace("</", "<\\/")
        return (self.COMMENT +
                f'<script>performance.mark("data-start"); window.MX = {{ _raw: {{}}, _pending: {pending}, chunk: function (id, b64) {{ this._raw[id] = b64; }} }};</script>\n'
                f"{self.tags(plan.meta_files)}\n")

    def tail(self, plan):
        return (f"\n<script>/* 데이터 청크 일괄 요청(모두 즉시, 실행 순서 유지) */ {self.js_list(plan.chunk_files)}.forEach(function (f) "
                '{ var s = document.createElement("script"); s.src = f; s.async = false; document.body.appendChild(s); });</script>\n')
