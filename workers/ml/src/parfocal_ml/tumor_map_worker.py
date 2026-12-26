import asyncio
import logging
import os
import tempfile
import threading
import uuid
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx2
import numpy as np
from numpy.typing import NDArray
from sqlalchemy.ext.asyncio import AsyncEngine

from parfocal_common.db import create_engine
from parfocal_common.jobs import Shift, Workflow, jobs_for, release_crashed, work, worker_name
from parfocal_common.model_artifacts import ModelArtifacts
from parfocal_common.model_runs import Detectors, claim_model_run, detectors_of, run_model_run
from parfocal_common.object_store import ObjectStore
from parfocal_common.result_store import ObjectResultStore, ResultStore
from parfocal_common.settings import StorageSettings, load_settings
from parfocal_common.tumor_maps import MODEL, MODEL_VERSION
from parfocal_ml.region_maps import ClassScorer
from parfocal_ml.region_scorers import fetched_region_scorers
from parfocal_ml.sam_contract import onnx_dir
from parfocal_ml.stored_slides import StoredSlides
from parfocal_ml.tumor_map import Rgb, Scorer
from parfocal_ml.tumor_map_job import tumor_map_workflow

WEIGHTS_NAME = "model.onnx"
LOCAL_WEIGHTS = "camelyon-tumor.onnx"
INPUT_NAME = "pixels"
CUDA_PROVIDER = "CUDAExecutionProvider"
PROVIDERS = (CUDA_PROVIDER, "CPUExecutionProvider")
DEFAULT_IDLE_EXIT_SECONDS = 30.0
DEFAULT_POLL_SECONDS = 1.0
CLAIM_FOR_SECONDS = 1800.0
LEFT_WAITING = "left_waiting"
STORAGE_TIMEOUT_SECONDS = 60.0

logger = logging.getLogger("parfocal.drains")


def local_weights(folder: Path | None = None) -> Path | None:
    path = (folder or onnx_dir()) / LOCAL_WEIGHTS
    return path if path.is_file() else None


class NoCudaError(RuntimeError):
    pass


def refuse_cpu_on_a_gpu(providers: tuple[str, ...], gpu: str | None) -> None:
    if gpu is not None and CUDA_PROVIDER not in providers:
        raise NoCudaError(f"the {gpu} pool runs the tumor model on {', '.join(providers)}")


class OnnxTumorScorer:
    def __init__(self, path: Path, gpu: str | None = None) -> None:
        import onnxruntime as ort

        available = set(ort.get_available_providers())
        chosen = [provider for provider in PROVIDERS if provider in available]
        self.session = ort.InferenceSession(str(path), providers=chosen)
        self.providers = tuple(self.session.get_providers())
        refuse_cpu_on_a_gpu(self.providers, gpu)

    def score(self, rgb: Rgb) -> NDArray[np.float32]:
        scaled = rgb.astype(np.float32) / 127.5 - 1.0
        pixels = np.ascontiguousarray(scaled.transpose(2, 0, 1)[None])
        logits = np.asarray(self.session.run(None, {INPUT_NAME: pixels})[0], np.float32)
        return (1.0 / (1.0 + np.exp(-logits[0, 0]))).astype(np.float32)


@dataclass(frozen=True)
class Drain:
    idle_exit_seconds: float = DEFAULT_IDLE_EXIT_SECONDS
    poll_seconds: float = DEFAULT_POLL_SECONDS
    tenant_id: uuid.UUID | None = None
    claim_for_seconds: float = CLAIM_FOR_SECONDS


def answer_of(finished: int, left: threading.Event) -> dict[str, Any]:
    return {"finished": finished, **({LEFT_WAITING: True} if left.is_set() else {})}


