from collections.abc import Sequence
from typing import Any
from xml.etree import ElementTree

import numpy as np
from numpy.typing import NDArray

from parfocal_ingest.pyramid import children

DRAWN_AT_ONCE = 10
SHOWN_OF_MANY = 4
LOW_SHARE = 10
HIGH_SHARE = 99.8
NARROWEST = 8

Colour = tuple[int, int, int]

FALLBACK: tuple[Colour, ...] = (
    (0, 0, 255),
    (0, 255, 0),
    (255, 0, 0),
    (255, 255, 0),
    (0, 255, 255),
    (255, 0, 255),
    (255, 255, 255),
)


def shown_channels(count: int) -> int:
    return count if count <= DRAWN_AT_ONCE else SHOWN_OF_MANY


def stain_range(pixels: NDArray[Any]) -> tuple[float, float]:
    lit = pixels[pixels > 0]
    if lit.size == 0:
        return 0.0, 1.0
    low, high = np.percentile(lit, [LOW_SHARE, HIGH_SHARE])
    return float(low), float(max(low + NARROWEST, high))


def colour_of(value: str | None, index: int) -> Colour:
    if value is None:
        return FALLBACK[index % len(FALLBACK)]
    packed = int(value) & 0xFFFFFFFF
    return packed >> 24 & 0xFF, packed >> 16 & 0xFF, packed >> 8 & 0xFF


def channel_colours(ome: str, image: int) -> Sequence[Colour]:
    try:
        root = ElementTree.fromstring(ome)
    except ElementTree.ParseError:
        return FALLBACK
    images = list(children(root, "Image"))
    if image >= len(images):
        return FALLBACK
    found = [
        colour_of(channel.get("Color"), index)
        for index, channel in enumerate(children(images[image], "Channel"))
    ]
    return found or FALLBACK
