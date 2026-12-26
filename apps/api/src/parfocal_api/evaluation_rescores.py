import uuid
from datetime import datetime
from types import SimpleNamespace
from typing import Annotated, Any

from fastapi import APIRouter
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import func, insert, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.check_options import UncheckedExport
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.evaluation import (
    UNCLASSIFIED,
    ClassMetrics,
    EvaluationHiddenError,
    added_objects,
    ai_objects,
    class_names,
    metrics,
)
from parfocal_api.evaluation_rates import IntervalOut, RateOut, interval_out, rate
from parfocal_api.evaluation_versions import (
    last_signed,
    result_set_of,
    reviewers_of,
    stored_evaluation,
    user_of,
    versions_of,
)
from parfocal_api.final_layers import (
    NotABuildableTaskError,
    TaskNotSignedOffError,
    build_final_layer,
    current_layers,
    status_of,
)
from parfocal_api.permissions import Permission, require
from parfocal_api.problems import ConflictError, NotFoundError
from parfocal_api.projects import ProjectArchivedError, owned
from parfocal_api.review_locks import claim_task
from parfocal_api.review_order import Results
from parfocal_api.review_tasks import readable_task
from parfocal_api.tables import (
    ResultStatus,
    TaskKind,
    evaluation_rescores,
    result_sets,
    review_task_slides,
    slides,
)
from parfocal_api.training_exports import Letters, ai_shapes, slide_objects
from parfocal_common import evaluation as counting
from parfocal_common import rescore as engine
from parfocal_common.agreement import BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED

type RescoreNote = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


class RescoreDraft(BaseModel):
    result_set_ids: Annotated[list[uuid.UUID], Field(min_length=1, max_length=500)]
    note: RescoreNote = ""


class RescoreClass(BaseModel):
    kind: str
    class_name: str
    true_positives: int
    false_positives: int
    false_negatives: int
    precision: RateOut
    recall: RateOut
    f1: float | None = None
    f1_interval: IntervalOut | None = None


class Rescore(BaseModel):
    number: int
    task_id: uuid.UUID
    note: str
    result_set_name: str
    model_version: str | None
    original_name: str
    match_iou: float
    match_distance_um: float
    task_version: int
    final_build: int
    slides: int
    scores: list[RescoreClass]
    original: list[ClassMetrics]
    created_by_user_id: uuid.UUID | None
    created_at: datetime
    bootstrap_seed: int = BOOTSTRAP_SEED
    bootstrap_resamples: int = BOOTSTRAP_RESAMPLES


class UnknownResultSetError(ConflictError):
    code = "rescore-result-set-unusable"
    title = "Score only ready result sets of this project, one per slide of the task"


class SlideScaleMissingError(ConflictError):
    code = "slide-scale-missing"
    title = "A slide without microns per pixel cannot be scored by cell distance"


router = APIRouter(prefix="/api/review-tasks/{task_id}/rescores", tags=["review-tasks"])


def item_of(shape: Any, names: dict[uuid.UUID, str]) -> engine.Item:
    name = names.get(shape.class_id) if shape.class_id else None
    return engine.Item(shape.kind.value, name or shape.class_name or UNCLASSIFIED, shape.geometry)


def as_class(score: engine.ClassScore) -> RescoreClass:
    return RescoreClass(
        kind=score.kind,
        class_name=score.class_name,
        true_positives=score.true_positives,
        false_positives=score.false_positives,
        false_negatives=score.false_negatives,
        precision=rate(score.precision),
        recall=rate(score.recall),
        f1=score.f1,
        f1_interval=interval_out(score.f1_interval),
    )


def as_rescore(row: Any) -> Rescore:
    return Rescore(
        number=row.number,
        task_id=row.task_id,
        note=row.note,
        result_set_name=row.result_set_name,
        model_version=row.model_version,
        original_name=row.original_name,
        match_iou=row.match_iou,
        match_distance_um=row.match_distance_um,
        task_version=row.task_version,
        final_build=row.final_build,
        slides=row.slides,
        scores=[RescoreClass.model_validate(item) for item in row.scores],
        original=[ClassMetrics.model_validate(item) for item in row.original],
        created_by_user_id=row.created_by_user_id,
        created_at=row.created_at,
    )


async def chosen_sets(
    connection: AsyncConnection, task: Any, ids: list[uuid.UUID]
) -> dict[uuid.UUID, Any]:
    rows = (
        await connection.execute(
            select(result_sets)
            .where(result_sets.c.id.in_(ids))
            .where(result_sets.c.project_id == task.project_id)
            .where(result_sets.c.status == ResultStatus.READY)
        )
    ).all()
    in_task = set(
        (
            await connection.execute(
                select(review_task_slides.c.slide_id).where(review_task_slides.c.task_id == task.id)
            )
        ).scalars()
    )
    by_slide = {row.slide_id: row for row in rows}
    if len(set(ids)) != len(ids) or len(rows) != len(ids) or len(by_slide) != len(rows):
        raise UnknownResultSetError
    if not set(by_slide) <= in_task:
        raise UnknownResultSetError
    return by_slide


