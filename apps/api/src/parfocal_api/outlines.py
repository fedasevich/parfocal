import json
from collections.abc import Iterable, Sequence
from typing import Any


def parsed(shape: str | None) -> dict[str, Any] | None:
    return json.loads(shape) if shape else None


def outline_of(shape: str | None) -> list[float] | None:
    return outline_in(parsed(shape))


def outline_in(geometry: dict[str, Any] | None) -> list[float] | None:
    if geometry is None:
        return None
    rings: list[Any] = geometry.get("coordinates") or []
    if geometry.get("type") == "MultiPolygon":
        rings = rings[0] if rings else []
    ring: list[list[float]] = rings[0] if rings else []
    if len(ring) > 1 and ring[0] == ring[-1]:
        ring = ring[:-1]
    if len(ring) < 3:
        return None
    return [float(value) for point in ring for value in point[:2]]


def rings_of(shapes: Iterable[str]) -> list[list[float]]:
    return [ring for shape in shapes if (ring := outline_of(shape)) is not None]


def wholes_of(shapes: Iterable[str]) -> list[dict[str, Any] | None]:
    return [whole_of(shape) for shape in shapes if outline_of(shape) is not None]


def cell_shape(ring: Sequence[float]) -> dict[str, Any]:
    points = [[ring[index], ring[index + 1]] for index in range(0, len(ring) - 1, 2)]
    if len(points) < 3:
        return {"type": "Point", "coordinates": points[0]}
    return {"type": "Polygon", "coordinates": [[*points, points[0]]]}


def whole_of(shape: str | None) -> dict[str, Any] | None:
    return whole_in(parsed(shape))


def whole_in(geometry: dict[str, Any] | None) -> dict[str, Any] | None:
    if geometry is None:
        return None
    parts: list[Any] = geometry.get("coordinates") or []
    if geometry.get("type") == "Polygon":
        parts = [parts]
    return geometry if len(parts) > 1 or any(len(rings) > 1 for rings in parts) else None
