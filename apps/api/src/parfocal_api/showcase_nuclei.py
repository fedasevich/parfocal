import asyncio
import logging
import tarfile
import tempfile
import uuid
from array import array
from collections.abc import Mapping
from dataclasses import replace
from pathlib import Path
from typing import Any

from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import actor_of
from parfocal_api.principals import MemberPrincipal
from parfocal_api.result_sets import ResultSetDraft, insert_result_set
from parfocal_api.showcase_demo import store_seeded_cells
from parfocal_api.tables import ResultSource
from parfocal_common.chunk_store import Cell, cells_in, chunk_of
from parfocal_common.ingest import sample_original_key
from parfocal_common.object_store import ObjectStore, StorageError
from parfocal_common.outline_types import TYPER_CLASSES
from parfocal_common.result_store import ResultStore

logger = logging.getLogger("parfocal.showcase")

NUCLEI_SLIDE = "test_001"
NUCLEI_FILE = f"{NUCLEI_SLIDE}.tif"
NUCLEI_RUN_KEY = "fixtures/model-results/test_001-nuclei-run.tar"
NUCLEI_MODEL = "PathoSAM AIS v1.2, HoVer-NeXt PanNuke typer"
NUCLEI_SET_NAME = "Nuclei, whole slide run"
NUCLEI_SOURCE_FILE = "test_001-nuclei-run.tar"
NUCLEI_CLASSES = [name.capitalize() for name in TYPER_CLASSES]
NOT_FOUND = 404


def nuclei_slide_facts(manifest: Mapping[str, Mapping[str, Any]]) -> dict[str, Any]:
    entry = manifest[NUCLEI_FILE]
    return {
        "format": "philips-tiff",
        "variant": "bigtiff",
        "reader": "openslide",
        "width": 86016,
        "height": 89600,
        "level_count": 9,
        "mpp_x": 0.226321,
        "mpp_y": 0.226316,
        "objective_power": 40.0,
        "notices": ["objective-estimated"],
        "file_bytes": int(entry["bytes"]),
        "sha256": str(entry["sha256"]),
        "original_key": sample_original_key(NUCLEI_SLIDE, NUCLEI_FILE),
        "published_at": func.now(),
    }


def cells_of_tar(path: Path) -> list[Cell]:
    cells: list[Cell] = []
    with tarfile.open(path) as archive:
        members = sorted(archive.getmembers(), key=lambda member: member.name)
        for member in members:
            file = archive.extractfile(member)
            if file is None:
                continue
            header, arrays = chunk_of(file.read())
            for cell in cells_in(header, arrays):
                cells.append(replace(cell, number=len(cells) + 1, ring=array("f", cell.ring)))
    return cells


async def run_cells(store: ObjectStore) -> list[Cell] | None:
    with tempfile.TemporaryDirectory() as folder:
        target = Path(folder) / NUCLEI_SOURCE_FILE
        try:
            await store.download(NUCLEI_RUN_KEY, target)
        except StorageError as error:
            if error.status != NOT_FOUND:
                raise
            logger.warning(
                "Skipping the %s nucleus result set: %s is not in the bucket",
                NUCLEI_SLIDE,
                NUCLEI_RUN_KEY,
            )
            return None
        return await asyncio.to_thread(cells_of_tar, target)


async def add_nuclei_run(
    connection: AsyncConnection,
    principal: MemberPrincipal,
    results: ResultStore,
    store: ObjectStore,
    slide: Any,
) -> uuid.UUID | None:
    cells = await run_cells(store)
    if not cells:
        return None
    set_id = await insert_result_set(
        connection,
        principal.tenant_id,
        slide,
        ResultSetDraft(
            name=NUCLEI_SET_NAME,
            model_version=NUCLEI_MODEL,
            classes=NUCLEI_CLASSES,
            source_file=NUCLEI_SOURCE_FILE,
        ),
        ResultSource.IMPORT,
        actor_of(principal),
        principal.user_id,
    )
    await store_seeded_cells(
        connection, results, principal.tenant_id, slide.id, set_id, cells, len(NUCLEI_CLASSES)
    )
    return set_id
