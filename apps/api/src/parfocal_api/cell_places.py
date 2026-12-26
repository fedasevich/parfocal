from collections.abc import Sequence
from typing import Any

RING_VALUES = 6


def cell_place(ring: Sequence[float]) -> dict[str, Any]:
    if len(ring) < RING_VALUES:
        return {"type": "Point", "coordinates": [ring[0], ring[1]]}
    points = [[ring[i], ring[i + 1]] for i in range(0, len(ring) - 1, 2)]
    return {"type": "Polygon", "coordinates": [[*points, points[0]]]}
