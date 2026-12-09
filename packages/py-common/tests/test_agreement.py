import math
from importlib import import_module
from typing import Any

import pytest

from parfocal_common.agreement import Level, Rating, Weights, alpha, cohen, weighted_cohen
from parfocal_common.evaluation import (
    AiObject,
    ReviewDecision,
    answer_alpha,
    decision_alpha,
    fleiss,
    opinion_alpha,
    pairwise_kappa,
    pairwise_weighted_kappa,
)

numpy: Any = import_module("numpy")
krippendorff: Any = import_module("krippendorff")
sklearn_metrics: Any = import_module("sklearn.metrics")
inter_rater: Any = import_module("statsmodels.stats.inter_rater")

CODES = {"agree": 0, "disagree": 1, "unsure": 2}
TWO_FULL = (
    [
        *("agree", "agree", "disagree", "unsure", "agree", "disagree"),
        *("agree", "unsure", "agree", "disagree", "agree", "agree"),
    ],
    [
        *("agree", "disagree", "disagree", "unsure", "agree", "agree"),
        *("agree", "disagree", "agree", "disagree", "unsure", "agree"),
    ],
)
THREE_WITH_GAPS: list[list[str | None]] = [
    ["agree", "agree", "agree"],
    ["agree", "agree", None],
    ["disagree", "disagree", "disagree"],
    ["disagree", None, "disagree"],
    ["unsure", "agree", "agree"],
    [None, "disagree", "disagree"],
    ["agree", "disagree", None],
    ["agree", "agree", "unsure"],
    [None, "unsure", "unsure"],
    ["disagree", "disagree", "agree"],
    ["agree", None, None],
    ["agree", "agree", "agree"],
]
CERTAINTY = (
    ["5", "4", "1", "3", "5", "2", "4", "3", "5", "1", "4", "2", "5", "3"],
    ["4", "5", "2", "3", "5", "1", "3", "2", "4", "2", "5", "4", "5", "1"],
)
CERTAINTY_WITH_GAPS: list[list[str | None]] = [
    ["5", "4", "5"],
    ["4", None, "5"],
    ["1", "2", "1"],
    [None, "3", "3"],
    ["5", "5", None],
    ["2", "1", "2"],
    ["4", "unsure", "3"],
    ["3", None, None],
]
COUNTS_AS = {"1": "disagree", "2": "disagree", "3": "unsure", "4": "agree", "5": "agree"}
SCALE = ["1", "2", "3", "4", "5"]
KRIPPENDORFF_2011: list[list[int | None]] = [
    [1, 2, 3, 3, 2, 1, 4, 1, 2, None, None, None],
    [1, 2, 3, 3, 2, 2, 4, 1, 2, 5, None, 3],
    [None, 3, 3, 3, 2, 3, 4, 2, 2, 5, 1, None],
    [1, 2, 3, 3, 2, 4, 4, 1, 2, 5, 1, None],
]


def units_of(rows: list[list[str | None]]) -> list[list[Rating]]:
    return [[value for value in row if value is not None] for row in rows]


def reliability(rows: list[list[str | None]]) -> Any:
    coded = [[math.nan if value is None else CODES[value] for value in row] for row in rows]
    return numpy.array(coded, dtype=float).T


def objects_of(rows: list[list[str | None]]) -> list[AiObject]:
    return [
        AiObject(
            "s",
            "cell",
            number,
            "tumor",
            {f"r{index}": ReviewDecision(value) for index, value in enumerate(row) if value},
        )
        for number, row in enumerate(rows)
    ]


def certainty_objects(*raters: list[str]) -> list[AiObject]:
    return [
        AiObject(
            "s",
            "region",
            number,
            "tumor",
            {
                f"r{index}": ReviewDecision("agree", answer=answer)
                for index, answer in enumerate(row)
            },
        )
        for number, row in enumerate(zip(*raters, strict=True))
    ]


def textbook_units() -> list[list[Rating]]:
    columns = zip(*KRIPPENDORFF_2011, strict=True)
    return [[float(value) for value in column if value is not None] for column in columns]


