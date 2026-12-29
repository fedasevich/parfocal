import math
import time
from typing import Any

from parfocal_common.rescore import (
    CELL,
    REGION,
    Item,
    SlideSides,
    Thresholds,
    intersection_over_union,
    match_slide,
    rescore,
)


def box(x: float, y: float, width: float, height: float) -> dict[str, Any]:
    return {
        "type": "Polygon",
        "coordinates": [[[x, y], [x + width, y], [x + width, y + height], [x, y + height], [x, y]]],
    }


def region(geometry: dict[str, Any], name: str = "Tumor") -> Item:
    return Item(REGION, name, geometry)


def cell(x: float, y: float, name: str = "Tumor") -> Item:
    return Item(CELL, name, box(x - 1, y - 1, 2, 2))


def test_iou_of_boxes_and_a_concave_shape() -> None:
    assert math.isclose(intersection_over_union(box(0, 0, 10, 10), box(5, 0, 10, 10)), 1 / 3)
    assert intersection_over_union(box(0, 0, 10, 10), box(20, 0, 10, 10)) == 0
    ell = {
        "type": "Polygon",
        "coordinates": [[[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10], [0, 0]]],
    }
    assert math.isclose(intersection_over_union(ell, box(0, 0, 10, 10)), 64 / 100)
    assert math.isclose(intersection_over_union(ell, ell), 1.0)


def test_iou_with_a_hole() -> None:
    donut = {
        "type": "Polygon",
        "coordinates": [
            [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
            [[3, 3], [7, 3], [7, 7], [3, 7], [3, 3]],
        ],
    }
    assert math.isclose(intersection_over_union(donut, box(0, 0, 10, 10)), 84 / 100)


def test_regions_match_at_the_stored_iou_and_not_below_it() -> None:
    sides = SlideSides(
        "s", [region(box(0, 0, 10, 10))], [region(box(2, 0, 10, 10)), region(box(50, 50, 5, 5))]
    )
    loose = match_slide(sides, Thresholds(iou=0.6, distance_um=4)).counts[(REGION, "Tumor")]
    assert (loose.true_positives, loose.false_positives, loose.false_negatives) == (1, 1, 0)
    strict = match_slide(sides, Thresholds(iou=0.7, distance_um=4)).counts[(REGION, "Tumor")]
    assert (strict.true_positives, strict.false_positives, strict.false_negatives) == (0, 2, 1)


def test_cells_match_within_the_distance_in_microns() -> None:
    sides = SlideSides("s", [cell(100, 100)], [cell(110, 100)], microns_per_pixel=0.5)
    near = match_slide(sides, Thresholds(iou=0.5, distance_um=5)).counts[(CELL, "Tumor")]
    assert near.true_positives == 1
    far = match_slide(sides, Thresholds(iou=0.5, distance_um=4.9)).counts[(CELL, "Tumor")]
    assert (far.true_positives, far.false_positives, far.false_negatives) == (0, 1, 1)


def test_a_wrong_class_is_a_miss_and_a_false_alarm_and_ignored_objects_are_not_counted() -> None:
    sides = SlideSides(
        "s",
        [cell(10, 10, "Tumor"), cell(100, 100, "Tumor")],
        [cell(10, 10, "Stroma"), cell(300, 300, "Tumor")],
        ignored=[cell(300, 300, "Tumor")],
    )
    counts = match_slide(sides, Thresholds(iou=0.5, distance_um=2)).counts
    tumor = counts[(CELL, "Tumor")]
    assert (tumor.false_negatives, tumor.false_positives) == (2, 0)
    assert counts[(CELL, "Stroma")].false_positives == 1


def test_one_object_is_matched_once() -> None:
    sides = SlideSides("s", [cell(10, 10), cell(11, 10)], [cell(10, 10)])
    found = match_slide(sides, Thresholds(iou=0.5, distance_um=3)).counts[(CELL, "Tumor")]
    assert (found.true_positives, found.false_positives, found.false_negatives) == (1, 0, 1)


def test_scores_sum_over_slides_with_intervals() -> None:
    slides = [SlideSides(str(n), [cell(10, 10)], [cell(10, 10), cell(50, 50)]) for n in range(3)]
    [score] = rescore(slides, Thresholds(iou=0.5, distance_um=2))
    assert (score.true_positives, score.false_positives, score.false_negatives) == (3, 3, 0)
    assert score.precision.value == 0.5
    assert score.recall.value == 1.0
    assert math.isclose(score.f1 or 0, 2 / 3)
    assert score.f1_interval is not None


def test_thousands_of_cells_are_matched_without_comparing_every_pair() -> None:
    spots = [(column * 20.0, row * 20.0) for column in range(100) for row in range(100)]
    sides = SlideSides(
        slide="many",
        reference=[cell(x, y) for x, y in spots],
        scored=[cell(x + 3, y) for x, y in spots],
        microns_per_pixel=1.0,
    )
    started = time.perf_counter()
    counts = match_slide(sides, Thresholds(iou=0.5, distance_um=4)).counts[CELL, "Tumor"]
    assert (counts.true_positives, counts.false_positives, counts.false_negatives) == (10000, 0, 0)
    assert time.perf_counter() - started < 5


def test_a_shape_that_crosses_itself_overlaps_itself_fully() -> None:
    bow = {"type": "Polygon", "coordinates": [[[0, 0], [10, 10], [10, 0], [0, 12], [0, 0]]]}
    assert intersection_over_union(bow, bow) == 1.0
