import uuid
from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.permissions import Grant, Permission, require
from parfocal_api.principals import Principal
from parfocal_api.problems import NotFoundError
from parfocal_api.project_access import (
    assigned_slides,
    project_grant,
    readable,
    reads_whole,
)
from parfocal_api.tables import folders, slides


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


router = APIRouter(prefix="/api/projects/{project_id}/folders", tags=["folders"])

FOLDER_SLIDE_ORDER = (
    slides.c.position.asc().nulls_last(),
    slides.c.created_at,
    slides.c.label,
    slides.c.id,
)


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
    rows = await connection.execute(statement.order_by(folders.c.created_at))
    return [
        FolderSummary(
            id=row.id, project_id=row.project_id, name=row.name, created_at=row.created_at
        )
        for row in rows
    ]
