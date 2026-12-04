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
    require_reading,
)
from parfocal_api.tables import folders, slides


class SlideDetail(BaseModel):
    id: uuid.UUID
    label: str
    barcode: str | None
    stain: str


class CaseDetail(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    label: str
    slides: list[SlideDetail]


router = APIRouter(prefix="/api/cases", tags=["cases"])

CASE_SLIDE_ORDER = (
    slides.c.position.asc().nulls_last(),
    slides.c.created_at,
    slides.c.label,
    slides.c.id,
)


@router.get("/{case_id}", operation_id="getCase", **require(Permission.SEE_SLIDES))
async def get_case(
    case_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> CaseDetail:
    return await case_detail(connection, principal, case_id)


async def case_detail(
    connection: AsyncConnection,
    principal: Principal,
    case_id: uuid.UUID,
) -> CaseDetail:
    row = (
        await connection.execute(
            select(folders).where(folders.c.id == case_id, folders.c.deleted_at.is_(None))
        )
    ).one_or_none()
    if row is None:
        raise NotFoundError("Case not found")
    in_case = select(slides).where(slides.c.folder_id == case_id, slides.c.deleted_at.is_(None))
    grant = await project_grant(connection, principal, row.project_id, Permission.SEE_SLIDES)
    if not reads_whole(grant):
        in_case = in_case.where(slides.c.id.in_(assigned_slides(principal)))
        if grant is not Grant.ASSIGNED or not await connection.scalar(select(in_case.exists())):
            await require_reading(connection, principal, row.project_id, "Case not found")
    slide_rows = (await connection.execute(in_case.order_by(*CASE_SLIDE_ORDER))).all()
    return CaseDetail(
        id=row.id,
        project_id=row.project_id,
        label=row.name,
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


class CaseSummary(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    label: str
    created_at: datetime


@router.get("", operation_id="listCases", **require(Permission.SEE_SLIDES))
async def list_cases(
    principal: CurrentPrincipal,
    connection: TenantConnection,
    project_id: uuid.UUID | None = None,
) -> list[CaseSummary]:
    with_task_slides = folders.c.id.in_(
        select(slides.c.folder_id).where(slides.c.id.in_(assigned_slides(principal)))
    )
    statement = select(folders).where(
        folders.c.deleted_at.is_(None),
        or_(readable(principal, folders.c.project_id), with_task_slides),
    )
    if project_id is not None:
        statement = statement.where(folders.c.project_id == project_id)
    rows = await connection.execute(statement.order_by(folders.c.created_at))
    return [
        CaseSummary(id=row.id, project_id=row.project_id, label=row.name, created_at=row.created_at)
        for row in rows
    ]
