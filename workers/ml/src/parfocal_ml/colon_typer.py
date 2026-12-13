from pathlib import Path

import numpy as np
from numpy.typing import NDArray
from PIL import Image
from skimage.transform import resize

from parfocal_common.model_artifacts import ModelArtifacts
from parfocal_common.object_store import ObjectStore
from parfocal_common.region_maps import COLON_TYPER, COLON_TYPER_VERSION, COLON_TYPER_WEIGHTS
from parfocal_ml.outline_typer_worker import OnnxTyper
from parfocal_ml.typer import CLASS_CHANNELS, PANNUKE_TYPES, TYPER_MPP, ClassMap, Model

LIZARD_MPP = 0.5
LIZARD_HEAD = (
    "neutrophil",
    "epithelial",
    "lymphocyte",
    "plasma",
    "eosinophil",
    "connective",
    "mitosis",
)
LIZARD_CHANNELS = 1 + len(LIZARD_HEAD)
LIZARD_TO_PANNUKE = {
    "neutrophil": "inflammatory",
    "epithelial": "epithelial",
    "lymphocyte": "inflammatory",
    "plasma": "inflammatory",
    "eosinophil": "inflammatory",
    "connective": "connective",
    "mitosis": "neoplastic",
}


def folded(lizard: ClassMap) -> ClassMap:
    out = np.zeros((CLASS_CHANNELS, *lizard.shape[1:]), np.float32)
    out[0] = lizard[0]
    for source, name in enumerate(LIZARD_HEAD, start=1):
        out[1 + PANNUKE_TYPES.index(LIZARD_TO_PANNUKE[name])] += lizard[source]
    return out


class ColonTyper:
    def __init__(self, model: Model) -> None:
        self.model = model

    def __call__(self, rgb: NDArray[np.uint8]) -> ClassMap:
        height, width = rgb.shape[:2]
        scale = TYPER_MPP / LIZARD_MPP
        size = (max(1, round(width * scale)), max(1, round(height * scale)))
        image = Image.fromarray(np.ascontiguousarray(rgb))
        small = np.asarray(image.resize(size, Image.Resampling.BILINEAR), np.uint8)
        lizard = np.asarray(self.model(small), np.float32)
        planes = np.moveaxis(folded(lizard), 0, -1)
        back = resize(planes, (height, width), order=1, preserve_range=True)
        return np.moveaxis(np.asarray(back, np.float32), -1, 0)


def colon_typer_at(path: Path) -> ColonTyper:
    return ColonTyper(OnnxTyper(path))


async def fetched_colon_typer(storage: ObjectStore, folder: Path) -> ColonTyper:
    target = folder / COLON_TYPER / COLON_TYPER_WEIGHTS
    target.parent.mkdir(parents=True, exist_ok=True)
    await ModelArtifacts(storage).fetch(
        COLON_TYPER, COLON_TYPER_VERSION, COLON_TYPER_WEIGHTS, target
    )
    return colon_typer_at(target)
