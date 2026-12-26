import csv
import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from hand_reading import Seen, imported, json_by_hand, mask_by_hand, table_by_hand
from numpy.typing import NDArray
from PIL import Image
from shapely.geometry import Polygon

from parfocal_common.jobs import StepFailedError
from parfocal_common.result_imports import ImportFailure
from parfocal_ingest.import_checks import SlideFrame, heatmap_guess
from parfocal_ingest.mask_import import RasterKind, mask_downsample
from parfocal_ingest.result_import import read_checked, read_mask

FRAME = SlideFrame(8000, 6000, 4, 0.25, 0.5)
UNSCALED = SlideFrame(8000, 6000, 4)
SQUARE = [[100, 200], [500, 200], [500, 600], [100, 600], [100, 200]]
HOLE = [[200, 300], [200, 400], [350, 400], [350, 300], [200, 300]]
FAR = [[[900, 900], [1000, 900], [1000, 950], [900, 900]]]
CELL = [[610, 700], [622, 703], [619, 716], [608, 711], [610, 700]]
ODD_NAMES = ["Tumor: Positive", " Žlučník ", "=SUM(A1)", "腫瘍", 'a "b", c', "0", "🧬"]


def same(found: list[Seen], expected: list[Seen], area: float = 1e-3, place: float = 1e-2) -> None:
    def order(item: Seen) -> tuple[Any, ...]:
        return (item.kind, round(item.x), round(item.y), item.name or "")

    assert len(found) == len(expected)
    for ours, theirs in zip(sorted(found, key=order), sorted(expected, key=order), strict=True):
        assert (ours.kind, (ours.name or "").strip()) == (theirs.kind, (theirs.name or "").strip())
        assert ours.area == pytest.approx(theirs.area, rel=area, abs=1e-6)
        assert (ours.x, ours.y) == pytest.approx((theirs.x, theirs.y), abs=place)


def shapes() -> list[tuple[str, dict[str, Any]]]:
    return [
        ("region", {"type": "Polygon", "coordinates": [SQUARE, HOLE]}),
        ("region", {"type": "MultiPolygon", "coordinates": [[SQUARE, HOLE], FAR]}),
        ("zone", {"type": "Polygon", "coordinates": [[[x, y, 0] for x, y in SQUARE]]}),
        ("cell", {"type": "Polygon", "coordinates": [CELL]}),
        *(
            ("cell", {"type": "Point", "coordinates": [700.5 + 9 * index, 800.25]})
            for index in range(len(ODD_NAMES) - 4)
        ),
    ]


def parfocal(path: Path, last: bool = False, **stated: Any) -> Path:
    objects = {
        "objects": [
            {"kind": kind, "class": name, "geometry": geometry}
            for (kind, geometry), name in zip(shapes(), ODD_NAMES, strict=True)
        ]
    }
    head = {"format": "parfocal-results", "version": 1, "model": {"name": "m"}}
    path.write_text(json.dumps(head | (objects | stated if last else stated | objects)))
    return path


def test_geojson_lands_where_a_hand_reading_puts_it(tmp_path: Path) -> None:
    path = tmp_path / "a.geojson"
    features = [
        {
            "type": "Feature",
            "geometry": geometry,
            "properties": {
                "objectType": "annotation" if kind == "region" else kind,
                "classification": {"name": name},
            },
        }
        for (kind, geometry), name in zip(shapes(), ODD_NAMES, strict=True)
    ]
    path.write_text(json.dumps({"type": "FeatureCollection", "features": features}))
    parsed, _ = read_checked(path, "geojson", FRAME)
    same(imported(parsed), json_by_hand(path))


@pytest.mark.parametrize("last", [False, True])
@pytest.mark.parametrize(
    "stated",
    [
        {},
        {"coordinates": {}},
        {"coordinates": {"level": 2, "scale": 4}},
        {"coordinates": {"scale": 1.5, "offset": [1000, -120.5]}},
        {"coordinates": {"offset": [1000, 500]}},
    ],
)
def test_parfocal_json_follows_the_positions_it_states(
    tmp_path: Path, stated: dict[str, Any], last: bool
) -> None:
    path = parfocal(tmp_path / "a.json", last, **stated)
    parsed, tally = read_checked(path, "parfocal-json", FRAME)
    same(imported(parsed), json_by_hand(path))
    assert tally.outside.count == 0


@pytest.mark.parametrize(
    ("stated", "code"),
    [
        ({"level": 2}, ImportFailure.SCALE_MISSING),
        ({"scale": 0}, ImportFailure.UNREADABLE),
        ({"scale": "4"}, ImportFailure.UNREADABLE),
        ({"space": "micron"}, ImportFailure.UNREADABLE),
        ("level 2", ImportFailure.UNREADABLE),
    ],
)
def test_positions_that_cannot_be_followed_are_refused(
    tmp_path: Path, stated: Any, code: ImportFailure
) -> None:
    path = parfocal(tmp_path / "a.json", coordinates=stated)
    with pytest.raises(StepFailedError) as refused:
        read_checked(path, "parfocal-json", FRAME)
    assert refused.value.code == code


def table(path: Path, x: str, y: str, mark: str) -> Path:
    rows = [[x, y, "Class"]]
    rows += [[f"{100.25 * n}", f"{40.5 * n}", name] for n, name in enumerate(ODD_NAMES, start=1)]
    with path.open("w", encoding="utf-8-sig", newline="") as text:
        csv.writer(text, delimiter=mark, lineterminator="\n").writerows(rows)
    return path


