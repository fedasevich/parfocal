import uuid
from typing import Any

from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import database_scope
from parfocal_api.problems import BadRequestError, ConflictError
from parfocal_api.projects import require_open_project, require_owner
from parfocal_api.realtime import RealtimeClient
from parfocal_api.slide_deletion import (
    MOVING,
    Plan,
    SlideSelection,
    TaskRef,
    leave_tasks,
    plan_departures,
    project_slides,
    ref_of,
)
from parfocal_api.slide_details import require_free_label
from parfocal_api.tables import (
    annotations,
    model_runs,
    painted_maps,
    project_classes,
    result_set_classes,
    result_sets,
    slides,
    threads,
    uploads,
)

router = APIRouter(prefix="/api/projects/{project_id}/slides", tags=["slides"])


class SlideMoveRequest(SlideSelection):
    model_config = ConfigDict(extra="forbid")

    target_project_id: uuid.UUID


class SlideMovePreview(BaseModel):
    slides: int
    tasks: list[TaskRef]
    result_sets: int
    drawn_objects: int
    comments: int
    classes_without_match: list[str]


class SlidesMoved(BaseModel):
    slide_ids: list[uuid.UUID]
    target_project_id: uuid.UUID
    removed_from_tasks: list[TaskRef]


class SameProjectMoveError(BadRequestError):
    code = "move-within-project"
    title = "Pick a different project to move the slides to"


class MoveLabelTakenError(ConflictError):
    code = "slide-label-taken"
    title = "Another slide in the target project already has this label"


class MoveBarcodeTakenError(ConflictError):
    code = "slide-barcode-taken"
    title = "Another slide in the target project already has this barcode"


async def class_names(connection: AsyncConnection, project_id: uuid.UUID) -> dict[uuid.UUID, str]:
    rows = await connection.execute(
        select(project_classes.c.id, project_classes.c.name).where(
            project_classes.c.project_id == project_id
        )
    )
    return {row.id: row.name for row in rows}


async def class_map(
    connection: AsyncConnection,
    source_id: uuid.UUID,
    target_id: uuid.UUID,
    used: set[uuid.UUID],
) -> dict[uuid.UUID, uuid.UUID | None]:
    source = await class_names(connection, source_id)
    target = {name.lower(): key for key, name in (await class_names(connection, target_id)).items()}
    return {key: target.get(source[key].lower()) for key in used if key in source}


async def used_classes(connection: AsyncConnection, slide_ids: list[uuid.UUID]) -> set[uuid.UUID]:
    drawn = select(annotations.c.class_id).where(
        annotations.c.slide_id.in_(slide_ids), annotations.c.class_id.is_not(None)
    )
    imported = (
        select(result_set_classes.c.class_id)
        .join(result_sets, result_sets.c.id == result_set_classes.c.result_set_id)
        .where(result_sets.c.slide_id.in_(slide_ids), result_set_classes.c.class_id.is_not(None))
    )
    found: set[uuid.UUID] = set()
    for query in (drawn, imported):
        found.update(await connection.scalars(query))
    return found


async def plan_move(
    connection: AsyncConnection,
    principal: Any,
    project_id: uuid.UUID,
    target_id: uuid.UUID,
    slide_ids: list[uuid.UUID],
) -> Plan:
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    if target_id == project_id:
        raise SameProjectMoveError
    await require_open_project(connection, target_id)
    await require_owner(connection, principal, target_id)
    rows = await project_slides(connection, project_id, slide_ids, deleted=False)
    plan = await plan_departures(connection, rows, MOVING)
    seen: set[str] = set()
    for row in rows:
        if row.label in seen:
            raise MoveLabelTakenError(
                f"Two of the chosen slides are called {row.label}. Rename one of them first."
            )
        seen.add(row.label)
        try:
            await require_free_label(connection, row.id, target_id, None, row.label)
        except ConflictError as error:
            raise MoveLabelTakenError(
                f"The target project already has a slide called {row.label}. "
                "Rename one of them first."
            ) from error
    barcodes = [row.barcode for row in rows if row.barcode is not None]
    if barcodes:
        clash = await connection.scalar(
            select(slides.c.label).where(
                slides.c.project_id == target_id, slides.c.barcode.in_(barcodes)
            )
        )
        if clash is not None:
            raise MoveBarcodeTakenError(
                f"The target project already has a slide with the barcode of {clash}. "
                "Change one of the barcodes first."
            )
    return plan


async def count_of(connection: AsyncConnection, table: Any, ids: list[uuid.UUID]) -> int:
    query = select(func.count()).select_from(table).where(table.c.slide_id.in_(ids))
    if "deleted_at" in table.c:
        query = query.where(table.c.deleted_at.is_(None))
    return int(await connection.scalar(query) or 0)


