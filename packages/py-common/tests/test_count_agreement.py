import pytest

from parfocal_common.count_agreement import agreement
from parfocal_common.stain_counting import CellState

STATES = {
    "+": CellState.POSITIVE,
    "-": CellState.NEGATIVE,
    "o": CellState.LEFT_OUT,
    "?": CellState.UNDEFINED,
    "x": CellState.UNMEASURED,
    "s": CellState.STRONG,
}


def states(text: str) -> list[CellState]:
    return [STATES[letter] for letter in text]


def test_kappa_matches_the_example_worked_out_by_hand() -> None:
    first = states("+" * 25 + "-" * 25)
    second = states("+" * 20 + "-" * 5 + "+" * 10 + "-" * 15)
    found = agreement(first, second)
    assert (found.cells, found.kappa_cells) == (50, 50)
    assert found.same_share == pytest.approx(0.7)
    assert found.kappa == pytest.approx(0.4)


def test_three_states_are_told_apart() -> None:
    found = agreement(states("++--oo"), states("+---oo"))
    assert found.same_share == pytest.approx(5 / 6)
    assert found.kappa == pytest.approx((5 / 6 - 1 / 3) / (2 / 3))


def test_an_undefined_cell_counts_in_the_share_and_not_in_kappa() -> None:
    found = agreement(states("+-??"), states("+-?+"))
    assert (found.cells, found.kappa_cells) == (4, 2)
    assert found.same_share == pytest.approx(0.75)
    assert found.kappa == pytest.approx(1)


def test_a_cell_nobody_measured_is_not_compared() -> None:
    found = agreement(states("x+-x"), states("x+-+"))
    assert (found.cells, found.kappa_cells) == (3, 2)
    assert found.same_share == pytest.approx(2 / 3)


def test_kappa_is_undefined_when_everybody_says_one_thing() -> None:
    assert agreement(states("----"), states("----")).kappa is None
    assert agreement([], []).same_share is None


def test_grades_are_positive() -> None:
    assert agreement(states("s-"), states("+-")).kappa == pytest.approx(1)
