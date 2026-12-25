import asyncio
import csv
import hashlib
import io
import json
import math
import shutil
import uuid
import zipfile
from collections.abc import Callable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Any, BinaryIO, Literal, cast

import httpx2
import numpy as np
import openslide
import shapely
import tifffile
from numpy.typing import NDArray
from PIL import Image
from pydantic import BaseModel, ConfigDict, ValidationError
from shapely import STRtree, box
from shapely.geometry import Polygon
from shapely.geometry import shape as shape_of
from shapely.geometry.base import BaseGeometry
from shapely.geometry.polygon import orient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection
from wsidicom import WsiDicom

from parfocal_api.dataset_versions import DatasetVersionChangedError, frozen_parts
from parfocal_api.patch_exports import (
    PATCH_KIND,
    PATCH_LEASE_SECONDS,
    PATCH_STEP,
    patch_export_key,
)
from parfocal_api.review_order_job import still_mine
from parfocal_api.tables import review_tasks, slides
from parfocal_api.training_exports import (
    Manifest,
    ManifestClass,
    ManifestTask,
    NothingSignedOffError,
    dataset,
)
from parfocal_api.validation_split import SplitBy, SplitCounts, SplitSide, counted
from parfocal_common.jobs import JobStoppedError, Step, StepFailedError, StepRun, Workflow
from parfocal_common.object_store import ObjectStore
from parfocal_common.result_store import ObjectResultStore
from parfocal_ingest.identify import Format, Refusal, identify
from parfocal_ingest.isolated_child import ScopedStorage
from parfocal_ingest.isolation import (
    OUTPUT_LIMIT_BYTES,
    JobScope,
    output_folder,
    parse_isolated,
    read_output,
)
from parfocal_ingest.parse_jobs import READER_ERRORS
from parfocal_ingest.pyramid import Level, Pyramid, Reader, main_series, read_pyramid, unpack
from parfocal_ingest.thumbnail import WHITE, background_of, flattened
from parfocal_ingest.workflow import Resources, resources_from_environment

FORMAT = "parfocal-patch-dataset"
FORMAT_VERSION = 1
MANIFEST = "manifest.json"
INDEX = "index.csv"
COCO = "annotations.json"
PART = "patches.zip"
FACTS = "facts.json"
CUT_FAILED = "patch-cut-failed"
MEMBER_LIMIT_BYTES = 64 * 1024 * 1024
BACKGROUND = 0
DRAWN_KINDS = ("region", "cell")
INDEX_COLUMNS = (
    "tile",
    "mask",
    "slide_id",
    "level",
    "downsample",
    "x",
    "y",
    "width",
    "height",
    "classes",
)