@pytest.mark.parametrize(
    ("level", "published"), [("nominal", 0.743), ("ordinal", 0.815), ("interval", 0.849)]
)
def test_alpha_reproduces_krippendorffs_worked_example_with_missing_data(
    level: Level, published: float
) -> None:
    ours = alpha(textbook_units(), level)
    data = numpy.array(
        [[math.nan if value is None else value for value in row] for row in KRIPPENDORFF_2011],
        dtype=float,
    )
    reference = float(krippendorff.alpha(data, level_of_measurement=level))
    assert ours == pytest.approx(reference, abs=1e-12)
    assert round(ours or 0, 3) == published


def test_alpha_counts_objects_only_some_reviewers_rated() -> None:
    reference = float(
        krippendorff.alpha(reliability(THREE_WITH_GAPS), level_of_measurement="nominal")
    )
    ours = decision_alpha(objects_of(THREE_WITH_GAPS))
    assert ours == pytest.approx(reference, abs=1e-12)
    assert ours == pytest.approx(0.542373, abs=1e-6)
    assert alpha(units_of(THREE_WITH_GAPS)) == ours
    full = [row for row in THREE_WITH_GAPS if None not in row]
    full_ref = float(krippendorff.alpha(reliability(full), level_of_measurement="nominal"))
    assert decision_alpha(objects_of(full)) == pytest.approx(full_ref, abs=1e-12)
    assert full_ref == pytest.approx(0.413793, abs=1e-6)


def test_fleiss_matches_statsmodels_on_the_fully_rated_objects() -> None:
    full = [row for row in THREE_WITH_GAPS if None not in row]
    table, _ = inter_rater.aggregate_raters(
        numpy.array([[CODES[value or ""] for value in row] for row in full])
    )
    reference = float(inter_rater.fleiss_kappa(table))
    ratings = [{name: row.count(name) for name in CODES} for row in full]
    assert len(full) == 6
    assert fleiss(ratings) == pytest.approx(reference, abs=1e-12)
    assert reference == pytest.approx(0.379310, abs=1e-6)


def test_cohen_matches_scikit_learn() -> None:
    first, second = TWO_FULL
    reference = float(sklearn_metrics.cohen_kappa_score(first, second))
    assert cohen(first, second) == pytest.approx(reference, abs=1e-12)
    assert reference == pytest.approx(0.441860, abs=1e-6)
    rows: list[list[str | None]] = [[a, b] for a, b in zip(first, second, strict=True)]
    (pair,) = pairwise_kappa(objects_of(rows))
    assert (pair.value, pair.objects) == (pytest.approx(reference, abs=1e-12), 12)


@pytest.mark.parametrize(("weights", "expected"), [("linear", 0.416667), ("quadratic", 0.697201)])
def test_weighted_kappa_matches_scikit_learn_on_certainty_answers(
    weights: Weights, expected: float
) -> None:
    first, second = CERTAINTY
    reference = float(
        sklearn_metrics.cohen_kappa_score(first, second, labels=SCALE, weights=weights)
    )
    ours = weighted_cohen(first, second, SCALE, weights)
    assert ours == pytest.approx(reference, abs=1e-12)
    assert reference == pytest.approx(expected, abs=1e-6)


def test_pairwise_weighted_kappa_uses_quadratic_weights_on_the_answers() -> None:
    first, second = CERTAINTY
    reference = float(
        sklearn_metrics.cohen_kappa_score(first, second, labels=SCALE, weights="quadratic")
    )
    (pair,) = pairwise_weighted_kappa(certainty_objects(first, second))
    assert (pair.first, pair.second, pair.objects) == ("r0", "r1", 14)
    assert pair.value == pytest.approx(reference, abs=1e-12)
    assert cohen(first, second) == pytest.approx(0.006452, abs=1e-6)
    folded_first = [COUNTS_AS[value] for value in first]
    folded_second = [COUNTS_AS[value] for value in second]
    folded_ref = float(sklearn_metrics.cohen_kappa_score(folded_first, folded_second))
    assert cohen(folded_first, folded_second) == pytest.approx(folded_ref, abs=1e-12)
    assert folded_ref == pytest.approx(0.537190, abs=1e-6)


def test_certainty_alpha_is_ordinal_and_skips_unanswered() -> None:
    first, second = CERTAINTY
    items = [
        *certainty_objects(first, second),
        AiObject("s", "region", 99, "tumor", {"r0": ReviewDecision("agree", answer="5")}),
        AiObject("s", "region", 98, "tumor", {"r0": ReviewDecision("agree")}),
    ]
    data = numpy.array([[float(value) for value in row] for row in CERTAINTY])
    reference = float(krippendorff.alpha(data, level_of_measurement="ordinal"))
    assert answer_alpha(items) == pytest.approx(reference, abs=1e-12)
    assert reference == pytest.approx(0.716387, abs=1e-6)


