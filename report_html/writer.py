"""원자적 쓰기: 같은 폴더 임시 파일에 다 쓴 뒤 os.replace(중간에 실패해도 반쯤 쓴 html 이 남지 않음)."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

from .errors import OutputExistsError


class AtomicWriter:
    def write(self, path: Path, text: str, overwrite: bool = True) -> None:
        path = Path(path)
        if not overwrite and path.exists():
            raise OutputExistsError(f"출력 파일이 이미 있음(덮어쓰기 금지): {path}")
        tmp = tempfile.NamedTemporaryFile("w", encoding="utf-8", newline="\n", dir=str(path.parent),
                                          prefix=path.name + ".", suffix=".tmp", delete=False)
        try:
            with tmp:
                tmp.write(text)
                tmp.flush()
                os.fsync(tmp.fileno())
            os.replace(tmp.name, str(path))
        except BaseException:
            try:
                os.unlink(tmp.name)
            except OSError:
                pass
            raise
