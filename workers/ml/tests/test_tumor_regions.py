import numpy as np
import pytest

from parfocal_ml.tumor_regions import TumorRegion, signed_area, tumor_regions

CELL = 64


def area_of(region: TumorRegion) -> float:
    return signed_area(region.exterior) - sum(-signed_area(hole) for hole in region.holes)


def grid(rows: int, cols: int, *cells: tuple[int, int, float]) -> np.ndarray:
    values = np.zeros((rows, cols), np.float32)
    for row, col, value in cells:
        values[row, col] = value
    return values


def test_a_lone_cell_becomes_its_whole_square():
    [region] = tumor_regions(grid(3, 3, (1, 2, 0.8)), CELL, 3 * CELL, 3 * CELL)
    assert region.exterior == [(128.0, 64.0), (192.0, 64.0), (192.0, 128.0), (128.0, 128.0)]
    assert (region.holes, region.cells, region.score) == ([], 1, 204)
    assert area_of(region) == CELL * CELL


def test_cells_below_the_outline_cut_make_no_region():
    assert tumor_regions(grid(3, 3, (1, 1, 0.49)), CELL, 192, 192) == []


def test_cells_touching_at_a_corner_become_two_simple_squares():
    regions = tumor_regions(grid(3, 3, (0, 0, 0.6), (1, 1, 0.9)), CELL, 192, 192)
    assert sorted(region.peak for region in regions) == pytest.approx([0.6, 0.9])
    for region in regions:
        assert len(region.exterior) == len(set(region.exterior)) == 4
        assert area_of(region) == CELL * CELL


def test_a_ring_of_cells_keeps_its_hole():
    values = np.zeros((5, 5), np.float32)
    values[1:4, 1:4] = 0.7
    values[2, 2] = 0.1
    [region] = tumor_regions(values, CELL, 320, 320)
    assert region.exterior == [(64.0, 64.0), (256.0, 64.0), (256.0, 256.0), (64.0, 256.0)]
    assert len(region.holes) == 1
    assert sorted(region.holes[0]) == [
        (128.0, 128.0),
        (128.0, 192.0),
        (192.0, 128.0),
        (192.0, 192.0),
    ]
    assert (region.cells, area_of(region)) == (8, 8 * CELL * CELL)


def test_a_hole_closed_at_a_corner_stays_a_hole_touching_once():
    values = np.zeros((5, 5), np.float32)
    values[1:4, 1:4] = 0.7
    values[2, 2] = 0.0
    values[3, 3] = 0.0
    [region] = tumor_regions(values, CELL, 320, 320)
    assert region.cells == 7
    assert len(region.holes) == 1
    for ring in [region.exterior, *region.holes]:
        assert len(ring) == len(set(ring))
    assert set(region.exterior) & set(region.holes[0]) == {(192.0, 192.0)}
    assert area_of(region) == 7 * CELL * CELL


def test_the_last_column_and_row_stop_at_the_slide_edge():
    [region] = tumor_regions(grid(2, 2, (1, 1, 1.0)), CELL, 100, 90)
    assert region.exterior == [(64.0, 64.0), (100.0, 64.0), (100.0, 90.0), (64.0, 90.0)]
    assert region.score == 255


def test_the_fixture_heatmap_becomes_the_expected_tumor_regions():
    values = np.zeros((40, 44), np.float32)
    values[4:36, 6:40] = 60 / 255
    values[10:14, 20:36] = 0.92
    values[20:30, 8:18] = 0.55
    values[24:26, 12:14] = 0.2
    values[33, 38] = 0.97
    regions = tumor_regions(values, CELL, 44 * CELL, 40 * CELL)
    assert [(region.cells, round(region.peak, 2), len(region.holes)) for region in regions] == [
        (96, 0.55, 1),
        (64, 0.92, 0),
        (1, 0.97, 0),
    ]
    big, wide, lone = regions
    assert big.exterior == [(512.0, 1280.0), (1152.0, 1280.0), (1152.0, 1920.0), (512.0, 1920.0)]
    assert wide.exterior == [(1280.0, 640.0), (2304.0, 640.0), (2304.0, 896.0), (1280.0, 896.0)]
    assert lone.ewkt() == (
        "SRID=0;POLYGON((2432 2112, 2496 2112, 2496 2176, 2432 2176, 2432 2112))"
    )
