import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from parfocal_api.result_sets import RegionRow
from parfocal_api.sample_files import SampleFile
from parfocal_api.tables import ResultObjectKind
from parfocal_common.chunk_store import Cell
from parfocal_common.repository import repository_root

MODEL_RESULTS = repository_root(__file__) / "packages/test-fixtures/model-results"
REGIONS_FILE = "regions.parfocal.json"
CELLS_FILE = "cells.geojson"
REGIONS_MODEL = "MONAI tumour detection 0.6.4, ONNX"
CELLS_MODEL = "InstanSeg v0.1.1, HoVer-NeXt PanNuke typer"
SCORE_SCALE = 255


class Polygon(BaseModel):
    coordinates: list[list[tuple[float, float]]]


class RegionObject(BaseModel):
    kind: str
    geometry: Polygon
    class_name: str = Field(alias="class")
    score: float | None = None


class RegionsFile(BaseModel):
    objects: list[RegionObject]


class Classification(BaseModel):
    name: str


class CellProperties(BaseModel):
    classification: Classification
    score: float | None = None
    probabilities: dict[str, float] = Field(default_factory=dict[str, float])


class CellFeature(BaseModel):
    geometry: Polygon
    properties: CellProperties


class CellsFile(BaseModel):
    features: list[CellFeature]


@dataclass(frozen=True)
class ModelRegions:
    classes: list[str]
    rows: list[RegionRow]


@dataclass(frozen=True)
class ModelCells:
    classes: list[str]
    cells: list[Cell]


ZIPPED_FORMAT_NAMES = {"mirax": "MIRAX", "dicom": "DICOM"}
SHOWN_ZIP = re.compile(rf"^(?P<stem>.+) \((?:{'|'.join(ZIPPED_FORMAT_NAMES.values())})\)$")


def gallery_label(file: str, format: str) -> str:
    name = ZIPPED_FORMAT_NAMES.get(format)
    if name is None or not file.lower().endswith(".zip"):
        return file
    return f"{file[: -len('.zip')]} ({name})"


def fixture_file_of(label: str) -> str:
    shown = SHOWN_ZIP.match(label)
    return label if shown is None else f"{shown['stem']}.zip"


def folder_of(label: str, root: Path = MODEL_RESULTS) -> Path:
    return root / fixture_file_of(label).lower().replace("_", "-").replace(".", "-")


def scaled(value: float | None) -> int:
    return max(0, min(SCORE_SCALE, round((value or 0.0) * SCORE_SCALE)))


def ring_of(polygon: Polygon) -> list[tuple[float, float]]:
    ring = polygon.coordinates[0]
    return ring[:-1] if ring[0] == ring[-1] else ring


def wkt_of(ring: list[tuple[float, float]]) -> str:
    closed = [*ring, ring[0]]
    return "POLYGON((" + ",".join(f"{x:g} {y:g}" for x, y in closed) + "))"


def model_regions(label: str, root: Path = MODEL_RESULTS) -> ModelRegions | None:
    path = folder_of(label, root) / REGIONS_FILE
    if not path.is_file():
        return None
    found = RegionsFile.model_validate_json(path.read_bytes()).objects
    objects = [item for item in found if item.kind == "region"]
    if not objects:
        return None
    classes = sorted({item.class_name for item in objects})
    rows = [
        RegionRow(
            kind=ResultObjectKind.REGION,
            number=number,
            wkt=wkt_of(ring_of(item.geometry)),
            class_position=classes.index(item.class_name),
            score=scaled(item.score),
        )
        for number, item in enumerate(objects, start=1)
    ]
    return ModelRegions(classes, rows)


def model_cells(label: str, root: Path = MODEL_RESULTS) -> ModelCells | None:
    path = folder_of(label, root) / CELLS_FILE
    if not path.is_file():
        return None
    features = CellsFile.model_validate_json(path.read_bytes()).features
    if not features:
        return None
    classes = sorted(
        {
            name
            for feature in features
            for name in [feature.properties.classification.name, *feature.properties.probabilities]
        }
    )
    cells = [
        Cell(
            number=number,
            ring=tuple(value for point in ring_of(feature.geometry) for value in point),
            class_index=classes.index(feature.properties.classification.name),
            score=scaled(feature.properties.score),
            probs=[scaled(feature.properties.probabilities.get(name)) for name in classes]
            if feature.properties.probabilities
            else None,
        )
        for number, feature in enumerate(features, start=1)
    ]
    return ModelCells(classes, cells)


SAMPLE_TOUR = ("test_065", "JP2K-33003-1.svs", "OS-1.bif", "CMU-1-JP2K-33005.svs")
SAMPLE_CELL_SLIDE = "CMU-1-JP2K-33005.svs"
SAMPLE_CELL_CENTRE = (28900.0, 5700.0)
SAMPLE_CELL_COUNT = 40
SAMPLE_RUN_SLIDE = "CMU-1-Small-Region.svs"


def centre_of(cell: Cell) -> tuple[float, float]:
    xs = cell.ring[0::2]
    ys = cell.ring[1::2]
    return sum(xs) / len(xs), sum(ys) / len(ys)


def cells_near(found: ModelCells, centre: tuple[float, float], count: int) -> list[Cell]:
    def distance(cell: Cell) -> float:
        x, y = centre_of(cell)
        return (x - centre[0]) ** 2 + (y - centre[1]) ** 2

    near = sorted(sorted(found.cells, key=distance)[:count], key=lambda cell: cell.number)
    return [replace(cell, number=number) for number, cell in enumerate(near, start=1)]


def bundled_cells(label: str) -> dict[str, Any]:
    found = model_cells(label)
    if found is None:
        return {}
    return {
        "cell_classes": found.classes,
        "cells": [
            {
                "ring": list(cell.ring),
                "class_index": cell.class_index,
                "score": cell.score,
                "probs": None if cell.probs is None else list(cell.probs),
            }
            for cell in cells_near(found, SAMPLE_CELL_CENTRE, SAMPLE_CELL_COUNT)
        ],
    }


def bundled_slide(label: str, facts: Mapping[str, SampleFile]) -> dict[str, Any] | None:
    found = model_regions(label)
    if found is None:
        return None
    slide: dict[str, Any] = {
        "label": label,
        "facts": facts[label].model_dump() if label in facts else None,
        "reviewed": label in SAMPLE_TOUR,
    }
    if label == SAMPLE_RUN_SLIDE:
        return slide
    slide["classes"] = found.classes
    slide["regions"] = [
        {"wkt": row.wkt, "class_position": row.class_position, "score": row.score}
        for row in found.rows
    ]
    if label == SAMPLE_CELL_SLIDE:
        slide.update(bundled_cells(label))
    return slide


def sample_bundle(labels: Sequence[str], facts: Mapping[str, SampleFile]) -> dict[str, Any]:
    ordered = [
        *(label for label in SAMPLE_TOUR if label in labels),
        *(label for label in labels if label not in SAMPLE_TOUR),
    ]
    slides = [slide for label in ordered if (slide := bundled_slide(label, facts)) is not None]
    return {"model": REGIONS_MODEL, "cell_model": CELLS_MODEL, "slides": slides}