type SkipReason = Literal["level-missing", "no-file", "unreadable"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class MaskRule(Strict):
    background: Literal[0]
    label: Literal["class-key"]
    pixel: Literal["centre-inside"]
    kinds: list[str]
    order: Literal["regions-then-cells-largest-first"]
    bits: Literal[8]


class CocoImage(Strict):
    id: int
    file_name: str
    width: int
    height: int
    slide_id: uuid.UUID
    level: int
    downsample: int
    x: int
    y: int


class CocoAnnotation(Strict):
    id: int
    image_id: int
    category_id: int
    segmentation: list[list[float]]
    area: float
    bbox: list[float]
    iscrowd: Literal[0]
    parfocal_id: str | None
    origin: str | None
    kind: str


class CocoSlide(Strict):
    images: list[CocoImage]
    annotations: list[CocoAnnotation]


class CocoCategory(Strict):
    id: int
    name: str
    colour: str
    parfocal_class_id: uuid.UUID


class CocoInfo(Strict):
    description: str
    version: int
    date_created: datetime
    dataset_version: int | None


class CocoFile(Strict):
    info: CocoInfo
    categories: list[CocoCategory]
    images: list[CocoImage]
    annotations: list[CocoAnnotation]


class PatchSlide(Strict):
    slide_id: uuid.UUID
    geojson: str
    level: int
    downsample: int
    width: int
    height: int
    tiles: int
    unclassed_left_out: int
    points_left_out: int = 0
    rois_left_out: int = 0
    mpp_x: float | None = None
    mpp_y: float | None = None
    level_mpp_x: float | None = None
    level_mpp_y: float | None = None
    split: SplitSide | None = None


class PatchSkipped(Strict):
    slide_id: uuid.UUID
    reason: SkipReason


class PatchManifest(Strict):
    format: Literal["parfocal-patch-dataset"]
    version: Literal[1]
    created_at: datetime
    task: ManifestTask
    coordinates: Literal["level-0-pixels"]
    level: int
    tile_size: int
    edge_tiles: Literal["cropped"] = "cropped"
    mask: MaskRule
    classes: list[ManifestClass]
    slides: list[PatchSlide]
    skipped: list[PatchSkipped]
    tiles: int
    dataset_version: int | None = None
    annotations: str | None = None
    split: SplitCounts | None = None


MASK_RULE = MaskRule(
    background=BACKGROUND,
    label="class-key",
    pixel="centre-inside",
    kinds=list(DRAWN_KINDS),
    order="regions-then-cells-largest-first",
    bits=8,
)


@dataclass(frozen=True)
class Labelled:
    key: int
    geometry: BaseGeometry
    kind: str = "region"
    object_id: str | None = None
    origin: str | None = None


@dataclass(frozen=True)
class Tile:
    x: int
    y: int
    width: int
    height: int


@dataclass(frozen=True)
class SlideSource:
    slide_id: uuid.UUID
    path: Path
    found: Format
    pyramid: Pyramid
    geojson: bytes


@dataclass
class Uncut:
    unclassed: int = 0
    points: int = 0
    rois: int = 0


def labelled_of(features: Sequence[Mapping[str, Any]]) -> tuple[list[Labelled], Uncut]:
    ranked: list[tuple[int, float, Labelled]] = []
    uncut = Uncut()
    for feature in features:
        parfocal = feature["properties"]["parfocal"]
        if parfocal["kind"] == "roi":
            uncut.rois += 1
            continue
        if parfocal["kind"] not in DRAWN_KINDS:
            continue
        if parfocal["class_key"] is None:
            uncut.unclassed += 1
            continue
        geometry = shape_of(feature["geometry"])
        if geometry.is_empty:
            continue
        if geometry.geom_type not in ("Polygon", "MultiPolygon"):
            uncut.points += 1
            continue
        shapely.prepare(geometry)
        ranked.append(
            (
                DRAWN_KINDS.index(parfocal["kind"]),
                -geometry.area,
                Labelled(
                    int(parfocal["class_key"]),
                    geometry,
                    str(parfocal["kind"]),
                    parfocal.get("id"),
                    parfocal.get("origin"),
                ),
            )
        )
    ranked.sort(key=lambda item: (item[0], item[1]))
    return [item[2] for item in ranked], uncut


def tiles_of(level: Level, size: int) -> list[Tile]:
    return [
        Tile(x, y, min(size, level.width - x), min(size, level.height - y))
        for y in range(0, level.height, size)
        for x in range(0, level.width, size)
    ]


def centres(start: int, count: int, low: float, high: float, scale: int) -> tuple[int, int]:
    first = max(0, math.ceil(low / scale - start - 0.5))
    last = min(count, math.floor(high / scale - start - 0.5) + 1)
    return first, last


class Painter:
    def __init__(self, shapes: Sequence[Labelled], downsample: int) -> None:
        self.shapes = list(shapes)
        self.downsample = downsample
        self.tree = STRtree([shape.geometry for shape in self.shapes])

    def touches(self, tile: Tile) -> bool:
        scale = self.downsample
        left, top = tile.x * scale, tile.y * scale
        area = box(left, top, left + tile.width * scale, top + tile.height * scale)
        for hit in self.tree.query(area, predicate="intersects"):
            geometry = self.shapes[int(hit)].geometry
            if not (geometry if geometry.is_valid else shapely.make_valid(geometry)).touches(area):
                return True
        return False

    def mask(self, tile: Tile) -> NDArray[np.uint8]:
        scale = self.downsample
        found = np.zeros((tile.height, tile.width), dtype=np.uint8)
        left, top = tile.x * scale, tile.y * scale
        area = box(left, top, left + tile.width * scale, top + tile.height * scale)
        for index in sorted(int(hit) for hit in self.tree.query(area)):
            shape = self.shapes[index]
            low_x, low_y, high_x, high_y = shape.geometry.bounds
            left, right = centres(tile.x, tile.width, low_x, high_x, scale)
            top, bottom = centres(tile.y, tile.height, low_y, high_y, scale)
            if left >= right or top >= bottom:
                continue
            xs = (tile.x + np.arange(left, right) + 0.5) * scale
            ys = (tile.y + np.arange(top, bottom) + 0.5) * scale
            grid_x, grid_y = np.meshgrid(xs, ys)
            inside = shapely.contains_xy(shape.geometry, grid_x, grid_y)
            found[top:bottom, left:right][inside] = shape.key
        return found


def flat_ring(points: Sequence[Sequence[float]]) -> list[float]:
    return [round(value, 2) for point in points for value in point]


def bridged(polygon: Polygon) -> list[float]:
    oriented = orient(polygon)
    ring = list(oriented.exterior.coords)[:-1]
    for hole in oriented.interiors:
        opening = list(hole.coords)[:-1]
        pairs = [(i, j) for i in range(len(ring)) for j in range(len(opening))]
        i, j = min(pairs, key=lambda pair: math.dist(ring[pair[0]], opening[pair[1]]))
        around = opening[j:] + opening[:j] + [opening[j]]
        ring = ring[: i + 1] + around + [ring[i]] + ring[i + 1 :]
    return flat_ring(ring)


def polygons_of(geometry: BaseGeometry) -> list[Polygon]:
    if isinstance(geometry, Polygon):
        return [] if geometry.is_empty else [geometry]
    return [polygon for part in getattr(geometry, "geoms", []) for polygon in polygons_of(part)]


def coco_of(
    painter: Painter, tile: Tile, image_id: int, first_annotation: int
) -> list[CocoAnnotation]:
    scale = painter.downsample
    left, top = tile.x * scale, tile.y * scale
    area = box(left, top, left + tile.width * scale, top + tile.height * scale)
    found: list[CocoAnnotation] = []
    for index in sorted(int(hit) for hit in painter.tree.query(area)):
        shape = painter.shapes[index]
        geometry = shape.geometry if shape.geometry.is_valid else shapely.make_valid(shape.geometry)
        pieces = [
            shapely.transform(piece, lambda points: (points - (left, top)) / scale)
            for piece in polygons_of(geometry.intersection(area))
        ]
        pieces = [piece for piece in pieces if piece.area > 0]
        if not pieces:
            continue
        low_x, low_y, high_x, high_y = shapely.union_all(pieces).bounds
        found.append(
            CocoAnnotation(
                id=first_annotation + len(found),
                image_id=image_id,
                category_id=shape.key,
                segmentation=[bridged(piece) for piece in pieces],
                area=round(sum(piece.area for piece in pieces), 2),
                bbox=[
                    round(low_x, 2),
                    round(low_y, 2),
                    round(high_x - low_x, 2),
                    round(high_y - low_y, 2),
                ],
                iscrowd=0,
                parfocal_id=shape.object_id,
                origin=shape.origin,
                kind=shape.kind,
            )
        )
    return found


@contextmanager
def openslide_reader(
    path: Path, found: Format, level: Level
) -> Iterator[Callable[[Tile], Image.Image]]:
    with openslide.OpenSlide(path) as slide:
        origin_x = origin_y = 0
        if found is Format.LEICA_SCN:
            origin_x = int(slide.properties.get("openslide.region[0].x", 0))
            origin_y = int(slide.properties.get("openslide.region[0].y", 0))
        index = min(
            range(slide.level_count),
            key=lambda k: abs(slide.level_downsamples[k] - level.downsample),
        )
        exact = slide.level_downsamples[index]
        background = background_of(slide)

        def read(tile: Tile) -> Image.Image:
            location = (origin_x + round(tile.x * exact), origin_y + round(tile.y * exact))
            region = slide.read_region(location, index, (tile.width, tile.height))
            return flattened(region, background)

        yield read


@contextmanager
def tifffile_reader(path: Path, level: Level) -> Iterator[Callable[[Tile], Image.Image]]:
    with tifffile.TiffFile(path) as tiff:
        series = main_series(tiff)
        if series is None:
            raise ValueError("no slide series")
        pixels = series.levels[level.index].asarray()

    def read(tile: Tile) -> Image.Image:
        crop = pixels[tile.y : tile.y + tile.height, tile.x : tile.x + tile.width]
        return flattened(Image.fromarray(np.ascontiguousarray(crop)), WHITE)

    yield read


@contextmanager
def dicom_reader(path: Path, level: Level) -> Iterator[Callable[[Tile], Image.Image]]:
    with WsiDicom.open(path) as slide:
        exponent = int(math.log2(level.downsample))

        def read(tile: Tile) -> Image.Image:
            image = slide.read_region((tile.x, tile.y), exponent, (tile.width, tile.height))
            if not isinstance(image, Image.Image):
                raise TypeError("wsidicom returned an array")
            return flattened(image, WHITE)

        yield read


@contextmanager
def level_reader(source: SlideSource, level: Level) -> Iterator[Callable[[Tile], Image.Image]]:
    match source.pyramid.reader:
        case Reader.OPENSLIDE:
            with openslide_reader(source.path, source.found, level) as read:
                yield read
        case Reader.TIFFFILE:
            with tifffile_reader(source.path, level) as read:
                yield read
        case Reader.WSIDICOM:
            with dicom_reader(source.path, level) as read:
                yield read


def png(image: Image.Image) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return buffer.getvalue()


type Row = list[str | int]


def drawn(
    source: SlideSource,
    level_number: int,
    tile_size: int,
    archive: zipfile.ZipFile,
    coco: bool = False,
) -> tuple[list[Row], PatchSlide, CocoSlide]:
    level = source.pyramid.levels[level_number]
    shapes, uncut = labelled_of(json.loads(source.geojson)["features"])
    painter = Painter(shapes, level.downsample)
    tiles = [tile for tile in tiles_of(level, tile_size) if painter.touches(tile)]
    rows: list[Row] = []
    cut = CocoSlide(images=[], annotations=[])
    with level_reader(source, level) as read:
        for tile in tiles:
            x, y = tile.x * level.downsample, tile.y * level.downsample
            name = f"{source.slide_id}/{x}_{y}.png"
            mask = painter.mask(tile)
            archive.writestr(f"tiles/{name}", png(read(tile)))
            archive.writestr(f"masks/{name}", png(Image.fromarray(mask)))
            present = [int(key) for key in np.unique(mask) if key != BACKGROUND]
            if coco:
                cut.images.append(
                    CocoImage(
                        id=len(cut.images) + 1,
                        file_name=f"tiles/{name}",
                        width=tile.width,
                        height=tile.height,
                        slide_id=source.slide_id,
                        level=level_number,
                        downsample=level.downsample,
                        x=x,
                        y=y,
                    )
                )
                cut.annotations += coco_of(painter, tile, len(cut.images), len(cut.annotations) + 1)
            rows.append(
                [
                    f"tiles/{name}",
                    f"masks/{name}",
                    str(source.slide_id),
                    level_number,
                    level.downsample,
                    x,
                    y,
                    tile.width,
                    tile.height,
                    ";".join(str(key) for key in present),
                ]
            )
    slide = PatchSlide(
        slide_id=source.slide_id,
        geojson=geojson_name(source.slide_id),
        level=level_number,
        downsample=level.downsample,
        width=level.width,
        height=level.height,
        tiles=len(tiles),
        unclassed_left_out=uncut.unclassed,
        points_left_out=uncut.points,
        rois_left_out=uncut.rois,
        mpp_x=source.pyramid.scale.mpp_x,
        mpp_y=source.pyramid.scale.mpp_y,
        level_mpp_x=scaled(source.pyramid.scale.mpp_x, level.downsample),
        level_mpp_y=scaled(source.pyramid.scale.mpp_y, level.downsample),
    )
    return rows, slide, cut


def scaled(microns: float | None, downsample: int) -> float | None:
    return None if microns is None else microns * downsample


def geojson_name(slide_id: uuid.UUID) -> str:
    return f"slides/{slide_id}.geojson"


def patch_slide(arguments: Mapping[str, Any], storage: ScopedStorage) -> dict[str, Any]:
    slide_id = uuid.UUID(arguments["slide_id"])
    local = storage.fetch(arguments["key"])
    source = source_of(slide_id, local, Path(arguments["geojson"]).read_bytes())
    if source is None:
        return {"skipped": "unreadable"}
    level = int(arguments["level"])
    if level >= len(source.pyramid.levels):
        return {"skipped": "level-missing"}
    coco = bool(arguments.get("coco"))
    out = Path(arguments["out"])
    try:
        with zipfile.ZipFile(out / PART, "w", zipfile.ZIP_DEFLATED) as archive:
            rows, slide, cut = drawn(source, level, int(arguments["tile_size"]), archive, coco)
    except READER_ERRORS:
        return {"skipped": "unreadable"}
    facts = {
        "rows": rows,
        "slide": slide.model_dump(mode="json"),
        "coco": cut.model_dump(mode="json"),
    }
    (out / FACTS).write_text(json.dumps(facts))
    return {"facts": FACTS}


def checked_row(row: object, slide: PatchSlide) -> Row:
    if not isinstance(row, list) or len(row) != len(INDEX_COLUMNS):
        raise ValueError("row")
    tile, mask, slide_id, *numbers, classes = cast("list[object]", row)
    prefix = f"{slide.slide_id}/"
    if not (
        isinstance(tile, str)
        and isinstance(mask, str)
        and tile.startswith(f"tiles/{prefix}")
        and mask == f"masks/{tile.removeprefix('tiles/')}"
        and slide_id == str(slide.slide_id)
        and isinstance(classes, str)
        and all(isinstance(value, int) and not isinstance(value, bool) for value in numbers)
    ):
        raise ValueError("row")
    return [tile, mask, str(slide.slide_id), *cast("list[int]", numbers), classes]


class PatchWriter:
    def __init__(self, target: BinaryIO, level: int, tile_size: int, coco: bool = False) -> None:
        self.archive = zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED)
        self.level = level
        self.tile_size = tile_size
        self.coco = coco
        self.images: list[CocoImage] = []
        self.objects: list[CocoAnnotation] = []
        self.rows: list[Row] = []
        self.slides: list[PatchSlide] = []
        self.skipped: list[PatchSkipped] = []

    def split_known(self) -> bool:
        return any(slide.split is not None for slide in self.slides)

    def skip(self, slide_id: uuid.UUID, reason: SkipReason) -> None:
        self.skipped.append(PatchSkipped(slide_id=slide_id, reason=reason))

    def add(self, source: SlideSource, split: SplitSide | None = None) -> None:
        if self.level >= len(source.pyramid.levels):
            self.skip(source.slide_id, "level-missing")
            return
        rows, slide, cut = drawn(source, self.level, self.tile_size, self.archive, self.coco)
        self.archive.writestr(slide.geojson, source.geojson)
        self.add_coco(cut)
        self.rows += rows
        self.slides.append(slide.model_copy(update={"split": split}))

    def add_coco(self, cut: CocoSlide) -> None:
        if not self.coco:
            return
        shift = len(self.images)
        first = len(self.objects)
        self.images += [image.model_copy(update={"id": image.id + shift}) for image in cut.images]
        self.objects += [
            item.model_copy(update={"id": item.id + first, "image_id": item.image_id + shift})
            for item in cut.annotations
        ]

    def merge(
        self,
        slide_id: uuid.UUID,
        geojson: bytes,
        facts: Mapping[str, Any],
        part: bytes,
        split: SplitSide | None = None,
    ) -> None:
        reason = facts.get("skipped")
        if reason in ("level-missing", "unreadable"):
            self.skip(slide_id, cast("SkipReason", reason))
            return
        try:
            slide = PatchSlide.model_validate(facts.get("slide"))
            if (slide.slide_id, slide.level, slide.geojson) != (
                slide_id,
                self.level,
                geojson_name(slide_id),
            ):
                raise ValueError("slide")
            rows = [checked_row(row, slide) for row in cast("list[object]", facts.get("rows"))]
            if len(rows) != slide.tiles:
                raise ValueError("rows")
            members = merged_members(part, {str(name) for row in rows for name in row[:2]})
            cut = CocoSlide(images=[], annotations=[])
            if self.coco:
                cut = CocoSlide.model_validate(facts.get("coco"))
                if [image.file_name for image in cut.images] != [row[0] for row in rows] or any(
                    item.image_id < 1 or item.image_id > len(cut.images) for item in cut.annotations
                ):
                    raise ValueError("coco")
        except ValidationError, ValueError, TypeError, zipfile.BadZipFile:
            raise StepFailedError(CUT_FAILED) from None
        for name, data in members:
            self.archive.writestr(name, data)
        self.archive.writestr(slide.geojson, geojson)
        self.add_coco(cut)
        self.rows += rows
        self.slides.append(slide.model_copy(update={"split": split}))

    def finish(
        self,
        task: ManifestTask,
        classes: list[ManifestClass],
        dataset_version: int | None = None,
        split_by: SplitBy = SplitBy.FOLDER,
    ) -> PatchManifest:
        index = io.StringIO()
        writer = csv.writer(index, lineterminator="\n")
        writer.writerow(INDEX_COLUMNS)
        writer.writerows(self.rows)
        self.archive.writestr(INDEX, index.getvalue())
        if self.coco:
            self.archive.writestr(
                COCO,
                CocoFile(
                    info=CocoInfo(
                        description=f"Parfocal patches of {task.code}",
                        version=FORMAT_VERSION,
                        date_created=datetime.now(UTC),
                        dataset_version=dataset_version,
                    ),
                    categories=[
                        CocoCategory(
                            id=item.key,
                            name=item.name,
                            colour=item.colour,
                            parfocal_class_id=item.id,
                        )
                        for item in classes
                    ],
                    images=self.images,
                    annotations=self.objects,
                ).model_dump_json(),
            )
        manifest = PatchManifest(
            format=FORMAT,
            version=FORMAT_VERSION,
            created_at=datetime.now(UTC),
            task=task,
            coordinates="level-0-pixels",
            level=self.level,
            tile_size=self.tile_size,
            mask=MASK_RULE,
            classes=classes,
            slides=self.slides,
            skipped=self.skipped,
            tiles=len(self.rows),
            dataset_version=dataset_version,
            annotations=COCO if self.coco else None,
            split=counted((slide.split for slide in self.slides), split_by)
            if self.split_known()
            else None,
        )
        self.archive.writestr(MANIFEST, manifest.model_dump_json(indent=2))
        self.archive.close()
        return manifest


