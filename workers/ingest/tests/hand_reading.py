import csv
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import shapely
from numpy.typing import NDArray

from parfocal_ingest.result_import import Parsed

type Pair = tuple[float, float]


@dataclass(frozen=True)
class Seen:
    kind: str
    name: str | None
    area: float
    x: float
    y: float


def ring_moments(ring: list[Any]) -> tuple[float, float, float]:
    doubled = across = down = 0.0
    for (x0, y0, *_), (x1, y1, *_) in zip(ring, [*ring[1:], ring[0]], strict=True):
        cross = x0 * y1 - x1 * y0
        doubled += cross
        across += (x0 + x1) * cross
        down += (y0 + y1) * cross
    sign = 1 if doubled >= 0 else -1
    return sign * doubled / 2, sign * across / 6, sign * down / 6


def by_hand(geometry: dict[str, Any], scale: Pair, offset: Pair) -> tuple[float, float, float]:
    if geometry["type"] == "Point":
        x, y = geometry["coordinates"][:2]
        return 0.0, x * scale[0] + offset[0], y * scale[1] + offset[1]
    parts = geometry["coordinates"]
    if geometry["type"] == "Polygon":
        parts = [parts]
    area = across = down = 0.0
    for outer, *holes in parts:
        for sign, ring in [(1, outer), *((-1, hole) for hole in holes)]:
            size, first_x, first_y = ring_moments(ring)
            area += sign * size
            across += sign * first_x
            down += sign * first_y
    return (
        area * scale[0] * scale[1],
        across / area * scale[0] + offset[0],
        down / area * scale[1] + offset[1],
    )


def json_by_hand(path: Path) -> list[Seen]:
    document = json.loads(path.read_text())
    stated = document.get("coordinates") or {}
    size = stated.get("scale", 1)
    dx, dy = stated.get("offset", (0, 0))
    found: list[Seen] = []
    for item in document.get("objects") or document.get("features") or []:
        properties = item.get("properties") or {}
        stated_kind = str(item.get("kind") or properties.get("objectType"))
        kind = "region" if stated_kind == "annotation" else stated_kind
        name = item.get("class") or (properties.get("classification") or {}).get("name")
        found.append(Seen(kind, name, *by_hand(item["geometry"], (size, size), (dx, dy))))
    return found


def table_by_hand(path: Path, x: str, y: str, name: str, pixel: Pair, mark: str) -> list[Seen]:
    with path.open(encoding="utf-8-sig", newline="") as text:
        rows = list(csv.reader(text, delimiter=mark))
    at = [rows[0].index(column) for column in (x, y, name)]
    return [
        Seen(
            "cell",
            row[at[2]] or None,
            0.0,
            float(row[at[0]]) / pixel[0],
            float(row[at[1]]) / pixel[1],
        )
        for row in rows[1:]
    ]


def mask_by_hand(labels: NDArray[Any], downsample: float, kind: str) -> list[Seen]:
    found: list[Seen] = []
    for value in sorted({int(item) for item in labels.flat} - {0}):
        rows, columns = np.nonzero(labels == value)
        found.append(
            Seen(
                kind,
                str(value) if kind == "region" else None,
                len(rows) * downsample**2,
                float(columns.mean() + 0.5) * downsample,
                float(rows.mean() + 0.5) * downsample,
            )
        )
    return found


def imported(parsed: Parsed) -> list[Seen]:
    names = parsed.cells.class_names.names
    found = [
        Seen(
            item.kind.value,
            item.class_name,
            item.geometry.area,
            item.geometry.centroid.x,
            item.geometry.centroid.y,
        )
        for item in parsed.shapes
    ]
    for index, ring in enumerate(parsed.cells.outlines.rings):
        points = list(zip(ring[::2], ring[1::2], strict=True))
        geometry = shapely.Point(points[0]) if len(points) == 1 else shapely.Polygon(points)
        found_class = int(parsed.cells.class_ids[index])
        found.append(
            Seen(
                "cell",
                None if found_class < 0 else names[found_class],
                geometry.area,
                geometry.centroid.x,
                geometry.centroid.y,
            )
        )
    return found
