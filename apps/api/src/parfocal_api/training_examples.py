import json
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy import ColumnElement, and_, case, func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.tables import DecisionReason, DecisionValue, review_decisions, review_edits
from parfocal_common.object_lineage import Retired

LEARNED_VALUES = frozenset({DecisionValue.AGREE, DecisionValue.DISAGREE})


@dataclass(frozen=True)
class ReviewedDecision:
    tenant_id: uuid.UUID
    project_id: uuid.UUID
    task_id: uuid.UUID
    slide_id: uuid.UUID
    reviewer_id: uuid.UUID | None
    kind: str
    number: int
    value: str
    reasons: Sequence[str]
    reason_class_id: uuid.UUID | None
    answer_class_id: uuid.UUID | None
    ai_class_id: uuid.UUID | None
    ai_score: int | None
    reopened: bool
    edited_class_id: uuid.UUID | None = None
    edited_geometry: dict[str, Any] | None = None
    edit_deleted: bool = False


@dataclass(frozen=True)
class ReviewSkip:
    task_id: uuid.UUID
    slide_id: uuid.UUID
    reviewer_id: uuid.UUID
    kind: str
    number: int


@dataclass(frozen=True)
class PlainRecolour:
    annotation_id: uuid.UUID
    changed_by_user_id: uuid.UUID | None
    class_id: uuid.UUID | None


type CorrectionEvent = ReviewedDecision | ReviewSkip | PlainRecolour


@dataclass(frozen=True)
class TrainingExample:
    tenant_id: uuid.UUID
    project_id: uuid.UUID
    task_id: uuid.UUID
    slide_id: uuid.UUID
    reviewer_id: uuid.UUID
    kind: str
    number: int
    decision: DecisionValue
    reasons: tuple[str, ...]
    ai_class_id: uuid.UUID | None
    ai_score: int | None
    final_class_id: uuid.UUID | None
    geometry: dict[str, Any] | None
    rejected: bool


def final_class_of(decision: ReviewedDecision, value: DecisionValue) -> uuid.UUID | None:
    if decision.edited_class_id is not None:
        return decision.edited_class_id
    if value is DecisionValue.AGREE:
        return decision.ai_class_id
    if decision.answer_class_id is not None:
        return decision.answer_class_id
    if DecisionReason.WRONG_CLASS in decision.reasons:
        return decision.reason_class_id
    return None


def example_of(event: CorrectionEvent) -> TrainingExample | None:
    if not isinstance(event, ReviewedDecision):
        return None
    if event.reviewer_id is None or event.reopened or event.value not in LEARNED_VALUES:
        return None
    value = DecisionValue(event.value)
    final_class = final_class_of(event, value)
    reshaped = event.edited_geometry is not None
    return TrainingExample(
        tenant_id=event.tenant_id,
        project_id=event.project_id,
        task_id=event.task_id,
        slide_id=event.slide_id,
        reviewer_id=event.reviewer_id,
        kind=event.kind,
        number=event.number,
        decision=value,
        reasons=tuple(sorted(event.reasons)),
        ai_class_id=event.ai_class_id,
        ai_score=event.ai_score,
        final_class_id=final_class,
        geometry=event.edited_geometry,
        rejected=value is DecisionValue.DISAGREE
        and (event.edit_deleted or (final_class is None and not reshaped)),
    )


def examples_of(events: Sequence[CorrectionEvent]) -> list[TrainingExample]:
    return [example for event in events if (example := example_of(event)) is not None]


def edited_outline() -> Any:
    part = review_edits.alias("part")
    parts = (
        select(func.ST_Union(part.c.geometry))
        .where(
            part.c.task_id == review_edits.c.task_id,
            part.c.slide_id == review_edits.c.slide_id,
            part.c.user_id == review_edits.c.user_id,
            part.c.kind == review_edits.c.kind,
            part.c.number == review_edits.c.number,
            part.c.split != "",
            part.c.deleted.is_(False),
            part.c.retired.is_(None),
        )
        .correlate(review_edits)
        .scalar_subquery()
    )
    return case((review_edits.c.retired == Retired.SPLIT, parts), else_=review_edits.c.geometry)


def decision_columns() -> list[Any]:
    return [
        review_decisions.c.tenant_id,
        review_decisions.c.project_id,
        review_decisions.c.task_id,
        review_decisions.c.slide_id,
        review_decisions.c.user_id,
        review_decisions.c.kind,
        review_decisions.c.number,
        review_decisions.c.value,
        review_decisions.c.reasons,
        review_decisions.c.reason_class_id,
        review_decisions.c.answer_class_id,
        review_decisions.c.ai_class_id,
        review_decisions.c.ai_score,
        review_decisions.c.reopened_at,
        review_edits.c.class_id.label("edited_class_id"),
        func.ST_AsGeoJSON(edited_outline()).label("edited_geojson"),
        review_edits.c.deleted.label("edit_deleted"),
    ]


async def reviewed_decisions(
    connection: AsyncConnection, project_id: uuid.UUID, task_id: uuid.UUID | None = None
) -> list[ReviewedDecision]:
    where = [review_decisions.c.project_id == project_id]
    if task_id is not None:
        where.append(review_decisions.c.task_id == task_id)
    return await decisions_where(connection, where)


async def tenant_decisions(
    connection: AsyncConnection, tenant_id: uuid.UUID
) -> list[ReviewedDecision]:
    return await decisions_where(connection, [review_decisions.c.tenant_id == tenant_id])


async def decisions_where(
    connection: AsyncConnection, where: Sequence[ColumnElement[bool]]
) -> list[ReviewedDecision]:
    edit = and_(
        review_edits.c.task_id == review_decisions.c.task_id,
        review_edits.c.slide_id == review_decisions.c.slide_id,
        review_edits.c.user_id == review_decisions.c.user_id,
        review_edits.c.kind == review_decisions.c.kind,
        review_edits.c.number == review_decisions.c.number,
        review_edits.c.split == "",
    )
    query = (
        select(*decision_columns())
        .select_from(review_decisions.outerjoin(review_edits, edit))
        .where(*where)
        .order_by(
            review_decisions.c.task_id,
            review_decisions.c.slide_id,
            review_decisions.c.kind,
            review_decisions.c.number,
        )
    )
    rows = (await connection.execute(query)).all()
    return [
        ReviewedDecision(
            tenant_id=row.tenant_id,
            project_id=row.project_id,
            task_id=row.task_id,
            slide_id=row.slide_id,
            reviewer_id=row.user_id,
            kind=row.kind,
            number=row.number,
            value=row.value,
            reasons=list(row.reasons),
            reason_class_id=row.reason_class_id,
            answer_class_id=row.answer_class_id,
            ai_class_id=row.ai_class_id,
            ai_score=row.ai_score,
            reopened=row.reopened_at is not None,
            edited_class_id=row.edited_class_id,
            edited_geometry=json.loads(row.edited_geojson) if row.edited_geojson else None,
            edit_deleted=bool(row.edit_deleted),
        )
        for row in rows
    ]


async def training_examples(
    connection: AsyncConnection, project_id: uuid.UUID, task_id: uuid.UUID | None = None
) -> list[TrainingExample]:
    return examples_of(await reviewed_decisions(connection, project_id, task_id))
