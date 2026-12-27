import uuid
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Request, Response
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import case, delete, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.count_settings import CountSettings
from parfocal_api.drawn_sources import drawn_sets
from parfocal_api.notifications import deliver_after_commit
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.problems import BadRequestError, ConflictError
from parfocal_api.projects import ProjectArchivedError, owned, row_of
from parfocal_api.realtime import RealtimeClient
from parfocal_api.review_order import Results, store_order
from parfocal_api.review_tasks import (
    MAX_SLIDES,
    ReviewTaskDetail,
    SlideSet,
    TaskDraft,
    audit,
    by_least_sure,
    check_reviewers,
    code_of,
    detail_of,
    ordering_scopes,
    sets_for,
    slides_named,
    task_row,
)
from parfocal_api.tables import (
    NotificationKind,
    TaskKind,
    TaskSplit,
    review_assignments,
    review_decisions,
    review_order,
    review_task_slides,
    review_tasks,
)
from parfocal_api.task_changes import (
    NotOnTaskError,
    UnknownTaskSlideError,
    changeable_task,
    live_rows,
    person_of,
    slide_worked_on,
    started_slides,
)
from parfocal_api.task_notices import iso, told
from parfocal_api.task_scope import scope_of, scopes_of
from parfocal_api.worklist_events import announce_worklist, task_people

router = APIRouter(prefix="/api/review-tasks", tags=["review-tasks"])


class TaskSlidesAdd(BaseModel):
    slide_ids: Annotated[list[uuid.UUID], Field(min_length=1, max_length=MAX_SLIDES)]
    result_sets: Annotated[list[SlideSet], Field(max_length=MAX_SLIDES)] = []
    model_name: str | None = None
    drawn_slide_ids: Annotated[list[uuid.UUID], Field(max_length=MAX_SLIDES)] = []


class TaskSlideOrder(BaseModel):
    slide_ids: Annotated[list[uuid.UUID], Field(min_length=1, max_length=MAX_SLIDES)]


class TaskDeletion(BaseModel):
    decisions: int
    reviewers: int
    slides: int


class SlideAlreadyOnTaskError(ConflictError):
    code = "slide-already-on-task"
    title = "One of these slides is already on this task"


class ReviewerStartedError(ConflictError):
    code = "reviewer-started"
    title = "This reviewer has started slides of this task, so they stay. Reassign the rest instead"


class SlidesNeedReviewerError(ConflictError):
    code = "slides-need-reviewer"
    title = "Removing this reviewer would leave slides with nobody. Reassign them first"


class SlideHasDecisionsError(ConflictError):
    code = "slide-has-decisions"
    title = "This slide already has decisions, so it stays in the task"


class LastSlideError(ConflictError):
    code = "last-slide"
    title = "A task keeps at least one slide"


class LastReviewerError(ConflictError):
    code = "last-reviewer"
    title = "A task keeps at least one reviewer"


async def removable_project(
    connection: AsyncConnection, principal: Principal, project_id: uuid.UUID
) -> Any:
    if isinstance(principal, MemberPrincipal) and principal.admin_rights:
        return await row_of(connection, project_id)
    return await owned(connection, principal, project_id)


async def decision_count(connection: AsyncConnection, task_id: uuid.UUID) -> int:
    return int(
        await connection.scalar(
            select(func.count())
            .select_from(review_decisions)
            .where(review_decisions.c.task_id == task_id)
        )
        or 0
    )


