import asyncio
import json
import os
import subprocess
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

import modal

from parfocal_ml.gpu_pool import POOLS, Family
from parfocal_ml.modal_pool import pool_image

L4_POOL = next(pool for pool in POOLS if pool.family is Family.DETECTOR_BEST)
TIMEOUT_SECONDS = 1800
CPU_CORES = 4.0
REMOTE_ONNX = "/models/onnx"
REMOTE_SLIDES = "/slides"
FIXTURES = Path.home() / ".cache" / "parfocal" / "fixtures"
ONNX = Path.home() / ".cache" / "parfocal" / "models" / "onnx"
GRAPH_NAMES = (
    "grandqc-artefacts.onnx",
    "kather-resnet18.onnx",
    "hovernext-lizard.typer.onnx",
    "pathosam.encoder.onnx",
    "pathosam.ais_decoder_full.onnx",
)
SLIDES = ("CMU-1.svs", "CMU-1-Small-Region.svs")
CUDA = "CUDAExecutionProvider"
MODEL = os.environ.get("PARFOCAL_SPIKE_MODEL", "kather-resnet18")
APP_NAME = f"parfocal-spike-region-models-{MODEL}"


def spike_image() -> modal.Image:
    image = pool_image()
    if not modal.is_local():
        return image
    for name in GRAPH_NAMES:
        image = image.add_local_file((ONNX / name).resolve(), f"{REMOTE_ONNX}/{name}")
    for name in SLIDES:
        image = image.add_local_file((FIXTURES / name).resolve(), f"{REMOTE_SLIDES}/{name}")
    return image


app = modal.App(APP_NAME, image=spike_image())


def gpu_report() -> str:
    query = "--query-gpu=name,driver_version,memory.used,memory.total"
    return subprocess.run(
        ["nvidia-smi", query, "--format=csv,noheader"], capture_output=True, text=True, check=False
    ).stdout.strip()


class MemoryStore:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    async def get(self, object_key: str) -> bytes:
        return self.objects[object_key]

    async def get_packed(self, object_key: str) -> bytes:
        return self.objects[object_key]

    async def put(self, object_key: str, data: bytes) -> None:
        self.objects[object_key] = data


@dataclass
class Progress:
    marked: list[int] = field(default_factory=list[int])
    counted: int = 0

    async def done(self) -> frozenset[int]:
        return frozenset()

    async def total(self, count: int) -> None:
        self.counted = count

    async def mark(self, index: int) -> None:
        self.marked.append(index)

    async def should_stop(self) -> bool:
        return False


def opened_slide(name: str):
    import openslide

    from parfocal_ml.stored_slides import LevelTable, opened

    path = Path(REMOTE_SLIDES) / name
    raw = openslide.OpenSlide(str(path))
    mpp = float(raw.properties["openslide.mpp-x"])
    table = LevelTable(raw.dimensions[0], raw.dimensions[1], mpp, raw.level_count)
    raw.close()
    return opened(path, table)


async def region_map(name: str) -> dict[str, object]:
    from parfocal_common.region_maps import REGION_MAPS
    from parfocal_ml.region_maps import (
        assembled_classes,
        class_regions,
        heat_map,
        score_region_tiles,
    )
    from parfocal_ml.region_scorers import SCORERS
    from parfocal_ml.tumor_map import store_tumor_map

    started = time.perf_counter()
    model = REGION_MAPS[name]
    scorer = SCORERS[name](Path(REMOTE_ONNX) / f"{name}.onnx", "L4")
    loaded = time.perf_counter()
    slide = opened_slide(SLIDES[0])
    tissue = slide.tissue()
    store, progress = MemoryStore(), Progress()
    tiles_started = time.perf_counter()
    ran = await score_region_tiles(
        slide.reader, tissue, slide.mpp, scorer, store, "tiles/", progress, 4000
    )
    tiles_seconds = time.perf_counter() - tiles_started
    values = await assembled_classes(tissue, model, store, "tiles/")
    heat = heat_map(values, tissue, model)
    keys = await store_tumor_map(store, heat, "result/", slide.mpp, slide.level_count)
    regions = class_regions(values, tissue, model, slide.width, slide.height)
    finished = time.perf_counter()
    return {
        "model": name,
        "slide": SLIDES[0],
        "slide_size": [slide.width, slide.height],
        "mpp": slide.mpp,
        "tissue_cells": int(tissue.sum()),
        "tiles": ran,
        "load_seconds": round(loaded - started, 2),
        "tile_seconds": round(tiles_seconds, 2),
        "seconds_per_tile": round(tiles_seconds / max(ran, 1), 3),
        "total_seconds": round(finished - started, 2),
        "heatmap_objects": len(keys),
        "regions": {model.classes[position]: len(found) for position, found in regions.items()},
        "providers": list(scorer.session.get_providers()),
    }


