import uuid
from collections.abc import Awaitable, Mapping
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import Float, Integer, Numeric, func, select, text
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotations import code_of as added_code
from parfocal_api.blinding import AiShown, ReviewerSight, ai_hidden_on, ai_shown_on, reviewer_sight
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.disagreements import choice_value
from parfocal_api.evaluation import AreaParts, measured_areas, outlines_agreed
from parfocal_api.outlines_in_force import task_facts
from parfocal_api.permissions import Permission, require
from parfocal_api.queue_rulings import Rulings, rulings_in_force
from parfocal_api.review_locks import answers_in_force, drawn_in_force
from parfocal_api.review_objects import submitted_reviewers, values_of
from parfocal_api.reviewed_layer import task_slide
from parfocal_api.shared_reads import shared_reads
from parfocal_api.tables import (
    AnnotationKind,
    DecisionValue,
    ResultStatus,
    annotations,
    project_classes,
    result_objects,
    result_set_classes,
    result_sets,
    review_decisions,
)
from parfocal_common import evaluation as engine
from parfocal_common.object_ids import Letter, ObjectId

BINS = 10
TOP_SCORE = 256
REGION = AnnotationKind.REGION.value
CELL = AnnotationKind.CELL.value

MODEL_AREAS = text(
    "WITH a AS (SELECT ST_Union(geometry) AS g FROM result_objects "
    "WHERE result_set_id = :set_a AND kind = 'region'), "
    "b AS (SELECT ST_Union(geometry) AS g FROM result_objects "
    "WHERE result_set_id = :set_b AND kind = 'region') "
    "SELECT COALESCE(ST_Area(a.g), 0) AS ai, COALESCE(ST_Area(b.g), 0) AS consensus, "
    "COALESCE(ST_Area(ST_Intersection(a.g, b.g)), 0) AS overlap FROM a, b"
).columns(ai=Float, consensus=Float, overlap=Float)
ONLY_IN_A = text(
    "SELECT o.number FROM result_objects o WHERE o.result_set_id = :set_a "
    "AND o.kind = 'region' AND NOT EXISTS (SELECT 1 FROM result_objects p "
    "WHERE p.result_set_id = :set_b AND p.kind = 'region' "
    "AND ST_Intersects(o.geometry, p.geometry)) ORDER BY o.number"
).columns(number=Integer)


class ClassCount(BaseModel):
    class_name: str
    count: int


class AiObjectAgreement(BaseModel):
    object: str
    agreement: Literal["both", "ai_only", "reviewer_only"]


class AiAgainstReviewed(BaseModel):
    dice: float | None
    cells_agree_percent: float | None
    objects: list[AiObjectAgreement]


class ModelAgainstModel(BaseModel):
    set_a_id: uuid.UUID | None
    set_b_id: uuid.UUID | None
    dice: float | None
    only_in_a: list[str]


class ReviewerObjectAgreement(BaseModel):
    object: str
    agreement: Literal["same", "split", "unsure"]


class SlideReviewers(BaseModel):
    user_ids: list[uuid.UUID]
    kappa: float | None
    objects: list[ReviewerObjectAgreement]


class SlideResultStats(BaseModel):
    task_id: uuid.UUID
    slide_id: uuid.UUID
    object_count: int = Field(ge=0)
    class_counts: list[ClassCount]
    score_bins: list[int]
    ai_vs_reviewed: AiAgainstReviewed
    model_vs_model: ModelAgainstModel
    reviewers: SlideReviewers


router = APIRouter(prefix="/api/review-tasks/{task_id}", tags=["review-tasks"])


def region_code(number: int) -> str:
    return ObjectId(Letter.REGION, number).text(ascii=True)


async def counts_of(
    connection: AsyncConnection, set_id: uuid.UUID
) -> tuple[int, list[ClassCount], list[int]]:
    bin_of = func.least(result_objects.c.score * BINS / TOP_SCORE, BINS - 1, type_=Numeric())
    async with shared_reads(connection) as reads:
        total = reads.start(
            reads.connection.scalar(
                select(result_sets.c.region_count + result_sets.c.cell_count).where(
                    result_sets.c.id == set_id
                )
            )
        )
        per_class = reads.start(
            reads.connection.execute(
                select(
                    func.coalesce(project_classes.c.name, result_set_classes.c.source_name).label(
                        "name"
                    ),
                    result_set_classes.c.object_count,
                )
                .select_from(result_set_classes)
                .outerjoin(project_classes, project_classes.c.id == result_set_classes.c.class_id)
                .where(result_set_classes.c.result_set_id == set_id)
                .order_by(result_set_classes.c.object_count.desc(), result_set_classes.c.position)
            )
        )
        per_bin = reads.start(
            reads.connection.execute(
                select(bin_of.label("bin"), func.count().label("objects"))
                .where(
                    result_objects.c.result_set_id == set_id, result_objects.c.score.is_not(None)
                )
                .group_by(bin_of)
            )
        )
    classes = [
        ClassCount(class_name=row.name, count=row.object_count) for row in per_class.result()
    ]
    bins = [0] * BINS
    for row in per_bin.result():
        bins[int(row.bin)] += int(row.objects)
    return int(total.result() or 0), classes, bins


