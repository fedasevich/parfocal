import gzip
import json
import uuid

from parfocal_api.sample_tumor_maps import CELL, FLAGGED, flagged_grid, rings_of, store_tumor_map
from parfocal_common.result_imports import HEATMAP_FACTS, HEATMAP_GRID, result_set_prefix


class MemoryStore:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    async def get(self, object_key: str) -> bytes:
        return self.objects[object_key]

    async def get_packed(self, object_key: str) -> bytes:
        return self.objects[object_key]

    async def put(self, object_key: str, data: bytes) -> None:
        self.objects[object_key] = data


def square(left: int, top: int, right: int, bottom: int) -> str:
    return f"POLYGON(({left} {top},{right} {top},{right} {bottom},{left} {bottom},{left} {top}))"


def test_a_polygon_flags_the_cells_whose_centre_it_covers() -> None:
    grid = flagged_grid(10 * CELL, 6 * CELL, [square(2 * CELL, CELL, 5 * CELL, 3 * CELL)])
    assert len(grid) == 6
    assert all(len(row) == 10 for row in grid)
    flagged = {(row, column) for row, line in enumerate(grid) for column, v in enumerate(line) if v}
    assert flagged == {(row, column) for row in (1, 2) for column in (2, 3, 4)}
    assert all(grid[row][column] == FLAGGED for row, column in flagged)


def test_a_hole_stays_empty_and_two_regions_add_up() -> None:
    outer = [(0, 0), (8, 0), (8, 8), (0, 8), (0, 0)]
    inner = [(2, 2), (6, 2), (6, 6), (2, 6), (2, 2)]

    def ring(points: list[tuple[int, int]]) -> str:
        return "(" + ",".join(f"{x * CELL} {y * CELL}" for x, y in points) + ")"

    ring_wkt = f"POLYGON({ring(outer)},{ring(inner)})"
    assert len(rings_of(ring_wkt)) == 2
    grid = flagged_grid(8 * CELL, 8 * CELL, [ring_wkt])
    assert grid[1][1] == FLAGGED
    assert grid[3][3] == 0
    far = flagged_grid(
        8 * CELL,
        8 * CELL,
        [square(0, 0, CELL, CELL), square(7 * CELL, 7 * CELL, 8 * CELL, 8 * CELL)],
    )
    assert (far[0][0], far[7][7], far[3][3]) == (FLAGGED, FLAGGED, 0)


def test_the_stored_heatmap_has_the_grid_and_the_facts_a_tumor_map_has() -> None:
    import asyncio

    store = MemoryStore()
    tenant, slide, result = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    asyncio.run(
        store_tumor_map(
            store,
            tenant,
            slide,
            result,
            4 * CELL,
            2 * CELL,
            0.5,
            [square(0, 0, 2 * CELL, 2 * CELL)],
        )
    )
    prefix = result_set_prefix(tenant, slide, result)
    facts = json.loads(store.objects[f"{prefix}{HEATMAP_FACTS}"])
    assert (facts["width"], facts["height"], facts["object_key"]) == (
        4,
        2,
        f"{prefix}{HEATMAP_GRID}",
    )
    assert facts["mpp"] == 0.5 * CELL
    assert facts["level"] == 6
    assert gzip.decompress(store.objects[f"{prefix}{HEATMAP_GRID}"]) == bytes(
        [FLAGGED, FLAGGED, 0, 0] * 2
    )
