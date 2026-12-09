"""예외 계층. 모듈 밖으로 나가는 오류는 모두 ReportHtmlError 의 하위 클래스다."""
from __future__ import annotations

from dataclasses import dataclass


class ReportHtmlError(Exception):
    """report_html 의 모든 예외 부모."""


@dataclass(frozen=True)
class Issue:
    """검증 규칙 하나가 찾은 문제 하나."""
    rule: str
    message: str
    path: str = ""

    def __str__(self) -> str:
        return f"[{self.rule}] {self.message}" + (f" ({self.path})" if self.path else "")


class DataFolderError(ReportHtmlError):
    """데이터 폴더 검증 실패. issues = 찾은 문제 전부(한 번에 보고)."""

    def __init__(self, issues):
        self.issues = tuple(issues)
        super().__init__("데이터 폴더 검증 실패 %d건:\n" % len(self.issues) + "\n".join("  " + str(i) for i in self.issues))


class AssetError(ReportHtmlError):
    """틀 파일 없음 · sha 불일치 · 슬롯 불일치 — 패키지 설치가 불완전하거나 틀이 손상됨."""


class OutputLocationError(ReportHtmlError):
    """manifest 의 청크 src 가 출력 html 위치 기준으로 풀리지 않음."""


class OutputExistsError(ReportHtmlError, FileExistsError):
    """덮어쓰기 금지(overwrite=False)인데 출력 파일이 이미 있음."""