async def decision_rows(connection: AsyncConnection, row: Any) -> list[Any]:
    return list(
        await connection.execute(
            select(
                review_decisions.c.user_id,
                review_decisions.c.kind,
                review_decisions.c.number,
                review_decisions.c.value,
            ).where(
                review_decisions.c.task_id == row.task_id,
                review_decisions.c.slide_id == row.slide_id,
                answers_in_force(review_decisions),
            )
        )
    )


async def added_regions(connection: AsyncConnection, row: Any) -> list[Any]:
    return list(
        await connection.execute(
            select(annotations.c.id, annotations.c.number, annotations.c.created_by_user_id)
            .where(
                annotations.c.task_id == row.task_id,
                annotations.c.slide_id == row.slide_id,
                annotations.c.kind == AnnotationKind.REGION,
                annotations.c.deleted_at.is_(None),
                annotations.c.created_by_user_id.is_not(None),
                drawn_in_force(),
            )
            .order_by(annotations.c.number)
        )
    )


async def region_numbers(connection: AsyncConnection, set_id: uuid.UUID) -> list[int]:
    return list(
        await connection.scalars(
            select(result_objects.c.number)
            .where(result_objects.c.result_set_id == set_id, result_objects.c.kind == REGION)
            .order_by(result_objects.c.number)
        )
    )


def judged_objects(
    decisions: list[Any], rulings: Mapping[tuple[str, int], Any]
) -> list[engine.AiObject]:
    grouped: dict[tuple[str, int], dict[str, engine.ReviewDecision]] = {}
    for item in decisions:
        grouped.setdefault((item.kind, item.number), {})[str(item.user_id)] = engine.ReviewDecision(
            item.value
        )
    return [
        engine.AiObject(
            "",
            kind,
            number,
            "",
            given,
            choice_value(rulings[(kind, number)]) if (kind, number) in rulings else None,
        )
        for (kind, number), given in grouped.items()
    ]


def cells_agree_percent(judged: list[engine.AiObject]) -> float | None:
    with_ai, _ = engine.cell_agreement(judged)
    return None if with_ai.value is None else round(100 * with_ai.value, 1)


async def rulings_when_all_shown(
    rulings: Awaitable[Rulings],
    decided: Awaitable[list[Any]],
    sight: Awaitable[ReviewerSight],
    row: Any,
) -> Rulings:
    in_force, sees = await rulings, await sight
    everyone = all(sees(row.slide_id, item.user_id) for item in await decided)
    return in_force if everyone else {}


async def ai_against_reviewed(
    connection: AsyncConnection,
    row: Any,
    set_id: uuid.UUID,
    sight: Awaitable[ReviewerSight],
    allowed: Awaitable[bool],
) -> AiAgainstReviewed:
    async with shared_reads(connection) as reads:
        shared = reads.connection
        decided = reads.start(decision_rows(shared, row))
        drawn = reads.start(added_regions(shared, row))
        numbered = reads.start(region_numbers(shared, set_id))
        ruled = reads.start(
            rulings_when_all_shown(
                reads.start(rulings_in_force(shared, row.task_id)), decided, sight, row
            )
        )
        known = reads.start(task_facts(shared, row.task_id, ruled, row.slide_id, "region"))
    if not await allowed:
        return AiAgainstReviewed(dice=None, cells_agree_percent=None, objects=[])
    sees = await sight
    decisions = [item for item in decided.result() if sees(row.slide_id, item.user_id)]
    added = [item for item in drawn.result() if sees(row.slide_id, item.created_by_user_id)]
    numbers = numbered.result()
    rulings = {
        (kind, number): ruling
        for (slide_id, kind, number), ruling in ruled.result().items()
        if slide_id == row.slide_id
    }
    judged = judged_objects(decisions, rulings)
    consensus = {item.number: engine.consensus(item) for item in judged if item.kind == REGION}
    agreed = [n for n in numbers if consensus.get(n) is engine.Consensus.AGREE]
    objects = [
        AiObjectAgreement(object=region_code(n), agreement="both" if n in agreed else "ai_only")
        for n in numbers
        if consensus.get(n) in (engine.Consensus.AGREE, engine.Consensus.DISAGREE)
    ] + [
        AiObjectAgreement(
            object=added_code(AnnotationKind.REGION, item.number), agreement="reviewer_only"
        )
        for item in added
    ]
    dice = None
    if objects:
        place = (row.slide_id, "")
        whole, shapes = outlines_agreed(
            {(row.slide_id, number): "" for number in numbers},
            {(row.slide_id, number) for number in agreed},
            {},
            known.result(),
        )
        parts = AreaParts(
            set_id,
            numbers,
            whole.get(place, []),
            shapes.get(place, []),
            [item.id for item in added],
        )
        [areas] = await measured_areas(connection, [parts])
        found = engine.dice(engine.Areas("", "", areas.ai, areas.consensus, areas.overlap))
        dice = None if found is None else round(found, 4)
    return AiAgainstReviewed(
        dice=dice, cells_agree_percent=cells_agree_percent(judged), objects=objects
    )


