import uuid

import numpy as np
import pytest

from parfocal_common.cell_chunks import ChunkError
from parfocal_common.cell_stain import DENSITY_STEPS, UNMEASURED, StainFacts, packed_stain, stain_of
from parfocal_common.chunk_store import Cell, build_cells, chunk_of, summary_of
from parfocal_ingest.cell_stain import (
    DAB,
    DEFAULT_WHITE,
    HEMATOXYLIN,
    Measured,
    measured_cells,
    outline_densities,
    unmixing,
)
from parfocal_ingest.patch_service import Region, Rgb, SourceLevel

SIDE = 1024
GLASS = 244
IDS = (uuid.UUID(int=1), uuid.UUID(int=2), uuid.UUID(int=3))
PREFIX = "t/x/s/y/results/z/"


def shade(brown: float, blue: float, white: float = GLASS) -> list[int]:
    density = np.asarray(DAB) / np.linalg.norm(DAB) * brown
    density = density + np.asarray(HEMATOXYLIN) / np.linalg.norm(HEMATOXYLIN) * blue
    return [int(value) for value in np.rint(white * 10**-density)]


class Painted:
    def __init__(self, pixels: Rgb, mpp: float = 0.5) -> None:
        self.pixels = pixels
        self.mpp = mpp
        self.levels = (SourceLevel(pixels.shape[1], pixels.shape[0], 1.0),)

    def region(self, region: Region) -> Rgb | None:
        return self.pixels[
            region.top : region.top + region.height, region.left : region.left + region.width
        ]

    def close(self) -> None:
        return None


def square(number: int, x: int, y: int, side: int = 12, nucleus: int | None = None) -> Cell:
    def ring(left: float, top: float, size: float) -> list[float]:
        return [left, top, left + size, top, left + size, top + size, left, top + size]

    inset = (side - nucleus) / 2 if nucleus else 0
    return Cell(
        number=number,
        ring=ring(x, y, side),
        class_index=0,
        score=200,
        nucleus=ring(x + inset, y + inset, nucleus) if nucleus else None,
    )


def measured(source: Painted, cells: list[Cell]) -> tuple[Measured, float | None, int]:
    built = build_cells(*IDS, cells, 1)
    files = {item.key: item.data for item in built.chunks}
    summary = summary_of(built.summary.data, PREFIX)
    numbers = np.fromiter(summary.numbers(), np.uint32, len(summary))
    facts, into = measured_cells(source, numbers, (chunk_of(data)[1] for data in files.values()))
    return into, facts.brown_outside, facts.measured


def separated(into: Measured, row: int) -> tuple[float, float]:
    density = np.array([into.red[row], into.green[row], into.blue[row]]) / DENSITY_STEPS
    blue, brown, _ = density @ unmixing()
    return float(blue), float(brown)


def canvas() -> Rgb:
    return np.full((SIDE, SIDE, 3), GLASS, np.uint8)


def paint(pixels: Rgb, x: int, y: int, colour: list[int], side: int = 12) -> None:
    pixels[y - 1 : y + side + 1, x - 1 : x + side + 1] = colour


def test_known_amounts_of_brown_and_blue_come_back() -> None:
    pixels = canvas()
    amounts = {1: (0.6, 0.2), 2: (0.0, 0.5), 3: (0.2, 0.3)}
    for number, (brown, blue) in amounts.items():
        paint(pixels, 100 * number, 200, shade(brown, blue))
    into, _, count = measured(
        Painted(pixels), [square(number, 100 * number, 200) for number in amounts]
    )
    assert count == 3
    for row, (brown, blue) in enumerate(amounts.values()):
        found_blue, found_brown = separated(into, row)
        assert found_brown == pytest.approx(brown, abs=0.01)
        assert found_blue == pytest.approx(blue, abs=0.01)


def test_the_glass_sets_white_and_a_slide_without_glass_uses_the_usual_white() -> None:
    pixels = canvas()
    paint(pixels, 100, 200, shade(0.5, 0.0))
    into, _, _ = measured(Painted(pixels), [square(1, 100, 200)])
    assert into.table[0][GLASS] == pytest.approx(0)
    pixels[:] = shade(0.0, 0.3)
    into, _, _ = measured(Painted(pixels), [square(1, 100, 200)])
    assert into.table[0][int(DEFAULT_WHITE)] == pytest.approx(0)


def test_the_nucleus_counts_and_not_the_cell_around_it() -> None:
    pixels = canvas()
    paint(pixels, 100, 200, shade(0.0, 0.1), 30)
    paint(pixels, 109, 209, shade(0.7, 0.1), 12)
    into, _, _ = measured(Painted(pixels), [square(1, 100, 200, 30, nucleus=12)])
    assert separated(into, 0)[1] == pytest.approx(0.7, abs=0.02)


def test_points_and_cells_outside_the_slide_stay_unmeasured() -> None:
    pixels = canvas()
    paint(pixels, 100, 200, shade(0.4, 0.1))
    point = Cell(number=2, ring=[300.0, 300.0], class_index=0, score=1)
    into, _, count = measured(
        Painted(pixels), [square(1, 100, 200), point, square(9, SIDE + 50, 200)]
    )
    assert count == 1
    assert into.red.tolist()[1:] == [UNMEASURED, UNMEASURED]


def test_rows_follow_the_summary_across_chunks_and_missing_numbers() -> None:
    pixels = np.full((2300, 2300, 3), GLASS, np.uint8)
    paint(pixels, 2200, 2200, shade(0.6, 0.0))
    paint(pixels, 100, 100, shade(0.1, 0.4))
    into, _, _ = measured(Painted(pixels), [square(3, 2200, 2200), square(70, 100, 100)])
    assert separated(into, 0)[1] == pytest.approx(0.6, abs=0.01)
    assert separated(into, 1)[1] == pytest.approx(0.1, abs=0.01)


def test_brown_that_no_nucleus_covers_is_told() -> None:
    pixels = canvas()
    paint(pixels, 100, 200, shade(0.6, 0.0), 58)
    paint(pixels, 300, 200, shade(0.6, 0.0), 58)
    into, outside, _ = measured(Painted(pixels), [square(1, 100, 200, 60), square(2, 380, 200, 4)])
    assert into.brown_pixels > 2000
    assert outside == pytest.approx(0.5, abs=0.05)


def test_a_file_of_another_kind_is_refused() -> None:
    built = build_cells(*IDS, [square(1, 1, 1)], 1)
    with pytest.raises(ChunkError):
        stain_of(built.summary.data)


def test_the_file_reads_back() -> None:
    columns = [np.array([1, UNMEASURED], np.uint16) for _ in range(3)]
    facts = StainFacts((244.0, 243.0, 242.0), 0.5, 1, 0.12)
    back = stain_of(packed_stain(2, facts, columns))
    assert back.facts == facts
    assert list(back.green) == [1, UNMEASURED]


def test_an_outline_drawn_by_hand_measures_as_the_same_cell_would() -> None:
    pixels = canvas()
    paint(pixels, 100, 200, shade(0.6, 0.2))
    paint(pixels, 300, 200, shade(0.1, 0.4))
    cells = [square(1, 100, 200), square(2, 300, 200)]
    into, _, _ = measured(Painted(pixels), cells)
    found = outline_densities(Painted(pixels), [*(cell.ring for cell in cells), [5000.0] * 6])
    assert found[:2] == list(
        zip(into.red.tolist(), into.green.tolist(), into.blue.tolist(), strict=True)
    )
    assert found[2] == (UNMEASURED, UNMEASURED, UNMEASURED)
