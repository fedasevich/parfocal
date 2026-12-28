import uuid
from typing import Annotated

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator
from sqlalchemy import ARRAY, Uuid, bindparam, select, text, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.ai_run_names import among
from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.folders import (
    FOLDER_SLIDE_ORDER,
    FolderDetail,
    FolderNotFoundError,
    SlideDetail,
    folder_detail,
)
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import database_scope
from parfocal_api.problems import BadRequestError, ConflictError, NotFoundError
from parfocal_api.projects import require_open_project, require_owner
from parfocal_api.tables import folders, slides

Stain = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
SlideLabel = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


PLACE_SLIDES = text(
    "UPDATE slides SET position = given.place - 1 "
    "FROM unnest(:ids) WITH ORDINALITY AS given(id, place) WHERE slides.id = given.id"
).bindparams(bindparam("ids", type_=ARRAY(Uuid())))


class SlideDetailsChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stain: Stain | None = None
    label: SlideLabel | None = None

    @field_validator("stain", "label")
    @classmethod
    def present(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("Give a value or leave the field out")
        return value


class SlideOrder(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slide_ids: Annotated[list[uuid.UUID], Field(max_length=500)]


class SlideLabelTakenError(ConflictError):
    code = "slide-label-taken"
    title = "Another slide in this folder already has this label"


class SlideOutsideFolderError(BadRequestError):
    code = "slide-outside-folder"
    title = "Every slide in the order must belong to this folder, once"


router = APIRouter(tags=["slides"])


async def require_free_label(
    connection: AsyncConnection,
    slide_id: uuid.UUID,
    project_id: uuid.UUID,
    folder_id: uuid.UUID | None,
    label: str,
) -> None:
    same_place = (
        slides.c.folder_id == folder_id
        if folder_id is not None
        else (slides.c.project_id == project_id) & slides.c.folder_id.is_(None)
    )
    taken = await connection.scalar(
        select(slides.c.id).where(
            same_place,
            slides.c.label == label,
            slides.c.id != slide_id,
            slides.c.deleted_at.is_(None),
        )
    )
    if taken is not None:
        raise SlideLabelTakenError


@router.patch(
    "/api/slides/{slide_id}",
    operation_id="changeSlideDetails",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def change_slide_details(
    slide_id: uuid.UUID,
    change: SlideDetailsChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> SlideDetail:
    slide = (
        await connection.execute(
            select(slides).where(slides.c.id == slide_id, slides.c.deleted_at.is_(None))
        )
    ).one_or_none()
    if slide is None:
        raise NotFoundError("Slide not found")
    await require_open_project(connection, slide.project_id)
    await require_owner(connection, principal, slide.project_id)
    given = change.model_dump(include=change.model_fields_set)
    if "label" in given:
        await require_free_label(
            connection, slide_id, slide.project_id, slide.folder_id, given["label"]
        )
    changed = {name: value for name, value in given.items() if getattr(slide, name) != value}
    if changed:
        await connection.execute(update(slides).where(slides.c.id == slide_id).values(**changed))
        await record(
            connection,
            actor_of(principal),
            AuditAction.SLIDE_DETAILS_CHANGED,
            AuditTarget.SLIDE,
            slide_id,
            tenant_id=database_scope(principal).tenant_id,
            details={"fields": sorted(changed)},
        )
    row = (await connection.execute(select(slides).where(slides.c.id == slide_id))).one()
    return SlideDetail(
        id=row.id,
        label=row.label,
        barcode=row.barcode,
        stain=row.stain,
    )


@router.put(
    "/api/projects/{project_id}/folders/{folder_id}/slide-order",
    operation_id="reorderFolderSlides",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def reorder_folder_slides(
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    order: SlideOrder,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> FolderDetail:
    found = await connection.scalar(
        select(folders.c.id).where(
            folders.c.id == folder_id,
            folders.c.project_id == project_id,
            folders.c.deleted_at.is_(None),
        )
    )
    if found is None:
        raise FolderNotFoundError
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    current = list(
        (
            await connection.scalars(
                select(slides.c.id)
                .where(slides.c.folder_id == folder_id, slides.c.deleted_at.is_(None))
                .order_by(*FOLDER_SLIDE_ORDER)
            )
        ).all()
    )
    listed = order.slide_ids
    if len(set(listed)) != len(listed) or not set(listed) <= set(current):
        raise SlideOutsideFolderError
    ordered = [*listed, *(slide for slide in current if slide not in set(listed))]
    await connection.execute(
        select(slides.c.id)
        .where(among(slides.c.id, ordered))
        .order_by(slides.c.id)
        .with_for_update(key_share=True)
    )
    await connection.execute(PLACE_SLIDES, {"ids": ordered})
    await record(
        connection,
        actor_of(principal),
        AuditAction.FOLDER_SLIDES_REORDERED,
        AuditTarget.FOLDER,
        folder_id,
        tenant_id=database_scope(principal).tenant_id,
        details={
            "slides": len(ordered),
            "moved": sum(a != b for a, b in zip(current, ordered, strict=True)),
        },
    )
    return await folder_detail(connection, principal, project_id, folder_id)