async def model_against_model(
    connection: AsyncConnection, row: Any, set_id: uuid.UUID, allowed: Awaitable[bool]
) -> ModelAgainstModel:
    other = await connection.scalar(
        select(result_sets.c.id)
        .where(
            result_sets.c.slide_id == row.slide_id,
            result_sets.c.id != set_id,
            result_sets.c.status == ResultStatus.READY,
            result_sets.c.deleted_at.is_(None),
        )
        .order_by(result_sets.c.created_at.desc(), result_sets.c.id)
        .limit(1)
    )
    if other is None or not await allowed:
        return ModelAgainstModel(set_a_id=set_id, set_b_id=None, dice=None, only_in_a=[])
    pair = {"set_a": set_id, "set_b": other}
    async with shared_reads(connection) as reads:
        measured = reads.start(reads.connection.execute(MODEL_AREAS, pair))
        apart = reads.start(reads.connection.execute(ONLY_IN_A, pair))
    areas = measured.result().one()
    found = engine.dice(engine.Areas("", "", areas.ai, areas.consensus, areas.overlap))
    only = [region_code(number) for (number,) in apart.result()]
    return ModelAgainstModel(
        set_a_id=set_id,
        set_b_id=other,
        dice=None if found is None else round(found, 4),
        only_in_a=only,
    )


def pair_agreement(first: str, second: str) -> Literal["same", "split", "unsure"]:
    if DecisionValue.UNSURE in (first, second):
        return "unsure"
    return "same" if first == second else "split"


def regions_only(values: Mapping[tuple[str, int], str]) -> dict[int, str]:
    return {number: value for (kind, number), value in values.items() if kind == REGION}


async def reviewer_agreement(
    connection: AsyncConnection,
    row: Any,
    sight: Awaitable[ReviewerSight],
    shown: Awaitable[AiShown],
) -> SlideReviewers:
    submitted = await submitted_reviewers(connection, row.task_id, row.slide_id)
    sees = await sight
    pair = [person for person in submitted if sees(row.slide_id, person)][:2]
    if len(pair) < 2 or not (await shown).claim:
        return SlideReviewers(user_ids=[], kappa=None, objects=[])
    async with shared_reads(connection) as reads:
        given = [
            reads.start(values_of(reads.connection, row.task_id, row.slide_id, person))
            for person in pair
        ]
    first, second = (regions_only(values.result()) for values in given)
    shared = sorted(first.keys() & second.keys())
    return SlideReviewers(
        user_ids=pair,
        kappa=engine.cohen([first[n] for n in shared], [second[n] for n in shared]),
        objects=[
            ReviewerObjectAgreement(
                object=region_code(n), agreement=pair_agreement(first[n], second[n])
            )
            for n in shared
        ],
    )


@router.get(
    "/slides/{slide_id}/result-stats",
    operation_id="getSlideResultStats",
    **require(Permission.SEE_SLIDES),
)
async def get_slide_result_stats(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> SlideResultStats:
    row = await task_slide(connection, principal, task_id, slide_id)
    set_id = row.result_set_id
    async with shared_reads(connection) as reads:
        shared = reads.connection
        hidden = reads.start(ai_hidden_on(shared, principal, row.project_id, slide_id))
        locks = reads.start(ai_shown_on(shared, principal, row.project_id, slide_id))
        sight = reads.start(reviewer_sight(shared, principal, row.project_id, task_id))

        async def ai_seen() -> bool:
            return not await hidden

        async def claims_seen() -> bool:
            return not await hidden and (await locks).claim

        agreement = reads.start(reviewer_agreement(shared, row, sight, locks))
        measured = (
            None
            if set_id is None
            else (
                reads.start(counts_of(shared, set_id)),
                reads.start(
                    ai_against_reviewed(shared, row, set_id, sight, reads.start(claims_seen()))
                ),
                reads.start(model_against_model(shared, row, set_id, reads.start(ai_seen()))),
            )
        )
    shown, reviewers = locks.result(), agreement.result()
    if measured is None or hidden.result():
        return SlideResultStats(
            task_id=task_id,
            slide_id=slide_id,
            object_count=0,
            class_counts=[],
            score_bins=[0] * BINS,
            ai_vs_reviewed=AiAgainstReviewed(dice=None, cells_agree_percent=None, objects=[]),
            model_vs_model=ModelAgainstModel(set_a_id=None, set_b_id=None, dice=None, only_in_a=[]),
            reviewers=reviewers,
        )
    counted, against, models = measured
    total, classes, bins = counted.result()
    if not shown.confidence:
        bins = [0] * BINS
    return SlideResultStats(
        task_id=task_id,
        slide_id=slide_id,
        object_count=total,
        class_counts=classes if shown.claim else [],
        score_bins=bins,
        ai_vs_reviewed=against.result(),
        model_vs_model=models.result(),
        reviewers=reviewers,
    )
