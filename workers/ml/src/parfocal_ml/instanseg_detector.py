import asyncio
import json
import threading
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

import numpy as np
from numpy.typing import NDArray
from scipy import ndimage, sparse
from scipy.sparse.csgraph import connected_components

from parfocal_common.chunk_store import Cell
from parfocal_ml.nuclei import (
    AisOptions,
    Outline,
    RegionReader,
    as_cell,
    default_providers,
    model_size,
)
from parfocal_ml.nuclei import traced as traced_outlines
from parfocal_ml.whole_slide import Window

NETWORK_FILE = "instanseg-fcn.onnx"
POST_PROCESS_FILE = "instanseg-postprocess.json"
WEIGHTS_FILES = (NETWORK_FILE, POST_PROCESS_FILE)
MODEL_MPP = 0.5
MAP_CHANNELS = 5
SIZE_MULTIPLE = 16
INPUT_FLOOR = -2.0
INPUT_CEILING = 3.0
LOW_PERCENTILE = 0.1
HIGH_PERCENTILE = 99.9
STRETCH_EPSILON = np.float32(1e-6)
COORDINATE_SPAN = 64 / 256
SEED_SCALE = np.float32(15)
FIELD_SCALE = np.float32(8)
HALF = np.float32(0.5)
HOLE_REACH = 3
EIGHT_NEIGHBOURS = np.ones((3, 3), bool)
OUTLINE_OPTIONS = AisOptions(min_area=5, outline_smoothing=0.0)

type Rgb = NDArray[np.uint8]
type Labels = NDArray[np.int32]
type Floats = NDArray[np.float32]


@dataclass(frozen=True)
class DenseLayer:
    weights: NDArray[np.float64]
    bias: NDArray[np.float64]


@dataclass(frozen=True)
class PostProcess:
    classifier: tuple[DenseLayer, ...]
    mask_threshold: float
    peak_distance: int
    seed_threshold: float
    overlap_threshold: float
    window_size: int


def post_process_of(document: Mapping[str, Any]) -> PostProcess:
    layers = tuple(
        DenseLayer(
            np.asarray(layer["weights"], np.float32).astype(np.float64),
            np.asarray(layer["bias"], np.float32).astype(np.float64),
        )
        for layer in document["classifier"]
    )
    if not layers:
        raise ValueError("InstanSeg post-processing has no classifier")
    for layer in layers:
        if layer.weights.ndim != 2 or layer.bias.shape != (layer.weights.shape[0],):
            raise ValueError("InstanSeg classifier layer has inconsistent shapes")
    return PostProcess(
        classifier=layers,
        mask_threshold=float(document["maskThreshold"]),
        peak_distance=int(document["peakDistance"]),
        seed_threshold=float(document["seedThreshold"]),
        overlap_threshold=float(document["overlapThreshold"]),
        window_size=int(document["windowSize"]),
    )


def load_post_process(path: Path) -> PostProcess:
    return post_process_of(json.loads(path.read_text()))


def sigmoid(values: NDArray[Any]) -> Floats:
    return (1 / (1 + np.exp(-values.astype(np.float64)))).astype(np.float32)


def stretched(rgb: Rgb) -> Floats:
    channels = np.moveaxis(rgb[..., :3].astype(np.float32), -1, 0)
    low = np.percentile(channels, LOW_PERCENTILE, axis=(1, 2), keepdims=True).astype(np.float32)
    high = np.percentile(channels, HIGH_PERCENTILE, axis=(1, 2), keepdims=True).astype(np.float32)
    return ((channels - low) / ((high - low) + STRETCH_EPSILON)).astype(np.float32)