@pytest.mark.parametrize("mark", [",", "\t", ";"])
@pytest.mark.parametrize(
    ("x", "y", "pixel"),
    [
        ("x", "y", (1.0, 1.0)),
        ("Centroid X µm", "Centroid Y µm", (0.25, 0.5)),
        ("Centroid X μm", "Centroid Y μm", (0.25, 0.5)),
    ],
)
def test_a_table_in_micrometres_uses_the_pixel_size_of_each_axis(
    tmp_path: Path, x: str, y: str, pixel: tuple[float, float], mark: str
) -> None:
    path = table(tmp_path / "a.csv", x, y, mark)
    parsed, _ = read_checked(path, "csv", FRAME)
    same(imported(parsed), table_by_hand(path, x, y, "Class", pixel, mark))


def test_a_table_in_micrometres_is_refused_on_a_slide_with_no_pixel_size(tmp_path: Path) -> None:
    path = table(tmp_path / "a.csv", "Centroid X µm", "Centroid Y µm", ",")
    with pytest.raises(StepFailedError) as refused:
        read_checked(path, "csv", UNSCALED)
    assert refused.value.code == ImportFailure.SLIDE_SCALE_MISSING


def test_an_outline_column_needs_no_pixel_size(tmp_path: Path) -> None:
    path = tmp_path / "a.csv"
    path.write_text(
        'Centroid X µm,Centroid Y µm,polygon\n1,1,"POLYGON ((10 10, 20 10, 20 20, 10 10))"\n2,2,\n'
    )
    parsed, tally = read_checked(path, "csv", UNSCALED)
    assert [(seen.area, round(seen.x, 2)) for seen in imported(parsed)] == [(50.0, 16.67)]
    assert tally.unreadable.names == ["row 3"]
    scaled, _ = read_checked(path, "csv", FRAME)
    assert [(seen.x, seen.y) for seen in imported(scaled)][1] == (8.0, 4.0)


def test_numbers_that_are_not_finite_are_not_read(tmp_path: Path) -> None:
    path = tmp_path / "a.csv"
    path.write_text("x,y,score\nnan,4,0.5\n5,inf,0.5\n6,7,nan\n")
    parsed, tally = read_checked(path, "csv", FRAME)
    assert [(seen.x, seen.y) for seen in imported(parsed)] == [(6.0, 7.0)]
    assert (tally.unreadable.names, tally.unscored.names) == (["row 2", "row 3"], ["row 4"])


def test_a_probability_that_is_no_number_leaves_the_rest_of_the_file(tmp_path: Path) -> None:
    path = tmp_path / "a.geojson"
    feature = {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [5, 6]},
        "properties": {"probabilities": {"Tumor": 0.5, "Stroma": None}},
    }
    path.write_text(json.dumps([feature]))
    parsed, _ = read_checked(path, "geojson", FRAME)
    assert len(parsed.cells) == 1
    assert parsed.cells.probability_names.names == ["Tumor"]


def test_objects_outside_the_slide_are_left_out_as_the_choice_says(tmp_path: Path) -> None:
    path = tmp_path / "a.csv"
    path.write_text("x,y\n10,10\n9000,10\n-5,20\n8000,6000\n")
    parsed, tally = read_checked(path, "csv", FRAME)
    assert [(seen.x, seen.y) for seen in imported(parsed)] == [(10.0, 10.0), (8000.0, 6000.0)]
    assert tally.outside.names == ["row 3", "row 4"]


def saved(path: Path, labels: NDArray[Any]) -> Path:
    Image.fromarray(labels).save(path)
    return path


def labelled() -> NDArray[np.uint8]:
    rows, columns = np.mgrid[:300, :400]
    away = (rows - 100) ** 2 + (columns - 120) ** 2
    labels = np.zeros((300, 400), np.uint8)
    labels[(away <= 60**2) & (away > 30**2)] = 1
    labels[200:210, 300:320] = 2
    labels[210:220, 300:320] = 3
    labels[290:300, 0:7] = 4
    return labels


def test_a_class_mask_keeps_its_place_its_area_and_its_holes(tmp_path: Path) -> None:
    path = saved(tmp_path / "classes.png", labelled())
    parsed, _ = read_mask(path, path.name, RasterKind.CLASS_MASK, 20.0, {}, FRAME)
    same(imported(parsed), mask_by_hand(labelled(), 20.0, "region"), area=0.01, place=0.1)
    ring = parsed.shapes[0].geometry
    assert isinstance(ring, Polygon)
    assert len(ring.interiors) == 1


def test_an_instance_mask_keeps_the_area_and_the_count_of_small_objects(tmp_path: Path) -> None:
    labels = np.zeros((60, 80), np.uint8)
    labels[10:20, 10:20] = 1
    labels[10:20, 20:30] = 2
    labels[40, 40] = 3
    labels[50, 50:55] = 4
    labels[30:32, 60:62] = 5
    path = saved(tmp_path / "labels.png", labels)
    parsed, _ = read_mask(path, path.name, RasterKind.INSTANCE_MASK, 4.0, {}, FRAME)
    same(imported(parsed), mask_by_hand(labels, 4.0, "cell"))


def test_a_mask_near_a_level_size_is_asked_instead_of_drifting() -> None:
    frame = SlideFrame(100_000, 80_000, 8, 0.25)
    assert mask_downsample((5000, 6250), frame) == 16.0
    assert mask_downsample((5000, 6249), frame) == 16.0
    assert mask_downsample((77_670, 97_087), frame) is None
    guess = heatmap_guess((77_670, 97_087), frame)
    assert guess is not None
    assert (guess.level, guess.downsample * 97_087) == (None, pytest.approx(100_000, abs=2))