@router.get(
    "/{task_id}/deletion",
    operation_id="getReviewTaskDeletion",
    **require(Permission.EDIT_PROJECTS),
)
async def get_review_task_deletion(
    task_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> TaskDeletion:
    row = await task_row(connection, task_id)
    await removable_project(connection, principal, row.project_id)
    return await deletion_of(connection, task_id)


async def deletion_of(connection: AsyncConnection, task_id: uuid.UUID) -> TaskDeletion:
    slides = await connection.scalar(
        select(func.count())
        .select_from(review_task_slides)
        .where(review_task_slides.c.task_id == task_id)
    )
    reviewers = await connection.scalar(
        select(func.count(func.distinct(review_assignments.c.user_id))).where(
            review_assignments.c.task_id == task_id, review_assignments.c.released_at.is_(None)
        )
    )
    return TaskDeletion(
        decisions=await decision_count(connection, task_id),
        reviewers=int(reviewers or 0),
        slides=int(slides or 0),
    )


@router.delete(
    "/{task_id}",
    operation_id="deleteReviewTask",
    status_code=204,
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def delete_review_task(
    task_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
) -> Response:
    row = await task_row(connection, task_id)
    project = await removable_project(connection, principal, row.project_id)
    if project.archived_at is not None:
        raise ProjectArchivedError
    removed = await deletion_of(connection, task_id)
    people = await task_people(connection, task_id)
    await connection.execute(
        update(review_tasks).where(review_tasks.c.id == task_id).values(archived_at=func.now())
    )
    await audit(
        connection,
        principal,
        AuditAction.TASK_DELETED,
        row.tenant_id,
        task_id,
        {
            "code": code_of(row.number),
            "decisions": removed.decisions,
            "reviewers": removed.reviewers,
            "slides": removed.slides,
            "signed_off": row.signed_off_at is not None,
        },
    )
    announce_worklist(background, live, row.tenant_id, people, task=task_id)
    return Response(status_code=204)


@router.delete(
    "/{task_id}/reviewers/{user_id}",
    operation_id="removeTaskReviewer",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def remove_task_reviewer(
    task_id: uuid.UUID,
    user_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
) -> ReviewTaskDetail:
    row = await changeable_task(connection, principal, task_id)
    held = await live_rows(connection, task_id, user_id)
    if not held:
        raise NotOnTaskError
    if await started_slides(connection, task_id, user_id) or any(
        slide.submitted_at is not None for slide in held
    ):
        raise ReviewerStartedError
    others = set(
        await connection.scalars(
            select(review_assignments.c.user_id)
            .where(
                review_assignments.c.task_id == task_id,
                review_assignments.c.user_id != user_id,
                review_assignments.c.released_at.is_(None),
            )
            .distinct()
        )
    )
    if not others:
        raise LastReviewerError
    mine = [slide.slide_id for slide in held]
    covered = set(
        await connection.scalars(
            select(review_assignments.c.slide_id).where(
                review_assignments.c.task_id == task_id,
                review_assignments.c.slide_id.in_(mine),
                review_assignments.c.user_id != user_id,
                review_assignments.c.released_at.is_(None),
            )
        )
    )
    if covered != set(mine):
        raise SlidesNeedReviewerError
    name = await person_of(connection, user_id)
    await connection.execute(
        delete(review_assignments).where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.user_id == user_id,
        )
    )
    await audit(
        connection,
        principal,
        AuditAction.TASK_REVIEWER_REMOVED,
        row.tenant_id,
        task_id,
        {"reviewer": name, "slides": len(mine)},
    )
    announce_worklist(
        background,
        live,
        row.tenant_id,
        {user_id} | await task_people(connection, task_id),
        task=task_id,
    )
    return await detail_of(connection, principal, await task_row(connection, task_id), True)


@router.post(
    "/{task_id}/slides",
    operation_id="addTaskSlides",
    status_code=201,
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def add_task_slides(
    task_id: uuid.UUID,
    request: TaskSlidesAdd,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
    http: Request,
    background: BackgroundTasks,
    live: RealtimeClient,
) -> ReviewTaskDetail:
    row = await changeable_task(connection, principal, task_id)
    project = await owned(connection, principal, row.project_id)
    reviewers = list(
        await connection.scalars(
            select(review_assignments.c.user_id)
            .where(
                review_assignments.c.task_id == task_id, review_assignments.c.released_at.is_(None)
            )
            .distinct()
        )
    )
    if not reviewers:
        raise BadRequestError("This task has no reviewer to hand the slides to")
    try:
        draft = TaskDraft(
            name=row.name,
            kind=TaskKind(row.kind),
            count=(
                None
                if row.count_settings is None
                else CountSettings.model_validate(row.count_settings)
            ),
            slide_ids=request.slide_ids,
            result_sets=request.result_sets,
            model_name=request.model_name,
            drawn_slide_ids=request.drawn_slide_ids,
            reviewer_ids=reviewers,
            split=TaskSplit.EVERYONE,
            scope=scope_of(row),
            extra_scopes=scopes_of(row)[1:],
        )
    except ValidationError as error:
        raise BadRequestError(str(error.errors()[0]["msg"])) from error
    new = await slides_named(connection, row.project_id, draft)
    present = set(
        await connection.scalars(
            select(review_task_slides.c.slide_id).where(review_task_slides.c.task_id == task_id)
        )
    )
    if present & {slide.id for slide in new}:
        raise SlideAlreadyOnTaskError
    drawn = await drawn_sets(
        connection, project, [slide.id for slide in new], draft.drawn_slide_ids, principal
    )
    picked = await sets_for(connection, new, draft, drawn)
    await check_reviewers(connection, row.project_id, reviewers)
    start = int(
        await connection.scalar(
            select(func.coalesce(func.max(review_task_slides.c.position), -1) + 1).where(
                review_task_slides.c.task_id == task_id
            )
        )
        or 0
    )
    await connection.execute(
        insert(review_task_slides),
        [
            {
                "tenant_id": row.tenant_id,
                "project_id": row.project_id,
                "task_id": task_id,
                "slide_id": slide.id,
                "position": start + offset,
                "kind": row.kind,
                "result_set_id": picked.get(slide.id),
            }
            for offset, slide in enumerate(new)
        ],
    )
    await connection.execute(
        insert(review_assignments),
        [
            {
                "tenant_id": row.tenant_id,
                "task_id": task_id,
                "slide_id": slide.id,
                "user_id": user,
            }
            for slide in new
            for user in reviewers
        ],
    )
    changed = await task_row(connection, task_id)
    scopes = ordering_scopes(changed)
    ordered = [slide.id for slide in new if slide.id in picked]
    if scopes and ordered:
        seed = changed.scope_seed or 0
        await store_order(
            connection,
            results,
            row.tenant_id,
            row.project_id,
            task_id,
            scopes,
            {slide_id: [picked[slide_id]] for slide_id in ordered},
            dict.fromkeys(ordered, seed),
            by_least_sure(changed),
        )
    await told(
        connection,
        row,
        reviewers,
        NotificationKind.TASK_ASSIGNED,
        {"slides": len(new), "due_on": iso(row.due_on)},
    )
    await audit(
        connection,
        principal,
        AuditAction.TASK_SLIDES_ADDED,
        row.tenant_id,
        task_id,
        {"slides": len(new), "reviewers": len(reviewers)},
    )
    background.add_task(deliver_after_commit, http.app, row.tenant_id)
    announce_worklist(
        background, live, row.tenant_id, await task_people(connection, task_id), task=task_id
    )
    return await detail_of(connection, principal, await task_row(connection, task_id), True)


@router.delete(
    "/{task_id}/slides/{slide_id}",
    operation_id="removeTaskSlide",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def remove_task_slide(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
) -> ReviewTaskDetail:
    row = await changeable_task(connection, principal, task_id)
    present = list(
        await connection.scalars(
            select(review_task_slides.c.slide_id).where(review_task_slides.c.task_id == task_id)
        )
    )
    if slide_id not in present:
        raise UnknownTaskSlideError
    if len(present) == 1:
        raise LastSlideError
    if await slide_worked_on(connection, task_id, slide_id):
        raise SlideHasDecisionsError
    people = await task_people(connection, task_id)
    await connection.execute(
        delete(review_assignments).where(
            review_assignments.c.task_id == task_id, review_assignments.c.slide_id == slide_id
        )
    )
    await connection.execute(
        delete(review_order).where(
            review_order.c.task_id == task_id, review_order.c.slide_id == slide_id
        )
    )
    await connection.execute(
        delete(review_task_slides).where(
            review_task_slides.c.task_id == task_id, review_task_slides.c.slide_id == slide_id
        )
    )
    await audit(
        connection,
        principal,
        AuditAction.TASK_SLIDE_REMOVED,
        row.tenant_id,
        task_id,
        {"slides": 1},
    )
    announce_worklist(background, live, row.tenant_id, people, task=task_id)
    return await detail_of(connection, principal, await task_row(connection, task_id), True)


@router.put(
    "/{task_id}/slide-order",
    operation_id="reorderTaskSlides",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def reorder_task_slides(
    task_id: uuid.UUID,
    order: TaskSlideOrder,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
) -> ReviewTaskDetail:
    row = await changeable_task(connection, principal, task_id)
    present = list(
        await connection.scalars(
            select(review_task_slides.c.slide_id)
            .where(review_task_slides.c.task_id == task_id)
            .order_by(review_task_slides.c.position)
        )
    )
    if len(set(order.slide_ids)) != len(order.slide_ids) or set(order.slide_ids) != set(present):
        raise BadRequestError("The order must list every slide of the task exactly once")
    if order.slide_ids != present:
        await connection.execute(
            update(review_task_slides)
            .where(review_task_slides.c.task_id == task_id)
            .values(position=-review_task_slides.c.position - 1)
        )
        await connection.execute(
            update(review_task_slides)
            .where(review_task_slides.c.task_id == task_id)
            .values(
                position=case(
                    {slide: index for index, slide in enumerate(order.slide_ids)},
                    value=review_task_slides.c.slide_id,
                )
            )
        )
        await audit(
            connection,
            principal,
            AuditAction.TASK_SLIDES_REORDERED,
            row.tenant_id,
            task_id,
            {"slides": len(order.slide_ids)},
        )
        announce_worklist(
            background, live, row.tenant_id, await task_people(connection, task_id), task=task_id
        )
    return await detail_of(connection, principal, await task_row(connection, task_id), True)
