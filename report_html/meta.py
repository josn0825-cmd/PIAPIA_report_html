"""리포트 메타(id · 제목 · 제품 · 생성 문구). id = pipia_report_ + 데이터 생성 시각(manifest.created)."""
from __future__ import annotations

import datetime
import re
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class ReportMeta:
    report_id: str                     # pipia_report_20261205_153012
    title: str                         # = report_id
    product: str                       # manifest.product 또는 ""
    created_label: str                 # "생성 2026-12-05 15:30:12 · app 2026.12.05+1a2b3c4d"
    warnings: tuple


class CreatedFormat:
    """created 필드 형식(YYYY-MM-DDTHH:MM:SS, 로컬 시각, 시간대 없음). 검증 규칙과 메타가 같이 쓴다."""
    FMT_IN = "%Y-%m-%dT%H:%M:%S"
    PAT = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$")

    @classmethod
    def parse(cls, value) -> datetime.datetime:
        """형식이 틀리면 ValueError."""
        if not isinstance(value, str) or not cls.PAT.match(value):
            raise ValueError(f"created 형식이 YYYY-MM-DDTHH:MM:SS 가 아님: {value!r}")
        return datetime.datetime.strptime(value, cls.FMT_IN)


class ReportMetaFactory:
    PREFIX = "pipia_report"
    FMT_ID = "%Y%m%d_%H%M%S"
    FMT_LABEL = "%Y-%m-%d %H:%M:%S"
    WARN_NO_CREATED = "manifest 에 created 가 없어 manifest.js 파일 시각을 사용함 - html 을 다시 만들면 판정 저장이 이어지지 않을 수 있음"

    def __init__(self, app_version: str):
        self.app_version = app_version

    def create(self, manifest: dict, manifest_path: Path) -> ReportMeta:
        warnings = []
        if "created" in manifest:
            when = CreatedFormat.parse(manifest["created"])
        else:
            when = datetime.datetime.fromtimestamp(Path(manifest_path).stat().st_mtime).replace(microsecond=0)
            warnings.append(self.WARN_NO_CREATED)
        rid = f"{self.PREFIX}_{when.strftime(self.FMT_ID)}"
        product = manifest.get("product")
        label = f"생성 {when.strftime(self.FMT_LABEL)} · app {self.app_version}"
        return ReportMeta(rid, rid, product if isinstance(product, str) else "", label, tuple(warnings))
