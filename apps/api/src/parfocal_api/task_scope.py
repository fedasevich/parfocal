import secrets
from collections.abc import Mapping, Sequence
from typing import Annotated, Any

from pydantic import BaseModel, Field, StringConstraints, model_validator

from parfocal_api.check_options import shown_score, stored_score
from parfocal_api.tables import TaskKind, TaskScope
from parfocal_common.scope import Scope as SamplingScope
from parfocal_common.scope import ScopeKind

type ZoneNumber = Annotated[int, Field(ge=1, le=2_147_483_647)]


type InsideRois = Annotated[
    list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]],
    Field(min_length=1, max_length=500),
]


class Scope(BaseModel):
    kind: TaskScope
    count: Annotated[int, Field(ge=1, le=10_000)] | None = None
    score: Annotated[float, Field(ge=0, le=1)] | None = None
    zones: Annotated[list[ZoneNumber], Field(min_length=1, max_length=500)] | None = None

    @model_validator(mode="after")
    def parameters_fit(self) -> Scope:
        if (self.kind is TaskScope.RANDOM_CELLS) != (self.count is not None):
            raise ValueError("A random sample of cells needs a count, and only it has one")
        if (self.kind is TaskScope.CELLS_BELOW_SCORE) != (self.score is not None):
            raise ValueError("Cells below a score need a score, and only they have one")
        if self.zones is not None and self.kind is not TaskScope.UNSURE_ZONES:
            raise ValueError("Only a scope of unsure zones names zones")
        return self


MAX_SCOPE_PARTS = 4


type ExtraScopes = Annotated[list[Scope], Field(max_length=MAX_SCOPE_PARTS - 1)]


def distinct_kinds(first: Scope, extra: Sequence[Scope]) -> None:
    kinds = [first.kind, *(part.kind for part in extra)]
    if len(set(kinds)) != len(kinds):
        raise ValueError("Each part of the scope is a different kind")


def scope_fits(kind: TaskKind, first: Scope | None, extra: Sequence[Scope]) -> None:
    if kind is not TaskKind.REVIEW:
        if (first is not None and first.kind is not TaskScope.WHOLE_SLIDE) or extra:
            raise ValueError("Only a review task has a scope other than the whole slide")
        return
    if first is None:
        raise ValueError("A review task needs a scope")
    if TaskScope.WHOLE_SLIDE in {first.kind, *(part.kind for part in extra)}:
        raise ValueError("A review task does not take the whole slide as its scope")
    distinct_kinds(first, extra)


def sampling_scopes(row: Any) -> list[SamplingScope]:
    first = {
        "kind": row.scope,
        "count": row.scope_count,
        "seed": row.scope_seed,
        "score": row.scope_score,
    }
    return [
        SamplingScope(
            ScopeKind(part["kind"]),
            count=part.get("count"),
            seed=part.get("seed"),
            score=part.get("score"),
            zones=tuple(row.scope_zones)
            if part["kind"] == ScopeKind.UNSURE_ZONES and row.scope_zones
            else None,
            inside=tuple(row.scope_inside) if row.scope_inside else None,
        )
        for part in [first, *row.extra_scopes]
    ]


def zones_of(parts: Sequence[Scope]) -> list[int] | None:
    picked = {number for part in parts for number in part.zones or []}
    return sorted(picked) or None


def rois_of(names: Sequence[str] | None) -> list[str] | None:
    return sorted(set(names)) if names else None


def picked_scope(parts: Sequence[Scope], names: Sequence[str] | None) -> list[Any]:
    return [
        [(part.kind, part.count, part.score) for part in parts],
        zones_of(parts),
        rois_of(names),
    ]


def stored_part(part: Scope, seed: int | None) -> dict[str, Any]:
    return {
        "kind": part.kind.value,
        "count": part.count,
        "seed": (seed or secrets.randbits(62)) if part.kind is TaskScope.RANDOM_CELLS else None,
        "score": None if part.score is None else stored_score(part.score),
    }


def stored_parts(extra: Sequence[Scope], kept: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    seeds = {item["kind"]: item.get("seed") for item in kept}
    return [stored_part(part, seeds.get(part.kind.value)) for part in extra]


def scope_of(row: Any) -> Scope:
    return Scope(
        kind=TaskScope(row.scope),
        count=row.scope_count,
        score=shown_score(row.scope_score),
        zones=row.scope_zones if row.scope == TaskScope.UNSURE_ZONES else None,
    )


def scopes_of(row: Any) -> list[Scope]:
    return [
        scope_of(row),
        *(
            Scope(
                kind=TaskScope(part["kind"]),
                count=part.get("count"),
                score=shown_score(part.get("score")),
                zones=row.scope_zones if part["kind"] == TaskScope.UNSURE_ZONES else None,
            )
            for part in row.extra_scopes
        ),
    ]
