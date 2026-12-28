import uuid
from collections.abc import Sequence
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter
from pydantic import AfterValidator, BaseModel, ConfigDict, StringConstraints
from sqlalchemy import (
    ARRAY,
    ScalarSelect,
    String,
    Uuid,
    bindparam,
    exists,
    func,
    or_,
    select,
    text,
    update,
)
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.permissions import Grant, Permission, require
from parfocal_api.principals import Principal, database_scope
from parfocal_api.problems import ConflictError, NotFoundError
from parfocal_api.project_access import (
    assigned_slides,
    project_grant,
    readable,
    reads_whole,
)
from parfocal_api.projects import require_open_project, require_owner
from parfocal_api.slide_ingest import LABEL_LENGTH
from parfocal_api.tables import folders, review_task_slides, review_tasks, slides, uploads
from parfocal_common.object_ids import LOOSE_FOLDER

PLACE_FOLDERS = text(
    "UPDATE folders SET position = given.place "
    "FROM unnest(:ids) WITH ORDINALITY AS given(id, place) WHERE folders.id = given.id"
).bindparams(bindparam("ids", type_=ARRAY(Uuid())))

LOOSEN_SLIDES = text(
    "UPDATE slides SET folder_id = NULL, position = NULL, label = given.label, "
    "updated_at = now() "
    "FROM unnest(:ids, :labels) AS given(id, label) WHERE slides.id = given.id"
).bindparams(bindparam("ids", type_=ARRAY(Uuid())), bindparam("labels", type_=ARRAY(String())))


def not_the_loose_marker(name: str) -> str:
    if name == LOOSE_FOLDER:
        raise ValueError("~ stands for slides outside a folder and cannot be a folder name")
    return name


FolderName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=100),
    AfterValidator(not_the_loose_marker),
]


class FolderDraft(BaseModel):
    name: FolderName


