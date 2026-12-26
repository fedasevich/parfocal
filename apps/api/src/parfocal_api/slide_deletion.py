import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal, database_scope
from parfocal_api.problems import ConflictError, NotFoundError
from parfocal_api.projects import require_open_project, require_owner
from parfocal_api.realtime import RealtimeClient
from parfocal_api.review_tasks import audit as audit_task
from parfocal_api.review_tasks import code_of
from parfocal_api.slide_details import require_free_label
from parfocal_api.tables import (
    folders,
    jobs,
    review_assignments,
    review_order,
    review_task_slides,
    review_tasks,
    slides,
    threads,
)
from parfocal_api.task_changes import slide_worked_on
from parfocal_api.worklist_events import announce_worklist, task_people
from parfocal_common.jobs import ALLOWED_FROM, JobControl, move
from parfocal_common.model_runs import model_runs

KEPT_FOR = timedelta(days=30)
MAX_SELECTION = 500


class SlideSelection(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slide_ids: Annotated[list[uuid.UUID], Field(min_length=1, max_length=MAX_SELECTION)]


class TaskRef(BaseModel):
    id: uuid.UUID
    code: str
    name: str


class SlideDeletionPreview(BaseModel):
    slides: int
    tasks: list[TaskRef]


class SlidesDeleted(BaseModel):
    slide_ids: list[uuid.UUID]
    removed_from_tasks: list[TaskRef]


class SlidesRestored(BaseModel):
    slide_ids: list[uuid.UUID]


class DeletedSlide(BaseModel):
    id: uuid.UUID
    label: str
    stain: str
    folder_name: str | None
    deleted_at: datetime


class SlideHasWorkError(ConflictError):
    code = "slide-in-task-with-decisions"
    title = "This slide is in a task with decisions"


class TaskWouldBeEmptyError(ConflictError):
    code = "task-would-be-empty"
    title = "This would leave a task with no slides"


class SignedOffTaskHoldsSlideError(ConflictError):
    code = "task-signed-off"
    title = "A signed-off task holds this slide"


class DeletedTooLongAgoError(ConflictError):
    code = "slide-no-longer-kept"
    title = "This slide was deleted more than 30 days ago and can no longer be restored"


router = APIRouter(prefix="/api/projects/{project_id}/slides", tags=["slides"])


@dataclass(frozen=True)
class Plan:
    rows: list[Any]
    tasks: dict[uuid.UUID, Any]
    held: dict[uuid.UUID, list[uuid.UUID]]


def ref_of(task: Any) -> TaskRef:
    return TaskRef(id=task.id, code=code_of(task.number), name=task.name)


async def project_slides(
    connection: AsyncConnection,
    project_id: uuid.UUID,
    slide_ids: list[uuid.UUID],
    *,
    deleted: bool,
) -> list[Any]:
    wanted = list(dict.fromkeys(slide_ids))
    rows = (
        await connection.execute(
            select(slides)
            .where(
                slides.c.project_id == project_id,
                slides.c.id.in_(wanted),
                slides.c.deleted_at.is_not(None) if deleted else slides.c.deleted_at.is_(None),
            )
            .order_by(slides.c.created_at, slides.c.id)
            .with_for_update()
        )
    ).all()
    if len(rows) != len(wanted):
        raise NotFoundError("Slide not found")
    return list(rows)


@dataclass(frozen=True)
class Departure:
    verb: str
    remedy: str


DELETING = Departure(
    "deleted", "Its decisions keep it there, so delete the task first if the slide must go."
)
MOVING = Departure(
    "moved", "Its decisions keep it there, so delete the task first if the slide must move."
)


async def plan_departures(
    connection: AsyncConnection, rows: list[Any], departure: Departure
) -> Plan:
    chosen = {row.id: row for row in rows}
    holdings = (
        await connection.execute(
            select(
                review_tasks.c.id,
                review_tasks.c.number,
                review_tasks.c.name,
                review_tasks.c.signed_off_at,
                review_task_slides.c.slide_id,
                review_task_slides.c.signed_off_at.label("slide_signed_off_at"),
            )
            .join(review_tasks, review_tasks.c.id == review_task_slides.c.task_id)
            .where(review_task_slides.c.slide_id.in_(list(chosen)))
            .order_by(review_tasks.c.number, review_tasks.c.id)
        )
    ).all()
    tasks: dict[uuid.UUID, Any] = {}
    held: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for holding in holdings:
        label = chosen[holding.slide_id].label
        code = code_of(holding.number)
        if holding.signed_off_at is not None or holding.slide_signed_off_at is not None:
            raise SignedOffTaskHoldsSlideError(
                f"{label} is in task {code}, which is signed off, so it cannot be "
                f"{departure.verb}. An owner can reopen the task first."
            )
        if await slide_worked_on(connection, holding.id, holding.slide_id):
            raise SlideHasWorkError(
                f"{label} already has decisions in task {code}, so it cannot be "
                f"{departure.verb}. {departure.remedy}"
            )
        tasks[holding.id] = holding
        held[holding.id].append(holding.slide_id)
    for task_id, leaving in held.items():
        kept = await connection.scalar(
            select(func.count())
            .select_from(review_task_slides)
            .where(
                review_task_slides.c.task_id == task_id,
                review_task_slides.c.slide_id.not_in(leaving),
            )
        )
        if not kept:
            raise TaskWouldBeEmptyError(
                f"Task {code_of(tasks[task_id].number)} would be left with no slides. "
                "Add another slide to it or delete the task first."
            )
    return Plan(rows, tasks, dict(held))


async def plan_deletion(
    connection: AsyncConnection, project_id: uuid.UUID, slide_ids: list[uuid.UUID]
) -> Plan:
    rows = await project_slides(connection, project_id, slide_ids, deleted=False)
    return await plan_departures(connection, rows, DELETING)


async def leave_tasks(
    connection: AsyncConnection,
    principal: Principal,
    background: BackgroundTasks,
    live: RealtimeClient,
    plan: Plan,
    because: str,
) -> None:
    tenant_id = database_scope(principal).tenant_id
    for task_id, leaving in plan.held.items():
        people = await task_people(connection, task_id)
        await connection.execute(
            update(threads)
            .where(threads.c.task_id == task_id, threads.c.slide_id.in_(leaving))
            .values(task_id=None)
        )
        for table in (review_assignments, review_order, review_task_slides):
            await connection.execute(
                delete(table).where(table.c.task_id == task_id, table.c.slide_id.in_(leaving))
            )
        if tenant_id is not None:
            await audit_task(
                connection,
                principal,
                AuditAction.TASK_SLIDE_REMOVED,
                tenant_id,
                task_id,
                {"slides": len(leaving), "because": because},
            )
            announce_worklist(background, live, tenant_id, people, task=task_id)


@router.post(
    "/deletion-check",
    operation_id="previewSlideDeletion",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def preview_slide_deletion(
    project_id: uuid.UUID,
    selection: SlideSelection,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> SlideDeletionPreview:
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    plan = await plan_deletion(connection, project_id, selection.slide_ids)
    return SlideDeletionPreview(
        slides=len(plan.rows), tasks=[ref_of(task) for task in plan.tasks.values()]
    )


async def stop_runs_on(
    connection: AsyncConnection, principal: Principal, slide_ids: list[uuid.UUID]
) -> None:
    running = (
        await connection.execute(
            select(model_runs.c.job_id, model_runs.c.slide_id, model_runs.c.project_id)
            .join(jobs, jobs.c.id == model_runs.c.job_id)
            .where(
                model_runs.c.slide_id.in_(slide_ids),
                jobs.c.status.in_(list(ALLOWED_FROM[JobControl.CANCEL])),
            )
            .order_by(model_runs.c.job_id)
        )
    ).all()
    for run in running:
        moved = await move(connection, run.job_id, JobControl.CANCEL)
        if moved is None or moved.after is None:
            continue
        await record(
            connection,
            actor_of(principal),
            AuditAction.MODEL_RUN_CANCELLED,
            AuditTarget.MODEL_RUN,
            run.job_id,
            tenant_id=database_scope(principal).tenant_id,
            details={
                "project_id": str(run.project_id),
                "slide_id": str(run.slide_id),
                "from": moved.before.value,
                "to": moved.after.value,
                "because": "slide-deleted",
            },
        )


@router.post(
    "/delete",
    operation_id="deleteSlides",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def delete_slides(
    project_id: uuid.UUID,
    selection: SlideSelection,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
) -> SlidesDeleted:
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    plan = await plan_deletion(connection, project_id, selection.slide_ids)
    tenant_id = database_scope(principal).tenant_id
    await leave_tasks(connection, principal, background, live, plan, "slide-deleted")
    ids = [row.id for row in plan.rows]
    await connection.execute(
        update(slides)
        .where(slides.c.id.in_(ids))
        .values(deleted_at=func.now(), updated_at=func.now())
    )
    await stop_runs_on(connection, principal, ids)
    for row in plan.rows:
        await record(
            connection,
            actor_of(principal),
            AuditAction.SLIDE_DELETED,
            AuditTarget.SLIDE,
            row.id,
            tenant_id=tenant_id,
            details={
                "tasks": sum(row.id in leaving for leaving in plan.held.values()),
            },
        )
    return SlidesDeleted(
        slide_ids=ids, removed_from_tasks=[ref_of(task) for task in plan.tasks.values()]
    )


@router.post(
    "/restore",
    operation_id="restoreSlides",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def restore_slides(
    project_id: uuid.UUID,
    selection: SlideSelection,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> SlidesRestored:
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    wanted = list(dict.fromkeys(selection.slide_ids))
    deleted = {row.id: row for row in await deleted_in(connection, project_id, wanted)}
    live = await connection.scalars(
        select(slides.c.id).where(
            slides.c.project_id == project_id,
            slides.c.id.in_(wanted),
            slides.c.deleted_at.is_(None),
        )
    )
    if len(deleted) + len(list(live)) != len(wanted):
        raise NotFoundError("Slide not found")
    tenant_id = database_scope(principal).tenant_id
    for slide_id, row in deleted.items():
        if row.deleted_at < datetime.now(row.deleted_at.tzinfo) - KEPT_FOR:
            raise DeletedTooLongAgoError
        folder_id = row.folder_id
        if folder_id is not None:
            gone = await connection.scalar(
                select(folders.c.deleted_at).where(folders.c.id == folder_id)
            )
            folder_id = None if gone is not None else folder_id
        await require_free_label(connection, slide_id, project_id, folder_id, row.label)
        await connection.execute(
            update(slides)
            .where(slides.c.id == slide_id)
            .values(
                deleted_at=None,
                updated_at=func.now(),
                folder_id=folder_id,
                position=row.position if folder_id == row.folder_id else None,
            )
        )
        await record(
            connection,
            actor_of(principal),
            AuditAction.SLIDE_RESTORED,
            AuditTarget.SLIDE,
            slide_id,
            tenant_id=tenant_id,
            details={"left_folder": folder_id != row.folder_id},
        )
    return SlidesRestored(slide_ids=wanted)


async def deleted_in(
    connection: AsyncConnection, project_id: uuid.UUID, slide_ids: list[uuid.UUID]
) -> list[Any]:
    return list(
        (
            await connection.execute(
                select(slides)
                .where(
                    slides.c.project_id == project_id,
                    slides.c.id.in_(slide_ids),
                    slides.c.deleted_at.is_not(None),
                )
                .order_by(slides.c.deleted_at, slides.c.id)
                .with_for_update()
            )
        ).all()
    )


@router.get(
    "/deleted",
    operation_id="listDeletedSlides",
    **require(Permission.EDIT_PROJECTS),
)
async def list_deleted_slides(
    project_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> list[DeletedSlide]:
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    rows = await connection.execute(
        select(
            slides.c.id,
            slides.c.label,
            slides.c.stain,
            slides.c.deleted_at,
            folders.c.name.label("folder_name"),
        )
        .outerjoin(folders, (folders.c.id == slides.c.folder_id) & folders.c.deleted_at.is_(None))
        .where(
            slides.c.project_id == project_id,
            slides.c.deleted_at.is_not(None),
            slides.c.deleted_at > func.now() - KEPT_FOR,
        )
        .order_by(slides.c.deleted_at.desc(), slides.c.label)
    )
    return [
        DeletedSlide(
            id=row.id,
            label=row.label,
            stain=row.stain,
            folder_name=row.folder_name,
            deleted_at=row.deleted_at,
        )
        for row in rows
    ]
