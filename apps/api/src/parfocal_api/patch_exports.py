import uuid
from collections.abc import AsyncIterator, Mapping
from datetime import datetime
from enum import StrEnum
from typing import Any, Literal

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotate_sign_off import user_of
from parfocal_api.context import CurrentPrincipal, Store, TenantConnection
from parfocal_api.dataset_versions import version_row
from parfocal_api.final_layers import current_layers
from parfocal_api.permissions import Permission, require
from parfocal_api.problems import ConflictError, NotFoundError
from parfocal_api.review_tasks import code_of, readable_task
from parfocal_api.tables import TaskKind, users
from parfocal_api.training_exports import (
    DatasetHiddenError,
    NothingSignedOffError,
    require_count_shown,
    signed_off_slides,
)
from parfocal_common.jobs import JobStatus, Step, StepRun, Workflow, enqueue, jobs

PATCH_KIND = "patch-export"
PATCH_STEP = "export"
PATCH_LEASE_SECONDS = 300.0
SMALLEST_TILE = 64
LARGEST_TILE = 2048
DEFAULT_TILE = 512
DEEPEST_LEVEL = 16
DOWNLOAD_PIECE_BYTES = 8 * 1024 * 1024


class PatchExportNotReadyError(ConflictError):
    code = "patch-export-not-ready"
    title = "The patches of this task are still being cut"


class PatchExportFailedError(ConflictError):
    code = "patch-export-failed"
    title = "The patches of this task could not be cut"


class PatchRunsInAWorkerError(RuntimeError):
    pass


async def runs_in_a_worker(step: StepRun) -> Mapping[str, Any]:
    raise PatchRunsInAWorkerError(step.job_id)


PATCH_PLAN = Workflow(
    kind=PATCH_KIND, steps=[Step(PATCH_STEP, runs_in_a_worker)], lease_seconds=PATCH_LEASE_SECONDS
)


def patch_export_key(tenant_id: uuid.UUID, job_id: uuid.UUID) -> str:
    return f"t/{tenant_id}/exports/patches/{job_id}.zip"


class PatchExportRequest(BaseModel):
    level: int = Field(default=0, ge=0, le=DEEPEST_LEVEL)
    tile_size: int = Field(default=DEFAULT_TILE, ge=SMALLEST_TILE, le=LARGEST_TILE)
    dataset_version: int | None = Field(default=None, ge=1)
    format: Literal["masks", "coco"] = "masks"


class PatchExportStarted(BaseModel):
    job_id: uuid.UUID


class PatchExportState(StrEnum):
    CUTTING = "cutting"
    DONE = "done"
    FAILED = "failed"


class PatchExportStatus(BaseModel):
    job_id: uuid.UUID
    state: PatchExportState


async def frozen_input(
    connection: AsyncConnection, task_id: uuid.UUID, number: int
) -> dict[str, Any]:
    row = await version_row(connection, task_id, number)
    return {
        "dataset_version": row.number,
        "dataset_key": row.object_key,
        "dataset_sha256": row.sha256,
    }


router = APIRouter(prefix="/api/review-tasks/{task_id}/patch-exports", tags=["review-tasks"])


