import json
from pathlib import Path
from typing import Any

import pytest

from parfocal_common.stain_counting import (
    DAB,
    HEMATOXYLIN,
    CountRules,
    Mark,
    SameStainColoursError,
    brown_weights,
    numbers_from,
    states_of,
)

EXAMPLE = json.loads(
    (Path(__file__).parents[2] / "test-fixtures" / "stain-counting.json").read_text()
)


def rules_of(given: dict[str, Any]) -> CountRules:
    return CountRules(
        tuple(given["cutoffs"]),
        given["undefined"],
        tuple(given.get("hematoxylin", HEMATOXYLIN)),
        tuple(given.get("dab", DAB)),
        frozenset(given["classes_left_out"]),
    )


@pytest.mark.parametrize("case", EXAMPLE["cases"], ids=lambda case: case["name"])
def test_the_shared_example_counts_as_written(case: dict[str, Any]) -> None:
    cells = EXAMPLE["cells"]
    red, green, blue = ([cell["density"][at] for cell in cells] for at in range(3))
    rules = rules_of(case["rules"])
    states = states_of(
        (red, green, blue),
        [cell["number"] for cell in cells],
        [cell["class"] for cell in cells],
        {int(number): Mark(mark) for number, mark in case["marks"].items()},
        rules,
    )
    assert [state.value for state in states] == case["states"]
    found = numbers_from(
        {state: states.count(state) for state in set(states)}, graded=len(rules.cutoffs) == 3
    )
    told = case["numbers"]
    assert (found.positive, found.negative, found.undefined) == (
        told["positive"],
        told["negative"],
        told["undefined"],
    )
    assert found.positive_share == told["positive_share"]
    assert found.h_score == told["h_score"]


def test_two_stains_of_the_same_color_are_refused() -> None:
    with pytest.raises(SameStainColoursError):
        brown_weights(HEMATOXYLIN, (0.651, 0.703, 0.287))
    with pytest.raises(SameStainColoursError):
        brown_weights(HEMATOXYLIN, (0.0, 0.0, 0.0))


def test_nothing_counted_has_no_share() -> None:
    found = numbers_from({}, graded=True)
    assert found.positive_share is None
    assert found.h_score is None
