import logging
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

from parfocal_common.model_artifacts import ModelArtifacts
from parfocal_common.object_store import ObjectStore
from parfocal_common.region_maps import GRANDQC, KATHER, REGION_MAPS, WEIGHTS_NAME
from parfocal_ml.region_maps import (
    ClassScorer,
    Probabilities,
    area_grid,
    model_side,
    nearest_grid,
    resized_rgb,
)
from parfocal_ml.tumor_map import Rgb

CUDA_PROVIDER = "CUDAExecutionProvider"
PROVIDERS = (CUDA_PROVIDER, "CPUExecutionProvider")
INPUT_NAME = "pixels"
GRANDQC_STRIDE = 32
IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], np.float32)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], np.float32)
PATCH = 224
PATCH_STRIDE = 112
PATCH_BATCH = 64

logger = logging.getLogger("parfocal.region_maps")


class NoCudaRegionModelError(RuntimeError):
    pass


def onnx_session(path: Path, gpu: str | None) -> Any:
    import onnxruntime as ort

    available = set(ort.get_available_providers())
    chosen = [provider for provider in PROVIDERS if provider in available]
    session = ort.InferenceSession(str(path), providers=chosen)
    if gpu is not None and CUDA_PROVIDER not in session.get_providers():
        raise NoCudaRegionModelError(f"the {gpu} pool runs {path.name} on the CPU")
    return session


class OnnxGrandQc:
    def __init__(self, path: Path, gpu: str | None = None) -> None:
        self.session = onnx_session(path, gpu)
        self.model = REGION_MAPS[GRANDQC]

    def run(self, rgb: Rgb) -> Probabilities:
        height, width = rgb.shape[:2]
        below = (GRANDQC_STRIDE - height % GRANDQC_STRIDE) % GRANDQC_STRIDE
        right = (GRANDQC_STRIDE - width % GRANDQC_STRIDE) % GRANDQC_STRIDE
        padded = np.pad(rgb, ((0, below), (0, right), (0, 0)), mode="reflect")
        scaled = (padded.astype(np.float32) / 255.0 - IMAGENET_MEAN) / IMAGENET_STD
        pixels = np.ascontiguousarray(scaled.transpose(2, 0, 1)[None], np.float32)
        out = np.asarray(self.session.run(None, {INPUT_NAME: pixels})[0], np.float32)
        return out[0, :, :height, :width]

    def classes(self, rgb: Rgb, mpp: float) -> Probabilities:
        side = model_side(rgb, mpp, self.model.mpp, GRANDQC_STRIDE)
        return area_grid(self.run(resized_rgb(rgb, side)))


def patch_starts(side: int) -> list[int]:
    starts = list(range(0, side - PATCH + 1, PATCH_STRIDE))
    if starts[-1] != side - PATCH:
        starts.append(side - PATCH)
    return starts


class OnnxKather:
    def __init__(self, path: Path, gpu: str | None = None) -> None:
        self.session = onnx_session(path, gpu)
        self.model = REGION_MAPS[KATHER]

    def run(self, patches: NDArray[np.uint8]) -> Probabilities:
        outputs = []
        for start in range(0, len(patches), PATCH_BATCH):
            batch = patches[start : start + PATCH_BATCH].astype(np.float32) / 255.0
            pixels = np.ascontiguousarray(batch.transpose(0, 3, 1, 2))
            outputs.append(np.asarray(self.session.run(None, {INPUT_NAME: pixels})[0], np.float32))
        return np.concatenate(outputs)

    def classes(self, rgb: Rgb, mpp: float) -> Probabilities:
        side = model_side(rgb, mpp, self.model.mpp, PATCH)
        image = resized_rgb(rgb, side)
        starts = patch_starts(side)
        patches = np.stack(
            [image[top : top + PATCH, left : left + PATCH] for top in starts for left in starts]
        )
        probabilities = self.run(patches).reshape(len(starts), len(starts), -1)
        centres = np.asarray(starts, np.float64) + PATCH / 2
        return nearest_grid(probabilities, centres, side)


SCORERS = {GRANDQC: OnnxGrandQc, KATHER: OnnxKather}


async def fetched_region_scorers(
    storage: ObjectStore, folder: Path, gpu: str | None = None
) -> Mapping[str, ClassScorer]:
    artifacts = ModelArtifacts(storage)
    loaded: dict[str, ClassScorer] = {}
    for name, made in SCORERS.items():
        target = folder / name / WEIGHTS_NAME
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            await artifacts.fetch(name, REGION_MAPS[name].version, WEIGHTS_NAME, target)
            loaded[name] = made(target, gpu)
        except Exception as error:
            logger.warning("%s runs fail as not served, because it did not load: %s", name, error)
    return loaded