class FolderRename(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: FolderName


class FolderOrder(BaseModel):
    model_config = ConfigDict(extra="forbid")

    folder_ids: list[uuid.UUID]


class FolderStart(BaseModel):
    model_config = ConfigDict(extra="forbid")

    starts_collapsed: bool


class FolderStartState(BaseModel):
    id: uuid.UUID
    starts_collapsed: bool


class FolderDeleted(BaseModel):
    id: uuid.UUID
    slides_moved: int


class SlideDetail(BaseModel):
    id: uuid.UUID
    label: str
    barcode: str | None
    stain: str


class FolderDetail(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    name: str
    slides: list[SlideDetail]


class FolderNotFoundError(NotFoundError):
    code = "folder-not-found"
    title = "Folder not found"


class FolderNameTakenError(ConflictError):
    code = "folder-name-taken"
    title = "This folder name is already used in this project"


class FolderOrderStaleError(ConflictError):
    code = "folder-order-stale"
    title = "The folders changed. Reload the page and drag again"


class FolderHeldBySignedOffTaskError(ConflictError):
    code = "task-signed-off"
    title = "A signed-off task holds a slide in this folder. An owner can reopen it"


router = APIRouter(prefix="/api/projects/{project_id}/folders", tags=["folders"])

FOLDER_SLIDE_ORDER = (
    slides.c.position.asc().nulls_last(),
    slides.c.created_at,
    slides.c.label,
    slides.c.id,
)


def next_folder_position(project_id: uuid.UUID) -> ScalarSelect[int]:
    return (
        select(func.coalesce(func.max(folders.c.position), 0) + 1)
        .where(folders.c.project_id == project_id)
        .scalar_subquery()
    )


async def require_free_folder_name(
    connection: AsyncConnection,
    project_id: uuid.UUID,
    name: str,
    *,
    exclude_id: uuid.UUID | None = None,
) -> str:
    criteria = [
        folders.c.project_id == project_id,
        folders.c.name == name,
        folders.c.deleted_at.is_(None),
    ]
    if exclude_id is not None:
        criteria.append(folders.c.id != exclude_id)
    taken = await connection.scalar(select(exists().where(*criteria)))
    if taken:
        raise FolderNameTakenError
    return name


async def require_no_signed_off_slides(
    connection: AsyncConnection, slide_ids: Sequence[uuid.UUID]
) -> None:
    if not slide_ids:
        return
    held = (
        await connection.execute(
            select(
                review_tasks.c.id,
                review_tasks.c.signed_off_at,
                review_task_slides.c.signed_off_at.label("slide_signed_off_at"),
            )
            .join(review_tasks, review_tasks.c.id == review_task_slides.c.task_id)
            .where(review_task_slides.c.slide_id.in_(slide_ids))
            .order_by(review_tasks.c.id, review_task_slides.c.slide_id)
            .with_for_update()
        )
    ).all()
    if any(row.signed_off_at is not None or row.slide_signed_off_at is not None for row in held):
        raise FolderHeldBySignedOffTaskError


def next_free_label(label: str, taken: set[str]) -> str:
    if label not in taken:
        return label
    number = 2
    while True:
        suffix = f" ({number})"
        candidate = f"{label[: LABEL_LENGTH - len(suffix)]}{suffix}"
        if candidate not in taken:
            return candidate
        number += 1


@router.get("/{folder_id}", operation_id="getFolder", **require(Permission.SEE_SLIDES))
async def get_folder(
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> FolderDetail:
    return await folder_detail(connection, principal, project_id, folder_id)


async def folder_detail(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
) -> FolderDetail:
    row = (
        await connection.execute(
            select(folders).where(
                folders.c.id == folder_id,
                folders.c.project_id == project_id,
                folders.c.deleted_at.is_(None),
            )
        )
    ).one_or_none()
    if row is None:
        raise FolderNotFoundError
    in_folder = select(slides).where(slides.c.folder_id == folder_id, slides.c.deleted_at.is_(None))
    grant = await project_grant(connection, principal, project_id, Permission.SEE_SLIDES)
    if not reads_whole(grant):
        in_folder = in_folder.where(slides.c.id.in_(assigned_slides(principal)))
        if grant is not Grant.ASSIGNED or not await connection.scalar(select(in_folder.exists())):
            raise FolderNotFoundError
    slide_rows = (await connection.execute(in_folder.order_by(*FOLDER_SLIDE_ORDER))).all()
    return FolderDetail(
        id=row.id,
        project_id=row.project_id,
        name=row.name,
        slides=[
            SlideDetail(
                id=slide.id,
                label=slide.label,
                barcode=slide.barcode,
                stain=slide.stain,
            )
            for slide in slide_rows
        ],
    )


class FolderSummary(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    name: str
    created_at: datetime


@router.get("", operation_id="listFolders", **require(Permission.SEE_SLIDES))
async def list_folders(
    project_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> list[FolderSummary]:
    with_task_slides = folders.c.id.in_(
        select(slides.c.folder_id).where(slides.c.id.in_(assigned_slides(principal)))
    )
    statement = select(folders).where(
        folders.c.deleted_at.is_(None),
        folders.c.project_id == project_id,
        or_(readable(principal, folders.c.project_id), with_task_slides),
    )
    rows = await connection.execute(
        statement.order_by(folders.c.position, folders.c.name_lower, folders.c.id)
    )
    return [
        FolderSummary(
            id=row.id, project_id=row.project_id, name=row.name, created_at=row.created_at
        )
        for row in rows
    ]


@router.put(
    "/order",
    operation_id="orderFolders",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def order_folders(
    project_id: uuid.UUID,
    order: FolderOrder,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> FolderOrder:
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    live = set(
        (
            await connection.scalars(
                select(folders.c.id)
                .where(folders.c.project_id == project_id, folders.c.deleted_at.is_(None))
                .order_by(folders.c.id)
                .with_for_update()
            )
        ).all()
    )
    if len(order.folder_ids) != len(live) or set(order.folder_ids) != live:
        raise FolderOrderStaleError
    await connection.execute(PLACE_FOLDERS, {"ids": order.folder_ids})
    return order


@router.put(
    "/{folder_id}/start",
    operation_id="setFolderStart",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def set_folder_start(
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    start: FolderStart,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> FolderStartState:
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    changed = await connection.scalar(
        update(folders)
        .where(
            folders.c.id == folder_id,
            folders.c.project_id == project_id,
            folders.c.deleted_at.is_(None),
        )
        .values(starts_collapsed=start.starts_collapsed)
        .returning(folders.c.id)
    )
    if changed is None:
        raise FolderNotFoundError
    return FolderStartState(id=folder_id, starts_collapsed=start.starts_collapsed)


@router.patch(
    "/{folder_id}",
    operation_id="renameFolder",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def rename_folder(
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    change: FolderRename,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> FolderDetail:
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    row = (
        await connection.execute(
            select(folders)
            .where(
                folders.c.id == folder_id,
                folders.c.project_id == project_id,
                folders.c.deleted_at.is_(None),
            )
            .with_for_update()
        )
    ).one_or_none()
    if row is None:
        raise FolderNotFoundError
    await require_free_folder_name(connection, project_id, change.name, exclude_id=folder_id)
    slide_ids = list(
        (
            await connection.scalars(
                select(slides.c.id)
                .where(slides.c.folder_id == folder_id, slides.c.deleted_at.is_(None))
                .order_by(slides.c.id)
                .with_for_update()
            )
        ).all()
    )
    await require_no_signed_off_slides(connection, slide_ids)
    if change.name != row.name:
        await connection.execute(
            update(folders)
            .where(folders.c.id == folder_id)
            .values(name=change.name, updated_at=func.now())
        )
        await record(
            connection,
            actor_of(principal),
            AuditAction.FOLDER_RENAMED,
            AuditTarget.FOLDER,
            folder_id,
            tenant_id=database_scope(principal).tenant_id,
            details={"old_name": row.name, "new_name": change.name},
        )
    return await folder_detail(connection, principal, project_id, folder_id)


@router.delete(
    "/{folder_id}",
    operation_id="deleteFolder",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def delete_folder(
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> FolderDeleted:
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    row = (
        await connection.execute(
            select(folders)
            .where(
                folders.c.id == folder_id,
                folders.c.project_id == project_id,
                folders.c.deleted_at.is_(None),
            )
            .with_for_update()
        )
    ).one_or_none()
    if row is None:
        raise FolderNotFoundError
    slide_rows = (
        await connection.execute(
            select(slides.c.id, slides.c.label)
            .where(slides.c.folder_id == folder_id, slides.c.deleted_at.is_(None))
            .order_by(*FOLDER_SLIDE_ORDER)
            .with_for_update()
        )
    ).all()
    await require_no_signed_off_slides(connection, [slide.id for slide in slide_rows])
    if slide_rows:
        taken = set(
            (
                await connection.scalars(
                    select(slides.c.label)
                    .where(
                        slides.c.project_id == project_id,
                        slides.c.folder_id.is_(None),
                        slides.c.deleted_at.is_(None),
                    )
                    .order_by(slides.c.id)
                    .with_for_update()
                )
            ).all()
        )
        direct = [slide for slide in slide_rows if slide.label not in taken]
        clashing = [slide for slide in slide_rows if slide.label in taken]
        moved = {slide.id: slide.label for slide in direct}
        taken.update(moved.values())
        for slide in clashing:
            moved[slide.id] = next_free_label(slide.label, taken)
            taken.add(moved[slide.id])
        await connection.execute(
            LOOSEN_SLIDES, {"ids": list(moved), "labels": list(moved.values())}
        )
    await connection.execute(
        update(uploads).where(uploads.c.folder_id == folder_id).values(folder_id=None)
    )
    await connection.execute(
        update(folders)
        .where(folders.c.id == folder_id)
        .values(deleted_at=func.now(), updated_at=func.now())
    )
    await record(
        connection,
        actor_of(principal),
        AuditAction.FOLDER_DELETED,
        AuditTarget.FOLDER,
        folder_id,
        tenant_id=database_scope(principal).tenant_id,
        details={"name": row.name, "slides_moved": len(slide_rows)},
    )
    return FolderDeleted(id=folder_id, slides_moved=len(slide_rows))
