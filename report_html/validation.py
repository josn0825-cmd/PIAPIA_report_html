"""데이터 폴더 검증. 규칙 하나 = 판정 하나(Rule). 규칙은 절대 raise 하지 않고 Issue 리스트를 돌려준다.
Validator 는 모든 규칙의 Issue 를 모아 하나라도 있으면 DataFolderError(전부)를 던진다.
앞 규칙이 실패해 판단할 수 없으면(예: manifest 를 못 읽음) 뒤 규칙은 빈 리스트(중복 보고 방지)."""
from __future__ import annotations

import math
import re
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Sequence

from .datafolder import DataFolder
from .errors import DataFolderError, Issue
from .jsdata import ChunkHeaderReader
from .meta import CreatedFormat
from .pages import PagesAnalyzer, PagesReport
from .sigscreen import SigAnalyzer, SigReport


class SigStage:
    """sig.js(유의차 선별 결과) 분석을 빌드 1회에 한 번만 하고 결과(오류 · 경고 · 모델)를 보관. 규칙과 빌더가 같이 쓴다."""

    def __init__(self, analyzer: SigAnalyzer):
        self.analyzer = analyzer
        self._report = None

    def report(self, folder: DataFolder, out_dir: Path) -> SigReport:
        if self._report is None:
            try:
                manifest = folder.manifest()
            except (ValueError, OSError):
                manifest = None                              # 못 읽음은 readable 규칙이 보고 — 짝 확인만 건너뜀
            self._report = self.analyzer.analyze(folder.root, Path(out_dir), manifest)
        return self._report


class PagesStage:
    """pages.js 분석을 빌드 1회에 한 번만 하고 결과(오류 · 경고 · 모델)를 보관. 규칙과 빌더가 같이 쓴다."""

    def __init__(self, analyzer: PagesAnalyzer, reserved: frozenset):
        self.analyzer, self.reserved = analyzer, reserved
        self._report = None

    def report(self, folder: DataFolder, out_dir: Path) -> PagesReport:
        if self._report is None:
            self._report = self.analyzer.analyze(folder.root, Path(out_dir), self.reserved)
        return self._report


@dataclass(frozen=True)
class CheckContext:
    folder: DataFolder
    out_dir: Path                      # 출력 html 이 놓일 폴더(R8)
    headers: ChunkHeaderReader
    pages: PagesStage = None           # None = pages.js 검사 안 함
    sig: SigStage = None               # None = sig.js 검사 안 함


class Rule(ABC):
    name = ""

    @abstractmethod
    def check(self, ctx: CheckContext) -> list:
        """Issue 리스트. 예외를 내지 않는다."""

    def issue(self, message: str, path="") -> Issue:
        return Issue(self.name, message, str(path))

    @staticmethod
    def manifest(ctx: CheckContext):
        """읽을 수 있으면 dict, 아니면 None(R2 가 보고)."""
        try:
            return ctx.folder.manifest()
        except (ValueError, OSError):
            return None

    @staticmethod
    def chunks(m):
        c = m.get("chunks") if isinstance(m, dict) else None
        return c if isinstance(c, dict) else None


class RequiredFilesRule(Rule):
    name = "files"

    def check(self, ctx):
        f, out = ctx.folder.files(), []
        if not ctx.folder.root.is_dir():
            return [self.issue("데이터 폴더가 없음", ctx.folder.root)]
        for p in (f.manifest, f.tables, f.frame):
            if not p.is_file():
                out.append(self.issue("필수 파일 없음", p))
        if not f.bundles:
            out.append(self.issue("데이터 묶음 파일(b0000.js …)이 하나도 없음", ctx.folder.root))
        return out


class ManifestReadableRule(Rule):
    name = "readable"

    def check(self, ctx):
        f, out = ctx.folder.files(), []
        if f.manifest.is_file():
            try:
                ctx.folder.manifest()
            except (ValueError, OSError) as e:
                out.append(self.issue(f"manifest.js 를 읽을 수 없음: {e}", f.manifest))
        if f.tables.is_file():
            try:
                if not isinstance(ctx.folder.tables().get("tables"), list):
                    out.append(self.issue("tables.js 의 tables 가 리스트가 아님", f.tables))
            except (ValueError, OSError) as e:
                out.append(self.issue(f"tables.js 를 읽을 수 없음: {e}", f.tables))
        return out