def source_of(slide_id: uuid.UUID, path: Path, geojson: bytes) -> SlideSource | None:
    try:
        return opened_source(slide_id, path, geojson)
    except READER_ERRORS:
        return None


def opened_source(slide_id: uuid.UUID, path: Path, geojson: bytes) -> SlideSource | None:
    with path.open("rb") as handle:
        found = identify(handle, path.name)
    if found.format is None:
        return None
    opened = path
    if found.variant == "zip":
        unpacked = unpack(path, path.parent / "unpacked", found.format)
        if isinstance(unpacked, Refusal):
            return None
        opened = unpacked
    pyramid = read_pyramid(opened, found)
    if isinstance(pyramid, Refusal):
        return None
    return SlideSource(slide_id, opened, found.format, pyramid, geojson)


def merged_members(part: bytes, names: set[str]) -> list[tuple[str, bytes]]:
    members: list[tuple[str, bytes]] = []
    total = 0
    with zipfile.ZipFile(io.BytesIO(part)) as archive:
        infos = archive.infolist()
        if len(infos) != len(names) or {info.filename for info in infos} != names:
            raise ValueError("members")
        for info in infos:
            with archive.open(info) as member:
                data = member.read(MEMBER_LIMIT_BYTES + 1)
            total += len(data)
            if len(data) > MEMBER_LIMIT_BYTES or total > OUTPUT_LIMIT_BYTES:
                raise ValueError("size")
            members.append((info.filename, data))
    return members


