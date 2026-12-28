import uuid
from collections.abc import Sequence
from datetime import datetime
from enum import StrEnum
from typing import Any

from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel
from sqlalchemy import Integer, String, Uuid, bindparam, func, select, text, update
from sqlalchemy.dialects.postgresql import ARRAY, insert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.auth import SignedInAt, require_fresh_sign_in
from parfocal_api.blind_first import announce_visibility, seen_by
from parfocal_api.check_options import requires_all_checked
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.problems import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ProblemError,
)
from parfocal_api.project_access import role_in, slides_read
from parfocal_api.projects import ProjectArchivedError
from parfocal_api.realtime import RealtimeClient
from parfocal_api.review_locks import claim_task
from parfocal_api.review_order import CheckState, check_counts, unchecked_by_slide
from parfocal_api.reviewed_layer import rows_of_task, task_slide
from parfocal_api.tables import (
    ProjectRole,
    annotations,
    evaluation_changes,
    evaluation_versions,
    review_assignments,
    review_task_slides,
    review_tasks,
    threads,
)
from parfocal_api.task_kinds import annotate_only


class LayerChange(StrEnum):
    ADDED = "added"
    EDITED = "edited"
    DELETED = "deleted"
    RUN_ADDED = "added a run"


class CheckDraft(BaseModel):
    nothing_to_mark: bool = False


class ExpertCheck(BaseModel):
    user_id: uuid.UUID
    checked_at: datetime | None
    nothing_to_mark: bool


class CheckProgress(BaseModel):
    scope: int
    checked: int
    unchecked: int
    confirmed: int
    edited: int
    deleted: int


def progress_of(counts: dict[CheckState, int] | None) -> CheckProgress | None:
    if counts is None:
        return None
    unchecked = counts[CheckState.UNCHECKED]
    total = sum(counts.values())
    return CheckProgress(
        scope=total,
        checked=total - unchecked,
        unchecked=unchecked,
        confirmed=counts[CheckState.CONFIRMED],
        edited=counts[CheckState.EDITED],
        deleted=counts[CheckState.DELETED],
    )


class AnnotateSlideStatus(BaseModel):
    task_id: uuid.UUID
    slide_id: uuid.UUID
    experts: list[ExpertCheck]
    signed_off_at: datetime | None
    signed_off_by_user_id: uuid.UUID | None
    open_threads: int
    unchecked_objects: int
    all_checked_required: bool
    check_progress: CheckProgress | None


class SlideStatusRefusal(BaseModel):
    status: int
    code: str
    title: str


class ListedSlideStatus(BaseModel):
    slide_id: uuid.UUID
    status: AnnotateSlideStatus | None
    refused: SlideStatusRefusal | None


class NotAssignedExpertError(ForbiddenError):
    code = "not-assigned"
    title = "Only an expert assigned to this slide does that"


class OwnersOnlyError(ForbiddenError):
    code = "project-owners-only"
    title = "Only an owner of this project does that"


class SlideSignedOffError(ConflictError):
    code = "slide-signed-off"
    title = "This slide is signed off. Only a project owner changes it, with a reason"


class SlideAlreadySignedOffError(ConflictError):
    code = "slide-already-signed-off"
    title = "This slide is already signed off"


class AlreadyCheckedError(ConflictError):
    code = "already-checked"
    title = "You already checked this slide"


class NotCheckedError(ConflictError):
    code = "not-checked"
    title = "You have not checked this slide"


class LayerNotEmptyError(ConflictError):
    code = "layer-not-empty"
    title = "The shared layer has objects on this slide, so mark it checked instead"


class ExpertsUncheckedError(ConflictError):
    code = "experts-unchecked"
    title = "Some assigned experts have not checked this slide"


class ObjectsUncheckedError(ConflictError):
    code = "objects-unchecked"
    title = "Some AI objects in the check scope are not checked yet"


class ReasonNeededError(BadRequestError):
    code = "reason-needed"
    title = "Give a reason for a change to a signed-off slide"


router = APIRouter(prefix="/api/review-tasks/{task_id}/slides/{slide_id}", tags=["review-tasks"])
task_router = APIRouter(prefix="/api/review-tasks/{task_id}", tags=["review-tasks"])


