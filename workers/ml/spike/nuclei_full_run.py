import asyncio
import io
import json
import os
import subprocess
import sys
import tarfile
import time
from dataclasses import dataclass, field
from pathlib import Path

import modal

from parfocal_ml.gpu_pool import POOLS, Family
from parfocal_ml.modal_pool import pool_image

APP_NAME = "parfocal-spike-nuclei-full-run"
POOL = next(pool for pool in POOLS if pool.family is Family.DETECTOR_BEST)
TIMEOUT_SECONDS = int(5.5 * 3600)
DEADLINE_SECONDS = 5 * 3600
CHECKPOINT_TILES = 200
PRINT_EVERY = 25
CPU_CORES = 4.0
REMOTE_ONNX = "/models/onnx"
SLIDE_FOLDER = "/tmp/slides"
FIXTURE = "test_001.tif"
FIXTURE_SHA256 = "eda774b4f9f44eba0aead16a5fdf27a9452b7769f569b553d330ff7fc6719f0e"
RESULT_KEY = "fixtures/model-results/test_001-nuclei-run.tar"
GRAPH_NAMES = (
    "pathosam.encoder.onnx",
    "pathosam.ais_decoder_full.onnx",
    "hovernext-pannuke.typer.onnx",
)
CUDA = "CUDAExecutionProvider"
STORAGE_KEYS = ("R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")


def repository_env() -> dict[str, str]:
    default = Path(__file__).resolve().parents[3] / ".env"
    source = Path(os.environ.get("PARFOCAL_ENV_FILE", default))
    values: dict[str, str] = {}
    for line in source.read_text().splitlines():
        name, _, value = line.partition("=")
        if name.strip() in STORAGE_KEYS:
            values[name.strip()] = value.strip().strip('"')
    missing = [name for name in STORAGE_KEYS if name not in values]
    if missing:
        raise SystemExit(f"The root .env lacks {', '.join(missing)}")
    return values


def spike_image() -> modal.Image:
    image = pool_image()
    if not modal.is_local():
        return image
    local = Path.home() / ".cache" / "parfocal" / "models" / "onnx"
    for name in GRAPH_NAMES:
        image = image.add_local_file((local / name).resolve(), f"{REMOTE_ONNX}/{name}")
    return image


app = modal.App(APP_NAME, image=spike_image())
secrets = [modal.Secret.from_dict(repository_env())] if modal.is_local() else []


@dataclass
class Clock:
    started: float = field(default_factory=time.perf_counter)

    def elapsed(self) -> float:
        return time.perf_counter() - self.started


def gpu_report() -> str:
    query = "--query-gpu=name,driver_version,memory.used,memory.total"
    done = subprocess.run(
        ["nvidia-smi", query, "--format=csv,noheader"], capture_output=True, text=True
    )
    return done.stdout.strip()


def location_of():
    from parfocal_common.object_store import StorageLocation

    return StorageLocation(
        endpoint=os.environ["R2_ENDPOINT"].rstrip("/"),
        region="auto",
        bucket=os.environ["R2_BUCKET"],
        access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
    )


async def downloaded() -> Path:
    import httpx2

    from parfocal_common.object_store import ObjectStore

    folder = Path(SLIDE_FOLDER)
    await asyncio.to_thread(folder.mkdir, parents=True, exist_ok=True)
    target = folder / FIXTURE
    partial = target.with_name(target.name + ".part")
    async with httpx2.AsyncClient(timeout=120.0) as http:
        result = await ObjectStore(location_of(), http).download(f"fixtures/{FIXTURE}", partial)
    if result.sha256 != FIXTURE_SHA256:
        raise RuntimeError(f"{FIXTURE} arrived with SHA-256 {result.sha256}")
    partial.replace(target)
    return target