def test_certainty_alpha_and_weighted_kappa_handle_missing_ratings() -> None:
    gapped = [
        AiObject(
            "s",
            "region",
            number,
            "tumor",
            {
                f"r{index}": ReviewDecision(COUNTS_AS.get(answer, "unsure"), answer=answer)
                for index, answer in enumerate(row)
                if answer is not None
            },
        )
        for number, row in enumerate(CERTAINTY_WITH_GAPS)
    ]
    coded = [
        [float(value) if value in SCALE else math.nan for value in row]
        for row in CERTAINTY_WITH_GAPS
    ]
    reference = float(
        krippendorff.alpha(numpy.array(coded, dtype=float).T, level_of_measurement="ordinal")
    )
    assert answer_alpha(gapped) == pytest.approx(reference, abs=1e-12)
    by_pair = {(pair.first, pair.second): pair for pair in pairwise_weighted_kappa(gapped)}
    shared_02 = [
        (row[0], row[2]) for row in CERTAINTY_WITH_GAPS if row[0] in SCALE and row[2] in SCALE
    ]
    ref_02 = float(
        sklearn_metrics.cohen_kappa_score(
            [a for a, _ in shared_02],
            [b for _, b in shared_02],
            labels=SCALE,
            weights="quadratic",
        )
    )
    assert (by_pair[("r0", "r2")].value, by_pair[("r0", "r2")].objects) == (
        pytest.approx(ref_02, abs=1e-12),
        5,
    )


def test_opinion_alpha_is_ordinal_for_scales_and_nominal_for_choices() -> None:
    slides: list[list[object]] = [[5, 4, None], [2, 2, 1], [3, None, 3], [1, 2, 1], [None, 4, 5]]
    data = numpy.array(
        [[math.nan if value is None else value for value in row] for row in slides], dtype=float
    ).T
    reference = float(krippendorff.alpha(data, level_of_measurement="ordinal"))
    assert opinion_alpha("scale", slides) == pytest.approx(reference, abs=1e-12)
    assert reference == pytest.approx(0.826667, abs=1e-6)
    yes_no: list[list[object]] = [[True, True], [False, True], [False, False], [True, None]]
    coded = [[math.nan if value is None else float(bool(value)) for value in row] for row in yes_no]
    nominal = float(
        krippendorff.alpha(numpy.array(coded, dtype=float).T, level_of_measurement="nominal")
    )
    assert opinion_alpha("yesno", yes_no) == pytest.approx(nominal, abs=1e-12)
    assert nominal == pytest.approx(0.444444, abs=1e-6)
    choices: list[list[object]] = [
        ["boundaries", "boundaries", None],
        ["missed", "boundaries", "missed"],
        ["typing", "typing", "typing"],
        [None, "missed", "missed"],
    ]
    choice_codes = {"boundaries": 0.0, "missed": 1.0, "typing": 2.0}
    choice_matrix = numpy.array(
        [
            [math.nan if value is None else choice_codes[str(value)] for value in row]
            for row in choices
        ],
        dtype=float,
    ).T
    choice_ref = float(krippendorff.alpha(choice_matrix, level_of_measurement="nominal"))
    assert opinion_alpha("choice", choices) == pytest.approx(choice_ref, abs=1e-12)
    assert opinion_alpha("text", [["a", "b"]]) is None
    assert opinion_alpha("scale", [[math.nan, 1], [True, 2]]) is None


def test_agreement_has_no_value_without_pairs_or_spread() -> None:
    assert alpha([["agree"], ["disagree"]]) is None
    assert alpha([["agree", "agree"], ["agree", "agree"]]) is None
    assert weighted_cohen(["9"], ["1"], SCALE) is None
    assert weighted_cohen(["3", "3"], ["3", "3"], SCALE) is None
    assert cohen([], []) is None
    assert pairwise_weighted_kappa(objects_of([["agree", "disagree"]])) == []
    with pytest.raises(ValueError, match="zip"):
        cohen([], ["agree"])
    with pytest.raises(ValueError, match="zip"):
        weighted_cohen([], ["1"], SCALE)
