import json
from pathlib import Path
from typing import Any

import pytest

from parfocal_common.result_imports import ScoreDefault, ValueScale
from parfocal_ingest.import_checks import Choices, KnownClasses, SlideFrame, problems_of
from parfocal_ingest.result_import import probabilities_of, read_checked

FRAME = SlideFrame(width=4000, height=3000, level_count=4, mpp=0.25)
SQUARE = {"type": "Polygon", "coordinates": [[[10, 10], [60, 10], [60, 60], [10, 60], [10, 10]]]}
FAR = {"type": "Point", "coordinates": [9000, 9000]}
PERCENT = Choices(score_scale=ValueScale.PERCENT, probability_scale=ValueScale.PERCENT)
UNIT = Choices(score_scale=ValueScale.UNIT, probability_scale=ValueScale.UNIT)

type Values = list[tuple[Any, dict[str, Any] | None]]


def geojson(values: Values, geometry: dict[str, Any] = SQUARE) -> str:
    features = [
        {
            "type": "Feature",
            "geometry": geometry,
            "properties": {"class": "Tumor", "score": score, "probabilities": probabilities},
        }
        for score, probabilities in values
    ]
    return json.dumps({"type": "FeatureCollection", "features": features})


def parfocal(values: Values) -> str:
    objects = [
        {
            "kind": "region",
            "geometry": SQUARE,
            "class": "Tumor",
            "score": score,
            "probabilities": probabilities,
        }
        for score, probabilities in values
    ]
    return json.dumps({"format": "parfocal-results", "version": 1, "objects": objects})


def table(values: Values) -> str:
    return "x,y,score\n" + "".join(f"10,10,{score}\n" for score, _ in values)


def checked(
    tmp_path: Path, text: str, stored: str, choices: Choices | None = None
) -> tuple[Any, Any, dict[str, dict[str, Any]]]:
    path = tmp_path / "result"
    path.write_text(text)
    parsed, tally = read_checked(path, stored, FRAME, choices)
    return parsed, tally, {item["code"]: item for item in problems_of(tally, KnownClasses())}


@pytest.mark.parametrize(
    ("stored", "write"), [("geojson", geojson), ("parfocal-json", parfocal), ("csv", table)]
)
def test_percent_scores_are_asked_about_and_read_as_percent(
    tmp_path: Path, stored: str, write: Any
) -> None:
    text = write([(0.5, None), (87, None)])
    _, _, problems = checked(tmp_path, text, stored)
    place = problems["scores-scale"]["scale_question"]["place"]
    assert problems == {
        "scores-scale": {
            "code": "scores-scale",
            "count": 1,
            "places": [f"{place}: 87"],
            "scale_question": {
                "place": place,
                "value": 87,
                "readings": [
                    {"scale": "percent", "example": 0.87, "out_of_range": 0, "places": []},
                    {
                        "scale": "unit",
                        "example": None,
                        "out_of_range": 1,
                        "places": [f"{place}: 87"],
                    },
                ],
            },
        }
    }
    parsed, tally, _ = checked(tmp_path, text, stored, PERCENT)
    if stored == "csv":
        assert parsed.cells.scores.tolist() == [1, 222]
    else:
        assert [item.score for item in parsed.shapes] == [0.005, 0.87]
    assert (tally.unanswered(PERCENT), tally.left_out(PERCENT)) == (False, 0)


@pytest.mark.parametrize(("stored", "write"), [("geojson", geojson), ("parfocal-json", parfocal)])
def test_percent_probabilities_are_asked_about_apart_from_the_scores(
    tmp_path: Path, stored: str, write: Any
) -> None:
    text = write([(0.9, {"Tumor": 90, "Stroma": 10})])
    _, tally, problems = checked(tmp_path, text, stored)
    assert set(problems) == {"probabilities-scale"}
    [place] = problems["probabilities-scale"]["places"]
    assert place.endswith(" 1: Tumor 90, Stroma 10")
    assert tally.unanswered(Choices(score_scale=ValueScale.PERCENT))
    chosen = Choices(probability_scale=ValueScale.PERCENT)
    parsed, _, _ = checked(tmp_path, text, stored, chosen)
    [item] = parsed.shapes
    assert (item.score, item.probabilities) == (0.9, {"Tumor": 0.9, "Stroma": 0.1})