class SchemaRule(Rule):
    name = "schema"
    SCHEMA = "wide-2"

    def check(self, ctx):
        m = self.manifest(ctx)
        if m is None or m.get("schema") == self.SCHEMA:
            return []
        return [self.issue(f"schema 가 {m.get('schema')!r} (기대 {self.SCHEMA!r})")]


class ManifestFieldsRule(Rule):
    """필수 필드 · 타입. bool 은 정수로 치지 않는다."""
    name = "fields"

    @staticmethod
    def _int(v):
        return isinstance(v, int) and not isinstance(v, bool)

    def check(self, ctx):
        m = self.manifest(ctx)
        if m is None:
            return []
        req = (("chunks", lambda v: isinstance(v, dict), "객체"),
               ("metrics", lambda v: isinstance(v, list) and len(v) >= 1, "길이 1 이상 리스트"),
               ("partitions", lambda v: isinstance(v, list) and len(v) >= 1, "길이 1 이상 리스트"),
               ("groups", lambda v: isinstance(v, list) and len(v) == 2, "길이 2 리스트"),
               ("rows", self._int, "정수"),
               ("frame", lambda v: isinstance(v, dict), "객체"),
               ("tiles", lambda v: isinstance(v, list), "리스트"),
               ("bundleSize", lambda v: self._int(v) and v > 0, "양의 정수"),
               ("factors", lambda v: isinstance(v, list) and len(v) >= 1 and all(isinstance(f, dict) for f in v),
                "길이 1 이상 리스트(대시보드가 factors[0] 을 S02 x축으로 씀)"))
        opt = (("src_rows", self._int, "정수"),
               ("status0", lambda v: isinstance(v, dict), "객체"),
               ("product", lambda v: isinstance(v, str), "문자열"))
        out = []
        for key, ok, what in req:
            if key not in m:
                out.append(self.issue(f"필수 필드 {key} 없음"))
            elif not ok(m[key]):
                out.append(self.issue(f"{key} 는 {what} 이어야 함"))
        for key, ok, what in opt:
            if key in m and m[key] is not None and not ok(m[key]):
                out.append(self.issue(f"{key} 는 {what} 이어야 함"))
        return out


class ChunkTableRule(Rule):
    name = "chunks"

    def check(self, ctx):
        c = self.chunks(self.manifest(ctx))
        if c is None:
            return []
        out = [] if "frame" in c else [self.issue("chunks 에 frame 이 없음")]
        for cid, e in c.items():
            if not isinstance(e, dict) or not isinstance(e.get("buffers"), dict) or not isinstance(e.get("src"), str):
                out.append(self.issue(f"chunks[{cid}] 에 buffers(객체) · src(문자열)가 필요"))
            elif PurePosixPath(e["src"]).name != f"{cid}.js":
                out.append(self.issue(f"chunks[{cid}].src 파일 이름이 {cid}.js 가 아님: {e['src']}"))
        return out


