import asyncio
import logging
import time
import uuid
from collections import defaultdict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx2
from sqlalchemy import ColumnElement, cast, exists, func, or_, select, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from parfocal_api.audit import AuditAction, AuditTarget, record
from parfocal_api.retention import SYSTEM
from parfocal_api.settings import ApiSettings
from parfocal_api.slide_deletion import KEPT_FOR
from parfocal_api.tables import (
    dataset_versions,
    final_layers,
    legal_holds,
    result_chunks,
    result_sets,
    review_task_slides,
    slides,
    tenants,
)
from parfocal_common.db import (
    DatabaseScope,
    create_engine,
    require_row_security,
    scoped_transaction,
)
from parfocal_common.ingest import slide_prefix, slide_prefixes
from parfocal_common.jobs import PLATFORM
from parfocal_common.object_store import ListedObject, ObjectStore, StorageError
from parfocal_common.settings import load_settings

LOCKED_FOR = timedelta(days=7)
RUN_SECONDS = 120.0
WORKSPACES_ROOT = "t/"

logger = logging.getLogger("parfocal.api.erasure")

Clock = Callable[[], float]
ErasePart = Callable[[], Awaitable[int | None]]


@dataclass(frozen=True)
class DoomedSlide:
    tenant_id: uuid.UUID
    slide_id: uuid.UUID
    files: tuple[ListedObject, ...]


@dataclass(frozen=True)
class GoneWorkspace:
    tenant_id: uuid.UUID
    files: tuple[ListedObject, ...]


@dataclass
class ErasurePlan:
    slides: list[DoomedSlide] = field(default_factory=list)
    workspaces: list[GoneWorkspace] = field(default_factory=list)
    slides_held: int = 0
    slides_in_use: int = 0
    workspaces_refused: str | None = None

    def totals(self) -> dict[str, Any]:
        of_slides = [item for slide in self.slides for item in slide.files]
        of_workspaces = [item for gone in self.workspaces for item in gone.files]
        return {
            "slides": len(self.slides),
            "slide_files": len(of_slides),
            "slide_bytes": sum(item.size for item in of_slides),
            "slides_kept_by_hold": self.slides_held,
            "slides_kept_in_use": self.slides_in_use,
            "removed_workspaces": len(self.workspaces),
            "removed_workspace_files": len(of_workspaces),
            "removed_workspace_bytes": sum(item.size for item in of_workspaces),
            "removed_workspaces_refused": self.workspaces_refused,
        }


def long_deleted(tenant_id: uuid.UUID) -> ColumnElement[bool]:
    return (
        (slides.c.tenant_id == tenant_id)
        & slides.c.deleted_at.is_not(None)
        & (slides.c.deleted_at < func.now() - KEPT_FOR)
        & slides.c.files_erased_at.is_(None)
    )


def held() -> ColumnElement[bool]:
    return exists().where(
        legal_holds.c.tenant_id == slides.c.tenant_id,
        legal_holds.c.released_at.is_(None),
        or_(
            legal_holds.c.project_id.is_(None),
            legal_holds.c.project_id == slides.c.project_id,
        ),
    )


async def in_use(connection: AsyncConnection, tenant_id: uuid.UUID, slide_id: uuid.UUID) -> bool:
    prefix = slide_prefix(tenant_id, slide_id)
    named = cast({"slides": [{"slide_id": str(slide_id)}]}, JSONB)
    return bool(
        await connection.scalar(
            select(
                or_(
                    exists().where(
                        slides.c.tenant_id == tenant_id,
                        slides.c.id != slide_id,
                        slides.c.files_erased_at.is_(None),
                        slides.c.original_key.startswith(prefix, autoescape=True),
                    ),
                    exists().where(
                        result_chunks.c.tenant_id == tenant_id,
                        result_chunks.c.result_set_id == result_sets.c.id,
                        result_sets.c.slide_id != slide_id,
                        result_chunks.c.object_key.startswith(prefix, autoescape=True),
                    ),
                    exists().where(
                        review_task_slides.c.tenant_id == tenant_id,
                        review_task_slides.c.slide_id == slide_id,
                    ),
                    exists().where(
                        final_layers.c.tenant_id == tenant_id,
                        final_layers.c.slide_id == slide_id,
                    ),
                    exists().where(
                        dataset_versions.c.tenant_id == tenant_id,
                        dataset_versions.c.counts.op("@>")(named),
                    ),
                )
            )
        )
    )


async def files_of(
    store: ObjectStore, tenant_id: uuid.UUID, slide_id: uuid.UUID
) -> tuple[ListedObject, ...]:
    return tuple(
        [
            item
            for prefix in slide_prefixes(tenant_id, slide_id)
            for item in await store.list_objects(prefix)
            if item.key.startswith(prefix)
        ]
    )


async def every_tenant(engine: AsyncEngine) -> list[uuid.UUID]:
    async with scoped_transaction(engine, PLATFORM) as connection:
        return list(await connection.scalars(select(tenants.c.id).order_by(tenants.c.id)))


async def plan_slides(
    engine: AsyncEngine, store: ObjectStore, tenant_id: uuid.UUID, plan: ErasurePlan
) -> None:
    chosen: list[uuid.UUID] = []
    async with scoped_transaction(engine, DatabaseScope(tenant_id=tenant_id)) as connection:
        rows = (
            await connection.execute(
                select(slides.c.id, held().label("held"))
                .where(long_deleted(tenant_id))
                .order_by(slides.c.deleted_at, slides.c.id)
            )
        ).all()
        for row in rows:
            if row.held:
                plan.slides_held += 1
            elif await in_use(connection, tenant_id, row.id):
                plan.slides_in_use += 1
            else:
                chosen.append(row.id)
    for slide_id in chosen:
        plan.slides.append(
            DoomedSlide(tenant_id, slide_id, await files_of(store, tenant_id, slide_id))
        )