@router.post(
    "/move-check",
    operation_id="previewSlideMove",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def preview_slide_move(
    project_id: uuid.UUID,
    request: SlideMoveRequest,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> SlideMovePreview:
    plan = await plan_move(
        connection, principal, project_id, request.target_project_id, request.slide_ids
    )
    ids = [row.id for row in plan.rows]
    mapping = await class_map(
        connection, project_id, request.target_project_id, await used_classes(connection, ids)
    )
    source = await class_names(connection, project_id)
    return SlideMovePreview(
        slides=len(ids),
        tasks=[ref_of(task) for task in plan.tasks.values()],
        result_sets=await count_of(connection, result_sets, ids),
        drawn_objects=await count_of(connection, annotations, ids),
        comments=await count_of(connection, threads, ids),
        classes_without_match=sorted(source[key] for key, new in mapping.items() if new is None),
    )


@router.post(
    "/move",
    operation_id="moveSlides",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def move_slides(
    project_id: uuid.UUID,
    request: SlideMoveRequest,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
) -> SlidesMoved:
    target_id = request.target_project_id
    plan = await plan_move(connection, principal, project_id, target_id, request.slide_ids)
    tenant_id = database_scope(principal).tenant_id
    await leave_tasks(connection, principal, background, live, plan, "slide-moved")
    ids = [row.id for row in plan.rows]
    mapping = await class_map(
        connection, project_id, target_id, await used_classes(connection, ids)
    )
    await connection.execute(text("SET CONSTRAINTS ALL DEFERRED"))
    await connection.execute(text("SELECT set_config('parfocal.slide_move', 'on', true)"))
    upload_ids = [row.upload_id for row in plan.rows if row.upload_id is not None]
    await connection.execute(
        update(uploads)
        .where(
            uploads.c.project_id == project_id,
            (uploads.c.id.in_(upload_ids))
            | (uploads.c.slide_id.in_(ids))
            | (uploads.c.slide_upload_id.in_(upload_ids)),
        )
        .values(project_id=target_id, folder_id=None)
    )
    await connection.execute(
        update(slides)
        .where(slides.c.id.in_(ids))
        .values(project_id=target_id, folder_id=None, position=None, updated_at=func.now())
    )
    set_ids = list(
        await connection.scalars(select(result_sets.c.id).where(result_sets.c.slide_id.in_(ids)))
    )
    await connection.execute(
        update(result_sets).where(result_sets.c.slide_id.in_(ids)).values(project_id=target_id)
    )
    await connection.execute(
        update(result_set_classes)
        .where(result_set_classes.c.result_set_id.in_(set_ids))
        .values(project_id=target_id)
    )
    await connection.execute(
        update(annotations).where(annotations.c.slide_id.in_(ids)).values(project_id=target_id)
    )
    await connection.execute(
        update(painted_maps).where(painted_maps.c.slide_id.in_(ids)).values(project_id=target_id)
    )
    await connection.execute(
        update(model_runs)
        .where(model_runs.c.slide_id.in_(ids))
        .values(project_id=target_id, task_id=None)
    )
    await connection.execute(
        update(threads).where(threads.c.slide_id.in_(ids)).values(project_id=target_id)
    )
    for old, new in mapping.items():
        await connection.execute(
            update(annotations)
            .where(annotations.c.slide_id.in_(ids), annotations.c.class_id == old)
            .values(class_id=new)
        )
        await connection.execute(
            update(result_set_classes)
            .where(
                result_set_classes.c.result_set_id.in_(set_ids),
                result_set_classes.c.class_id == old,
            )
            .values(class_id=new)
        )
    await connection.execute(text("SELECT set_config('parfocal.slide_move', 'off', true)"))
    await connection.execute(text("SET CONSTRAINTS ALL IMMEDIATE"))
    for row in plan.rows:
        await record(
            connection,
            actor_of(principal),
            AuditAction.SLIDE_MOVED,
            AuditTarget.SLIDE,
            row.id,
            tenant_id=tenant_id,
            details={
                "from_project_id": str(project_id),
                "to_project_id": str(target_id),
                "tasks": sum(row.id in leaving for leaving in plan.held.values()),
            },
        )
    for place, action, other in (
        (project_id, AuditAction.PROJECT_SLIDES_MOVED_OUT, target_id),
        (target_id, AuditAction.PROJECT_SLIDES_MOVED_IN, project_id),
    ):
        await record(
            connection,
            actor_of(principal),
            action,
            AuditTarget.PROJECT,
            place,
            tenant_id=tenant_id,
            details={"slides": len(ids), "other_project_id": str(other)},
        )
    return SlidesMoved(
        slide_ids=ids,
        target_project_id=target_id,
        removed_from_tasks=[ref_of(task) for task in plan.tasks.values()],
    )
