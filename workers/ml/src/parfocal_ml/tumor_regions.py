from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from scipy import ndimage

from parfocal_ml.tumor_areas import OUTLINE_AT, Grid, area_labels

TUMOR_CLASS_INDEX = 0
SCORE_MAX = 255

type Vertex = tuple[int, int]
type Ring = list[Vertex]
type Point = tuple[float, float]


@dataclass(frozen=True)
class TumorRegion:
    exterior: list[Point]
    holes: list[list[Point]]
    peak: float
    cells: int

    @property
    def score(self) -> int:
        return round(min(max(self.peak, 0.0), 1.0) * SCORE_MAX)

    def ewkt(self) -> str:
        rings = [self.exterior, *self.holes]
        drawn = ", ".join(
            "(" + ", ".join(f"{x:g} {y:g}" for x, y in [*ring, ring[0]]) + ")" for ring in rings
        )
        return f"SRID=0;POLYGON({drawn})"


def boundary_edges(mask: NDArray[np.bool_]) -> dict[Vertex, list[Vertex]]:
    padded = np.pad(mask, 1)
    inside = padded[1:-1, 1:-1]
    sides = (
        (padded[:-2, 1:-1], (0, 0), (1, 0)),
        (padded[1:-1, 2:], (1, 0), (1, 1)),
        (padded[2:, 1:-1], (1, 1), (0, 1)),
        (padded[1:-1, :-2], (0, 1), (0, 0)),
    )
    edges: dict[Vertex, list[Vertex]] = defaultdict(list)
    for neighbour, start, end in sides:
        rows, cols = np.nonzero(inside & ~neighbour)
        for row, col in zip(rows.tolist(), cols.tolist(), strict=True):
            edges[(col + start[0], row + start[1])].append((col + end[0], row + end[1]))
    return edges


def right_turn_first(came: Vertex, at: Vertex, choices: list[Vertex]) -> Vertex:
    dx, dy = at[0] - came[0], at[1] - came[1]
    right = (at[0] - dy, at[1] + dx)
    return right if right in choices else choices[0]


def traced_rings(edges: dict[Vertex, list[Vertex]]) -> list[Ring]:
    rings: list[Ring] = []
    while edges:
        start = next(iter(edges))
        ring = [start]
        came, at = start, edges[start][0]
        take(edges, start, at)
        while at != start:
            ring.append(at)
            following = right_turn_first(came, at, edges[at])
            take(edges, at, following)
            came, at = at, following
        rings.append(ring)
    return rings


def take(edges: dict[Vertex, list[Vertex]], start: Vertex, end: Vertex) -> None:
    edges[start].remove(end)
    if not edges[start]:
        del edges[start]


def simple_loops(ring: Ring) -> list[Ring]:
    loops: list[Ring] = []
    path: Ring = []
    seen: dict[Vertex, int] = {}
    for vertex in ring:
        if vertex in seen:
            cut = seen[vertex]
            loops.append(path[cut:])
            for dropped in path[cut + 1 :]:
                del seen[dropped]
            path = path[: cut + 1]
        else:
            seen[vertex] = len(path)
            path.append(vertex)
    loops.append(path)
    return [loop for loop in loops if len(loop) >= 3]


def without_straight_points(ring: Ring) -> Ring:
    kept: Ring = []
    for index, here in enumerate(ring):
        before, after = ring[index - 1], ring[(index + 1) % len(ring)]
        turn = (here[0] - before[0]) * (after[1] - here[1]) - (here[1] - before[1]) * (
            after[0] - here[0]
        )
        if turn != 0:
            kept.append(here)
    return kept


def signed_area(ring: Sequence[tuple[float, float]]) -> float:
    total = 0.0
    for index, (x, y) in enumerate(ring):
        nx, ny = ring[(index + 1) % len(ring)]
        total += x * ny - nx * y
    return total / 2


def contains(ring: Ring, x: float, y: float) -> bool:
    inside = False
    for index, (ax, ay) in enumerate(ring):
        bx, by = ring[index - 1]
        if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay):
            inside = not inside
    return inside


def polygons_of(mask: NDArray[np.bool_]) -> list[tuple[Ring, list[Ring]]]:
    loops = [
        without_straight_points(loop)
        for ring in traced_rings(boundary_edges(mask))
        for loop in simple_loops(ring)
    ]
    outers = sorted((loop for loop in loops if signed_area(loop) > 0), key=signed_area)
    holes: dict[int, list[Ring]] = defaultdict(list)
    for hole in (loop for loop in loops if signed_area(loop) < 0):
        (ax, ay), (bx, by) = hole[0], hole[1]
        middle = ((ax + bx) / 2, (ay + by) / 2)
        owner = next(
            (index for index, outer in enumerate(outers) if contains(outer, *middle)), None
        )
        if owner is not None:
            holes[owner].append(hole)
    return [(outer, holes[index]) for index, outer in enumerate(outers)]


def tumor_regions(
    grid: Grid,
    cell: int,
    width: int,
    height: int,
    outline_at: float = OUTLINE_AT,
) -> list[TumorRegion]:
    values = np.asarray(grid, dtype=np.float64)
    labels, count = area_labels(values, outline_at)
    if count == 0:
        return []

    def placed(ring: Ring, top: int, left: int) -> list[Point]:
        return [
            (float(min((left + x) * cell, width)), float(min((top + y) * cell, height)))
            for x, y in ring
        ]

    regions: list[TumorRegion] = []
    for label, box in enumerate(ndimage.find_objects(labels), start=1):
        if box is None:
            continue
        mask = labels[box] == label
        top, left = box[0].start, box[1].start
        polygons = polygons_of(mask)
        for outer, holes in polygons:
            inside = mask.copy()
            if len(polygons) > 1:
                for row, col in np.argwhere(mask).tolist():
                    x, y = col + 0.5, row + 0.5
                    inside[row, col] = contains(outer, x, y) and not any(
                        contains(hole, x, y) for hole in holes
                    )
            cells = values[box][inside]
            regions.append(
                TumorRegion(
                    exterior=placed(outer, top, left),
                    holes=[placed(hole, top, left) for hole in holes],
                    peak=float(cells.max()),
                    cells=int(cells.size),
                )
            )
    return sorted(regions, key=lambda region: (-region.cells, -region.peak))
