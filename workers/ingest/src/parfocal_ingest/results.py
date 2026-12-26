import csv
import io
import math
import re
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass, field
from enum import StrEnum
from itertools import chain
from typing import Any, BinaryIO, TextIO

import cv2
import msgspec
import numpy as np
import shapely
import tifffile
from numpy.typing import NDArray
from PIL import Image
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.geometry.base import BaseGeometry

from parfocal_ingest.json_stream import BLOCK_BYTES, JsonArray, Phase

SNIFF_BYTES = 4096
MIN_RING = 4
BATCH_ROWS = 20000
NOT_GEOJSON = "This is not GeoJSON: expected a FeatureCollection, a feature or a list"
GEOMETRY_TYPES = frozenset({"Point", "Polygon", "MultiPolygon"})
CELL_TYPES = frozenset({"cell", "detection"})
REGION_TYPES = frozenset({"annotation", "region"})
MARK_KINDS = frozenset({"roi", "measurement", "arrow", "text"})
CONFIDENCE = "Confidence"
NOTE = "# "
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")
MICRONS = re.compile(r"[µμ]m\W*$", re.IGNORECASE)
PIXELS = (1.0, 1.0)
COLUMN_GUESSES = {
    "x": ("x", "centroid_x", "centroid x", "centroid x µm", "centroid x μm", "cx", "x_px", "pos_x"),
    "y": ("y", "centroid_y", "centroid y", "centroid y µm", "centroid y μm", "cy", "y_px", "pos_y"),
    "class_name": ("class", "label", "type", "classification", "cell_type", "class_name"),
    "score": ("score", "confidence", "probability", "prob"),
    "polygon": ("polygon", "wkt", "geometry", "outline"),
    "source_id": ("id", "object_id", "cell_id", "name"),
}


class ObjectKind(StrEnum):
    REGION = "region"
    CELL = "cell"
    ZONE = "zone"


@dataclass(frozen=True)
class ResultObject:
    kind: ObjectKind
    geometry: BaseGeometry
    class_name: str | None = None
    score: float | None = None
    probabilities: dict[str, float] | None = None
    source_id: str | None = None
    parent: str | None = None
    nucleus: BaseGeometry | None = None
    properties: dict[str, Any] = field(default_factory=dict[str, Any])


@dataclass(frozen=True)
class Heatmap:
    values: NDArray[Any]
    level: int
    downsample: float
    class_name: str | None = None


@dataclass(frozen=True)
class Problem:
    where: str
    message: str


@dataclass
class ReadResult:
    objects: list[ResultObject] = field(default_factory=list[ResultObject])
    heatmaps: list[Heatmap] = field(default_factory=list[Heatmap])
    problems: list[Problem] = field(default_factory=list[Problem])
    read: int = 0


class Classification(msgspec.Struct):
    name: str | None = None
    color: list[int] | int | None = None


class Feature(msgspec.Struct):
    type: str
    geometry: dict[str, Any] | None = None
    properties: dict[str, Any] | None = None
    id: str | int | None = None
    nucleus_geometry: dict[str, Any] | None = msgspec.field(name="nucleusGeometry", default=None)


class FeatureCollection(msgspec.Struct):
    type: str
    features: list[Feature]


def features_of(data: bytes) -> list[Feature]:
    return features_of_value(msgspec.json.decode(data))


def features_of_value(raw: Any) -> list[Feature]:
    if isinstance(raw, list):
        return msgspec.convert(raw, list[Feature])
    if isinstance(raw, dict) and raw.get("type") == "FeatureCollection":
        return msgspec.convert(raw, FeatureCollection).features
    if isinstance(raw, dict) and raw.get("type") == "Feature":
        return [msgspec.convert(raw, Feature)]
    raise ValueError(NOT_GEOJSON)


def geometry_of(value: dict[str, Any]) -> BaseGeometry:
    if value.get("type") not in GEOMETRY_TYPES:
        raise ValueError(f"{value.get('type')} geometry is not supported")
    found = shape(value)
    if not found.is_valid:
        found = shapely.make_valid(found)
    if found.is_empty:
        raise ValueError("The geometry is empty")
    return found


