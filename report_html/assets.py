"""html 틀(패키지 데이터 파일 assets/*) 읽기와 무결성 확인."""
from __future__ import annotations

import hashlib
import json
import re
import sys
from abc import ABC, abstractmethod
from pathlib import Path

from .errors import AssetError


class AssetSource(ABC):
    """틀 파일 보관처. 계약: read(name) = UTF-8 문자열, 없으면 OSError(FileNotFoundError 등)."""

    @abstractmethod
    def read(self, name: str) -> str:
        """틀 파일 하나."""


class PackageAssetSource(AssetSource):
    """패키지 안 assets 폴더(importlib.resources). 3.9+ files(), 3.8 은 모듈 파일 위치 기준."""
    FOLDER = "assets"

    def __init__(self, package: str = None, folder: str = FOLDER):
        self.package = package or __package__
        self.folder = folder

    def read(self, name: str) -> str:
        try:
            from importlib.resources import files               # 3.9+
        except ImportError:
            base = Path(sys.modules[self.package].__file__).parent / self.folder
            return (base / name).read_text(encoding="utf-8")
        return files(self.package).joinpath(self.folder).joinpath(name).read_text(encoding="utf-8")


class AssetBundle:
    """틀 묶음 + 무결성(ASSETS.json 의 파일별 sha256 · 슬롯 목록과 실제 토큰 일치)."""
    NAMES = ("head.html", "app.css", "body.html", "shell.js", "widedash.js", "tables.js", "dynpages.css", "dynpages.js",
             "sigscreen.html", "sigscreen.css", "sigscreen.js",
             "manual.css", "manualdata.js", "manual.js")       # 시트 "매뉴얼"(2026-12-19) — sig 가 있을 때만 html 에 들어감
    MANIFEST = "ASSETS.json"
    FORMAT = 1
    TOKEN = re.compile(r"\{\{rk:([a-z_]+)\}\}")
    BROKEN = "패키지 설치가 불완전하거나 틀이 손상됨"

    def __init__(self, source: AssetSource):
        self._source = source
        self._files = {}
        self.app_version = ""
        self.slots = frozenset()

    def load(self) -> "AssetBundle":
        try:
            man = json.loads(self._source.read(self.MANIFEST))
        except (OSError, ValueError) as e:
            raise AssetError(f"{self.BROKEN}: {self.MANIFEST} 를 읽을 수 없음 ({e})") from e
        if not isinstance(man, dict) or man.get("format") != self.FORMAT or not isinstance(man.get("files"), dict):
            raise AssetError(f"{self.BROKEN}: {self.MANIFEST} 형식이 다름(format {self.FORMAT})")
        files = {}
        for n in self.NAMES:
            try:
                text = self._source.read(n)
            except OSError as e:
                raise AssetError(f"{self.BROKEN}: 틀 파일 {n} 없음") from e
            if hashlib.sha256(text.encode("utf-8")).hexdigest() != man["files"].get(n):
                raise AssetError(f"{self.BROKEN}: 틀 파일 {n} 의 sha256 이 ASSETS.json 과 다름")
            files[n] = text
        slots = frozenset(man.get("slots") or ())
        used = frozenset(t for n in self.NAMES for t in self.TOKEN.findall(files[n]))
        if used != slots:
            raise AssetError(f"{self.BROKEN}: 틀의 슬롯 {sorted(used)} ≠ ASSETS.json slots {sorted(slots)}")
        self._files, self.app_version, self.slots = files, str(man.get("app", "")), slots
        return self

    def get(self, name: str) -> str:
        if name not in self._files:
            raise AssetError(f"틀 파일 {name} 이 로드되지 않음(load() 먼저)")
        return self._files[name]
