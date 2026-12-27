import math
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from numpy.typing import NDArray

from parfocal_common.cell_stain import (
    DENSITY_STEPS,
    MAX_STORED,
    STAIN_NAME,
    UNMEASURED,
    StainFacts,
    packed_stain,
)
from parfocal_common.chunk_store import chunk_of, summary_of
from parfocal_ingest.isolated_child import ScopedStorage
from parfocal_ingest.parse_jobs import READER_ERRORS
from parfocal_ingest.patch_service import PatchSource, Region, open_source

READ_MPP = 0.5
LEVEL_TOLERANCE = 1.001
DEFAULT_WHITE = 240.0
GLASS_FLOOR = 200
GLASS_CHROMA = 12
GLASS_SHARE = 0.01
OVERVIEW_PIXELS = 4_000_000
BROWN_DENSITY = 0.35
MIN_BROWN_PIXELS = 2_000
MIN_OUTLINE = 3
MAX_WINDOW_PIXELS = 64_000_000
HEMATOXYLIN = (0.650, 0.704, 0.286)
DAB = (0.268, 0.570, 0.776)

type Rgb = NDArray[np.uint8]
type Floats = NDArray[np.float64]


def unmixing(hematoxylin: Sequence[float] = HEMATOXYLIN, dab: Sequence[float] = DAB) -> Floats:
    first = np.asarray(hematoxylin, np.float64)
    second = np.asarray(dab, np.float64)
    first = first / np.linalg.norm(first)
    second = second / np.linalg.norm(second)
    rest = np.cross(first, second)
    return np.linalg.inv(np.stack([first, second, rest / np.linalg.norm(rest)]))


BROWN_OF = unmixing()[:, 1]


def reading_level(source: PatchSource) -> int:
    fine = [
        index
        for index, level in enumerate(source.levels)
        if source.mpp * level.downsample <= READ_MPP * LEVEL_TOLERANCE
    ]
    return max(fine, key=lambda index: source.levels[index].downsample) if fine else 0


def white_of(source: PatchSource) -> tuple[float, float, float]:
    index = max(range(len(source.levels)), key=lambda item: source.levels[item].downsample)
    level = source.levels[index]
    usual = (DEFAULT_WHITE, DEFAULT_WHITE, DEFAULT_WHITE)
    if level.width * level.height > OVERVIEW_PIXELS:
        return usual
    pixels = source.region(Region(index, 0, 0, level.width, level.height))
    if pixels is None:
        return usual
    low, high = pixels.min(axis=2), pixels.max(axis=2)
    glass = pixels[(low >= GLASS_FLOOR) & (high - low <= GLASS_CHROMA)]
    if len(glass) < GLASS_SHARE * low.size:
        return usual
    red, green, blue = np.median(glass, axis=0)
    return float(red), float(green), float(blue)


def density_table(white: Sequence[float]) -> Floats:
    levels = np.maximum(np.arange(256, dtype=np.float64), 1.0)
    return np.stack([-np.log10(levels / channel) for channel in white])


@dataclass
class Measured:
    red: NDArray[np.uint16]
    green: NDArray[np.uint16]
    blue: NDArray[np.uint16]
    brown_pixels: int = 0
    brown_outside: int = 0
    table: Floats = field(default_factory=lambda: density_table([DEFAULT_WHITE] * 3))

    @classmethod
    def empty(cls, count: int, white: Sequence[float]) -> Measured:
        red, green, blue = (np.full(count, UNMEASURED, np.uint16) for _ in range(3))
        return cls(red, green, blue, table=density_table(white))


@dataclass(frozen=True)
class Outlines:
    rows: NDArray[np.int64]
    offsets: NDArray[np.int64]
    points: NDArray[np.float32]


def outlines_of(arrays: Mapping[str, memoryview], numbers: NDArray[np.uint32]) -> Outlines:
    nuclei = "nucleus_offsets" in arrays
    cells = np.asarray(arrays["offsets"], np.int64)
    ring_points = np.asarray(arrays["points"], np.float32).reshape(-1, 2)
    rows = np.searchsorted(numbers, np.asarray(arrays["number"], np.uint32))
    if not nuclei:
        return Outlines(rows, cells, ring_points)
    inner = np.asarray(arrays["nucleus_offsets"], np.int64)
    inner_points = np.asarray(arrays["nucleus_points"], np.float32).reshape(-1, 2)
    pieces = [
        inner_points[inner[i] : inner[i + 1]]
        if inner[i + 1] > inner[i]
        else ring_points[cells[i] : cells[i + 1]]
        for i in range(len(rows))
    ]
    offsets = np.concatenate([[0], np.cumsum([len(piece) for piece in pieces])])
    joined = np.concatenate(pieces) if pieces else ring_points[:0]
    return Outlines(rows, offsets.astype(np.int64), joined)