def measurements_of(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return dict(value)
    if isinstance(value, list):
        return {
            item["name"]: item.get("value")
            for item in value
            if isinstance(item, dict) and "name" in item
        }
    return {}


def classification_of(properties: dict[str, Any]) -> str | None:
    found = properties.get("classification")
    if isinstance(found, dict):
        return msgspec.convert(found, Classification).name
    if isinstance(found, str):
        return found
    name = properties.get("class") or properties.get("class_name")
    return str(name) if name is not None else None


def own_kind(properties: dict[str, Any]) -> ObjectKind | None:
    own = properties.get("parfocal")
    stated = own.get("kind") if isinstance(own, dict) else None
    if stated in MARK_KINDS:
        raise ValueError(f"A drawn {stated} is not a result")
    found = stated or properties.get("kind")
    return ObjectKind(found) if found in set(ObjectKind) else None


def score_of(properties: dict[str, Any], measured: dict[str, Any]) -> float | None:
    stated = properties.get("score")
    return share_or_none(measured.get(CONFIDENCE) if stated is None else stated)


def kind_of(properties: dict[str, Any], geometry: BaseGeometry) -> ObjectKind:
    own = own_kind(properties)
    if own is not None:
        return own
    stated = str(properties.get("objectType") or properties.get("kind") or "").lower()
    if stated == "tile":
        raise ValueError("Tiles are not results")
    if stated in CELL_TYPES:
        return ObjectKind.CELL
    if stated == ObjectKind.ZONE:
        return ObjectKind.ZONE
    if stated in REGION_TYPES:
        return ObjectKind.REGION
    return ObjectKind.CELL if isinstance(geometry, Point) else ObjectKind.REGION


def number_or_none(value: Any) -> float | None:
    try:
        found = float(value)
    except TypeError, ValueError:
        return None
    return found if math.isfinite(found) else None


def share_or_none(value: Any) -> float | None:
    if isinstance(value, str) and value.strip().endswith("%"):
        found = number_or_none(value.strip()[:-1])
        return None if found is None else found / 100
    return number_or_none(value)


def probabilities_in(value: Any) -> dict[str, float] | None:
    if not isinstance(value, dict):
        return None
    numbers = {str(name): share_or_none(share) for name, share in value.items()}
    return {name: share for name, share in numbers.items() if share is not None}


type Shaped = BaseGeometry | ValueError | TypeError | msgspec.ValidationError


def shaped(value: dict[str, Any] | None) -> Shaped:
    try:
        if value is None:
            raise ValueError("The feature has no geometry")
        return geometry_of(value)
    except (ValueError, TypeError, msgspec.ValidationError) as error:
        return error


def shaped_each(values: Sequence[dict[str, Any] | None]) -> list[Shaped]:
    return [shaped(value) for value in values]


def single_ring(value: dict[str, Any] | None) -> list[Any] | None:
    if value is None or value.get("type") != "Polygon":
        return None
    rings = value.get("coordinates")
    if not isinstance(rings, list) or len(rings) != 1:
        return None
    ring = rings[0]
    return ring if isinstance(ring, list) and len(ring) >= MIN_RING else None


def simple_polygons(rings: Sequence[list[Any]]) -> NDArray[Any] | None:
    try:
        coords = np.array(list(chain.from_iterable(rings)), dtype=np.float64)
    except ValueError, TypeError:
        return None
    if coords.ndim != 2 or coords.shape[1] != 2:
        return None
    lengths = np.fromiter((len(ring) for ring in rings), dtype=np.int64, count=len(rings))
    owners = np.repeat(np.arange(len(rings)), lengths)
    polygons: NDArray[Any] = np.asarray(
        shapely.polygons(shapely.linearrings(coords, indices=owners)), dtype=object
    )
    invalid = ~shapely.is_valid(polygons)
    if invalid.any():
        polygons[invalid] = shapely.make_valid(polygons[invalid])
    return polygons


def batch_geometries(values: Sequence[dict[str, Any] | None]) -> list[Shaped]:
    rings = [single_ring(value) for value in values]
    fast = [index for index, ring in enumerate(rings) if ring is not None]
    found: list[Shaped | None] = [None] * len(values)
    polygons = simple_polygons([rings[index] or [] for index in fast]) if fast else None
    if polygons is not None:
        empty = shapely.is_empty(polygons)
        for index, polygon, hollow in zip(fast, polygons.tolist(), empty.tolist(), strict=True):
            found[index] = ValueError("The geometry is empty") if hollow else polygon
    return [shaped(values[i]) if item is None else item for i, item in enumerate(found)]


def feature_objects(
    features: Sequence[Feature], first: int, result: ReadResult, *, batched: bool
) -> None:
    nucleus_values = [
        feature.nucleus_geometry or (feature.properties or {}).get("nucleusGeometry")
        for feature in features
    ]
    shape_all = batch_geometries if batched else shaped_each
    geometries = shape_all([feature.geometry for feature in features])
    present = [index for index, value in enumerate(nucleus_values) if value]
    nuclei: list[Shaped | None] = [None] * len(features)
    for index, nucleus in zip(
        present, shape_all([nucleus_values[i] for i in present]), strict=True
    ):
        nuclei[index] = nucleus
    for index, feature in enumerate(features, start=first):
        where = f"feature {index}"
        properties = dict(feature.properties or {})
        geometry = geometries[index - first]
        nucleus = nuclei[index - first]
        try:
            if not isinstance(geometry, BaseGeometry):
                raise geometry
            if nucleus is not None and not isinstance(nucleus, BaseGeometry):
                raise nucleus
            kind = kind_of(properties, geometry)
        except (ValueError, TypeError, msgspec.ValidationError) as error:
            result.problems.append(Problem(where, str(error)))
            continue
        measured = measurements_of(properties.get("measurements"))
        result.objects.append(
            ResultObject(
                kind=kind,
                geometry=geometry,
                class_name=classification_of(properties),
                score=score_of(properties, measured),
                probabilities=probabilities_in(properties.get("probabilities")),
                source_id=None if feature.id is None else str(feature.id),
                parent=properties.get("parent"),
                nucleus=nucleus,
                properties={
                    **measured,
                    **({"parfocal": properties["parfocal"]} if "parfocal" in properties else {}),
                },
            )
        )


def read_geojson(data: bytes) -> ReadResult:
    result = ReadResult()
    try:
        features = features_of(data)
    except (msgspec.DecodeError, msgspec.ValidationError, ValueError) as error:
        result.problems.append(Problem("file", str(error)))
        return result
    feature_objects(features, 1, result, batched=False)
    return result


def file_problem(error: Exception) -> ReadResult:
    return ReadResult(problems=[Problem("file", str(error))])


def feature_batch(batch: bytes, first: int) -> ReadResult:
    features = msgspec.json.decode(batch, type=list[Feature])
    result = ReadResult(read=len(features))
    feature_objects(features, first, result, batched=True)
    return result


def stream_geojson(handle: BinaryIO, *, block_bytes: int = BLOCK_BYTES) -> Iterator[ReadResult]:
    scan = JsonArray(handle, "features", block_bytes=block_bytes)
    first = 1
    try:
        for batch in scan.batches():
            result = feature_batch(batch, first)
            del batch
            first += result.read
            yield result
            del result
        rest: Any = msgspec.json.decode(bytes(scan.rest))
        if scan.phase is Phase.SEEK:
            yield from stream_whole(rest)
        elif isinstance(rest, dict) and rest.get("type") != "FeatureCollection":
            raise ValueError(NOT_GEOJSON)
        else:
            msgspec.convert(rest, FeatureCollection | list[Feature])
    except (msgspec.DecodeError, msgspec.ValidationError, ValueError) as error:
        yield file_problem(error)


def stream_whole(raw: Any) -> Iterator[ReadResult]:
    result = ReadResult()
    feature_objects(features_of_value(raw), 1, result, batched=True)
    yield result


class ParfocalObject(msgspec.Struct):
    kind: str
    geometry: dict[str, Any]
    source_id: str | None = None
    parent: str | None = None
    class_: str | None = msgspec.field(name="class", default=None)
    score: float | None = None
    probabilities: dict[str, float] | None = None
    properties: dict[str, Any] | None = None


class ParfocalFile(msgspec.Struct):
    format: str
    version: int
    objects: list[ParfocalObject]


def parfocal_objects(
    items: Sequence[ParfocalObject], first: int, result: ReadResult, *, batched: bool
) -> None:
    values = [item.geometry for item in items]
    geometries = batch_geometries(values) if batched else shaped_each(values)
    for index, item in enumerate(items, start=first):
        geometry = geometries[index - first]
        try:
            if not isinstance(geometry, BaseGeometry):
                raise geometry
            kind = ObjectKind(item.kind)
        except (ValueError, TypeError, msgspec.ValidationError) as error:
            result.problems.append(Problem(f"object {index}", str(error)))
            continue
        result.objects.append(
            ResultObject(
                kind=kind,
                geometry=geometry,
                class_name=item.class_,
                score=item.score,
                probabilities=item.probabilities,
                source_id=item.source_id,
                parent=item.parent,
                properties=dict(item.properties or {}),
            )
        )


def parfocal_problem(document: ParfocalFile) -> Problem | None:
    if document.format != "parfocal-results" or document.version != 1:
        return Problem("file", "This is not a Parfocal results file, version 1")
    return None


def read_parfocal_json(data: bytes) -> ReadResult:
    result = ReadResult()
    try:
        document = msgspec.json.decode(data, type=ParfocalFile)
    except (msgspec.DecodeError, msgspec.ValidationError) as error:
        result.problems.append(Problem("file", str(error)))
        return result
    problem = parfocal_problem(document)
    if problem is not None:
        result.problems.append(problem)
        return result
    parfocal_objects(document.objects, 1, result, batched=False)
    return result


def parfocal_batch(batch: bytes, first: int) -> ReadResult:
    items = msgspec.json.decode(batch, type=list[ParfocalObject])
    result = ReadResult(read=len(items))
    parfocal_objects(items, first, result, batched=True)
    return result


def stream_parfocal_json(scan: JsonArray) -> Iterator[ReadResult]:
    first = 1
    try:
        for batch in scan.batches():
            result = parfocal_batch(batch, first)
            del batch
            first += result.read
            yield result
            del result
        document = msgspec.json.decode(bytes(scan.rest), type=ParfocalFile)
    except (msgspec.DecodeError, msgspec.ValidationError) as error:
        yield file_problem(error)
        return
    problem = parfocal_problem(document)
    if problem is not None:
        yield ReadResult(problems=[problem])
    elif scan.phase is Phase.SEEK:
        result = ReadResult()
        parfocal_objects(document.objects, first, result, batched=True)
        yield result


@dataclass(frozen=True)
class ColumnMapping:
    x: str | None = None
    y: str | None = None
    class_name: str | None = None
    score: str | None = None
    polygon: str | None = None
    source_id: str | None = None


def dialect_of(sample: str, first_line: str | None = None) -> type[csv.Dialect] | csv.Dialect:
    try:
        return csv.Sniffer().sniff(sample[:SNIFF_BYTES], delimiters=",\t;")
    except csv.Error:
        line = sample.splitlines()[0] if first_line is None else first_line
        return csv.excel_tab if "\t" in line else csv.excel


def guess_mapping(header: Sequence[str]) -> ColumnMapping:
    lowered = {column.strip().lower(): column for column in header}
    found = {
        target: next((lowered[name] for name in names if name in lowered), None)
        for target, names in COLUMN_GUESSES.items()
    }
    return ColumnMapping(**found)


def without_notes(text: str) -> str:
    while text.startswith(NOTE):
        _, _, text = text.partition("\n")
    return text


def past_notes(handle: TextIO) -> int:
    skipped = 0
    start = handle.tell()
    while handle.readline().startswith(NOTE):
        skipped += 1
        start = handle.tell()
    handle.seek(start)
    return skipped


def plain_name(value: str | None) -> str | None:
    if value and value.startswith("'") and value[1:].startswith(FORMULA_STARTS):
        return value[1:]
    return value or None


def table_kind(row: dict[str, Any], outlined: bool) -> ObjectKind:
    stated = row.get("kind")
    kind = ObjectKind(stated) if stated in set(ObjectKind) else ObjectKind.CELL
    if kind is not ObjectKind.CELL and not outlined:
        raise ValueError(f"A {kind} needs its outline, and this row holds only a centre")
    return kind


def header_of(data: bytes) -> list[str]:
    text = without_notes(data.decode("utf-8-sig"))
    return next(csv.reader(io.StringIO(text), dialect_of(text)), [])


def mapping_problem(mapping: ColumnMapping) -> Problem | None:
    if mapping.polygon is None and (mapping.x is None or mapping.y is None):
        return Problem("file", "Map the x and y columns or a polygon column")
    return None


def in_microns(column: str | None) -> bool:
    return column is not None and MICRONS.search(column.strip()) is not None


def row_object(
    row: dict[str, Any],
    line: int,
    mapping: ColumnMapping,
    result: ReadResult,
    scale: tuple[float, float] = PIXELS,
) -> None:
    try:
        if mapping.polygon is not None and row.get(mapping.polygon):
            geometry = shapely.from_wkt(row[mapping.polygon])
            if not geometry.is_valid:
                geometry = shapely.make_valid(geometry)
        else:
            x, y = (
                number_or_none(row.get(mapping.x or "")),
                number_or_none(row.get(mapping.y or "")),
            )
            if x is None or y is None:
                raise ValueError("x and y must be numbers")
            geometry = Point(x * scale[0], y * scale[1])
        kind = table_kind(row, not isinstance(geometry, Point))
    except (ValueError, shapely.errors.GEOSException) as error:
        result.problems.append(Problem(f"row {line}", str(error)))
        return
    used = {
        mapping.x,
        mapping.y,
        mapping.class_name,
        mapping.score,
        mapping.polygon,
        mapping.source_id,
    }
    result.objects.append(
        ResultObject(
            kind=kind,
            geometry=geometry,
            class_name=plain_name(row.get(mapping.class_name)) if mapping.class_name else None,
            score=share_or_none(row.get(mapping.score)) if mapping.score else None,
            source_id=(row.get(mapping.source_id) or None) if mapping.source_id else None,
            properties={k: v for k, v in row.items() if k not in used and k is not None},
        )
    )


def read_table(data: bytes, mapping: ColumnMapping) -> ReadResult:
    result = ReadResult()
    text = without_notes(data.decode("utf-8-sig"))
    rows = csv.DictReader(io.StringIO(text), dialect=dialect_of(text))
    problem = mapping_problem(mapping)
    if problem is not None:
        result.problems.append(problem)
        return result
    for line, row in enumerate(rows, start=2):
        row_object(row, line, mapping, result)
    return result


def table_head(handle: TextIO) -> tuple[list[str], type[csv.Dialect] | csv.Dialect]:
    past_notes(handle)
    first_line = handle.readline()
    sample = first_line + handle.read(max(0, SNIFF_BYTES - len(first_line)))
    dialect = dialect_of(sample, first_line.splitlines()[0] if first_line.strip() else "")
    header = next(csv.reader(io.StringIO(sample), dialect), [])
    return header, dialect


def stream_table(
    handle: TextIO,
    mapping: ColumnMapping,
    dialect: type[csv.Dialect] | csv.Dialect,
    *,
    batch_rows: int = BATCH_ROWS,
    scale: tuple[float, float] = PIXELS,
) -> Iterator[ReadResult]:
    problem = mapping_problem(mapping)
    if problem is not None:
        yield ReadResult(problems=[problem])
        return
    result = ReadResult()
    try:
        past_notes(handle)
        for line, row in enumerate(csv.DictReader(handle, dialect=dialect), start=2):
            row_object(row, line, mapping, result, scale)
            if len(result.objects) + len(result.problems) >= batch_rows:
                yield result
                result = ReadResult()
    except (UnicodeDecodeError, csv.Error) as error:
        yield file_problem(error)
        return
    yield result


def centre_shape(ring: NDArray[Any], holes: Sequence[NDArray[Any]]) -> BaseGeometry:
    if len(ring) == 1:
        return Point(ring[0])
    if len(ring) < 3:
        return LineString(ring)
    found = Polygon(ring, [hole for hole in holes if len(hole) >= 3])
    return found if found.is_valid else shapely.make_valid(found)


def traced(mask: NDArray[np.bool_], top: int, left: int, downsample: float) -> BaseGeometry | None:
    contours, hierarchy = cv2.findContours(
        mask.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE
    )
    if not contours:
        return None
    parents = hierarchy[0][:, 3].tolist()
    rings = [
        (contour[:, 0, :] + (left + 0.5, top + 0.5)) * float(downsample) for contour in contours
    ]
    centres = [
        centre_shape(
            ring, [hole for hole, owner in zip(rings, parents, strict=True) if owner == index]
        )
        for index, ring in enumerate(rings)
        if parents[index] < 0
    ]
    shapes = shapely.buffer(centres, downsample / 2, cap_style="square", join_style="mitre")
    height, width = mask.shape
    window = shapely.box(left, top, left + width, top + height)
    return shapely.intersection(
        shapes[0] if len(shapes) == 1 else shapely.union_all(shapes),
        shapely.transform(window, lambda corners: corners * downsample),
    )


def labelled_objects(labels: NDArray[Any], downsample: float) -> Iterable[tuple[int, BaseGeometry]]:
    for index, box in enumerate(ndimage.find_objects(labels), start=1):
        if box is None:
            continue
        window = labels[box] == index
        geometry = traced(window, box[0].start, box[1].start, downsample)
        if geometry is not None:
            yield index, geometry


def read_instance_mask(
    labels: NDArray[Any], downsample: float, kind: ObjectKind = ObjectKind.CELL
) -> ReadResult:
    result = ReadResult()
    for label, geometry in labelled_objects(labels, downsample):
        result.objects.append(ResultObject(kind=kind, geometry=geometry, source_id=str(label)))
    return result


def read_class_mask(
    classes: NDArray[Any],
    names: dict[int, str],
    downsample: float,
    kind: ObjectKind = ObjectKind.REGION,
) -> ReadResult:
    result = ReadResult()
    for value in sorted(int(v) for v in np.unique(classes) if v != 0):
        components = np.zeros(classes.shape, dtype=np.int32)
        ndimage.label(classes == value, output=components)
        for _, geometry in labelled_objects(components, downsample):
            result.objects.append(
                ResultObject(kind=kind, geometry=geometry, class_name=names.get(value, str(value)))
            )
        if value not in names:
            result.problems.append(Problem(f"value {value}", "The mask value has no class name"))
    return result


def load_raster(data: bytes, file_name: str) -> NDArray[Any]:
    if file_name.lower().endswith((".tif", ".tiff")):
        return tifffile.imread(io.BytesIO(data))
    with Image.open(io.BytesIO(data)) as image:
        return np.asarray(image)


def read_heatmap(
    values: NDArray[Any], level: int, downsample: float, class_name: str | None = None
) -> ReadResult:
    if values.ndim != 2:
        return ReadResult(problems=[Problem("file", "A heatmap is a single-channel image")])
    return ReadResult(heatmaps=[Heatmap(values, level, downsample, class_name)])