def padded_size(size: int, least: int) -> int:
    return max(
        -(-size // SIZE_MULTIPLE) * SIZE_MULTIPLE, -(-least // SIZE_MULTIPLE) * SIZE_MULTIPLE
    )


def network_input(planes: Floats, least: int = 0) -> Floats:
    _, height, width = planes.shape
    pad_rows = padded_size(height, least) - height
    pad_columns = padded_size(width, least) - width
    padded = np.pad(planes, ((0, 0), (0, pad_rows), (0, pad_columns)), mode="reflect")
    return np.clip(padded, INPUT_FLOOR, INPUT_CEILING).astype(np.float32)[None]


def coordinates(count: int) -> Floats:
    end = count * COORDINATE_SPAN
    step = end / (count - 1) if count > 1 else 0.0
    return (np.arange(count, dtype=np.float64) * step).astype(np.float32)


@dataclass(frozen=True)
class Planes:
    field_row: Floats
    field_column: Floats
    sigma_row: Floats
    sigma_column: Floats
    seed_map: Floats


def planes_of(maps: Floats, height: int, width: int) -> Planes:
    cropped = maps[:, :height, :width].astype(np.float32)
    across = (sigmoid(cropped[0]) - HALF) * FIELD_SCALE
    down = (sigmoid(cropped[1]) - HALF) * FIELD_SCALE
    return Planes(
        field_row=(across + coordinates(width)[None, :]).astype(np.float32),
        field_column=(down + coordinates(height)[:, None]).astype(np.float32),
        sigma_row=cropped[2],
        sigma_column=cropped[3],
        seed_map=((cropped[4] / SEED_SCALE) + HALF).astype(np.float32),
    )


def seed_peaks(seed_map: Floats, distance: int, threshold: float) -> NDArray[np.intp]:
    height, width = seed_map.shape
    padded = np.pad(seed_map, distance, constant_values=-np.inf)
    peak = seed_map > np.float32(threshold)
    for dr in range(-distance, distance + 1):
        for dc in range(-distance, distance + 1):
            if dr == 0 and dc == 0:
                continue
            neighbour = padded[
                distance + dr : distance + dr + height, distance + dc : distance + dc + width
            ]
            earlier = dr < 0 or (dr == 0 and dc < 0)
            peak &= neighbour < seed_map if earlier else neighbour <= seed_map
    return np.flatnonzero(peak)


def classified(layers: Sequence[DenseLayer], features: NDArray[np.float64]) -> Floats:
    values = features
    for index, layer in enumerate(layers):
        summed = (values @ layer.weights.T + layer.bias).astype(np.float32)
        last = index == len(layers) - 1
        values = (summed if last else np.maximum(summed, 0)).astype(np.float64)
    return sigmoid(values[:, 0])


def components_of(mask: NDArray[np.bool_]) -> Labels:
    components = np.zeros(mask.shape, np.int32)
    ndimage.label(mask, EIGHT_NEIGHBOURS, output=components)
    return components


def reached_from(inside: NDArray[np.bool_], row: int, column: int) -> NDArray[np.bool_]:
    components = components_of(inside)
    near = components[
        max(0, row - 1) : row + 2,
        max(0, column - 1) : column + 2,
    ]
    wanted = np.unique(near[near > 0])
    return np.isin(components, wanted) if wanted.size else np.zeros_like(inside)


def holes_in(filled: NDArray[np.bool_]) -> NDArray[np.bool_]:
    holes = np.zeros_like(filled)
    rows, columns = np.nonzero(filled)
    if rows.size == 0:
        return holes
    side_rows, side_columns = filled.shape
    margin = HOLE_REACH + 1
    top, bottom = max(0, rows.min() - margin), min(side_rows, rows.max() + margin + 1)
    left, right = max(0, columns.min() - margin), min(side_columns, columns.max() + margin + 1)
    reach = np.ones((2 * HOLE_REACH + 1, 2 * HOLE_REACH + 1), bool)
    near = np.asarray(ndimage.binary_dilation(filled, reach), bool)[top:bottom, left:right]
    open_ground = ~filled[top:bottom, left:right]
    components = components_of(open_ground)
    outside = np.unique(components[open_ground & ~near])
    enclosed = open_ground & ~np.isin(components, outside[outside > 0])
    holes[top:bottom, left:right] = enclosed
    return holes


@dataclass
class SeedMasks:
    pixels: list[NDArray[np.intp]]
    probabilities: list[Floats]


def seed_masks(
    planes: Planes, seeds: NDArray[np.intp], height: int, width: int, post: PostProcess
) -> SeedMasks:
    half = min(post.window_size, height, width)
    side = 2 * half
    threshold = np.float32(post.mask_threshold)
    masks = SeedMasks([], [])
    for centre in seeds:
        row, column = divmod(int(centre), width)
        top = min(max(row, half), height - half) - half
        left = min(max(column, half), width - half) - half
        window = (slice(top, top + side), slice(left, left + side))
        features = np.stack(
            [
                (planes.field_row[window] - planes.field_row[row, column]).ravel(),
                (planes.field_column[window] - planes.field_column[row, column]).ravel(),
                planes.sigma_row[window].ravel(),
                planes.sigma_column[window].ravel(),
            ],
            axis=1,
        ).astype(np.float64)
        probability = classified(post.classifier, features).reshape(side, side)
        filled = reached_from(probability >= threshold, row - top, column - left)
        holes = holes_in(filled)
        local_rows, local_columns = np.nonzero(filled | holes)
        chosen = np.where(holes, threshold, probability)[local_rows, local_columns]
        masks.pixels.append((local_rows + top) * width + local_columns + left)
        masks.probabilities.append(chosen.astype(np.float32))
    return masks


def merged_seeds(masks: SeedMasks, size: int, overlap: float) -> NDArray[np.int32]:
    count = len(masks.pixels)
    areas = np.array([len(pixels) for pixels in masks.pixels], np.float64)
    rows = np.repeat(np.arange(count), areas.astype(np.intp))
    columns = np.concatenate(masks.pixels) if count else np.zeros(0, np.intp)
    membership = sparse.csr_matrix(
        (np.ones(len(columns), np.int32), (rows, columns)), shape=(count, size)
    )
    shared = sparse.triu(membership @ membership.T, k=1).tocoo()
    smaller = np.minimum(areas[shared.row], areas[shared.col])
    ratio = (shared.data / smaller).astype(np.float32)
    linked = ratio > np.float32(overlap)
    graph = sparse.coo_matrix(
        (np.ones(int(linked.sum()), np.int8), (shared.row[linked], shared.col[linked])),
        shape=(count, count),
    )
    _, component = connected_components(graph, directed=False)
    first = np.full(int(component.max()) + 1 if count else 0, count, np.int32)
    np.minimum.at(first, component, np.arange(count, dtype=np.int32))
    return (first[component] + 1).astype(np.int32)


@dataclass(frozen=True)
class InstanSegLabels:
    labels: Labels
    probability: Floats
    seeds: int


def instanseg_labels(maps: Floats, height: int, width: int, post: PostProcess) -> InstanSegLabels:
    if maps.shape[0] < MAP_CHANNELS or maps.shape[1] < height or maps.shape[2] < width:
        raise ValueError("InstanSeg maps must hold five channels over the whole tile")
    labels = np.zeros(height * width, np.int32)
    best = np.full(height * width, -1, np.float32)
    planes = planes_of(maps, height, width)
    seeds = seed_peaks(planes.seed_map, post.peak_distance, post.seed_threshold)
    if seeds.size == 0:
        return InstanSegLabels(
            labels.reshape(height, width), np.zeros((height, width), np.float32), 0
        )
    masks = seed_masks(planes, seeds, height, width, post)
    for seed, (pixels, probabilities) in enumerate(
        zip(masks.pixels, masks.probabilities, strict=True)
    ):
        better = probabilities > best[pixels]
        best[pixels[better]] = probabilities[better]
        labels[pixels[better]] = seed + 1
    merged = merged_seeds(masks, height * width, post.overlap_threshold)
    owned = labels > 0
    labels[owned] = merged[labels[owned] - 1]
    probability = np.where(owned, best, 0).astype(np.float32)
    return InstanSegLabels(
        labels.reshape(height, width), probability.reshape(height, width), int(seeds.size)
    )


class OnnxInstanSeg:
    def __init__(self, folder: Path, providers: Sequence[str] | None = None) -> None:
        import onnxruntime as ort

        chosen = list(providers) if providers else default_providers(ort.get_available_providers())
        self.session: Any = ort.InferenceSession(str(folder / NETWORK_FILE), providers=chosen)
        self.post = load_post_process(folder / POST_PROCESS_FILE)

    def providers(self) -> tuple[str, ...]:
        return tuple(self.session.get_providers())

    def segment(self, rgb: Rgb) -> InstanSegLabels:
        height, width = rgb.shape[:2]
        least = 2 * self.post.window_size
        pixels = network_input(stretched(rgb), least)
        name = self.session.get_inputs()[0].name
        (maps,) = self.session.run(None, {name: pixels})
        post_height, post_width = max(height, least), max(width, least)
        found = instanseg_labels(
            np.asarray(maps[0], np.float32), post_height, post_width, self.post
        )
        return InstanSegLabels(
            np.ascontiguousarray(found.labels[:height, :width]),
            np.ascontiguousarray(found.probability[:height, :width]),
            found.seeds,
        )


def outlines_of(found: InstanSegLabels, options: AisOptions = OUTLINE_OPTIONS) -> list[Outline]:
    return traced_outlines(found.labels, found.probability, options)


class CellSegmenter(Protocol):
    def segment(self, rgb: Rgb) -> InstanSegLabels: ...


@dataclass
class InstanSegDetector:
    reader: RegionReader
    model: CellSegmenter
    options: AisOptions = OUTLINE_OPTIONS
    classes: int = 1
    gpu: threading.Lock = field(default_factory=threading.Lock, repr=False, compare=False)

    def segmented(self, rgb: Rgb) -> InstanSegLabels:
        with self.gpu:
            return self.model.segment(rgb)

    async def detect(self, window: Window) -> Sequence[Cell]:
        width, height = model_size(window, self.reader.mpp / MODEL_MPP)
        rgb = await self.reader.read(window, width, height)
        scale_x, scale_y = width / window.width, height / window.height
        found = await asyncio.to_thread(self.segmented, rgb)
        outlines = await asyncio.to_thread(outlines_of, found, self.options)
        return [as_cell(outline, window, scale_x, scale_y) for outline in outlines]
