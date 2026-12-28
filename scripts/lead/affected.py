import math
import re
import subprocess
import sys
from collections.abc import Iterable
from pathlib import Path

SPEC_LIMIT = 25
ADDRESS_WEIGHT = 3
DATABASE_LIMIT = 25
DATABASE_TESTS = ("apps/api/tests/test_*.py", "workers/*/tests/test_*.py")
TEST_ID = re.compile(
    r"""(?:data-testid|testId|getByTestId\()["'=:{\s(]*([a-z][a-z0-9]*(?:-[a-z0-9]+)+)"""
)
SLOT = re.compile(r"""data-slot=["'{\s]*([a-z][a-z0-9-]*)""")
ROUTES = "apps/web/src/routes/"
MODULE = re.compile(r"(?:from|import) (?:\w+\.)*?(parfocal_\w+(?:\.\w+)+|test_\w+|\w+_support)")
SOURCES = (
    "apps/web/src/",
    "packages/ui/src/",
    "packages/viewer-engine/src/",
    "packages/api-client/src/fake/",
)

BOOT_SOURCES = ("apps/web/src/session/", "apps/web/src/query-client.ts", "apps/web/src/main.tsx")
BOOT_SPECS = tuple(
    f"e2e/{name}.spec.ts"
    for name in ("quiet-calls", "reviewer-task-menu", "session-lock", "signed-out-boot")
)

FRAME_SOURCE = "packages/ui/src/components/app-shell.tsx"
FRAME_SPECS = tuple(
    f"e2e/{name}.spec.ts" for name in ("disagreements", "keyboard-flows", "outline-copy")
)

ROUTE_LIST = "packages/api-client/openapi.json"
ROUTE_TESTS = tuple(
    f"apps/api/tests/test_{name}.py"
    for name in ("permissions", "route_access", "tenant_isolation", "tenant_isolation_writes")
)


def changed_files(base: str, head: str) -> list[str]:
    done = subprocess.run(
        ["git", "diff", "--name-only", "--diff-filter=d", base, head],
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout.split()


def ranked(first: Iterable[str], scores: dict[str, float], limit: int) -> list[str]:
    chosen = sorted(set(first))
    rest = sorted((name for name in scores if name not in chosen), key=lambda n: (-scores[n], n))
    return chosen + rest[:limit]


def last_part(route: str) -> str | None:
    parts = Path(route).name.removesuffix(".tsx").split(".")
    named = [part for part in parts if part.isidentifier() or "-" in part]
    named = [part for part in named if not part.startswith(("$", "_")) and part != "index"]
    return named[-1] if named else None


def wanted_in_specs(root: Path, changed: list[str]) -> dict[str, int]:
    addresses: set[str] = set()
    wanted: set[str] = set()
    for file in changed:
        if file.startswith(ROUTES) and (part := last_part(file)):
            addresses.add(rf"/{re.escape(part)}\b")
        if not file.startswith(SOURCES) or not file.endswith((".ts", ".tsx")):
            continue
        text = (root / file).read_text()
        wanted |= {rf'"{re.escape(name)}"' for name in TEST_ID.findall(text)}
        if file.startswith("packages/ui/src/"):
            wanted |= {rf"""data-slot=["']{re.escape(name)}["']""" for name in SLOT.findall(text)}
    return dict.fromkeys(sorted(wanted), 1) | dict.fromkeys(sorted(addresses), ADDRESS_WEIGHT)


def specs_for(root: Path, changed: list[str], limit: int = SPEC_LIMIT) -> list[str]:
    folder = root / "apps/web/e2e"
    texts = {f"e2e/{path.name}": path.read_text() for path in sorted(folder.glob("*.spec.ts"))}
    own = [name for name in texts if f"apps/web/{name}" in changed]
    if any(file.startswith(BOOT_SOURCES) for file in changed):
        own += [name for name in BOOT_SPECS if name in texts]
    if FRAME_SOURCE in changed:
        own += [name for name in FRAME_SPECS if name in texts]
    scores: dict[str, float] = {}
    for pattern, weight in wanted_in_specs(root, changed).items():
        users = [spec for spec, text in texts.items() if re.search(pattern, text)]
        if weight == ADDRESS_WEIGHT and len(users) > SPEC_LIMIT:
            continue
        for spec in users:
            scores[spec] = scores.get(spec, 0) + weight * math.log(1 + len(texts) / len(users))
    return ranked(own, scores, limit)


def database_tests_for(root: Path, changed: list[str], limit: int = DATABASE_LIMIT) -> list[str]:
    modules = {
        ".".join(Path(file).with_suffix("").parts[-2:])
        for file in changed
        if file.endswith(".py") and "/src/" in file
    }
    support = {Path(file).stem for file in changed if "/tests/" in file}
    own: list[str] = []
    scores: dict[str, float] = {}
    paths = [path for pattern in DATABASE_TESTS for path in sorted(root.glob(pattern))]
    for path in paths:
        text = path.read_text()
        name = str(path.relative_to(root))
        if name in changed or (name in ROUTE_TESTS and ROUTE_LIST in changed):
            own.append(name)
            continue
        used = set(MODULE.findall(text))
        hits = len(used & modules) + 2 * len(used & support)
        subject = path.stem.removeprefix("test_")
        hits += 3 * sum(module.rsplit(".", 1)[-1].startswith(subject) for module in modules)
        if hits:
            scores[name] = hits
    return ranked(own, scores, limit)


if __name__ == "__main__":
    kind, base, head = sys.argv[1:4]
    top = Path(__file__).resolve().parents[2]
    pick = {"specs": specs_for, "database": database_tests_for}[kind]
    print("\n".join(pick(top, changed_files(base, head))))
