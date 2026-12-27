from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from parfocal_common.cell_chunks import VERSION, ChunkError, decode, encode, field
from parfocal_common.chunk_store import packed

STAIN_NAME = "stain.pfc"
STAIN_KIND = "cell-stain"
STAIN_FIELDS = ("red", "green", "blue")
DENSITY_STEPS = 25_000
UNMEASURED = 65_535
MAX_STORED = UNMEASURED - 1


@dataclass(frozen=True)
class StainFacts:
    white: tuple[float, float, float]
    mpp: float | None
    measured: int
    brown_outside: float | None


@dataclass(frozen=True)
class CellStain:
    count: int
    facts: StainFacts
    red: Sequence[int]
    green: Sequence[int]
    blue: Sequence[int]


def stain_key(prefix: str) -> str:
    return f"{prefix}{STAIN_NAME}"


def packed_stain(count: int, facts: StainFacts, densities: Sequence[Any]) -> bytes:
    header = {
        "kind": STAIN_KIND,
        "version": VERSION,
        "count": count,
        "steps": DENSITY_STEPS,
        "white": list(facts.white),
        "mpp": facts.mpp,
        "measured": facts.measured,
        "brown_outside": facts.brown_outside,
    }
    fields = [
        field(name, "u2", values) for name, values in zip(STAIN_FIELDS, densities, strict=True)
    ]
    return packed(encode(header, fields))


def stain_of(data: bytes) -> CellStain:
    header, arrays = decode(data)
    if header.get("kind") != STAIN_KIND:
        raise ChunkError(f"This is a {header.get('kind')!r} file, not {STAIN_KIND!r}")
    count = header.get("count")
    if not isinstance(count, int) or header.get("steps") != DENSITY_STEPS:
        raise ChunkError("The stain header is incomplete")
    for name in STAIN_FIELDS:
        if name not in arrays or len(arrays[name]) != count:
            raise ChunkError(f"{name} does not have one value per cell")
    red, green, blue = header["white"]
    return CellStain(
        count,
        StainFacts(
            (float(red), float(green), float(blue)),
            header.get("mpp"),
            int(header["measured"]),
            header.get("brown_outside"),
        ),
        arrays["red"],
        arrays["green"],
        arrays["blue"],
    )
