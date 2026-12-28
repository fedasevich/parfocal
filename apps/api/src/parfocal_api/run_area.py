import gzip
import json
import uuid
from collections.abc import Sequence
from dataclasses import replace
from typing import Any, Protocol

from sqlalchemy import ColumnElement, Select, or_, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.context import Store
from parfocal_api.problems import BadRequestError, ConflictError
from parfocal_api.tables import ResultSource, ResultStatus, jobs, result_sets
from parfocal_common.model_runs import NUCLEI_DETECTORS, RunSettings
from parfocal_common.object_store import StorageError
from parfocal_common.result_imports import HEATMAP_FACTS, result_set_prefix
from parfocal_common.tumor_maps import KIND as TUMOR_MAP

FLAGGED_FROM = 128


class TumorAreasNotForModelError(BadRequestError):
    code = "tumor-areas-cells-only"
    title = "Only a Parfocal cell model runs on the tumor areas of a tumor map"


class TumorMapMissingError(ConflictError):
    code = "tumor-map-missing"
    title = "A slide has no finished tumor map yet. Run tumor regions first or run the whole slide"


def ready_maps_of(slide_id: uuid.UUID) -> Select[tuple[uuid.UUID]]:
    return ready_maps_on(result_sets.c.slide_id == slide_id)


def ready_maps_on(slides_wanted: ColumnElement[bool]) -> Select[tuple[uuid.UUID]]:
    return (
        select(result_sets.c.id)
        .outerjoin(jobs, jobs.c.id == result_sets.c.job_id)
        .where(
            or_(jobs.c.kind == TUMOR_MAP, result_sets.c.source == ResultSource.IMPORT),
            slides_wanted,
            result_sets.c.status == ResultStatus.READY,
            result_sets.c.deleted_at.is_(None),
        )
    )


async def has_heatmap(
    store: Store, tenant_id: uuid.UUID, slide_id: uuid.UUID, set_id: uuid.UUID
) -> bool:
    try:
        await store.get_object(f"{result_set_prefix(tenant_id, slide_id, set_id)}{HEATMAP_FACTS}")
    except StorageError as error:
        if error.status != 404:
            raise
        return False
    return True


async def latest_tumor_map(
    connection: AsyncConnection, store: Store, tenant_id: uuid.UUID, slide_id: uuid.UUID
) -> uuid.UUID | None:
    candidates = await connection.scalars(
        ready_maps_of(slide_id).order_by(result_sets.c.created_at.desc(), result_sets.c.id)
    )
    return await with_heatmap(
        store, tenant_id, slide_id, [uuid.UUID(str(candidate)) for candidate in candidates]
    )


async def with_heatmap(
    store: Store, tenant_id: uuid.UUID, slide_id: uuid.UUID, candidates: Sequence[uuid.UUID]
) -> uuid.UUID | None:
    for set_id in candidates:
        if await has_heatmap(store, tenant_id, slide_id, set_id):
            return set_id
    return None


async def ready_maps_by_slide(
    connection: AsyncConnection, slide_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[uuid.UUID]]:
    found: dict[uuid.UUID, list[uuid.UUID]] = {}
    for row in await connection.execute(
        ready_maps_on(result_sets.c.slide_id.in_(slide_ids))
        .add_columns(result_sets.c.slide_id)
        .order_by(result_sets.c.created_at.desc(), result_sets.c.id)
    ):
        found.setdefault(row.slide_id, []).append(row.id)
    return found


async def is_tumor_map_of(
    connection: AsyncConnection, set_id: uuid.UUID, slide_id: uuid.UUID
) -> bool:
    found = await connection.scalar(ready_maps_of(slide_id).where(result_sets.c.id == set_id))
    return found is not None


async def flagged_cells(
    store: Store, tenant_id: uuid.UUID, slide_id: uuid.UUID, set_id: uuid.UUID
) -> list[bytes] | None:
    prefix = result_set_prefix(tenant_id, slide_id, set_id)
    try:
        facts: dict[str, Any] = json.loads(await store.get_object(f"{prefix}{HEATMAP_FACTS}"))
        data = await store.get_object(str(facts["object_key"]))
    except StorageError as error:
        if error.status != 404:
            raise
        return None
    raw = gzip.decompress(data) if data[:2] == b"\x1f\x8b" else data
    width = int(facts["width"])
    return [
        bytes(value >= FLAGGED_FROM for value in raw[row * width : (row + 1) * width])
        for row in range(int(facts["height"]))
    ]


class PinnedTumorMap(Protocol):
    @property
    def result_set_id(self) -> uuid.UUID | None: ...


async def tumor_maps_for(
    connection: AsyncConnection,
    store: Store,
    tenant_id: uuid.UUID,
    areas: PinnedTumorMap | None,
    slide_ids: Sequence[uuid.UUID],
    detector: str,
) -> dict[uuid.UUID, uuid.UUID] | None:
    if areas is None:
        return None
    pinned = areas.result_set_id
    if detector not in NUCLEI_DETECTORS:
        raise TumorAreasNotForModelError
    ready = await ready_maps_by_slide(connection, slide_ids)
    chosen: dict[uuid.UUID, uuid.UUID] = {}
    for slide_id in slide_ids:
        candidates = ready.get(slide_id, [])
        found = pinned or await with_heatmap(store, tenant_id, slide_id, candidates)
        if found is None or found not in candidates:
            raise TumorMapMissingError
        chosen[slide_id] = found
    return chosen


def on_tumor_map(settings: RunSettings, set_id: uuid.UUID) -> RunSettings:
    return replace(settings, scope={"tumor_areas": {"result_set_id": str(set_id)}})