async def colon_run() -> dict[str, object]:
    from parfocal_ml.colon_typer import colon_typer_at
    from parfocal_ml.lab_model_worker import ScaledReader
    from parfocal_ml.nuclei import OnnxPathoSam, PathoSamDetector, Quality
    from parfocal_ml.nuclei_run_worker import TypingDetector
    from parfocal_ml.whole_slide import Window, plan_tiles, tile_sizes

    started = time.perf_counter()
    model = OnnxPathoSam(Path(REMOTE_ONNX), providers=[CUDA, "CPUExecutionProvider"])
    typer = colon_typer_at(Path(REMOTE_ONNX) / "hovernext-lizard.typer.onnx")
    loaded = time.perf_counter()
    slide = opened_slide(SLIDES[1])
    assert slide.mpp is not None
    tissue = slide.tissue()
    core, halo = tile_sizes(slide.mpp, Quality.BEST.mpp)
    whole = Window(0, 0, slide.width, slide.height)
    plan = plan_tiles(whole, whole, core, halo, tissue)
    detector = TypingDetector(
        PathoSamDetector(ScaledReader(slide.reader, slide.mpp), model, Quality.BEST, tissue=tissue),
        slide,
        typer,
    )
    counts: dict[int, int] = {}
    cells = 0
    tiles_started = time.perf_counter()
    for tile in plan.tiles:
        found = await detector.detect(plan.window_of(tile))
        cells += len(found)
        for cell in found:
            counts[cell.class_index] = counts.get(cell.class_index, 0) + 1
    tiles_seconds = time.perf_counter() - tiles_started
    from parfocal_common.outline_types import TYPER_CLASSES

    return {
        "model": "hovernext-lizard",
        "slide": SLIDES[1],
        "slide_size": [slide.width, slide.height],
        "mpp": slide.mpp,
        "tiles": len(plan.tiles),
        "cells": cells,
        "types": {TYPER_CLASSES[index]: count for index, count in sorted(counts.items())},
        "load_seconds": round(loaded - started, 2),
        "tile_seconds": round(tiles_seconds, 2),
        "total_seconds": round(time.perf_counter() - started, 2),
        "providers": {
            "encoder": model.encoder.get_providers(),
            "typer": typer.model.session.get_providers(),
        },
    }


def measure_sync(name: str) -> dict[str, object]:
    started = time.perf_counter()
    reply = asyncio.run(colon_run() if name == "hovernext-lizard" else region_map(name))
    return {
        **reply,
        "function_seconds": round(time.perf_counter() - started, 2),
        "gpu": gpu_report(),
        "region": os.environ.get("MODAL_REGION"),
        "task": os.environ.get("MODAL_TASK_ID"),
        "app": os.environ.get("MODAL_APP_ID"),
    }


chosen = L4_POOL
measure_remote = app.function(
    gpu=chosen.gpu.value if chosen.gpu is not None else None,
    memory=(chosen.memory_request_mib, chosen.memory_limit_mib),
    cpu=CPU_CORES,
    timeout=TIMEOUT_SECONDS,
)(measure_sync)


@app.local_entrypoint()
def main(out: str = "") -> None:
    started = time.perf_counter()
    reply = measure_remote.remote(MODEL)
    reply["client_seconds"] = round(time.perf_counter() - started, 2)
    reply["pool"] = chosen.family.value
    text = json.dumps(reply, indent=2)
    print(text)
    if out:
        Path(out).write_text(text)
    sys.stdout.flush()
