import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, cast

from parfocal_common.result_imports import ImportFailure

PIXEL = "pixel"


class PlacingError(ValueError):
    def __init__(self, code: ImportFailure) -> None:
        super().__init__(code.value)
        self.code = code


@dataclass(frozen=True)
class Placing:
    scale: float = 1.0
    offset: tuple[float, float] = (0.0, 0.0)

    def moved(self, node: Any) -> Any:
        if not isinstance(node, list):
            return node
        values = cast("list[Any]", node)
        if len(values) >= 2 and is_number(values[0]) and is_number(values[1]):
            x, y = values[0] * self.scale, values[1] * self.scale
            return [x + self.offset[0], y + self.offset[1], *values[2:]]
        return [self.moved(value) for value in values]


def is_number(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool) and math.isfinite(value)


def placing_from(stated: Any) -> Placing:
    if stated is None:
        return Placing()
    if not isinstance(stated, Mapping):
        raise PlacingError(ImportFailure.UNREADABLE)
    found = cast("Mapping[str, Any]", stated)
    level, scale = found.get("level", 0), found.get("scale")
    offset: Any = found.get("offset", [0, 0])
    if (
        found.get("space", PIXEL) != PIXEL
        or not isinstance(level, int)
        or isinstance(level, bool)
        or level < 0
        or not (scale is None or (is_number(scale) and scale > 0))
        or not isinstance(offset, list)
        or len(cast("list[Any]", offset)) != 2
        or not all(is_number(value) for value in cast("list[Any]", offset))
    ):
        raise PlacingError(ImportFailure.UNREADABLE)
    if level and scale is None:
        raise PlacingError(ImportFailure.SCALE_MISSING)
    x, y = cast("list[float]", offset)
    return Placing(float(scale or 1), (float(x), float(y)))
