import json
from collections.abc import Iterable
from typing import Any


def outline_of(shape: str | None) -> list[float] | None:
    if not shape:
        return None
    geometry: dict[str, Any] = json.loads(shape)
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


def whole_of(shape: str | None) -> dict[str, Any] | None:
    if not shape:
        return None
    geometry: dict[str, Any] = json.loads(shape)
    parts: list[Any] = geometry.get("coordinates") or []
    if geometry.get("type") == "Polygon":
        parts = [parts]
    return geometry if len(parts) > 1 or any(len(rings) > 1 for rings in parts) else None
