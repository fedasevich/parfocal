import json
import uuid
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

import numpy as np
from numpy.typing import NDArray
from PIL import Image, ImageDraw

from parfocal_common.chunk_store import Cell, placed
from parfocal_common.jobs import StepFailedError
from parfocal_common.result_imports import HEATMAP_FACTS, result_set_prefix
from parfocal_common.result_store import ResultStore
from parfocal_ml.tumor_areas import OUTLINE_AT
from parfocal_ml.tumor_map import decoded, unpacked
from parfocal_ml.whole_slide import Detector, Window

NO_TUMOR_MAP = "model-run-no-tumor-map"
NO_TUMOR_AREA = "model-run-no-tumor-area"

type Mask = NDArray[np.bool_]
type Ring = Sequence[Sequence[float]]
type Inside = Callable[[float, float], bool]


def tumor_map_of(scope: Mapping[str, Any] | None) -> uuid.UUID | None:
    areas = (scope or {}).get("tumor_areas")
    if not isinstance(areas, Mapping) or areas.get("result_set_id") is None:
        return None
    return uuid.UUID(str(areas["result_set_id"]))


def polygons_of(geometry: Mapping[str, Any]) -> list[list[Ring]]:
    coordinates = geometry.get("coordinates") or []
    if geometry.get("type") == "Polygon":
        return [coordinates]
    if geometry.get("type") == "MultiPolygon":
        return list(coordinates)
    return []


def drawn_cells(geometry: Mapping[str, Any], shape: tuple[int, int], cell: int) -> Mask:
    rows, columns = shape
    canvas = Image.new("1", (columns, rows), 0)
    pen = ImageDraw.Draw(canvas)
    for polygon in polygons_of(geometry):
        for index, ring in enumerate(polygon):
            points = [(float(x) / cell, float(y) / cell) for x, y, *_ in ring]
            if len(points) < 3:
                continue
            fill = 0 if index else 1
            pen.polygon(points, fill=fill, outline=1)
    return np.asarray(canvas, dtype=bool)


async def tumor_cells(
    store: ResultStore,
    tenant_id: uuid.UUID,
    slide_id: uuid.UUID,
    set_id: uuid.UUID,
    shape: tuple[int, int],
) -> Mask:
    prefix = result_set_prefix(tenant_id, slide_id, set_id)
    try:
        facts = json.loads(await store.get(f"{prefix}{HEATMAP_FACTS}"))
        data = await store.get_packed(str(facts["object_key"]))
    except LookupError as error:
        raise StepFailedError(NO_TUMOR_MAP) from error
    values = unpacked(data, int(facts["width"]), int(facts["height"]))
    flagged = decoded(values) >= OUTLINE_AT
    out = np.zeros(shape, dtype=bool)
    rows, columns = min(shape[0], flagged.shape[0]), min(shape[1], flagged.shape[1])
    out[:rows, :columns] = flagged[:rows, :columns]
    if not out.any():
        raise StepFailedError(NO_TUMOR_AREA)
    return out


async def area_cells(
    scope: Mapping[str, Any] | None,
    store: ResultStore,
    tenant_id: uuid.UUID,
    slide_id: uuid.UUID,
    shape: tuple[int, int],
    cell: int,
) -> Mask | None:
    set_id = tumor_map_of(scope)
    if set_id is not None:
        return await tumor_cells(store, tenant_id, slide_id, set_id, shape)
    geometry = (scope or {}).get("geometry")
    if isinstance(geometry, Mapping):
        return drawn_cells(geometry, shape, cell)
    return None


def crossings(ring: Ring, x: float, y: float) -> int:
    count = 0
    points = [(float(point[0]), float(point[1])) for point in ring]
    for (x1, y1), (x2, y2) in zip(points, points[1:] + points[:1], strict=True):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            count += 1
    return count


def inside_drawn(geometry: Mapping[str, Any]) -> Inside:
    polygons = [[ring for ring in polygon if len(ring) >= 3] for polygon in polygons_of(geometry)]

    def inside(x: float, y: float) -> bool:
        return any(sum(crossings(ring, x, y) for ring in rings) % 2 == 1 for rings in polygons)

    return inside


def inside_mask(area: Mask, cell: int) -> Inside:
    rows, columns = area.shape

    def inside(x: float, y: float) -> bool:
        row, column = int(y // cell), int(x // cell)
        return 0 <= row < rows and 0 <= column < columns and bool(area[row, column])

    return inside


def inside_of(scope: Mapping[str, Any] | None, area: Mask | None, cell: int) -> Inside | None:
    if area is None:
        return None
    geometry = (scope or {}).get("geometry")
    if tumor_map_of(scope) is None and isinstance(geometry, Mapping):
        return inside_drawn(geometry)
    return inside_mask(area, cell)


@dataclass
class AreaDetector:
    detector: Detector
    inside: Inside
    kept: int = 0
    dropped: int = 0
    classes: int = field(init=False)

    def __post_init__(self) -> None:
        self.classes = self.detector.classes

    async def detect(self, window: Window) -> Sequence[Cell]:
        cells = await self.detector.detect(window)
        kept = [cell for cell in cells if self.inside(*placed(cell).centre)]
        self.kept += len(kept)
        self.dropped += len(cells) - len(kept)
        return kept