def measure_chunk(source: PatchSource, index: int, outlines: Outlines, into: Measured) -> None:
    level = source.levels[index]
    if len(outlines.rows) == 0 or len(outlines.points) == 0:
        return
    places = np.rint(outlines.points / level.downsample - 0.5).astype(np.int64)
    left = max(0, int(places[:, 0].min()))
    top = max(0, int(places[:, 1].min()))
    right = min(level.width, int(places[:, 0].max()) + 1)
    bottom = min(level.height, int(places[:, 1].max()) + 1)
    if right <= left or bottom <= top or (right - left) * (bottom - top) > MAX_WINDOW_PIXELS:
        return
    pixels = source.region(Region(index, left, top, right - left, bottom - top))
    if pixels is None:
        return
    labels = np.zeros(pixels.shape[:2], np.int32)
    local = (places - (left, top)).astype(np.int32)
    for cell in range(len(outlines.rows)):
        ring = local[outlines.offsets[cell] : outlines.offsets[cell + 1]]
        if len(ring) >= MIN_OUTLINE:
            cv2.fillPoly(labels, [ring], cell + 1)
    record(pixels, labels, outlines.rows, into)


def record(pixels: Rgb, labels: NDArray[np.int32], rows: NDArray[np.int64], into: Measured) -> None:
    flat = labels.ravel()
    sizes = np.bincount(flat, minlength=len(rows) + 1)[1:]
    seen = sizes > 0
    brown = np.zeros(flat.shape, np.float64)
    for channel, column in enumerate((into.red, into.green, into.blue)):
        density = into.table[channel][pixels[..., channel].ravel()]
        brown += density * BROWN_OF[channel]
        sums = np.bincount(flat, weights=density, minlength=len(rows) + 1)[1:]
        steps = np.rint(sums[seen] / sizes[seen] * DENSITY_STEPS)
        column[rows[seen]] = np.clip(steps, 0, MAX_STORED).astype(np.uint16)
    dark = brown >= BROWN_DENSITY
    into.brown_pixels += int(dark.sum())
    into.brown_outside += int((dark & (flat == 0)).sum())


def measured_cells(
    source: PatchSource, numbers: NDArray[np.uint32], chunks: Iterable[Mapping[str, memoryview]]
) -> tuple[StainFacts, Measured]:
    white = white_of(source)
    index = reading_level(source)
    into = Measured.empty(len(numbers), white)
    for arrays in chunks:
        measure_chunk(source, index, outlines_of(arrays, numbers), into)
    share = (
        round(into.brown_outside / into.brown_pixels, 4)
        if into.brown_pixels >= MIN_BROWN_PIXELS
        else None
    )
    mpp = source.mpp * source.levels[index].downsample
    known = mpp if math.isfinite(mpp) else None
    return StainFacts(white, known, int((into.red != UNMEASURED).sum()), share), into


def measure_stain(arguments: Mapping[str, Any], storage: ScopedStorage) -> dict[str, Any]:
    slide = storage.fetch(arguments["slide"])
    summary = summary_of(storage.fetch(arguments["summary"]).read_bytes(), "")
    numbers = np.fromiter(summary.numbers(), np.uint32, len(summary))
    chunks = (chunk_of(storage.fetch(key).read_bytes())[1] for key in arguments["chunks"])
    try:
        source = open_source(slide, assumed_mpp=READ_MPP)
        try:
            facts, into = measured_cells(source, numbers, chunks)
        finally:
            source.close()
    except (ValueError, *READER_ERRORS):
        return {"skipped": "unreadable"}
    body = packed_stain(len(numbers), facts, (into.red, into.green, into.blue))
    (Path(arguments["out"]) / STAIN_NAME).write_bytes(body)
    return {"measured": facts.measured, "brown_outside": facts.brown_outside}


def outline_densities(
    source: PatchSource, outlines: Sequence[Sequence[float]]
) -> list[tuple[int, int, int]]:
    into = Measured.empty(len(outlines), white_of(source))
    index = reading_level(source)
    for row, outline in enumerate(outlines):
        points = np.asarray(outline, np.float32).reshape(-1, 2)
        one = Outlines(np.array([row], np.int64), np.array([0, len(points)], np.int64), points)
        measure_chunk(source, index, one, into)
    return [
        (int(red), int(green), int(blue))
        for red, green, blue in zip(into.red, into.green, into.blue, strict=True)
    ]


def measure_outlines(arguments: Mapping[str, Any], storage: ScopedStorage) -> dict[str, Any]:
    slide = storage.fetch(arguments["slide"])
    try:
        source = open_source(slide, assumed_mpp=READ_MPP)
        try:
            return {"densities": outline_densities(source, arguments["outlines"])}
        finally:
            source.close()
    except (ValueError, *READER_ERRORS):
        return {"skipped": "unreadable"}
