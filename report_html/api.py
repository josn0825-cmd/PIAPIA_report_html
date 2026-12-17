"""공개 API 와 구성 루트(composition root) — 구체 클래스를 고르는 곳은 여기 하나다."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Sequence

from .sigrefresh import refresh as refresh_sig
from .assets import AssetBundle, AssetSource, PackageAssetSource
from .datafolder import DataFolder
from .document import DocumentDecorator, HtmlComposer
from .errors import DataFolderError, OutputLocationError
from .jsdata import ChunkHeaderReader, JsGlobalReader
from .loader import DeferredLoader, LoaderStrategy, LoadPlanFactory
from .meta import ReportMetaFactory
from .pages import PagesAnalyzer, reserved_ids
from .pagesrender import PagesRenderer
from .sigscreen import SigAnalyzer, SigRenderer
from .template import SlotFiller
from .validation import CheckContext, PagesStage, SigStage, SrcResolvesRule, Validator
from .writer import AtomicWriter
from .xlimg import XlImageSidecar


@dataclass(frozen=True)
class BuildResult:
    path: Path
    report_id: str
    chunk_count: int
    warnings: tuple


class ReportHtmlBuilder:
    """단계 순서만 안다(각 일은 협력 객체가): 폴더 → 검증 → 메타 → 로드 계획 → 조립 → 쓰기."""
    OUT_NAME = "index.html"
    OUT_HINT = ("html 은 manifest 의 chunks[].src(예: data/b0000.js)가 html 위치 기준으로 풀리는 곳에 써야 함 - "
                "기본 위치(데이터 폴더의 상위 폴더)를 쓰거나, 원하는 위치에서도 src 가 맞도록 데이터를 함께 두세요.")

    def __init__(self, validator: Validator, meta_factory: ReportMetaFactory, plan_factory: LoadPlanFactory,
                 composer: HtmlComposer, writer: AtomicWriter, headers: ChunkHeaderReader, reader: JsGlobalReader,
                 pages: PagesAnalyzer = None, reserved: frozenset = frozenset(), sig: SigAnalyzer = None):
        self.validator, self.meta_factory, self.plan_factory = validator, meta_factory, plan_factory
        self.composer, self.writer, self.headers, self.reader = composer, writer, headers, reader
        self.pages, self.reserved, self.sig = pages or PagesAnalyzer(), reserved, sig or SigAnalyzer()

    def build(self, data_dir, out=None, overwrite: bool = True, sig_refresh: bool = True) -> BuildResult:
        notes = refresh_sig(Path(data_dir).resolve()) if sig_refresh else []   # 2026-12-17: 옛 판 sig.js 면 선별 도구를 다시 돌림(sigrefresh.py)
        folder = DataFolder(Path(data_dir).resolve(), self.reader)
        out = Path(out).resolve() if out is not None else folder.root.parent / self.OUT_NAME
        stage, sig_stage = PagesStage(self.pages, self.reserved), SigStage(self.sig)
        self._validate(folder, out.parent, stage, sig_stage)
        pages, sig = stage.report(folder, out.parent), sig_stage.report(folder, out.parent)
        meta = self.meta_factory.create(folder.manifest(), folder.files().manifest)
        plan = self.plan_factory.create(folder, out.parent)
        self.writer.write(out, self.composer.compose(meta, plan, pages.model, sig.model), overwrite)
        xl = self._xlimg(folder.root, out.parent) if sig.model is not None else []   # Excel 추출용 이미지 곁파일(2026-12-15)
        return BuildResult(out, meta.report_id, len(plan.chunk_ids),
                           tuple(notes) + tuple(meta.warnings) + tuple(pages.warnings) + tuple(sig.warnings) + tuple(xl))

    def _xlimg(self, data_root: Path, out_dir: Path) -> list:
        try:
            return XlImageSidecar(self.reader).write(data_root, out_dir)
        except OSError as e:                                     # 곁파일은 부가 기능 — 못 써도 html 은 그대로
            return [f"[xlimg-write] Excel 추출용 이미지 곁파일을 쓰지 못함: {e}"]

    def _validate(self, folder: DataFolder, out_dir: Path, stage: PagesStage = None, sig: SigStage = None) -> None:
        try:
            self.validator.run(CheckContext(folder, out_dir, self.headers, stage, sig))
        except DataFolderError as e:
            if all(i.rule == SrcResolvesRule.name for i in e.issues):
                raise OutputLocationError(str(e) + "\n" + self.OUT_HINT) from e
            raise


def default_builder(*, source: AssetSource = None, loader: LoaderStrategy = None,
                    decorators: Sequence[DocumentDecorator] = (), headers: ChunkHeaderReader = None,
                    pages: PagesAnalyzer = None, sig: SigAnalyzer = None) -> ReportHtmlBuilder:
    """기본 부품으로 조립한 빌더. 인자 = 교체할 부품(시험 · 시험 전용 확장용)."""
    assets = AssetBundle(source or PackageAssetSource()).load()
    composer = HtmlComposer(assets, loader or DeferredLoader(), SlotFiller(), decorators, PagesRenderer(), SigRenderer())
    return ReportHtmlBuilder(Validator.default(), ReportMetaFactory(assets.app_version), LoadPlanFactory(),
                             composer, AtomicWriter(), headers or ChunkHeaderReader(), JsGlobalReader(),
                             pages or PagesAnalyzer(), reserved_ids([assets.get("body.html"), assets.get("sigscreen.html")]),
                             sig or SigAnalyzer())


def build_html(data_dir, out=None, *, overwrite: bool = True, sig_refresh: bool = True) -> BuildResult:
    """`.js` 데이터 폴더 → 연동 html 1개. 기본 출력 = data_dir 의 상위 폴더/index.html.
    데이터 폴더에 pages.js 가 있으면 그 순서로 페이지를 놓고 동적 페이지(figure · gallery · table)를 넣는다.
    데이터 폴더에 sig.js(유의차 선별 결과)가 있으면 분석 시트 바로 앞에 시트 "SenPIA 제안"를 넣는다.
    오류는 ReportHtmlError 하위 예외(DataFolderError · AssetError · OutputLocationError · OutputExistsError)."""
    return default_builder().build(data_dir, out, overwrite, sig_refresh)