class ChunkFilesMatchRule(Rule):
    """폴더의 frame.js + b*.js = manifest.chunks 키(양방향) · b 이름 연속 · 개수 = ceil(metrics / bundleSize)."""
    name = "chunk-files"
    BNAME = re.compile(r"^b(\d{4})$")

    def check(self, ctx):
        m = self.manifest(ctx)
        c = self.chunks(m)
        if c is None:
            return []
        f, out = ctx.folder.files(), []
        have = {p.stem for p in f.chunks()}
        for cid in sorted(set(c) - have):
            if cid != "frame":                                  # frame.js 없음은 R1 이 보고
                out.append(self.issue(f"manifest 에 있는 청크 파일이 폴더에 없음: {cid}.js"))
        for cid in sorted(have - set(c)):
            out.append(self.issue(f"폴더에 있지만 manifest 에 없는 청크 파일: {cid}.js"))
        bs = sorted(p.stem for p in f.bundles)
        bad = [b for b in bs if not self.BNAME.match(b)]
        if bad:
            out.append(self.issue(f"묶음 파일 이름이 bNNNN 형식이 아님: {bad}"))
        elif bs != [f"b{i:04d}" for i in range(len(bs))]:
            out.append(self.issue(f"묶음 파일이 b0000 부터 연속이 아님: {bs[:5]}…"))
        metrics, size = m.get("metrics"), m.get("bundleSize")
        if isinstance(metrics, list) and isinstance(size, int) and not isinstance(size, bool) and size > 0:
            need = math.ceil(len(metrics) / size)
            if need != len(bs):
                out.append(self.issue(f"묶음 파일 수 {len(bs)} ≠ ceil(metrics {len(metrics)} / bundleSize {size}) = {need}"))
        return out


class ChunkHeaderRule(Rule):
    name = "chunk-header"

    def check(self, ctx):
        out = []
        for p in ctx.folder.files().chunks():
            got = ctx.headers.chunk_id(p)
            if got != p.stem:
                out.append(self.issue(f"파일 머리의 청크 id {got!r} ≠ 파일 이름 {p.stem!r}", p))
        return out


class SrcResolvesRule(Rule):
    """모든 chunks[].src 가 출력 html 위치 기준으로 존재(아니면 api 가 OutputLocationError 로)."""
    name = "src"

    def check(self, ctx):
        c = self.chunks(self.manifest(ctx))
        if c is None:
            return []
        out = []
        for cid, e in c.items():
            if isinstance(e, dict) and isinstance(e.get("src"), str) and not (Path(ctx.out_dir) / e["src"]).is_file():
                out.append(self.issue(f"chunks[{cid}].src 가 html 위치 기준으로 없음: {e['src']}", Path(ctx.out_dir) / e["src"]))
        return out


class CreatedRule(Rule):
    name = "created"

    def check(self, ctx):
        m = self.manifest(ctx)
        if m is None or "created" not in m:
            return []                                            # 없으면 통과(경고는 메타가)
        try:
            CreatedFormat.parse(m["created"])
            return []
        except ValueError as e:
            return [self.issue(str(e))]


class PagesRule(Rule):
    """pages.js(있을 때만): 형식 · 내장 ref · id · 블록 필드 · 표 · 이미지 경로/파일/상한. 문제마다 세부 규칙 이름(pages-*)."""
    name = "pages"

    def check(self, ctx):
        if ctx.pages is None:
            return []
        return list(ctx.pages.report(ctx.folder, ctx.out_dir).issues)


class SigRule(Rule):
    """sig.js(있을 때만): 형식 · 지금 데이터와 짝 · 값. 문제마다 세부 규칙 이름(sig-*)."""
    name = "sig"

    def check(self, ctx):
        if ctx.sig is None:
            return []
        return list(ctx.sig.report(ctx.folder, ctx.out_dir).issues)


class Validator:
    def __init__(self, rules: Sequence[Rule]):
        self.rules = tuple(rules)

    def issues(self, ctx: CheckContext) -> list:
        out = []
        for r in self.rules:
            try:
                out.extend(r.check(ctx))
            except Exception as e:  # noqa: BLE001 — 규칙 계약(raise 없음)을 어긴 경우에도 한 번에 보고
                out.append(Issue(r.name, f"규칙 실행 중 예외: {type(e).__name__}: {e}"))
        return out

    def run(self, ctx: CheckContext) -> None:
        found = self.issues(ctx)
        if found:
            raise DataFolderError(found)

    @classmethod
    def default(cls) -> "Validator":
        return cls([RequiredFilesRule(), ManifestReadableRule(), SchemaRule(), ManifestFieldsRule(), ChunkTableRule(),
                    ChunkFilesMatchRule(), ChunkHeaderRule(), SrcResolvesRule(), CreatedRule(), PagesRule(), SigRule()])