@router.post(
    "",
    operation_id="startPatchExport",
    status_code=202,
    **require(Permission.SEE_SLIDES, write=True),
)
async def start_patch_export(
    task_id: uuid.UUID,
    body: PatchExportRequest,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> PatchExportStarted:
    task, whole = await readable_task(connection, principal, task_id)
    if not whole:
        raise DatasetHiddenError
    await require_count_shown(connection, principal, task)
    if not await signed_off_slides(connection, task):
        raise NothingSignedOffError
    if task.kind == TaskKind.REVIEW:
        await current_layers(connection, task)
    frozen = (
        {}
        if body.dataset_version is None
        else await frozen_input(connection, task_id, body.dataset_version)
    )
    job_id = await enqueue(
        connection,
        PATCH_PLAN,
        task.tenant_id,
        task.project_id,
        {
            "task_id": str(task_id),
            "level": body.level,
            "tile_size": body.tile_size,
            "format": body.format,
            "started_by": None if (starter := user_of(principal)) is None else str(starter),
            **frozen,
        },
    )
    return PatchExportStarted(job_id=job_id)


class PatchExportEntry(BaseModel):
    job_id: uuid.UUID
    started_by: str | None
    dataset_version: int | None
    format: Literal["masks", "coco"]
    state: PatchExportState
    bytes: int | None
    started_at: datetime
    finished_at: datetime | None


async def starter_names(connection: AsyncConnection, rows: list[Any]) -> dict[str, str]:
    ids = {row.input.get("started_by") for row in rows} - {None}
    if not ids:
        return {}
    found = await connection.execute(
        select(users.c.id, users.c.display_name).where(users.c.id.in_([uuid.UUID(i) for i in ids]))
    )
    return {str(row.id): row.display_name for row in found}


@router.get(
    "",
    operation_id="listPatchExports",
    **require(Permission.SEE_SLIDES),
)
async def list_patch_exports(
    task_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    store: Store,
) -> list[PatchExportEntry]:
    task, whole = await readable_task(connection, principal, task_id)
    if not whole:
        raise DatasetHiddenError
    rows = (
        await connection.execute(
            select(jobs.c.id, jobs.c.status, jobs.c.input, jobs.c.created_at, jobs.c.finished_at)
            .where(jobs.c.kind == PATCH_KIND, jobs.c.input["task_id"].astext == str(task_id))
            .order_by(jobs.c.created_at.desc(), jobs.c.id)
        )
    ).all()
    names = await starter_names(connection, list(rows))
    entries: list[PatchExportEntry] = []
    for row in rows:
        state = state_of(str(row.status))
        size = (
            await store.head_object(patch_export_key(task.tenant_id, row.id))
            if state is PatchExportState.DONE
            else None
        )
        entries.append(
            PatchExportEntry(
                job_id=row.id,
                started_by=names.get(str(row.input.get("started_by"))),
                dataset_version=row.input.get("dataset_version"),
                format=row.input.get("format", "masks"),
                state=state,
                bytes=size,
                started_at=row.created_at,
                finished_at=row.finished_at,
            )
        )
    return entries


async def job_status(connection: AsyncConnection, task_id: uuid.UUID, job_id: uuid.UUID) -> str:
    status = await connection.scalar(
        select(jobs.c.status).where(
            jobs.c.id == job_id,
            jobs.c.kind == PATCH_KIND,
            jobs.c.input["task_id"].astext == str(task_id),
        )
    )
    if status is None:
        raise NotFoundError("Patch export not found")
    return str(status)


def state_of(status: str) -> PatchExportState:
    if status in {JobStatus.FAILED, JobStatus.CANCELLED}:
        return PatchExportState.FAILED
    if status == JobStatus.DONE:
        return PatchExportState.DONE
    return PatchExportState.CUTTING


@router.get(
    "/{job_id}/status",
    operation_id="getPatchExportStatus",
    **require(Permission.SEE_SLIDES),
)
async def get_patch_export_status(
    task_id: uuid.UUID,
    job_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> PatchExportStatus:
    _, whole = await readable_task(connection, principal, task_id)
    if not whole:
        raise DatasetHiddenError
    state = state_of(await job_status(connection, task_id, job_id))
    return PatchExportStatus(job_id=job_id, state=state)


async def in_pieces(store: Store, key: str, size: int) -> AsyncIterator[bytes]:
    for start in range(0, size, DOWNLOAD_PIECE_BYTES):
        yield await store.get_range(key, start, min(DOWNLOAD_PIECE_BYTES, size - start))


@router.get(
    "/{job_id}",
    operation_id="downloadPatchExport",
    response_class=StreamingResponse,
    responses={
        200: {
            "description": "A zip of tiles, label masks, the GeoJSON they came from and an index",
            "content": {"application/zip": {"schema": {"type": "string", "format": "binary"}}},
        }
    },
    **require(Permission.SEE_SLIDES),
)
async def download_patch_export(
    task_id: uuid.UUID,
    job_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    store: Store,
) -> StreamingResponse:
    task, whole = await readable_task(connection, principal, task_id)
    if not whole:
        raise DatasetHiddenError
    await require_count_shown(connection, principal, task)
    state = state_of(await job_status(connection, task_id, job_id))
    if state is PatchExportState.FAILED:
        raise PatchExportFailedError
    if state is PatchExportState.CUTTING:
        raise PatchExportNotReadyError
    key = patch_export_key(task.tenant_id, job_id)
    size = await store.head_object(key)
    if size is None:
        raise PatchExportFailedError
    return StreamingResponse(
        in_pieces(store, key, size),
        media_type="application/zip",
        headers={
            "Content-Length": str(size),
            "Content-Disposition": (
                f'attachment; filename="parfocal-{code_of(task.number)}-patches.zip"'
            ),
            "X-Content-Type-Options": "nosniff",
        },
    )
