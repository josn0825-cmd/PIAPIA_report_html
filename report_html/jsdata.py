"""`.js` 데이터 파일 형식 해석(읽기만, 판정은 validation 이 한다).

- 전역 데이터: `window.NAME = JSON.parse("<JSON 문자열>");` 또는 `window.NAME = {…};`
- 청크: `MX.chunk("id","<gzip+base64>");` — 머리 64바이트만 읽는다(수 MB 파일 전체를 읽지 않음).
"""
from __future__ import annotations

import json
import re
from pathlib import Path


class JsGlobalReader:
    """window.NAME = … 형식의 .js 를 dict 로. 형식 · 이름 · JSON 오류는 ValueError."""
    PAT_PARSE = re.compile(r'^\s*window\.([A-Za-z_$][\w$]*)\s*=\s*JSON\.parse\((".*")\)\s*;?\s*$', re.S)
    PAT_LITERAL = re.compile(r'^\s*window\.([A-Za-z_$][\w$]*)\s*=\s*(\{.*\})\s*;?\s*$', re.S)

    def read(self, path: Path, expect_name: str) -> dict:
        text = Path(path).read_text(encoding="utf-8")       # UnicodeDecodeError 도 ValueError
        m = self.PAT_PARSE.match(text)
        if m:
            name, value = m.group(1), json.loads(json.loads(m.group(2)))
        else:
            m = self.PAT_LITERAL.match(text)
            if not m:
                raise ValueError(f"형식이 'window.{expect_name} = JSON.parse(\"…\");' 가 아님")
            name, value = m.group(1), json.loads(m.group(2))
        if name != expect_name:
            raise ValueError(f"전역 이름이 {name} (기대 {expect_name})")
        if not isinstance(value, dict):
            raise ValueError(f"{expect_name} 값이 객체가 아님")
        return value


class ChunkHeaderReader:
    """청크 파일 머리의 id. 읽기는 opener(기본 open)로 — 시험에서 읽은 바이트 수를 잴 수 있게 주입."""
    HEAD = 64
    PAT = re.compile(rb'^MX\.chunk\("([A-Za-z0-9_]+)",')

    def __init__(self, opener=open):
        self._open = opener

    def chunk_id(self, path: Path):
        """머리의 id 문자열, 형식이 아니거나 못 읽으면 None."""
        try:
            with self._open(path, "rb") as f:
                head = f.read(self.HEAD)
        except OSError:
            return None
        m = self.PAT.match(head)
        return m.group(1).decode("ascii") if m else None