def user_of(principal: Principal) -> uuid.UUID | None:
    return principal.user_id if isinstance(principal, MemberPrincipal) else None


async def annotate_slide(
    connection: AsyncConnection, principal: Principal, task_id: uuid.UUID, slide_id: uuid.UUID
) -> Any:
    row = await task_slide(connection, principal, task_id, slide_id)
    annotate_only(row.kind)
    return row


async def task_slides_read(
    connection: AsyncConnection, principal: Principal, task_id: uuid.UUID
) -> list[Any]:
    rows = (
        await connection.execute(rows_of_task(task_id).order_by(review_task_slides.c.position))
    ).all()
    if rows:
        slide_ids = [row.slide_id for row in rows]
        read = await slides_read(connection, principal, rows[0].project_id, slide_ids)
        if read:
            return [row for row in rows if row.slide_id in read]
    raise NotFoundError("Task slide not found")


async def is_owner(connection: AsyncConnection, principal: Principal, row: Any) -> bool:
    return await role_in(connection, principal, row.project_id) is ProjectRole.OWNER


def writable(row: Any) -> None:
    if row.archived_at is not None:
        raise ProjectArchivedError


async def experts_of(
    connection: AsyncConnection, task_id: uuid.UUID, slide_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[ExpertCheck]]:
    rows = await connection.execute(
        select(
            review_assignments.c.slide_id,
            review_assignments.c.user_id,
            review_assignments.c.submitted_at,
            review_assignments.c.nothing_to_mark,
        )
        .where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.slide_id.in_(slide_ids),
            review_assignments.c.released_at.is_(None),
        )
        .order_by(review_assignments.c.assigned_at, review_assignments.c.user_id)
    )
    found: dict[uuid.UUID, list[ExpertCheck]] = {}
    for row in rows:
        found.setdefault(row.slide_id, []).append(
            ExpertCheck(
                user_id=row.user_id,
                checked_at=row.submitted_at,
                nothing_to_mark=row.nothing_to_mark,
            )
        )
    return found


async def check_options_of(connection: AsyncConnection, task_id: uuid.UUID) -> Any:
    return await connection.scalar(
        select(review_tasks.c.check_options).where(review_tasks.c.id == task_id)
    )


async def statuses_of(
    connection: AsyncConnection, task_id: uuid.UUID, slide_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, AnnotateSlideStatus | ProblemError]:
    signed = {
        row.slide_id: row
        for row in await connection.execute(
            select(
                review_task_slides.c.slide_id,
                review_task_slides.c.signed_off_at,
                review_task_slides.c.signed_off_by_user_id,
            ).where(
                review_task_slides.c.task_id == task_id,
                review_task_slides.c.slide_id.in_(slide_ids),
            )
        )
    }
    unresolved = await connection.execute(
        select(threads.c.slide_id, func.count())
        .where(
            threads.c.task_id == task_id,
            threads.c.slide_id.in_(slide_ids),
            threads.c.resolved_at.is_(None),
        )
        .group_by(threads.c.slide_id)
    )
    open_threads = dict(unresolved.tuples().all())
    required = requires_all_checked(await check_options_of(connection, task_id))
    experts = await experts_of(connection, task_id, slide_ids)
    counted = [
        slide_id for slide_id in slide_ids if required and signed[slide_id].signed_off_at is None
    ]
    unchecked: dict[uuid.UUID, int] = {}
    refused: ProblemError | None = None
    if counted:
        try:
            unchecked = await unchecked_by_slide(connection, task_id, counted)
        except ProblemError as error:
            refused = error
    progress = await check_counts(connection, task_id, slide_ids)
    return {
        slide_id: refused
        if refused is not None and slide_id in counted
        else AnnotateSlideStatus(
            task_id=task_id,
            slide_id=slide_id,
            experts=experts.get(slide_id, []),
            signed_off_at=signed[slide_id].signed_off_at,
            signed_off_by_user_id=signed[slide_id].signed_off_by_user_id,
            open_threads=open_threads.get(slide_id, 0),
            unchecked_objects=unchecked.get(slide_id, 0),
            all_checked_required=required,
            check_progress=progress_of(progress.get(slide_id)),
        )
        for slide_id in slide_ids
    }


