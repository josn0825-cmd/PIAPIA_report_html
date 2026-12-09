"""report_html/assets/ASSETS.json 갱신 — 틀 파일(assets/*)을 고친 뒤 sha256 과 app 버전을 다시 계산한다.

    python tools/update_assets.py            # 다시 계산해서 쓴다(바뀐 것만 출력)
    python tools/update_assets.py --check    # 쓰지 않고 맞는지만 확인(다르면 종료 코드 1)
    python tools/update_assets.py --date 2026.12.08

- 파일 목록 = report_html.assets.AssetBundle.NAMES(빌더가 읽는 목록). ASSETS.json 에 있던 순서를 지키고 새 이름은 뒤에 붙인다.
- sha256 = AssetBundle.load() 와 같은 방식(UTF-8 텍스트로 읽어 다시 UTF-8 로 인코딩).
- app = "<날짜>+<요약 8자>", 요약 = sha256("\\n".join("<이름> <sha256>" 파일 순서대로)). 파일이 하나도 안 바뀌었으면 app 도 그대로.
- 틀에 쓰인 {{rk:이름}} 토큰이 slots 와 다르면 쓰지 않고 멈춘다.
- 파일 형식(들여쓰기 1칸 · CRLF · 한글 그대로)은 원래 ASSETS.json 과 같게 쓴다.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from report_html.assets import AssetBundle  # noqa: E402

ASSETS = ROOT / "report_html" / "assets"
TOKEN = re.compile(r"\{\{rk:([a-z_]+)\}\}")


def digest(files: dict) -> str:
    return hashlib.sha256("\n".join(f"{n} {h}" for n, h in files.items()).encode("utf-8")).hexdigest()[:8]


def dump(obj: dict) -> bytes:
    return (json.dumps(obj, ensure_ascii=False, indent=1).replace("\n", "\r\n") + "\r\n").encode("utf-8")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="쓰지 않고 확인만(다르면 종료 코드 1)")
    ap.add_argument("--date", help="app 버전의 날짜(YYYY.MM.DD, 기본 = 오늘)")
    a = ap.parse_args(argv)

    path = ASSETS / AssetBundle.MANIFEST
    raw = path.read_bytes()
    man = json.loads(raw.decode("utf-8"))
    old = dict(man.get("files") or {})
    names = [n for n in old if n in AssetBundle.NAMES] + [n for n in AssetBundle.NAMES if n not in old]
    gone = [n for n in old if n not in AssetBundle.NAMES]
    files, texts = {}, {}
    for n in names:
        texts[n] = (ASSETS / n).read_text(encoding="utf-8")
        files[n] = hashlib.sha256(texts[n].encode("utf-8")).hexdigest()
    used = sorted({t for x in texts.values() for t in TOKEN.findall(x)})
    if used != sorted(man.get("slots") or []):
        print(f"틀의 슬롯 {used} ≠ ASSETS.json slots {sorted(man.get('slots') or [])} — 쓰지 않음", file=sys.stderr)
        return 2

    changed = [n for n in names if old.get(n) != files[n]]
    for n in changed:
        print(("추가 " if n not in old else "변경 ") + f"{n}  {old.get(n, '-')[:12]} → {files[n][:12]}")
    for n in gone:
        print(f"삭제 {n} (AssetBundle.NAMES 에 없음)")
    app = man.get("app", "")
    if changed or gone or app.split("+")[-1] != digest(files):
        date = a.date or dt.date.today().strftime("%Y.%m.%d")
        if not re.fullmatch(r"\d{4}\.\d{2}\.\d{2}", date):
            print(f"--date 형식이 다름: {date!r} (YYYY.MM.DD)", file=sys.stderr)
            return 2
        app = f"{date}+{digest(files)}"
    new = dict(man)
    new["app"], new["files"] = app, files
    out = dump(new)
    if out == raw:
        print(f"그대로 — app {app}")
        return 0
    if man.get("app") != app:
        print(f"app {man.get('app')} → {app}")
    if a.check:
        print("ASSETS.json 이 틀 파일과 맞지 않음(--check: 쓰지 않음)", file=sys.stderr)
        return 1
    tmp = path.with_suffix(".json.tmp")
    tmp.write_bytes(out)
    os.replace(tmp, path)
    print(f"썼음: {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
