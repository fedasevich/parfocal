import sys
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass
from pathlib import Path
from types import CodeType, FunctionType, ModuleType
from typing import Any, cast

from fastapi.dependencies.models import Dependant
from fastapi.routing import iter_route_contexts
from sqlalchemy import ClauseElement, Column, Table
from sqlalchemy.sql.visitors import iterate

from parfocal_api import blinding, project_access
from parfocal_api.auth import authenticate
from parfocal_api.context import platform_connection, tenant_connection, user_connection
from parfocal_api.permissions import NOT_FOR_STUDY_PARTICIPANTS_MARK
from parfocal_common.repository import repository_root

DOC_PATH = repository_root(__file__) / "docs" / "reference" / "route-access.md"

CONNECTIONS: tuple[tuple[Callable[..., Any], str], ...] = (
    (platform_connection, "platform operator"),
    (tenant_connection, "member"),
    (user_connection, "signed in"),
    (authenticate, "signed in"),
)

PROJECT_CHECKS = {
    getattr(project_access, name): name
    for name in (
        "adjudicated_where",
        "assigned_slides",
        "project_grant",
        "readable",
        "role_in",
    )
}

BLINDING_CHECKS = {
    getattr(blinding, name): name
    for name in (
        "ai_hidden",
        "ai_hidden_on",
        "ai_locks",
        "ai_shown_on",
        "blinded_on",
        "claim_hidden",
        "claim_hidden_on",
        "claim_locked",
        "confidence_hidden_on",
        "confidence_locked",
        "first_read_open",
        "reviewer_sight",
        "reviewer_sight_in",
        "sees_reviewer",
    )
}


@dataclass(frozen=True)
class RouteAccess:
    method: str
    path: str
    operation: str
    caller: str
    project_checks: tuple[str, ...]
    blinding_checks: tuple[str, ...]
    tables: tuple[str, ...]

    @property
    def cells(self) -> tuple[str, ...]:
        return (
            self.method,
            f"`{self.path}`",
            self.operation,
            self.caller,
            ", ".join(self.project_checks),
            ", ".join(self.blinding_checks),
            ", ".join(self.tables),
        )


def names_in(code: CodeType) -> Iterator[str]:
    yield from code.co_names
    for constant in code.co_consts:
        if isinstance(constant, CodeType):
            yield from names_in(constant)


def is_ours(value: object) -> bool:
    return (getattr(value, "__module__", None) or "").startswith("parfocal_")


def values_in(function: FunctionType) -> Iterator[object]:
    names = set(names_in(function.__code__))
    found = [function.__globals__[name] for name in names if name in function.__globals__]
    for cell in function.__closure__ or ():
        found.append(cell.cell_contents)
    for value in found:
        if isinstance(value, ModuleType) and value.__name__.startswith("parfocal_"):
            yield from (vars(value)[name] for name in names if name in vars(value))
        else:
            yield value


def functions_of(value: object) -> Iterator[FunctionType]:
    if isinstance(value, FunctionType) and is_ours(value):
        yield value
    elif isinstance(value, type) and is_ours(value):
        for member in list(vars(value).values()):
            plain = getattr(member, "__func__", member)
            if isinstance(plain, FunctionType):
                yield plain


def tables_of(value: object) -> Iterator[Table]:
    if isinstance(value, Table):
        yield value
    elif isinstance(value, tuple | list | frozenset | set):
        for item in cast("Iterable[object]", value):
            yield from tables_of(item)
    elif isinstance(value, dict):
        for item in cast("dict[object, object]", value).values():
            yield from tables_of(item)
    elif isinstance(value, ClauseElement):
        parts: Iterable[object] = iterate(value)
        for part in parts:
            if isinstance(part, Table):
                yield part
            elif isinstance(part, Column):
                yield from tables_of(cast("object", part.table))


def reached(start: Iterable[Callable[..., Any]]) -> tuple[set[FunctionType], set[str]]:
    waiting = [function for value in start for function in functions_of(value)]
    seen: set[FunctionType] = set()
    tables: set[str] = set()
    while waiting:
        function = waiting.pop()
        if function in seen:
            continue
        seen.add(function)
        for value in values_in(function):
            tables.update(table.name for table in tables_of(value))
            waiting.extend(functions_of(value))
    return seen, tables


def calls_of(dependant: Dependant) -> Iterator[Callable[..., Any]]:
    for dependency in dependant.dependencies:
        if dependency.call is not None:
            yield dependency.call
        yield from calls_of(dependency)


def caller_of(extra: dict[str, Any], calls: set[Callable[..., Any]]) -> str:
    base = next((name for call, name in CONNECTIONS if call in calls), "anyone")
    permission = extra.get("x-permission")
    if permission is None:
        return base
    kind = "change" if extra.get("x-permission-write") else "read"
    if extra.get("x-permission-admin"):
        kind = "admin read"
    closed = ", not study participants" if extra.get(NOT_FOR_STUDY_PARTICIPANTS_MARK) else ""
    return f"{base} with {permission} ({kind}{closed})"


def route_access(app: Any) -> list[RouteAccess]:
    found: list[RouteAccess] = []
    for context in iter_route_contexts(app.routes):
        endpoint = getattr(context.original_route, "endpoint", None)
        dependant = getattr(context, "dependant", None)
        if endpoint is None or not isinstance(dependant, Dependant):
            continue
        calls = set(calls_of(dependant))
        functions, tables = reached([endpoint, *(calls - {call for call, _ in CONNECTIONS})])
        for method in sorted(context.methods or ()):
            found.append(
                RouteAccess(
                    method,
                    str(context.path),
                    context.operation_id or endpoint.__name__,
                    caller_of(context.openapi_extra or {}, calls),
                    tuple(sorted(PROJECT_CHECKS[f] for f in functions if f in PROJECT_CHECKS)),
                    tuple(sorted(BLINDING_CHECKS[f] for f in functions if f in BLINDING_CHECKS)),
                    tuple(sorted(tables)),
                )
            )
    return sorted(found, key=lambda route: (route.path, route.method))


HEADER = (
    "Method",
    "Path",
    "Operation",
    "Who may call it",
    "Project checks reached",
    "Blinding checks reached",
    "Tables reached",
)


def render(routes: list[RouteAccess]) -> str:
    lines = [f"| {' | '.join(route.cells)} |" for route in routes]
    return "\n".join(
        [
            "# Who may call each API route",
            "",
            "Generated from the running FastAPI app by `pnpm routes:doc`. Never edit this page.",
            "The checks and tables are every one the code of a route can reach through the "
            "functions it calls, so a row can name more than one request uses. The grants behind "
            "each permission are in [permissions.md](permissions.md).",
            "",
            f"| {' | '.join(HEADER)} |",
            f"|{'---|' * len(HEADER)}",
            *lines,
            "",
        ]
    )


def main() -> None:
    from parfocal_api.app import create_app
    from parfocal_api.openapi import PLACEHOLDER_SETTINGS

    target = Path(sys.argv[1]) if len(sys.argv) > 1 else DOC_PATH
    target.write_text(render(route_access(create_app(PLACEHOLDER_SETTINGS))))


if __name__ == "__main__":
    main()