def cut_failure(code: str) -> str:
    return CUT_FAILED if code == Refusal.UNREADABLE else code


async def isolated_slide(
    step: StepRun,
    resources: Resources,
    store: ObjectStore,
    slide_id: uuid.UUID,
    key: str,
    geojson: bytes,
) -> tuple[Mapping[str, Any], bytes]:
    folder = resources.work_dir / str(step.job_id) / str(slide_id)
    out = await asyncio.to_thread(output_folder, folder, "patches")
    source = folder / "annotations.geojson"
    await asyncio.to_thread(source.write_bytes, geojson)

    async def fetcher(wanted: str) -> Path:
        local = folder / PurePosixPath(wanted).name
        await store.download(wanted, local)
        return local

    try:
        facts = await parse_isolated(
            f"{__name__}:patch_slide",
            {
                "slide_id": str(slide_id),
                "key": key,
                "geojson": str(source),
                "level": int(step.input["level"]),
                "tile_size": int(step.input["tile_size"]),
                "coco": step.input.get("format") == "coco",
                "out": str(out),
            },
            JobScope(step.tenant_id, slide_id, (key,)),
            fetcher,
            folder,
            resources.parse_limits,
            resources.parse_tokens,
            inputs=(source,),
        )
        if "skipped" in facts:
            return facts, b""
        written = await asyncio.to_thread(read_output, out, FACTS)
        part = await asyncio.to_thread(read_output, out, PART) or b""
    except StepFailedError as failure:
        raise StepFailedError(cut_failure(failure.code)) from None
    finally:
        await asyncio.to_thread(shutil.rmtree, folder, True)
    if written is None or facts.get("facts") != FACTS:
        raise StepFailedError(CUT_FAILED)
    try:
        found: object = json.loads(written)
    except ValueError:
        raise StepFailedError(CUT_FAILED) from None
    if not isinstance(found, dict):
        raise StepFailedError(CUT_FAILED)
    return cast("dict[str, Any]", found), part