def test_percent_probabilities_of_cells_are_stored_as_shares(tmp_path: Path) -> None:
    text = geojson([(None, {"Tumor": 80, "Stroma": 20})], {"type": "Point", "coordinates": [5, 5]})
    parsed, _, _ = checked(tmp_path, text, "geojson", PERCENT)
    assert parsed.cells.probability_scaled.tolist() == [204, 51]


@pytest.mark.parametrize(
    ("stored", "write"), [("geojson", geojson), ("parfocal-json", parfocal), ("csv", table)]
)
def test_a_file_from_0_to_1_asks_nothing(tmp_path: Path, stored: str, write: Any) -> None:
    text = write([(0, {"Tumor": 1, "Stroma": 0}), (1, None), (1.0000001, {"Tumor": -1e-9})])
    _, tally, problems = checked(tmp_path, text, stored)
    assert problems == {}
    assert not tally.unanswered(None)


def test_values_out_of_range_are_listed_and_never_cut(tmp_path: Path) -> None:
    text = geojson(
        [(0.5, {"Tumor": 0.4}), (87, {"Tumor": 60, "Stroma": 150}), (-3, None), (250, None)]
    )
    _, _, problems = checked(tmp_path, text, "geojson")
    unit, percent = problems["scores-scale"]["scale_question"]["readings"]
    assert (unit["scale"], unit["places"]) == (
        "unit",
        ["feature 2: 87", "feature 3: -3", "feature 4: 250"],
    )
    assert percent["places"] == ["feature 3: -3", "feature 4: 250"]
    as_percent, tally, _ = checked(tmp_path, text, "geojson", PERCENT)
    assert [item.score for item in as_percent.shapes] == [0.005, 0.87, None, None]
    assert tally.left_out(PERCENT) == 3
    assert probabilities_of(as_percent.shapes[1], ["Tumor", "Stroma"]) is None
    as_unit, tally, _ = checked(tmp_path, text, "geojson", UNIT)
    assert [item.score for item in as_unit.shapes] == [0.5, None, None, None]
    assert tally.left_out(UNIT) == 4


def test_a_value_out_of_range_does_not_take_the_default_of_a_missing_score(tmp_path: Path) -> None:
    text = geojson([(None, None), (250, None)])
    choices = Choices(score_default=ScoreDefault.ONE, score_scale=ValueScale.PERCENT)
    parsed, _, _ = checked(tmp_path, text, "geojson", choices)
    assert [item.score for item in parsed.shapes] == [1.0, None]


def test_an_object_outside_the_slide_asks_nothing_about_its_score(tmp_path: Path) -> None:
    _, _, problems = checked(tmp_path, geojson([(87, None)], FAR), "geojson")
    assert set(problems) == {"objects-outside-slide"}


def test_the_list_of_places_is_short_and_the_count_is_whole(tmp_path: Path) -> None:
    _, _, problems = checked(tmp_path, table([(87, None)] * 230), "csv")
    found = problems["scores-scale"]
    assert (found["count"], len(found["places"])) == (230, 200)
    many = {f"Class {index}": 50 for index in range(8)}
    _, _, wide = checked(tmp_path, geojson([(None, many)]), "geojson")
    assert wide["probabilities-scale"]["places"][0].endswith("Class 4 50, and 3 more")


@pytest.mark.parametrize(("stored", "write"), [("geojson", geojson), ("csv", table)])
def test_a_score_written_with_a_percent_sign_is_read_as_percent(
    tmp_path: Path, stored: str, write: Any
) -> None:
    parsed, _, problems = checked(tmp_path, write([("87%", None), ("0.5 %", None)]), stored)
    assert problems == {}
    if stored == "csv":
        assert parsed.cells.scores.tolist() == [222, 1]
    else:
        assert [item.score for item in parsed.shapes] == [0.87, 0.005]