async def drain_model_runs(
    engine: AsyncEngine,
    plan: Workflow,
    worker: str,
    drain: Drain,
    detectors: Detectors,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    on_left_waiting: Callable[[], None] | None = None,
) -> int:
    finished = 0
    mine = jobs_for({plan.kind: plan}, drain.tenant_id, only=detectors_of(detectors))
    shift = Shift(engine, mine, drain.idle_exit_seconds, drain.claim_for_seconds)
    while await shift.goes_on():
        claimed = await claim_model_run(engine, worker, plan, drain.tenant_id, detectors=detectors)
        if claimed is None:
            await sleep(drain.poll_seconds)
            shift.rested(drain.poll_seconds)
            continue
        try:
            await run_model_run(engine, claimed, worker)
        except Exception:
            logger.exception("model run crashed", extra={"job_id": str(claimed.job.job_id)})
            await release_crashed(engine, claimed.job, worker)
        finished += 1
        shift.worked()
    if shift.left_waiting and on_left_waiting is not None:
        on_left_waiting()
    return finished


def drain_of(call: Mapping[str, object]) -> Drain:
    idle = call.get("idle_exit_seconds", DEFAULT_IDLE_EXIT_SECONDS)
    poll = call.get("poll_seconds", DEFAULT_POLL_SECONDS)
    tenant = call.get("tenant_id")
    return Drain(
        float(idle) if isinstance(idle, int | float) else DEFAULT_IDLE_EXIT_SECONDS,
        float(poll) if isinstance(poll, int | float) else DEFAULT_POLL_SECONDS,
        uuid.UUID(tenant) if isinstance(tenant, str) else None,
    )


async def drain_tumor_maps(
    engine: AsyncEngine,
    slides: StoredSlides,
    scorer: Scorer,
    store: ResultStore,
    worker: str,
    drain: Drain,
    gpu: str | None = None,
    region_scorers: Mapping[str, ClassScorer] | None = None,
    on_left_waiting: Callable[[], None] | None = None,
) -> int:
    plan = tumor_map_workflow(slides.open, scorer, store, gpu=gpu, region_scorers=region_scorers)
    try:
        return await work(
            engine,
            [plan],
            worker,
            drain.idle_exit_seconds,
            drain.poll_seconds,
            drain.tenant_id,
            stop_after_seconds=drain.claim_for_seconds,
            on_left_waiting=on_left_waiting,
        )
    finally:
        slides.close()


async def drained_from_storage(
    engine: AsyncEngine,
    storage: ObjectStore,
    scorer: Scorer,
    call: Mapping[str, object],
    gpu: str | None = None,
    region_scorers: Mapping[str, ClassScorer] | None = None,
    on_left_waiting: Callable[[], None] | None = None,
) -> int:
    with tempfile.TemporaryDirectory() as folder:
        slides = StoredSlides(storage, Path(folder))
        store = ObjectResultStore(storage)
        return await drain_tumor_maps(
            engine,
            slides,
            scorer,
            store,
            worker_name(),
            drain_of(call),
            gpu,
            region_scorers,
            on_left_waiting,
        )


async def fetched_scorer(
    storage: ObjectStore, folder: Path, gpu: str | None = None
) -> OnnxTumorScorer:
    weights = folder / WEIGHTS_NAME
    await ModelArtifacts(storage).fetch(MODEL, MODEL_VERSION, WEIGHTS_NAME, weights)
    return OnnxTumorScorer(weights, gpu)


async def drained_from_environment(
    call: Mapping[str, object], gpu: str | None, on_left_waiting: Callable[[], None] | None = None
) -> int:
    engine = create_engine(os.environ["DATABASE_URL"])
    location = load_settings(StorageSettings).storage()
    try:
        async with httpx2.AsyncClient(timeout=STORAGE_TIMEOUT_SECONDS) as http:
            storage = ObjectStore(location, http)
            with tempfile.TemporaryDirectory() as folder:
                scorer = await fetched_scorer(storage, Path(folder), gpu)
                regions = await fetched_region_scorers(storage, Path(folder), gpu)
                return await drained_from_storage(
                    engine, storage, scorer, call, gpu, regions, on_left_waiting
                )
    finally:
        await engine.dispose()


def run_tumor_maps(call: Mapping[str, object], gpu: str | None = None) -> dict[str, Any]:
    left = threading.Event()
    return answer_of(asyncio.run(drained_from_environment(call, gpu, left.set)), left)
