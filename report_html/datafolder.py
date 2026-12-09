"""데이터 폴더(사내 패키지가 만든 .js 묶음)의 파일 찾기와 읽기 위임."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from .jsdata import JsGlobalReader


@dataclass(frozen=True)
class DataFiles:
    """폴더 안 파일 경로(없는 파일도 Path 로 — 존재 판정은 검증 규칙이 한다)."""
    manifest: Path
    tables: Path
    frame: Path
    bundles: tuple                     # b*.js, 이름순

    def chunks(self) -> tuple:
        """청크 파일 = frame(있으면) + 묶음."""
        return ((self.frame,) if self.frame.is_file() else ()) + self.bundles


class DataFolder:
    MANIFEST, TABLES, FRAME = "manifest.js", "tables.js", "frame.js"
    BUNDLE_GLOB = "b*.js"

    def __init__(self, root: Path, reader: JsGlobalReader):
        self.root = Path(root)
        self._reader = reader
        self._manifest = None
        self._tables = None

    def files(self) -> DataFiles:
        bundles = tuple(sorted(self.root.glob(self.BUNDLE_GLOB), key=lambda p: p.name)) if self.root.is_dir() else ()
        return DataFiles(self.root / self.MANIFEST, self.root / self.TABLES, self.root / self.FRAME, bundles)

    def manifest(self) -> dict:
        """처음 한 번 읽고 보관. 못 읽으면 ValueError/OSError."""
        if self._manifest is None:
            self._manifest = self._reader.read(self.root / self.MANIFEST, "MX_MANIFEST")
        return self._manifest

    def tables(self) -> dict:
        if self._tables is None:
            self._tables = self._reader.read(self.root / self.TABLES, "TB_DATA")
        return self._tables
