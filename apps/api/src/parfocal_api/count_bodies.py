import asyncio
import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.review_order import roi_name
from parfocal_api.stain_rules import StainNotMeasuredError, StainRules
from parfocal_api.tables import AnnotationKind, CountEditKind, annotations, stain_edits, stain_marks
from parfocal_common.cell_stain import UNMEASURED, CellStain, stain_key, stain_of
from parfocal_common.chunk_store import read_summary
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import MissingObjectError, ResultStore
from parfocal_common.stain_counting import (
    CellState,
    Mark,
    brown_weights,
    darkness,
    state_of,
    states_of,
)

NO_CLASS = 255
INSIDE = text(
    "WITH area AS MATERIALIZED (SELECT ST_GeomFromEWKB(decode(:area, 'hex')) AS shape) "
    "SELECT given.at FROM area, "
    "unnest(CAST(:xs AS double precision[]), CAST(:ys AS double precision[])) "
    "WITH ORDINALITY AS given(x, y, at) "
    "WHERE given.x BETWEEN ST_XMin(area.shape) AND ST_XMax(area.shape) "
    "AND given.y BETWEEN ST_YMin(area.shape) AND ST_YMax(area.shape) "
    "AND ST_Contains(area.shape, ST_SetSRID(ST_MakePoint(given.x, given.y), 0))"
)


@dataclass(frozen=True)
class EditBody:
    kind: CountEditKind
    outline: Sequence[float]
    hides: Sequence[int]
    state: Mark
    density: Sequence[int] | None
    id: uuid.UUID | None = None
    by: uuid.UUID | None = None
    at: datetime | None = None

    @property
    def centre(self) -> tuple[float, float]:
        return centre_of(self.outline)


@dataclass(frozen=True)
class CountBody:
    rules: StainRules = field(default_factory=StainRules)
    marks: Mapping[int, Mark] = field(default_factory=dict[int, Mark])
    edits: Sequence[EditBody] = ()
    revision: int = 0
    locked: bool = False
    not_countable: str | None = None


@dataclass(frozen=True)
class ModelCells:
    stain: CellStain
    numbers: Sequence[int]
    classes: Sequence[int]
    xs: Sequence[float]
    ys: Sequence[float]


@dataclass(frozen=True)
class PlacedCells:
    xs: list[float]
    ys: list[float]
    states: list[CellState]


def centre_of(outline: Sequence[float]) -> tuple[float, float]:
    xs, ys = outline[0::2], outline[1::2]
    left, top = xs[0], ys[0]
    double_area = across = down = 0.0
    for index in range(len(xs)):
        x1, y1 = xs[index - 1] - left, ys[index - 1] - top
        x2, y2 = xs[index] - left, ys[index] - top
        cross = x1 * y2 - x2 * y1
        double_area += cross
        across += (x1 + x2) * cross
        down += (y1 + y2) * cross
    if double_area == 0:
        return sum(xs) / len(xs), sum(ys) / len(ys)
    return left + across / (3 * double_area), top + down / (3 * double_area)


def brown_of(density: Sequence[int] | None, rules: StainRules) -> float | None:
    if density is None or density[0] == UNMEASURED:
        return None
    known = rules.rules()
    red, green, blue = density
    return darkness(red, green, blue, brown_weights(known.hematoxylin, known.dab))


def edit_body(row: Any) -> EditBody:
    return EditBody(
        kind=CountEditKind(row.kind),
        outline=list(row.outline),
        hides=list(row.hides),
        state=Mark(row.state),
        density=None if row.density is None else list(row.density),
        id=row.id,
        by=row.edited_by_user_id,
        at=row.edited_at,
    )


async def edits_of(connection: AsyncConnection, count_id: uuid.UUID) -> list[EditBody]:
    rows = await connection.execute(
        select(stain_edits)
        .where(stain_edits.c.count_id == count_id)
        .order_by(stain_edits.c.created_at, stain_edits.c.id)
    )
    return [edit_body(row) for row in rows]


async def marks_of(connection: AsyncConnection, row: Any) -> dict[int, Mark]:
    if row is None:
        return {}
    found = await connection.execute(
        select(stain_marks.c.cell_number, stain_marks.c.mark).where(
            stain_marks.c.count_id == row.id
        )
    )
    return {item.cell_number: Mark(item.mark) for item in found}


