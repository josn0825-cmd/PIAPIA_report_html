"""이미지 파일 머리만 읽어 (가로, 세로) 픽셀 크기를 얻는다(PNG · JPEG · WebP, 표준 라이브러리만).
파일 전체를 읽지 않는다: PNG · WebP 는 앞 32바이트, JPEG 는 세그먼트 머리만 건너뛰며 읽는다."""
from __future__ import annotations

import struct
from pathlib import Path
from typing import Optional, Tuple


class ImageProbe:
    """size(path) → (w, h) 또는 None(형식을 모르거나 손상). 예외를 내지 않는다."""
    JPEG_SCAN_LIMIT = 4 * 1024 * 1024                   # SOF 를 찾으며 건너뛸 최대 위치
    _SOF = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}

    def size(self, path: Path) -> Optional[Tuple[int, int]]:
        try:
            with open(path, "rb") as f:
                head = f.read(32)
                if head[:8] == b"\x89PNG\r\n\x1a\n":
                    return self._png(head)
                if head[:2] == b"\xff\xd8":
                    return self._jpeg(f)
                if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
                    return self._webp(head)
        except (OSError, struct.error, ValueError):
            return None
        return None

    @staticmethod
    def _ok(w, h):
        return (w, h) if w > 0 and h > 0 else None

    def _png(self, h):
        if h[12:16] != b"IHDR":
            return None
        w, hh = struct.unpack(">II", h[16:24])
        return self._ok(w, hh)

    def _jpeg(self, f):
        f.seek(2)
        while f.tell() < self.JPEG_SCAN_LIMIT:
            b = f.read(1)
            if not b:
                return None
            if b != b"\xff":
                continue
            m = f.read(1)
            while m == b"\xff":                           # 채움 바이트
                m = f.read(1)
            if not m:
                return None
            mk = m[0]
            if mk in (0x01, 0xD8) or 0xD0 <= mk <= 0xD7:   # 길이 없는 표시
                continue
            if mk == 0xD9 or mk == 0xDA:                   # EOI · SOS 전에 SOF 가 있어야 함
                return None
            ln = struct.unpack(">H", f.read(2))[0]
            if ln < 2:
                return None
            if mk in self._SOF:
                seg = f.read(5)
                hh, w = struct.unpack(">HH", seg[1:5])
                return self._ok(w, hh)
            f.seek(ln - 2, 1)
        return None

    def _webp(self, h):
        kind = h[12:16]
        if kind == b"VP8 ":
            if h[23:26] != b"\x9d\x01\x2a":
                return None
            w, hh = struct.unpack("<HH", h[26:30])
            return self._ok(w & 0x3FFF, hh & 0x3FFF)
        if kind == b"VP8L":
            if h[20] != 0x2F:
                return None
            b = int.from_bytes(h[21:25], "little")
            return self._ok((b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1)
        if kind == b"VP8X":
            w = int.from_bytes(h[24:27], "little") + 1
            hh = int.from_bytes(h[27:30], "little") + 1
            return self._ok(w, hh)
        return None