async def status_of(
    connection: AsyncConnection, task_id: uuid.UUID, slide_id: uuid.UUID
) -> AnnotateSlideStatus:
    status = (await statuses_of(connection, task_id, [slide_id]))[slide_id]
    if isinstance(status, ProblemError):
        raise status
    return status


def listed_status(
    slide_id: uuid.UUID, status: AnnotateSlideStatus | ProblemError
) -> ListedSlideStatus:
    if isinstance(status, ProblemError):
        refused = SlideStatusRefusal(status=status.status, code=status.code, title=status.title)
        return ListedSlideStatus(slide_id=slide_id, status=None, refused=refused)
    return ListedSlideStatus(slide_id=slide_id, status=status, refused=None)


async def my_check(connection: AsyncConnection, principal: Principal, row: Any) -> Any:
    found = (
        await connection.execute(
            select(review_assignments.c.submitted_at).where(
                review_assignments.c.task_id == row.task_id,
                review_assignments.c.slide_id == row.slide_id,
                review_assignments.c.user_id == user_of(principal),
                review_assignments.c.released_at.is_(None),
            )
        )
    ).one_or_none()
    if found is None:
        raise NotAssignedExpertError
    if row.slide_signed_off_at is not None:
        raise SlideSignedOffError
    writable(row)
    return found


async def layer_has_objects(connection: AsyncConnection, principal: Principal, row: Any) -> bool:
    live = select(annotations.c.id).where(
        annotations.c.task_id == row.task_id,
        annotations.c.slide_id == row.slide_id,
        annotations.c.deleted_at.is_(None),
        *seen_by(row.blind_first, principal),
    )
    return bool(await connection.scalar(select(live.exists())))


async def mark(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    checked: bool,
    nothing_to_mark: bool = False,
) -> None:
    await connection.execute(
        update(review_assignments)
        .where(
            review_assignments.c.task_id == row.task_id,
            review_assignments.c.slide_id == row.slide_id,
            review_assignments.c.user_id == user_of(principal),
        )
        .values(
            submitted_at=func.now() if checked else None,
            nothing_to_mark=nothing_to_mark,
        )
    )
    await record(
        connection,
        actor_of(principal),
        AuditAction.TASK_SLIDE_CHECKED if checked else AuditAction.TASK_SLIDE_UNCHECKED,
        AuditTarget.REVIEW_TASK,
        row.task_id,
        tenant_id=row.tenant_id,
        details={"slide_id": str(row.slide_id), "nothing_to_mark": nothing_to_mark},
    )


