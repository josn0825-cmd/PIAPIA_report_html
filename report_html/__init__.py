"""`.js` 원천 데이터 폴더 → 연동 분석 리포트 html 생성(표준 라이브러리만, 파이썬 3.8+).

    from .report_html import build_html
    result = build_html("out/data")          # → out/index.html
"""
from .api import BuildResult, ReportHtmlBuilder, build_html, default_builder
from .errors import AssetError, DataFolderError, Issue, OutputExistsError, OutputLocationError, ReportHtmlError

__version__ = "1.0.0"
__all__ = ["build_html", "BuildResult", "ReportHtmlBuilder", "default_builder", "ReportHtmlError", "DataFolderError",
           "AssetError", "OutputLocationError", "OutputExistsError", "Issue", "__version__"]
