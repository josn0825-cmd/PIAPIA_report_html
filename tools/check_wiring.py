"""사내 배선 무손상 검사 — 기준선(사내 참조본)에 있던 공개 표면이 지금 report_html/ 에 모두 남아 있는지 본다.

    python tools/check_wiring.py                         # 기준 = 브랜치 baseline/sanae-2026.12.07 (사내 참조본 그대로)
    python tools/check_wiring.py --base <git rev>        # 다른 기준(커밋 · 태그 · 브랜치)
    python tools/check_wiring.py --base-dir <폴더>       # git 없이: 기준 report_html 폴더를 직접 지정

검사(기준에 있던 것이 지금 없거나 바뀌면 실패, 새로 생긴 것은 허용):
- 파일: 기준의 모든 파일이 지금도 있음
- 파이썬: 모듈 최상위 클래스 · 함수, 클래스의 메서드 · 필드(어노테이션), 함수 인자(기준 인자는 같은 순서로 남고, 새 인자는 기본값 필수)
- CLI: __main__.py 의 add_argument 이름
- 검증 규칙 이름: name = "…"
- JS: RK.x = · window.X = · X.prototype.y = · window.PGS / window.RKS 의 키
- html 틀: id="…"
- INTEGRATION.md: 장 · 절 제목(번호 포함)
종료 코드: 0 = 무손상, 1 = 빠진 것 있음, 2 = 사용 오류.
"""
from __future__ import annotations

import argparse
import ast
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MOD = "report_html"
DEFAULT_BASE = "baseline/sanae-2026.12.07"          # 브랜치(태그 · origin/ 원격 브랜치 순으로도 찾음)


class Tree:
    """report_html 파일 묶음: {상대 경로: 글}."""

    @staticmethod
    def from_dir(d: Path) -> dict:
        return {p.relative_to(d).as_posix(): p.read_bytes().decode("utf-8", "replace")
                for p in sorted(d.rglob("*")) if p.is_file() and "__pycache__" not in p.parts}

    @staticmethod
    def resolve(rev: str) -> str:
        for cand in (rev, "origin/" + rev, "sanae-baseline-2026.12.07"):
            if subprocess.run(["git", "-C", str(ROOT), "rev-parse", "--verify", "-q", cand + "^{commit}"],
                              capture_output=True).returncode == 0:
                return cand
        raise OSError(f"기준 rev 없음: {rev} (git fetch origin {rev} 후 다시)")

    @staticmethod
    def from_rev(rev: str) -> dict:
        rev = Tree.resolve(rev)
        names = subprocess.run(["git", "-C", str(ROOT), "ls-tree", "-r", "--name-only", rev, MOD + "/"],
                               check=True, capture_output=True, text=True).stdout.split()
        out = {}
        for n in names:
            b = subprocess.run(["git", "-C", str(ROOT), "show", f"{rev}:{n}"], check=True, capture_output=True).stdout
            out[n[len(MOD) + 1:]] = b.decode("utf-8", "replace")
        return out


def py_surface(src: str) -> set:
    s = set()
    for node in ast.parse(src).body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and not node.name.startswith("_"):
            s |= sig("", node)
        elif isinstance(node, ast.ClassDef) and not node.name.startswith("_"):
            s.add(f"class {node.name}")
            for b in node.body:
                if isinstance(b, (ast.FunctionDef, ast.AsyncFunctionDef)) and (not b.name.startswith("_") or b.name == "__init__"):
                    s |= sig(node.name + ".", b)
                elif isinstance(b, ast.AnnAssign) and isinstance(b.target, ast.Name):
                    s.add(f"field {node.name}.{b.target.id}")
                elif isinstance(b, ast.Assign):
                    for t in b.targets:
                        if isinstance(t, ast.Name) and t.id == "name" and isinstance(b.value, ast.Constant):
                            s.add(f"rule-name {b.value.value}")
                        elif isinstance(t, ast.Name) and t.id.isupper():
                            s.add(f"const {node.name}.{t.id}")
    for m in re.finditer(r'add_argument\(\s*"([^"]+)"', src):
        s.add(f"cli {m.group(1)}")
    return s


def sig(prefix: str, fn) -> set:
    a = fn.args
    params = [x.arg for x in a.posonlyargs + a.args + a.kwonlyargs]
    return {f"def {prefix}{fn.name}", f"params {prefix}{fn.name}({', '.join(params)})"}


