import uuid
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.count_bodies import (
    CountBody,
    EditBody,
    ModelCells,
    body_of,
    model_cells_of,
    model_states,
    places_inside,
)
from parfocal_api.count_settings import CountSettings
from parfocal_api.stain_rules import StainRules
from parfocal_api.tables import (
    TaskKind,
    review_assignments,
    review_task_slides,
    review_tasks,
    stain_counts,
)
from parfocal_api.taxonomy import ProjectClass
from parfocal_common.result_store import ResultStore
from parfocal_common.stain_counting import CellState

CLASS_NAMESPACE = uuid.UUID("5d0d3a0e-6a53-4f0b-9a55-6f1f6d1f7a10")
POSITIVE = ProjectClass(
    id=uuid.uuid5(CLASS_NAMESPACE, "positive"), key=1, name="Positive", colour="#ff3d9a"
)
NEGATIVE = ProjectClass(
    id=uuid.uuid5(CLASS_NAMESPACE, "negative"), key=2, name="Negative", colour="#1fae6b"
)
COUNT_CLASSES = [POSITIVE, NEGATIVE]
POSITIVE_STATES = {CellState.POSITIVE, CellState.WEAK, CellState.MODERATE, CellState.STRONG}


@dataclass(frozen=True)
class CountedCells:
    classes: Mapping[int, ProjectClass]
    drawn: Sequence[tuple[EditBody, ProjectClass]]
    undefined: int
    left_out: int


def class_of(state: CellState) -> ProjectClass | None:
    if state in POSITIVE_STATES:
        return POSITIVE
    return NEGATIVE if state is CellState.NEGATIVE else None


def agreed(states: Sequence[CellState | None]) -> ProjectClass | None:
    votes = Counter(found.id for state in states if state and (found := class_of(state)))
    ranked = votes.most_common(2)
    if not ranked or ranked[0][1] * 2 <= len(states):
        return None
    return POSITIVE if ranked[0][0] == POSITIVE.id else NEGATIVE


def combined(cells: ModelCells, bodies: Sequence[CountBody], inside: set[int]) -> CountedCells:
    per_body: list[list[CellState | None]] = []
    for body in bodies:
        hidden = {number for edit in body.edits for number in edit.hides}
        per_body.append(
            [
                None if number in hidden else state
                for number, state in zip(cells.numbers, model_states(cells, body), strict=True)
            ]
        )
    classes: dict[int, ProjectClass] = {}
    undefined = left_out = 0
    for at, number in enumerate(cells.numbers):
        if at not in inside:
            continue
        states = [found[at] for found in per_body]
        if all(state is None for state in states):
            continue
        chosen = agreed(states)
        if chosen is not None:
            classes[number] = chosen
        elif all(state in (CellState.LEFT_OUT, CellState.UNMEASURED) for state in states):
            left_out += 1
        else:
            undefined += 1
    drawn = [
        (edit, found)
        for edit in (bodies[0].edits if len(bodies) == 1 else ())
        if (found := class_of(CellState(edit.state.value))) is not None
    ]
    return CountedCells(classes, drawn, undefined, left_out)


async def ready_slides(connection: AsyncConnection, task_id: uuid.UUID) -> dict[uuid.UUID, Any]:
    waiting = (
        select(review_assignments.c.slide_id)
        .where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.released_at.is_(None),
            review_assignments.c.submitted_at.is_(None),
        )
        .scalar_subquery()
    )
    rows = await connection.execute(
        select(
            stain_counts.c.slide_id,
            func.max(stain_counts.c.locked_at).label("signed_off_at"),
            func.array_agg(stain_counts.c.locked_by_user_id).label("people"),
        )
        .join(
            review_task_slides,
            (review_task_slides.c.task_id == stain_counts.c.task_id)
            & (review_task_slides.c.slide_id == stain_counts.c.slide_id)
            & (review_task_slides.c.result_set_id == stain_counts.c.result_set_id),
        )
        .where(
            stain_counts.c.task_id == task_id,
            stain_counts.c.locked_at.is_not(None),
            stain_counts.c.not_countable.is_(None),
            stain_counts.c.slide_id.not_in(waiting),
        )
        .group_by(stain_counts.c.slide_id)
    )
    return {row.slide_id: row for row in rows}


async def counted_cells(
    connection: AsyncConnection, store: ResultStore, task: Any, result_set: Any
) -> CountedCells:
    stored = (
        await connection.execute(
            select(review_tasks.c.count_settings, review_tasks.c.scope_inside).where(
                review_tasks.c.id == task.id, review_tasks.c.kind == TaskKind.COUNT
            )
        )
    ).one()
    settings = CountSettings.model_validate(stored.count_settings)
    start = StainRules(cutoffs=[settings.cutoff], undefined=settings.undefined)
    rows = await connection.execute(
        select(stain_counts)
        .where(
            stain_counts.c.task_id == task.id,
            stain_counts.c.slide_id == result_set.slide_id,
            stain_counts.c.result_set_id == result_set.id,
            stain_counts.c.locked_at.is_not(None),
            stain_counts.c.not_countable.is_(None),
        )
        .order_by(stain_counts.c.owner_user_id)
    )
    bodies = [await body_of(connection, row, start) for row in rows.all()]
    cells = await model_cells_of(store, result_set)
    if stored.scope_inside is None:
        return combined(cells, bodies, set(range(len(cells.numbers))))
    names = stored.scope_inside
    inside = await places_inside(connection, result_set.slide_id, names, cells.xs, cells.ys)
    found = combined(cells, bodies, inside)
    centres = [edit.centre for edit, _ in found.drawn]
    kept = await places_inside(
        connection,
        result_set.slide_id,
        names,
        [x for x, _ in centres],
        [y for _, y in centres],
    )
    drawn = [item for at, item in enumerate(found.drawn) if at in kept]
    return CountedCells(found.classes, drawn, found.undefined, found.left_out)
