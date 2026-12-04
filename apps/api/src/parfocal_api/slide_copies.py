import uuid
from pathlib import PurePosixPath
from typing import Annotated, Any

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, insert, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.context import CurrentPrincipal, Store, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import MemberPrincipal, Principal, database_scope
from parfocal_api.problems import BadRequestError, NotFoundError
from parfocal_api.projects import require_open_project, require_owner
from parfocal_api.slide_ingest import free_label, taken_labels
from parfocal_api.tables import CaseSource, cases, projects, slides
from parfocal_common.ingest import slide_prefix
from parfocal_common.object_store import ObjectStore

MAX_COPIES = 20
COPY_PART_BYTES = 1024**3
COPIED_LABEL = "Slide"

router = APIRouter(prefix="/api/projects/{project_id}/slide-copies", tags=["slides"])


class SlideCopyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slide_ids: Annotated[list[uuid.UUID], Field(min_length=1, max_length=MAX_COPIES)]


class SlideCopy(BaseModel):
    source_slide_id: uuid.UUID
    slide_id: uuid.UUID
    case_id: uuid.UUID | None
    case_label: str | None


class SlideCopies(BaseModel):
    copies: list[SlideCopy]


class SameProjectError(BadRequestError):
    code = "copy-within-project"
    title = "A slide is copied only into another project"


class SlideNotReadyError(BadRequestError):
    code = "slide-not-ready"
    title = "Only a slide that finished processing can be copied"


async def source_of(
    connection: AsyncConnection, principal: Principal, slide_id: uuid.UUID, target: uuid.UUID
) -> Any:
    row = (
        await connection.execute(
            select(slides, cases.c.label.label("source_case_label"))
            .join(projects, projects.c.id == slides.c.project_id)
            .outerjoin(
                cases,
                (cases.c.id == slides.c.case_id) & cases.c.deleted_at.is_(None),
            )
            .where(
                slides.c.id == slide_id,
                slides.c.deleted_at.is_(None),
                projects.c.deleted_at.is_(None),
            )
        )
    ).one_or_none()
    if row is None:
        raise NotFoundError("Slide not found")
    await require_owner(connection, principal, row.project_id)
    if row.project_id == target:
        raise SameProjectError
    if row.original_key is None or row.published_at is None:
        raise SlideNotReadyError
    return row


async def copied_case(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    principal: Principal,
    project_id: uuid.UUID,
    label: str,
) -> tuple[uuid.UUID, str]:
    found = await connection.scalar(
        select(cases.c.id).where(
            cases.c.project_id == project_id, cases.c.label == label, cases.c.deleted_at.is_(None)
        )
    )
    if found is not None:
        return found, label
    case_id = uuid.uuid4()
    await connection.execute(
        insert(cases).values(
            id=case_id,
            tenant_id=tenant_id,
            project_id=project_id,
            label=label,
            source=CaseSource.COPY,
            created_by_user_id=(
                principal.user_id if isinstance(principal, MemberPrincipal) else None
            ),
        )
    )
    await record(
        connection,
        actor_of(principal),
        AuditAction.CASE_CREATED,
        AuditTarget.CASE,
        case_id,
        tenant_id=tenant_id,
        details={"source": CaseSource.COPY},
    )
    return case_id, label


async def copy_files(
    store: ObjectStore, tenant_id: uuid.UUID, source: Any, slide_id: uuid.UUID
) -> str:
    source_prefix = slide_prefix(tenant_id, source.id)
    target_prefix = slide_prefix(tenant_id, slide_id)
    for key in await store.list_keys(source_prefix):
        size = await store.head_object(key)
        if not size:
            continue
        await store.copy_object(
            key, f"{target_prefix}{key.removeprefix(source_prefix)}", size, COPY_PART_BYTES
        )
    original: str = source.original_key
    if original.startswith(source_prefix):
        return f"{target_prefix}{PurePosixPath(original).name}"
    return original


async def copy_one(
    connection: AsyncConnection,
    store: ObjectStore,
    tenant_id: uuid.UUID,
    principal: Principal,
    project_id: uuid.UUID,
    source: Any,
) -> SlideCopy:
    case_id: uuid.UUID | None = None
    case_label: str | None = None
    if source.case_id is not None and source.source_case_label is not None:
        case_id, case_label = await copied_case(
            connection, tenant_id, principal, project_id, source.source_case_label
        )
    slide_id = uuid.uuid4()
    original_key = await copy_files(store, tenant_id, source, slide_id)
    label = free_label(
        COPIED_LABEL, await taken_labels(connection, project_id, case_id, COPIED_LABEL)
    )
    await connection.execute(
        insert(slides).values(
            id=slide_id,
            tenant_id=tenant_id,
            project_id=project_id,
            case_id=case_id,
            label=label,
            stain=source.stain,
            format=source.format,
            variant=source.variant,
            reader=source.reader,
            width=source.width,
            height=source.height,
            level_count=source.level_count,
            mpp_x=source.mpp_x,
            mpp_y=source.mpp_y,
            objective_power=source.objective_power,
            notices=list(source.notices),
            file_bytes=source.file_bytes,
            sha256=source.sha256,
            original_key=original_key,
            published_at=func.now(),
        )
    )
    await record(
        connection,
        actor_of(principal),
        AuditAction.SLIDE_COPIED,
        AuditTarget.SLIDE,
        slide_id,
        tenant_id=tenant_id,
        details={
            "from_slide_id": str(source.id),
            "from_project_id": str(source.project_id),
            "to_project_id": str(project_id),
            "case_id": str(case_id) if case_id else None,
        },
    )
    return SlideCopy(
        source_slide_id=source.id, slide_id=slide_id, case_id=case_id, case_label=case_label
    )


@router.post("", operation_id="copySlides", **require(Permission.EDIT_PROJECTS, write=True))
async def copy_slides(
    project_id: uuid.UUID,
    request: SlideCopyRequest,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    store: Store,
) -> SlideCopies:
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    chosen = list(dict.fromkeys(request.slide_ids))
    sources = [await source_of(connection, principal, slide_id, project_id) for slide_id in chosen]
    tenant_id = database_scope(principal).tenant_id
    assert tenant_id is not None
    copies = [
        await copy_one(connection, store, tenant_id, principal, project_id, source)
        for source in sources
    ]
    return SlideCopies(copies=copies)