async def body_of(connection: AsyncConnection, row: Any, start: StainRules) -> CountBody:
    if row is None:
        return CountBody(rules=start)
    return CountBody(
        rules=StainRules.model_validate(row.rules),
        marks=await marks_of(connection, row),
        edits=await edits_of(connection, row.id),
        revision=row.revision,
        locked=row.locked_at is not None,
        not_countable=row.not_countable,
    )


def kept(body: CountBody) -> dict[str, Any]:
    marks: dict[str, list[int]] = {}
    for cell, mark in sorted(body.marks.items()):
        marks.setdefault(mark.value, []).append(cell)
    return {
        "revision": body.revision,
        "rules": body.rules.model_dump(),
        "marks": marks,
        "edits": [
            {
                "kind": edit.kind.value,
                "outline": list(edit.outline),
                "hides": list(edit.hides),
                "state": edit.state.value,
            }
            for edit in body.edits
        ],
        "not_countable": body.not_countable,
    }


def body_from(stored: Mapping[str, Any]) -> CountBody:
    return CountBody(
        rules=StainRules.model_validate(stored["rules"]),
        marks={int(cell): Mark(mark) for mark, cells in stored["marks"].items() for cell in cells},
        edits=[
            EditBody(
                kind=CountEditKind(edit["kind"]),
                outline=edit["outline"],
                hides=edit["hides"],
                state=Mark(edit["state"]),
                density=None,
            )
            for edit in stored["edits"]
        ],
        revision=stored["revision"],
        locked=True,
        not_countable=stored["not_countable"],
    )


async def model_cells_of(store: ResultStore, row: Any) -> ModelCells:
    prefix = result_set_prefix(row.tenant_id, row.slide_id, row.id)
    try:
        packed = await store.get(stain_key(prefix))
    except MissingObjectError as error:
        raise StainNotMeasuredError from error
    stain = await asyncio.to_thread(stain_of, packed)
    summary = await read_summary(store, prefix)
    return ModelCells(
        stain,
        summary.numbers(),
        summary.arrays["class"],
        summary.arrays["x"],
        summary.arrays["y"],
    )


def model_states(cells: ModelCells, body: CountBody, *, by_hand: bool = True) -> list[CellState]:
    return states_of(
        (cells.stain.red, cells.stain.green, cells.stain.blue),
        cells.numbers,
        cells.classes,
        body.marks if by_hand else {},
        body.rules.rules(),
    )


def states_after_edits(cells: ModelCells, body: CountBody) -> list[CellState]:
    states = model_states(cells, body)
    if not any(edit.hides for edit in body.edits):
        return states
    place = {number: at for at, number in enumerate(cells.numbers)}
    for edit in body.edits:
        for number in edit.hides:
            if number in place:
                states[place[number]] = CellState(edit.state.value)
    return states


def placed_cells(cells: ModelCells, body: CountBody) -> PlacedCells:
    states = model_states(cells, body)
    xs, ys = list(cells.xs), list(cells.ys)
    hidden = {number for edit in body.edits for number in edit.hides}
    if hidden:
        shown = [at for at, number in enumerate(cells.numbers) if number not in hidden]
        xs, ys = [xs[at] for at in shown], [ys[at] for at in shown]
        states = [states[at] for at in shown]
    rules = body.rules.rules()
    for edit in body.edits:
        x, y = edit.centre
        xs.append(x)
        ys.append(y)
        states.append(state_of(brown_of(edit.density, body.rules), NO_CLASS, edit.state, rules))
    return PlacedCells(xs, ys, states)


async def places_inside(
    connection: AsyncConnection,
    slide_id: uuid.UUID,
    names: Sequence[str],
    xs: Sequence[float],
    ys: Sequence[float],
) -> set[int]:
    area = await connection.scalar(
        select(func.ST_AsHEXEWKB(func.ST_Union(annotations.c.geometry))).where(
            annotations.c.slide_id == slide_id,
            annotations.c.kind == AnnotationKind.ROI,
            annotations.c.deleted_at.is_(None),
            roi_name().in_(names),
        )
    )
    if area is None or not xs:
        return set()
    found = await connection.scalars(INSIDE, {"area": area, "xs": list(xs), "ys": list(ys)})
    return {int(at) - 1 for at in found}
