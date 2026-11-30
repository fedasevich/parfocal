import gzip
import json
import math
import re
import uuid
from collections.abc import Iterable, Sequence

from parfocal_common.result_imports import HEATMAP_FACTS, HEATMAP_GRID, result_set_prefix
from parfocal_common.result_store import ResultStore

CELL = 64
LEVEL = int(math.log2(CELL))
FLAGGED = 255

RING = re.compile(r"\(([^()]+)\)")

type Ring = list[tuple[float, float]]


def rings_of(wkt: str) -> list[Ring]:
    return [
        [
            (float(x), float(y))
            for x, y, *_ in (point.split() for point in match.group(1).split(","))
        ]
        for match in RING.finditer(wkt)
    ]


def paint(grid: list[bytearray], rings: Sequence[Ring]) -> None:
    rows = len(grid)
    columns = len(grid[0]) if grid else 0
    edges = [
        (a, b)
        for ring in rings
        for a, b in zip(ring, ring[1:] + ring[:1], strict=True)
        if a[1] != b[1]
    ]
    if not edges:
        return
    top = max(0, math.floor(min(min(a[1], b[1]) for a, b in edges) / CELL))
    bottom = min(rows - 1, math.ceil(max(max(a[1], b[1]) for a, b in edges) / CELL))
    for row in range(top, bottom + 1):
        y = (row + 0.5) * CELL
        crossings = sorted(
            a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
            for a, b in edges
            if (a[1] > y) != (b[1] > y)
        )
        for start, end in zip(crossings[::2], crossings[1::2], strict=False):
            first = max(0, math.ceil(start / CELL - 0.5))
            last = min(columns - 1, math.floor(end / CELL - 0.5))
            for column in range(first, last + 1):
                grid[row][column] = FLAGGED


def flagged_grid(width: int, height: int, outlines: Iterable[str]) -> list[bytearray]:
    grid = [bytearray(math.ceil(width / CELL)) for _ in range(math.ceil(height / CELL))]
    for wkt in outlines:
        paint(grid, rings_of(wkt))
    return grid


async def store_tumor_map(
    store: ResultStore,
    tenant_id: uuid.UUID,
    slide_id: uuid.UUID,
    set_id: uuid.UUID,
    width: int,
    height: int,
    mpp: float | None,
    outlines: Iterable[str],
) -> None:
    grid = flagged_grid(width, height, outlines)
    prefix = result_set_prefix(tenant_id, slide_id, set_id)
    values = b"".join(bytes(row) for row in grid)
    await store.put(f"{prefix}{HEATMAP_GRID}", gzip.compress(values, 6, mtime=0))
    facts = {
        "width": len(grid[0]) if grid else 0,
        "height": len(grid),
        "dtype": "uint8",
        "object_key": f"{prefix}{HEATMAP_GRID}",
        "level": LEVEL,
        "downsample": float(CELL),
        "mpp": mpp * CELL if mpp else None,
        "tissue_share": None,
        "reduction": "max",
    }
    await store.put(f"{prefix}{HEATMAP_FACTS}", json.dumps(facts).encode())