async def source_dataset(
    step: StepRun, connection: AsyncConnection, task: Any, store: ObjectStore
) -> tuple[Manifest, dict[str, bytes]]:
    key = step.input.get("dataset_key")
    if key is None:
        try:
            return await dataset(connection, task, ObjectResultStore(store))
        except NothingSignedOffError as error:
            raise StepFailedError(error.code) from error
    content = await store.get_object(str(key))
    if hashlib.sha256(content).hexdigest() != step.input.get("dataset_sha256"):
        raise StepFailedError(DatasetVersionChangedError.code)
    return frozen_parts(content)


async def export_patches(step: StepRun, resources: Resources) -> Mapping[str, Any]:
    task_id = uuid.UUID(step.input["task_id"])
    async with httpx2.AsyncClient(timeout=60) as http:
        store = resources.store_class(resources.storage, http)
        async with step.transaction() as connection:
            if not await still_mine(connection, step):
                raise JobStoppedError
            task = (
                await connection.execute(select(review_tasks).where(review_tasks.c.id == task_id))
            ).one_or_none()
            if task is None:
                raise StepFailedError("task-missing")
            made, files = await source_dataset(step, connection, task, store)
            originals = {
                row.id: row.original_key
                for row in await connection.execute(
                    select(slides.c.id, slides.c.original_key).where(
                        slides.c.id.in_([entry.slide_id for entry in made.slides])
                    )
                )
            }
        folder = resources.work_dir / str(step.job_id)
        buffer = io.BytesIO()
        writer = PatchWriter(
            buffer,
            int(step.input["level"]),
            int(step.input["tile_size"]),
            step.input.get("format") == "coco",
        )
        try:
            for entry in made.slides:
                if await step.should_stop():
                    raise JobStoppedError
                key = originals.get(entry.slide_id)
                if key is None:
                    writer.skip(entry.slide_id, "no-file")
                    continue
                geojson = files[entry.file.path]
                facts, part = await isolated_slide(
                    step, resources, store, entry.slide_id, key, geojson
                )
                await asyncio.to_thread(
                    writer.merge, entry.slide_id, geojson, facts, part, entry.split
                )
            manifest = writer.finish(
                made.task,
                made.classes,
                made.dataset_version,
                made.split.split_by if made.split else SplitBy.SLIDE,
            )
        finally:
            shutil.rmtree(folder, ignore_errors=True)
        await store.put_object(
            patch_export_key(step.tenant_id, step.job_id), buffer.getvalue(), "application/zip"
        )
    return {
        "slides": len(manifest.slides),
        "skipped": len(manifest.skipped),
        "tiles": manifest.tiles,
    }


def patch_export_workflow(resources: Callable[[], Resources]) -> Workflow:
    async def export_step(step: StepRun) -> Mapping[str, Any]:
        return await export_patches(step, resources())

    return Workflow(
        kind=PATCH_KIND, steps=[Step(PATCH_STEP, export_step)], lease_seconds=PATCH_LEASE_SECONDS
    )


PATCH_EXPORT = patch_export_workflow(resources_from_environment)
