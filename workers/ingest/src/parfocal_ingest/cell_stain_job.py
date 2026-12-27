import asyncio
import shutil
import uuid
from collections.abc import Callable, Mapping
from pathlib import Path, PurePosixPath
from typing import Any

import httpx2
from sqlalchemy import func, select, update

from parfocal_api.cell_stain_jobs import STAIN_JOB, STAIN_LEASE_SECONDS, STAIN_STEP
from parfocal_api.review_order_job import still_mine
from parfocal_api.tables import (
    ResultStatus,
    StainStatus,
    result_sets,
    slides,
    stain_counts,
    stain_edits,
    stain_measurements,
)
from parfocal_common.cell_stain import STAIN_NAME, stain_key
from parfocal_common.chunk_store import chunk_key, read_summary, summary_key
from parfocal_common.jobs import JobStoppedError, Step, StepFailedError, StepRun, Workflow
from parfocal_common.object_store import ObjectStore, StorageError
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import MissingObjectError, ObjectResultStore
from parfocal_ingest.isolation import JobScope, output_folder, parse_isolated, required_output
from parfocal_ingest.workflow import Resources, resources_from_environment

NOT_FOUND = 404


async def told(step: StepRun, result_set_id: uuid.UUID, facts: Mapping[str, Any] | None) -> None:
    values: dict[str, Any] = {"status": StainStatus.FAILED}
    if facts is not None:
        values = {
            "status": StainStatus.READY,
            "measured": facts["measured"],
            "brown_outside": facts["brown_outside"],
        }
    async with step.transaction() as connection:
        if not await still_mine(connection, step):
            raise JobStoppedError
        await connection.execute(
            update(stain_measurements)
            .where(stain_measurements.c.result_set_id == result_set_id)
            .values(**values, updated_at=func.now())
        )


async def measured_facts(
    step: StepRun,
    store: ObjectStore,
    resources: Resources,
    slide_id: uuid.UUID,
    original: str,
    prefix: str,
) -> Mapping[str, Any] | None:
    results = ObjectResultStore(store)
    summary = await read_summary(results, prefix)
    chunks = [chunk_key(prefix, entry.chunk) for entry in summary.entries if entry.cell_count]
    keys = (original, summary_key(prefix), *chunks)
    folder = resources.work_dir / f"stain-{step.job_id}"
    out = await asyncio.to_thread(output_folder, folder, "stain")

    async def fetcher(wanted: str) -> Path:
        local = folder / PurePosixPath(wanted).name
        await store.download(wanted, local)
        return local

    try:
        facts = await parse_isolated(
            "parfocal_ingest.cell_stain:measure_stain",
            {"slide": original, "summary": keys[1], "chunks": chunks, "out": str(out)},
            JobScope(step.tenant_id, slide_id, keys),
            fetcher,
            folder,
            resources.parse_limits,
            resources.parse_tokens,
        )
        if facts.get("skipped") is not None:
            return None
        await results.put(
            stain_key(prefix), await asyncio.to_thread(required_output, out, STAIN_NAME)
        )
    finally:
        await asyncio.to_thread(shutil.rmtree, folder, True)
    return facts


async def edits_measured(
    step: StepRun, resources: Resources, slide_id: uuid.UUID, original: str, outlines: list[Any]
) -> list[Any] | None:
    folder = resources.work_dir / f"stain-{step.job_id}"
    async with httpx2.AsyncClient(timeout=120) as http:
        store = resources.store_class(resources.storage, http)

        async def fetcher(wanted: str) -> Path:
            local = folder / PurePosixPath(wanted).name
            await store.download(wanted, local)
            return local

        try:
            facts = await parse_isolated(
                "parfocal_ingest.cell_stain:measure_outlines",
                {"slide": original, "outlines": outlines},
                JobScope(step.tenant_id, slide_id, (original,)),
                fetcher,
                folder,
                resources.parse_limits,
                resources.parse_tokens,
            )
        except StepFailedError:
            return None
        except StorageError as error:
            if error.status != NOT_FOUND:
                raise
            return None
        finally:
            await asyncio.to_thread(shutil.rmtree, folder, True)
    return facts.get("densities")


async def measure_edits(step: StepRun, resources: Resources) -> Mapping[str, Any]:
    async with step.transaction() as connection:
        if not await still_mine(connection, step):
            raise JobStoppedError
        found = (
            await connection.execute(
                select(
                    stain_edits.c.id,
                    stain_edits.c.outline,
                    stain_counts.c.slide_id,
                    slides.c.original_key,
                )
                .join(stain_counts, stain_counts.c.id == stain_edits.c.count_id)
                .join(slides, slides.c.id == stain_counts.c.slide_id)
                .where(
                    stain_counts.c.id == uuid.UUID(step.input["count_id"]),
                    stain_edits.c.density.is_(None),
                    slides.c.original_key.is_not(None),
                    slides.c.deleted_at.is_(None),
                )
                .order_by(stain_edits.c.created_at, stain_edits.c.id)
            )
        ).all()
    if not found:
        return {"state": "gone"}
    densities = await edits_measured(
        step,
        resources,
        found[0].slide_id,
        found[0].original_key,
        [list(row.outline) for row in found],
    )
    if densities is None:
        return {"state": "failed"}
    async with step.transaction() as connection:
        if not await still_mine(connection, step):
            raise JobStoppedError
        for row, density in zip(found, densities, strict=True):
            await connection.execute(
                update(stain_edits).where(stain_edits.c.id == row.id).values(density=density)
            )
    return {"state": "measured", "edits": len(found)}


async def measure_cells(step: StepRun, resources: Resources) -> Mapping[str, Any]:
    result_set_id = uuid.UUID(step.input["result_set_id"])
    async with step.transaction() as connection:
        if not await still_mine(connection, step):
            raise JobStoppedError
        found = (
            await connection.execute(
                select(result_sets.c.slide_id, slides.c.original_key)
                .join(slides, slides.c.id == result_sets.c.slide_id)
                .where(
                    result_sets.c.id == result_set_id,
                    result_sets.c.status == ResultStatus.READY,
                    result_sets.c.deleted_at.is_(None),
                    slides.c.deleted_at.is_(None),
                )
            )
        ).one_or_none()
    if found is None or found.original_key is None:
        await told(step, result_set_id, None)
        return {"state": "gone"}
    prefix = result_set_prefix(step.tenant_id, found.slide_id, result_set_id)
    async with httpx2.AsyncClient(timeout=120) as http:
        store = resources.store_class(resources.storage, http)
        try:
            facts = await measured_facts(
                step, store, resources, found.slide_id, found.original_key, prefix
            )
        except StepFailedError, MissingObjectError:
            facts = None
        except StorageError as error:
            if error.status != NOT_FOUND:
                raise
            facts = None
    await told(step, result_set_id, facts)
    return {"state": "failed" if facts is None else "measured"}


def cell_stain_workflow(resources: Callable[[], Resources]) -> Workflow:
    async def measure_step(step: StepRun) -> Mapping[str, Any]:
        if "count_id" in step.input:
            return await measure_edits(step, resources())
        return await measure_cells(step, resources())

    return Workflow(
        kind=STAIN_JOB,
        steps=[Step(STAIN_STEP, measure_step)],
        lease_seconds=STAIN_LEASE_SECONDS,
        background=True,
    )


CELL_STAIN = cell_stain_workflow(resources_from_environment)