def params_ok(base: str, cur: str, cur_src_defaults: dict) -> bool:
    """기준 인자가 같은 순서로 앞에 남아 있고, 뒤에 붙은 새 인자는 기본값이 있으면 통과."""
    bp = base[base.index("(") + 1:-1].split(", ") if base.endswith("()") is False else []
    cp = cur[cur.index("(") + 1:-1].split(", ") if cur.endswith("()") is False else []
    bp, cp = [x for x in bp if x], [x for x in cp if x]
    if cp[:len(bp)] != bp:
        return False
    return all(x in cur_src_defaults for x in cp[len(bp):])


def defaults_of(src: str) -> dict:
    """{'함수 이름': {기본값 있는 인자 이름}} (클래스 메서드는 'Class.meth')."""
    out = {}
    def walk(body, prefix):
        for n in body:
            if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)):
                a = n.args; pos = a.posonlyargs + a.args
                d = {x.arg for x in pos[len(pos) - len(a.defaults):]} if a.defaults else set()
                d |= {x.arg for x, dv in zip(a.kwonlyargs, a.kw_defaults) if dv is not None}
                out[prefix + n.name] = d
            elif isinstance(n, ast.ClassDef):
                walk(n.body, n.name + ".")
    walk(ast.parse(src).body, "")
    return out


JS_PATS = [(r"\bRK\.([A-Za-z_$][\w$]*)\s*=(?!=)", "RK.{}"), (r"\bwindow\.([A-Za-z_$][\w$]*)\s*=(?!=)", "window.{}"),
           (r"\b([A-Z][\w$]*)\.prototype\.([A-Za-z_$][\w$]*)\s*=(?!=)", "{}.prototype.{}")]


def js_surface(src: str) -> set:
    s = set()
    for pat, fmt in JS_PATS:
        for m in re.finditer(pat, src):
            s.add("js " + fmt.format(*m.groups()))
    for g in ("PGS", "RKS"):
        m = re.search(r"window\." + g + r"\s*=\s*\{(.*?)\};", src, re.S)
        if m:
            body = re.sub(r"function\s*\([^)]*\)\s*\{[^{}]*(\{[^{}]*\}[^{}]*)*\}", "", m.group(1))
            for k in re.findall(r"([A-Za-z_$][\w$]*)\s*:", body):
                s.add(f"js window.{g}.{k}")
    return s


def surface(tree: dict) -> dict:
    out = {}
    for path, src in tree.items():
        s = {"file"}
        if path.endswith(".py"):
            s |= py_surface(src)
        elif path.endswith(".js"):
            s |= js_surface(src)
        elif path.endswith(".html"):
            s |= {f"id {x}" for x in re.findall(r'\bid="([^"{}]+)"', src)}
        elif path.endswith(".md"):
            s |= {f"heading {x.strip()}" for x in re.findall(r"^(#{2,3} .+)$", src, re.M)}
        out[path] = s
    return out


def main(argv=None) -> int:
    for st in (sys.stdout, sys.stderr):
        if hasattr(st, "reconfigure"):
            st.reconfigure(errors="replace")
    ap = argparse.ArgumentParser(description="사내 배선 무손상 검사")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--base", default=DEFAULT_BASE, help=f"기준 git rev (기본 {DEFAULT_BASE})")
    g.add_argument("--base-dir", help="기준 report_html 폴더")
    a = ap.parse_args(argv)
    try:
        base = Tree.from_dir(Path(a.base_dir)) if a.base_dir else Tree.from_rev(a.base)
    except (subprocess.CalledProcessError, OSError) as e:
        print(f"기준을 읽을 수 없음: {e}", file=sys.stderr)
        return 2
    cur = Tree.from_dir(ROOT / MOD)
    bs, cs = surface(base), surface(cur)
    missing = []
    for path, items in sorted(bs.items()):
        if path not in cs:
            missing.append(f"{path}: 파일 없음")
            continue
        now, dflt = cs[path], defaults_of(cur[path]) if path.endswith(".py") else {}
        for it in sorted(items - now):
            if it.startswith("params "):
                name = it[7:it.index("(")]
                cur_p = next((x for x in now if x.startswith(f"params {name}(")), None)
                if cur_p and params_ok(it[7:], cur_p[7:], dflt.get(name, set())):
                    continue
                missing.append(f"{path}: 인자 바뀜 {it[7:]} → {cur_p[7:] if cur_p else '없음'}")
            else:
                missing.append(f"{path}: 없음 {it}")
    n = sum(len(v) for v in bs.values())
    added = sum(len(cs.get(p, set()) - bs.get(p, set())) for p in cs)
    if missing:
        print(f"배선 손상 {len(missing)}건 (기준 표면 {n}개 중)")
        print("\n".join("  " + m for m in missing))
        return 1
    print(f"배선 무손상: 기준 표면 {n}개 모두 그대로 · 새로 생긴 것 {added}개 (기준 = {a.base_dir or a.base})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