async def slide_sides(
    connection: AsyncConnection,
    results: Results,
    task: Any,
    finals: dict[uuid.UUID, Any],
    by_slide: dict[uuid.UUID, Any],
    names: dict[uuid.UUID, str],
) -> list[engine.SlideSides]:
    originals = {
        row.slide_id: row.result_set_id
        for row in await connection.execute(
            select(review_task_slides.c.slide_id, review_task_slides.c.result_set_id).where(
                review_task_slides.c.task_id == task.id
            )
        )
    }
    scales = {
        row.id: row.mpp_x
        for row in await connection.execute(
            select(slides.c.id, slides.c.mpp_x).where(slides.c.id.in_(list(by_slide)))
        )
    }
    letters = Letters(await reviewers_of(connection, task.id))
    sides: list[engine.SlideSides] = []
    for slide_id, new_set in sorted(by_slide.items(), key=lambda pair: str(pair[0])):
        if scales.get(slide_id) is None or slide_id not in finals:
            raise SlideScaleMissingError
        found = await slide_objects(
            connection,
            results,
            SimpleNamespace(slide_id=slide_id, result_set_id=originals[slide_id]),
            letters,
            UncheckedExport.LEAVE_OUT,
            finals[slide_id],
        )
        scored = await ai_shapes(connection, results, new_set.id)
        sides.append(
            engine.SlideSides(
                slide=str(slide_id),
                reference=[item_of(shape, names) for shape in found.shapes],
                scored=[item_of(shape, names) for shape in scored.values()],
                ignored=[item_of(shape, names) for shape in found.skipped],
                microns_per_pixel=scales[slide_id],
            )
        )
    return sides


async def classes_on(
    connection: AsyncConnection,
    results: Results,
    task_id: uuid.UUID,
    names: dict[uuid.UUID, str],
    slide_ids: set[uuid.UUID],
) -> list[ClassMetrics]:
    wanted = {str(slide_id) for slide_id in slide_ids}
    objects = await ai_objects(connection, task_id, names, results)
    added, _ = await added_objects(connection, task_id, names)
    table = counting.confusion(
        [item for item in objects if item.slide in wanted],
        [item for item in added if item.slide in wanted],
    )
    return [metrics(kind, name, counts) for (kind, name), counts in sorted(table.items())]


@router.post(
    "",
    operation_id="rescoreAgainstFinalLayer",
    status_code=201,
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def rescore_against_final_layer(
    task_id: uuid.UUID,
    draft: RescoreDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> Rescore:
    await claim_task(connection, task_id)
    task, whole = await readable_task(connection, principal, task_id)
    if not whole:
        raise EvaluationHiddenError
    if task.kind != TaskKind.REVIEW:
        raise NotABuildableTaskError
    project = await owned(connection, principal, task.project_id)
    if project.archived_at is not None:
        raise ProjectArchivedError
    if task.signed_off_at is None:
        raise TaskNotSignedOffError
    by_slide = await chosen_sets(connection, task, draft.result_set_ids)
    status = await status_of(connection, task)
    if status is None or not status.current:
        await build_final_layer(connection, task, principal)
    finals = await current_layers(connection, task)
    names = await class_names(connection, task.project_id)
    sides = await slide_sides(connection, results, task, finals, by_slide, names)
    scores = engine.rescore(
        sides, engine.Thresholds(iou=project.match_iou, distance_um=project.match_distance_um)
    )
    versions = await versions_of(connection, task_id)
    signed = last_signed(versions)
    original = [] if signed is None else stored_evaluation(signed).classes
    slides = await connection.scalar(
        select(func.count()).where(review_task_slides.c.task_id == task_id)
    )
    if len(by_slide) != slides:
        original = await classes_on(connection, results, task_id, names, set(by_slide))
    number = 1 + (
        await connection.scalar(
            select(func.coalesce(func.max(evaluation_rescores.c.number), 0)).where(
                evaluation_rescores.c.task_id == task_id
            )
        )
        or 0
    )
    chosen = list(by_slide.values())
    row = (
        await connection.execute(
            insert(evaluation_rescores)
            .values(
                tenant_id=task.tenant_id,
                project_id=task.project_id,
                task_id=task_id,
                number=number,
                note=draft.note,
                result_set_ids=[item.id for item in chosen],
                result_set_name=", ".join(dict.fromkeys(item.name for item in chosen)),
                model_version=", ".join(
                    dict.fromkeys(item.model_version for item in chosen if item.model_version)
                )
                or None,
                original_name=(await result_set_of(connection, task)).name,
                match_iou=project.match_iou,
                match_distance_um=project.match_distance_um,
                task_version=next(iter(finals.values())).task_version,
                final_build=next(iter(finals.values())).build,
                slides=len(chosen),
                scores=[as_class(score).model_dump(mode="json") for score in scores],
                original=[item.model_dump(mode="json") for item in original],
                created_by_user_id=user_of(principal),
            )
            .returning(evaluation_rescores)
        )
    ).one()
    await record(
        connection,
        actor_of(principal),
        AuditAction.REVIEW_RESCORED,
        AuditTarget.REVIEW_TASK,
        task_id,
        tenant_id=task.tenant_id,
        details={"number": number, "slides": len(chosen), "result_sets": len(chosen)},
    )
    return as_rescore(row)


@router.get("", operation_id="listRescores", **require(Permission.SEE_SLIDES))
async def list_rescores(
    task_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> list[Rescore]:
    _, whole = await readable_task(connection, principal, task_id)
    if not whole:
        raise EvaluationHiddenError
    rows = await connection.execute(
        select(evaluation_rescores)
        .where(evaluation_rescores.c.task_id == task_id)
        .order_by(evaluation_rescores.c.number.desc())
    )
    return [as_rescore(row) for row in rows]


@router.get("/{number}", operation_id="getRescore", **require(Permission.SEE_SLIDES))
async def get_rescore(
    task_id: uuid.UUID, number: int, principal: CurrentPrincipal, connection: TenantConnection
) -> Rescore:
    _, whole = await readable_task(connection, principal, task_id)
    if not whole:
        raise EvaluationHiddenError
    row = (
        await connection.execute(
            select(evaluation_rescores).where(
                evaluation_rescores.c.task_id == task_id, evaluation_rescores.c.number == number
            )
        )
    ).one_or_none()
    if row is None:
        raise NotFoundError("Re-score not found")
    return as_rescore(row)