def workspace_of(key: str) -> uuid.UUID | None:
    name = key.removeprefix(WORKSPACES_ROOT).partition("/")[0]
    try:
        found = uuid.UUID(name)
    except ValueError:
        return None
    return found if key.startswith(f"{WORKSPACES_ROOT}{found}/") else None


async def plan_workspaces(
    engine: AsyncEngine, store: ObjectStore, plan: ErasurePlan, now: datetime
) -> None:
    grouped: dict[uuid.UUID, list[ListedObject]] = defaultdict(list)
    for item in await store.list_objects(WORKSPACES_ROOT):
        tenant_id = workspace_of(item.key)
        if tenant_id is not None:
            grouped[tenant_id].append(item)
    try:
        known = set(await every_tenant(engine))
    except Exception:
        logger.exception("workspaces could not be read")
        plan.workspaces_refused = "workspaces-unreadable"
        return
    if not known:
        plan.workspaces_refused = "no-workspaces"
        return
    if grouped and not known & set(grouped):
        plan.workspaces_refused = "no-known-workspace-in-storage"
        return
    for tenant_id in sorted(set(grouped) - known):
        old = tuple(
            item
            for item in grouped[tenant_id]
            if item.modified is not None and item.modified <= now - LOCKED_FOR
        )
        if old:
            plan.workspaces.append(GoneWorkspace(tenant_id, old))


async def plan_erasure(engine: AsyncEngine, store: ObjectStore, now: datetime) -> ErasurePlan:
    plan = ErasurePlan()
    for tenant_id in await every_tenant(engine):
        await plan_slides(engine, store, tenant_id, plan)
    await plan_workspaces(engine, store, plan, now)
    return plan


async def remove(store: ObjectStore, files: tuple[ListedObject, ...]) -> list[ListedObject]:
    return [item for item in files if await store.discard_object(item.key)]


async def erase_slide(engine: AsyncEngine, store: ObjectStore, doomed: DoomedSlide) -> int | None:
    tenant_id, slide_id = doomed.tenant_id, doomed.slide_id
    async with scoped_transaction(engine, DatabaseScope(tenant_id=tenant_id)) as connection:
        still = await connection.scalar(
            select(slides.c.id)
            .where(slides.c.id == slide_id, long_deleted(tenant_id), ~held())
            .with_for_update(of=slides, skip_locked=True)
        )
        if still is None or await in_use(connection, tenant_id, slide_id):
            return None
        gone = await remove(store, doomed.files)
        finished = not await files_of(store, tenant_id, slide_id)
        if finished:
            await connection.execute(
                update(slides).where(slides.c.id == slide_id).values(files_erased_at=func.now())
            )
        if gone or finished:
            await record(
                connection,
                SYSTEM,
                AuditAction.RETENTION_PURGED,
                AuditTarget.SLIDE,
                slide_id,
                tenant_id=tenant_id,
                details={
                    "files": len(gone),
                    "bytes": sum(item.size for item in gone),
                    "finished": finished,
                },
            )
        return len(gone)


async def erase_workspace(
    engine: AsyncEngine, store: ObjectStore, gone_workspace: GoneWorkspace
) -> int | None:
    known = await every_tenant(engine)
    if not known or gone_workspace.tenant_id in known:
        return None
    gone = await remove(store, gone_workspace.files)
    if gone:
        async with scoped_transaction(engine, PLATFORM) as connection:
            await record(
                connection,
                SYSTEM,
                AuditAction.RETENTION_PURGED,
                AuditTarget.TENANT,
                gone_workspace.tenant_id,
                details={"files": len(gone), "bytes": sum(item.size for item in gone)},
            )
    return len(gone)


async def erase(
    engine: AsyncEngine,
    store: ObjectStore,
    plan: ErasurePlan,
    seconds: float = RUN_SECONDS,
    clock: Clock = time.monotonic,
) -> dict[str, int]:
    started = clock()
    counts = {"erased": 0, "files": 0, "skipped": 0, "failed": 0, "left_for_next_run": 0}
    parts: list[ErasePart] = [
        *(lambda slide=slide: erase_slide(engine, store, slide) for slide in plan.slides),
        *(lambda gone=gone: erase_workspace(engine, store, gone) for gone in plan.workspaces),
    ]
    for index, part in enumerate(parts):
        if clock() - started >= seconds:
            counts["left_for_next_run"] = len(parts) - index
            break
        try:
            files = await part()
        except StorageError, httpx2.HTTPError:
            logger.exception("files were not erased, the next run tries again")
            counts["failed"] += 1
            continue
        if files is None:
            counts["skipped"] += 1
        else:
            counts["erased"] += 1
            counts["files"] += files
    return counts


async def sweep(engine: AsyncEngine, store: ObjectStore, switched_on: bool) -> ErasurePlan:
    plan = await plan_erasure(engine, store, datetime.now(UTC))
    logger.info("file erasure planned", extra=plan.totals() | {"switched_on": switched_on})
    if switched_on:
        logger.info("file erasure ran", extra=await erase(engine, store, plan))
    return plan


async def run_once(settings: ApiSettings) -> ErasurePlan:
    engine = create_engine(str(settings.database_url))
    try:
        await require_row_security(engine)
        async with httpx2.AsyncClient(timeout=30) as http:
            store = ObjectStore(settings.storage(), http)
            return await sweep(engine, store, settings.erase_deleted_files)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run_once(load_settings(ApiSettings)))