def archive_of(chunks: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w") as archive:
        for key, data in sorted(chunks.items()):
            info = tarfile.TarInfo(key.rsplit("/", 1)[-1])
            info.size = len(data)
            archive.addfile(info, io.BytesIO(data))
    return buffer.getvalue()


async def uploaded(chunks: dict[str, bytes]) -> int:
    import httpx2

    from parfocal_common.object_store import ObjectStore

    body = archive_of(chunks)
    async with httpx2.AsyncClient(timeout=300.0) as http:
        await ObjectStore(location_of(), http).put_object(RESULT_KEY, body, "application/x-tar")
    return len(body)


def measure_sync() -> dict[str, object]:
    return asyncio.run(measure())


async def measure() -> dict[str, object]:
    import openslide

    from parfocal_common.jobs import JobStoppedError
    from parfocal_ml.lab_model_worker import ScaledReader
    from parfocal_ml.nuclei import OnnxPathoSam, PathoSamDetector, Quality
    from parfocal_ml.nuclei_run_worker import TypingDetector
    from parfocal_ml.outline_typer_worker import OnnxTyper
    from parfocal_ml.stored_slides import LevelTable, opened
    from parfocal_ml.whole_slide import Tile, Window, plan_tiles, run_tiles, tile_sizes

    clock = Clock()
    path = await downloaded()
    download_seconds = clock.elapsed()
    raw = openslide.OpenSlide(str(path))
    mpp = float(raw.properties["openslide.mpp-x"])
    table = LevelTable(raw.dimensions[0], raw.dimensions[1], mpp, raw.level_count)
    raw.close()
    slide = opened(path, table)
    tissue = slide.tissue()
    core, halo = tile_sizes(mpp, Quality.BEST.mpp)
    whole = Window(0, 0, slide.width, slide.height)
    plan = plan_tiles(whole, whole, core, halo, tissue)

    model = OnnxPathoSam(Path(REMOTE_ONNX), providers=[CUDA, "CPUExecutionProvider"])
    typer = OnnxTyper(Path(REMOTE_ONNX) / "hovernext-pannuke.typer.onnx")
    providers = {
        "encoder": model.encoder.get_providers(),
        "decoder": model.decoder.get_providers(),
        "typer": typer.session.get_providers(),
    }
    if any(found[0] != CUDA for found in providers.values()):
        return {"error": "a graph did not load on CUDA", "providers": providers}
    detector = TypingDetector(
        PathoSamDetector(ScaledReader(slide.reader, mpp), model, Quality.BEST, tissue=tissue),
        slide,
        typer,
    )

    chunks: dict[str, bytes] = {}

    class Store:
        async def put(self, object_key: str, data: bytes) -> None:
            chunks[object_key] = data

    @dataclass
    class Progress:
        marked: int = 0
        cells: int = 0
        typed: int = 0
        started: float = 0.0
        stopped: str | None = None
        uploads: int = 0

        async def done(self) -> frozenset[int]:
            return frozenset()

        async def total(self, count: int) -> None:
            self.started = time.perf_counter()

        async def mark(self, tile: Tile, objects: int, typed: int) -> None:
            self.marked += 1
            self.cells += objects
            self.typed += typed
            if self.marked % PRINT_EVERY == 0:
                print(
                    f"{self.marked}/{len(plan.tiles)} tiles, {self.cells} cells, "
                    f"{clock.elapsed():.0f} s",
                    flush=True,
                )
            if self.marked % CHECKPOINT_TILES == 0:
                await uploaded(chunks)
                self.uploads += 1

        async def should_stop(self) -> bool:
            if clock.elapsed() > DEADLINE_SECONDS:
                self.stopped = "internal deadline"
            return self.stopped is not None

    progress = Progress()
    stopped_by = None
    try:
        await run_tiles(plan, plan.tiles, detector, Store(), "run/", progress)
    except JobStoppedError:
        stopped_by = progress.stopped
    tiles_seconds = time.perf_counter() - progress.started
    archive_bytes = await uploaded(chunks)
    return {
        "fixture": FIXTURE,
        "slide": {"width": slide.width, "height": slide.height, "mpp": mpp},
        "tissue_cells": int(tissue.sum()),
        "core": core,
        "halo": halo,
        "tiles_planned": len(plan.tiles),
        "tiles_done": progress.marked,
        "cells_stored": progress.cells,
        "cells_typed": progress.typed,
        "chunk_bytes": sum(len(data) for data in chunks.values()),
        "archive_bytes": archive_bytes,
        "result_key": RESULT_KEY,
        "stopped": stopped_by,
        "download_seconds": download_seconds,
        "tiles_seconds": tiles_seconds,
        "wall_seconds": clock.elapsed(),
        "providers": providers,
        "gpu": gpu_report(),
        "cpu_count": os.cpu_count(),
        "region": os.environ.get("MODAL_REGION"),
        "task": os.environ.get("MODAL_TASK_ID"),
    }


measure_remote = app.function(
    gpu=POOL.gpu.value if POOL.gpu is not None else None,
    memory=(POOL.memory_request_mib, POOL.memory_limit_mib),
    cpu=CPU_CORES,
    timeout=TIMEOUT_SECONDS,
    secrets=secrets,
)(measure_sync)


@app.local_entrypoint()
def main(out: str = "") -> None:
    started = time.perf_counter()
    reply = measure_remote.remote()
    reply["client_seconds"] = time.perf_counter() - started
    reply["pool"] = {"family": POOL.family.value, "gpu": POOL.gpu.value if POOL.gpu else None}
    text = json.dumps(reply, indent=2)
    print(text)
    if out:
        Path(out).write_text(text)
    sys.stdout.flush()