@router.get(
    "/check-status",
    operation_id="getAnnotateSlideStatus",
    **require(Permission.SEE_SLIDES),
)
async def get_annotate_slide_status(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> AnnotateSlideStatus:
    await annotate_slide(connection, principal, task_id, slide_id)
    return await status_of(connection, task_id, slide_id)


@task_router.get(
    "/check-statuses",
    operation_id="listAnnotateSlideStatuses",
    **require(Permission.SEE_SLIDES),
)
async def list_annotate_slide_statuses(
    task_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> list[ListedSlideStatus]:
    rows = await task_slides_read(connection, principal, task_id)
    annotate_only(rows[0].kind)
    slide_ids = [row.slide_id for row in rows]
    found = await statuses_of(connection, task_id, slide_ids)
    return [listed_status(slide_id, found[slide_id]) for slide_id in slide_ids]


@router.post("/check", operation_id="checkAnnotateSlide", **require(Permission.REVIEW, write=True))
async def check_annotate_slide(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
    draft: CheckDraft | None = None,
) -> AnnotateSlideStatus:
    await claim_task(connection, task_id)
    row = await annotate_slide(connection, principal, task_id, slide_id)
    current = await my_check(connection, principal, row)
    if current.submitted_at is not None:
        raise AlreadyCheckedError
    nothing_to_mark = (draft or CheckDraft()).nothing_to_mark
    if nothing_to_mark and await layer_has_objects(connection, principal, row):
        raise LayerNotEmptyError
    await mark(connection, principal, row, True, nothing_to_mark)
    announce_visibility(background, live, row, user_of(principal))
    return await status_of(connection, task_id, slide_id)


@router.post(
    "/uncheck", operation_id="uncheckAnnotateSlide", **require(Permission.REVIEW, write=True)
)
async def uncheck_annotate_slide(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
) -> AnnotateSlideStatus:
    await claim_task(connection, task_id)
    row = await annotate_slide(connection, principal, task_id, slide_id)
    current = await my_check(connection, principal, row)
    if current.submitted_at is None:
        raise NotCheckedError
    await mark(connection, principal, row, False)
    announce_visibility(background, live, row, user_of(principal))
    return await status_of(connection, task_id, slide_id)


@router.post(
    "/sign-off",
    operation_id="signOffAnnotateSlide",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def sign_off_annotate_slide(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    signed_in: SignedInAt,
) -> AnnotateSlideStatus:
    await claim_task(connection, task_id)
    row = await annotate_slide(connection, principal, task_id, slide_id)
    if not await is_owner(connection, principal, row):
        raise OwnersOnlyError
    if row.slide_signed_off_at is not None:
        raise SlideAlreadySignedOffError
    before = await status_of(connection, task_id, slide_id)
    if not before.experts or any(expert.checked_at is None for expert in before.experts):
        raise ExpertsUncheckedError
    if before.all_checked_required and before.unchecked_objects:
        raise ObjectsUncheckedError
    writable(row)
    require_fresh_sign_in(signed_in)
    await connection.execute(
        update(review_task_slides)
        .where(review_task_slides.c.task_id == task_id, review_task_slides.c.slide_id == slide_id)
        .values(signed_off_at=func.now(), signed_off_by_user_id=user_of(principal))
    )
    await record(
        connection,
        actor_of(principal),
        AuditAction.TASK_SLIDE_SIGNED_OFF,
        AuditTarget.REVIEW_TASK,
        task_id,
        tenant_id=row.tenant_id,
        details={"slide_id": str(slide_id), "open_threads": before.open_threads},
    )
    return await status_of(connection, task_id, slide_id)


async def owner_change_allowed(
    connection: AsyncConnection, principal: Principal, row: Any, reason: str | None
) -> bool:
    if row.slide_signed_off_at is None:
        return False
    if not await is_owner(connection, principal, row):
        raise SlideSignedOffError
    if reason is None or not reason.strip():
        raise ReasonNeededError
    writable(row)
    return True


async def log_layer_change(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    object_code: str,
    change: LayerChange,
    reason: str,
) -> None:
    version = await connection.scalar(
        select(func.max(evaluation_versions.c.number)).where(
            evaluation_versions.c.task_id == row.task_id,
            evaluation_versions.c.signed_at.is_not(None),
        )
    )
    await connection.execute(
        insert(evaluation_changes).values(
            tenant_id=row.tenant_id,
            task_id=row.task_id,
            version=version or 1,
            slide_id=row.slide_id,
            object_id=object_code,
            change=change.value,
            reason=reason.strip(),
            changed_by_user_id=user_of(principal),
        )
    )


LOG_LAYER_CHANGES = text(
    "INSERT INTO evaluation_changes "
    "(tenant_id, task_id, version, slide_id, object_id, change, reason, changed_by_user_id) "
    "SELECT :tenant_id, :task_id, :version, :slide_id, object_id, change, :reason, :user_id "
    "FROM unnest(:object_ids, :changes) AS given(object_id, change)"
).bindparams(
    bindparam("tenant_id", type_=Uuid()),
    bindparam("task_id", type_=Uuid()),
    bindparam("version", type_=Integer()),
    bindparam("slide_id", type_=Uuid()),
    bindparam("reason", type_=String()),
    bindparam("user_id", type_=Uuid()),
    bindparam("object_ids", type_=ARRAY(String())),
    bindparam("changes", type_=ARRAY(String())),
)


async def log_layer_changes(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    changes: Sequence[tuple[str, LayerChange]],
    reason: str,
) -> None:
    version = await connection.scalar(
        select(func.max(evaluation_versions.c.number)).where(
            evaluation_versions.c.task_id == row.task_id,
            evaluation_versions.c.signed_at.is_not(None),
        )
    )
    await connection.execute(
        LOG_LAYER_CHANGES,
        {
            "tenant_id": row.tenant_id,
            "task_id": row.task_id,
            "version": version or 1,
            "slide_id": row.slide_id,
            "reason": reason.strip(),
            "user_id": user_of(principal),
            "object_ids": [code for code, _ in changes],
            "changes": [change.value for _, change in changes],
        },
    )
