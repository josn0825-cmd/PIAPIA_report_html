"""틀의 {{rk:이름}} 슬롯 채우기(값은 html 이스케이프)."""
from __future__ import annotations

import html
import re
from typing import Iterable, Mapping

from .errors import AssetError


class SlotFiller:
    TOKEN = re.compile(r"\{\{rk:([a-z_]+)\}\}")
    KNOWN = ("id", "title", "product", "created")

    def __init__(self, known: Iterable[str] = KNOWN):
        self.known = frozenset(known)

    def fill(self, text: str, values: Mapping[str, str]) -> str:
        extra = set(values) - self.known
        if extra:
            raise AssetError(f"모르는 슬롯 값: {sorted(extra)}")

        def one(m):
            name = m.group(1)
            if name not in self.known:
                raise AssetError(f"틀에 모르는 슬롯 {{{{rk:{name}}}}}")
            if values.get(name) is None:
                raise AssetError(f"슬롯 {name} 의 값이 없음")
            return html.escape(str(values[name]), quote=True)

        out = self.TOKEN.sub(one, text)
        if "{{rk:" in out:
            raise AssetError("채워지지 않은 슬롯 토큰 {{rk: 이 남음(토큰 형식 오류)")
        return out
