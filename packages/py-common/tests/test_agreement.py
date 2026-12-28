import math
import random
import time
from collections import Counter
from collections.abc import Callable
from importlib import import_module
from typing import Any

import pytest

from parfocal_common.agreement import (
    BOOTSTRAP_RESAMPLES,
    BOOTSTRAP_SEED,
    Interval,
    Level,
    Rating,
    Weights,
    alpha,
    bootstrap_cohen,
    cohen,
    times_drawn,
    weighted_cohen,
    wilson,
)
from parfocal_common.evaluation import (
    Added,
    AiObject,
    Areas,
    ReviewDecision,
    answer_alpha,
    answer_alpha_interval,
    cell_agreement,
    confusion,
    decision_alpha,
    decision_alpha_interval,
    decision_fleiss,
    decision_fleiss_interval,
    f1_intervals,
    fleiss,
    mean_dice,
    mean_kappa_interval,
    mean_weighted_kappa_interval,
    opinion_alpha,
    opinion_alpha_interval,
    overall,
    pairwise_kappa,
    pairwise_weighted_kappa,
)

numpy: Any = import_module("numpy")
krippendorff: Any = import_module("krippendorff")
sklearn_metrics: Any = import_module("sklearn.metrics")
inter_rater: Any = import_module("statsmodels.stats.inter_rater")
proportion: Any = import_module("statsmodels.stats.proportion")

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


SLIDE_DECISIONS: dict[str, list[tuple[str, str, str]]] = {
    "s1": [
        ("agree", "agree", "agree"),
        ("agree", "agree", "agree"),
        ("disagree", "disagree", "disagree"),
        ("agree", "disagree", "agree"),
    ],
    "s2": [
        ("agree", "agree", "agree"),
        ("disagree", "disagree", "agree"),
        ("unsure", "unsure", "unsure"),
        ("agree", "agree", "agree"),
    ],
    "s3": [
        ("agree", "agree", "agree"),
        ("agree", "agree", "disagree"),
        ("disagree", "disagree", "disagree"),
        ("agree", "unsure", "agree"),
    ],
    "s4": [
        ("agree", "agree", "agree"),
        ("agree", "agree", "agree"),
        ("agree", "disagree", "disagree"),
        ("disagree", "disagree", "disagree"),
    ],
    "s5": [
        ("agree", "agree", "agree"),
        ("unsure", "agree", "unsure"),
        ("agree", "agree", "agree"),
        ("disagree", "disagree", "disagree"),
    ],
    "s6": [
        ("agree", "agree", "agree"),
        ("agree", "agree", "agree"),
        ("disagree", "agree", "disagree"),
        ("agree", "agree", "agree"),
    ],
}

SLIDE_CERTAINTY: dict[str, list[tuple[str, str]]] = {
    "s1": [("5", "5"), ("4", "5"), ("1", "2")],
    "s2": [("5", "4"), ("3", "3"), ("2", "1")],
    "s3": [("4", "4"), ("5", "5"), ("1", "1")],
    "s4": [("2", "4"), ("5", "4"), ("3", "2")],
    "s5": [("5", "5"), ("1", "2"), ("4", "3")],
}


def multi_slide_objects() -> tuple[list[AiObject], list[Added]]:
    items = [
        AiObject(
            slide,
            "region",
            number,
            "tumor",
            {f"r{index}": ReviewDecision(value) for index, value in enumerate(row)},
            None if len(set(row)) == 1 else ("agree" if row.count("agree") >= 2 else "disagree"),
        )
        for slide, rows in SLIDE_DECISIONS.items()
        for number, row in enumerate(rows, start=1)
    ]
    extras = [Added("s2", "region", "tumor"), Added("s5", "region", "tumor")]
    return items, extras


def reference_bootstrap_interval(
    slides: list[str],
    fn: Callable[[list[str]], float | None],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> tuple[float, float]:
    rng = random.Random(seed)
    draws = [
        value
        for _ in range(resamples)
        if (value := fn(rng.choices(slides, k=len(slides)))) is not None
    ]
    low, high = numpy.quantile(sorted(draws), [0.025, 0.975], method="linear")
    return float(low), float(high)


@pytest.mark.parametrize(
    ("numerator", "denominator", "pinned_low", "pinned_high"),
    [
        (0, 1, 0.000000, 0.793451),
        (1, 2, 0.094531, 0.905469),
        (3, 5, 0.230724, 0.882379),
        (46, 50, 0.811618, 0.968450),
        (46, 52, 0.770283, 0.946030),
        (50, 50, 0.928652, 1.000000),
        (1110, 1220, 0.892452, 0.924648),
    ],
)
def test_wilson_intervals_match_statsmodels_proportion_confint(
    numerator: int, denominator: int, pinned_low: float, pinned_high: float
) -> None:
    ours = wilson(numerator, denominator)
    assert ours is not None
    ref_low, ref_high = proportion.proportion_confint(
        numerator, denominator, alpha=0.05, method="wilson"
    )
    assert ours.low == pytest.approx(float(ref_low), abs=1e-12)
    assert ours.high == pytest.approx(float(ref_high), abs=1e-12)
    assert ours.low == pytest.approx(pinned_low, abs=1e-6)
    assert ours.high == pytest.approx(pinned_high, abs=1e-6)


def test_wilson_refuses_invalid_denominators_and_propagates_to_every_proportion() -> None:
    assert wilson(0, 0) is None
    assert wilson(-1, 5) is None
    assert wilson(6, 5) is None
    items, extras = multi_slide_objects()
    cells = [
        AiObject(
            "s1", "cell", 1, "tumor", {"r0": ReviewDecision("agree"), "r1": ReviewDecision("agree")}
        ),
        AiObject(
            "s2",
            "cell",
            2,
            "tumor",
            {"r0": ReviewDecision("agree"), "r1": ReviewDecision("disagree")},
            "disagree",
        ),
        AiObject(
            "s3", "cell", 3, "tumor", {"r0": ReviewDecision("agree"), "r1": ReviewDecision("agree")}
        ),
    ]
    counts = overall(confusion(items, extras), "region")
    for ratio_out in (counts.precision, counts.sensitivity, *cell_agreement(cells)):
        assert ratio_out.interval is not None
        ref_low, ref_high = proportion.proportion_confint(
            ratio_out.numerator, ratio_out.denominator, alpha=0.05, method="wilson"
        )
        assert (ratio_out.interval.low, ratio_out.interval.high) == (
            pytest.approx(float(ref_low), abs=1e-12),
            pytest.approx(float(ref_high), abs=1e-12),
        )


def test_bootstrap_intervals_over_slides_match_reference_for_kappa_fleiss_alpha_f1_and_dice() -> (
    None
):
    items, extras = multi_slide_objects()
    slides = sorted(SLIDE_DECISIONS)

    pairs = pairwise_kappa(items)
    pair_01 = pairs[0]
    assert (pair_01.first, pair_01.second, pair_01.objects) == ("r0", "r1", 24)
    assert pair_01.interval is not None
    ref_pair_low, ref_pair_high = reference_bootstrap_interval(
        slides,
        lambda drawn: float(
            sklearn_metrics.cohen_kappa_score(
                [row[0] for s in drawn for row in SLIDE_DECISIONS[s]],
                [row[1] for s in drawn for row in SLIDE_DECISIONS[s]],
            )
        ),
    )
    assert (pair_01.interval.low, pair_01.interval.high) == (
        pytest.approx(ref_pair_low, abs=1e-12),
        pytest.approx(ref_pair_high, abs=1e-12),
    )
    assert (pair_01.interval.low, pair_01.interval.high) == (
        pytest.approx(0.368421, abs=1e-6),
        pytest.approx(0.785714, abs=1e-6),
    )

    mean_ci = mean_kappa_interval(items)
    assert mean_ci is not None
    ref_mean_low, ref_mean_high = reference_bootstrap_interval(
        slides,
        lambda drawn: float(
            numpy.mean(
                [
                    sklearn_metrics.cohen_kappa_score(
                        [row[i] for s in drawn for row in SLIDE_DECISIONS[s]],
                        [row[j] for s in drawn for row in SLIDE_DECISIONS[s]],
                    )
                    for i, j in ((0, 1), (0, 2), (1, 2))
                ]
            )
        ),
    )
    assert (mean_ci.low, mean_ci.high) == (
        pytest.approx(ref_mean_low, abs=1e-12),
        pytest.approx(ref_mean_high, abs=1e-12),
    )
    assert (mean_ci.low, mean_ci.high) == (
        pytest.approx(0.504979, abs=1e-6),
        pytest.approx(0.697964, abs=1e-6),
    )

    assert decision_fleiss(items) == pytest.approx(0.617021, abs=1e-6)
    fleiss_ci = decision_fleiss_interval(items)
    assert fleiss_ci is not None

    def ref_fleiss(drawn: list[str]) -> float:
        coded = [[CODES[value] for value in row] for s in drawn for row in SLIDE_DECISIONS[s]]
        table, _ = inter_rater.aggregate_raters(numpy.array(coded))
        return float(inter_rater.fleiss_kappa(table))

    ref_fl_low, ref_fl_high = reference_bootstrap_interval(slides, ref_fleiss)
    assert (fleiss_ci.low, fleiss_ci.high) == (
        pytest.approx(ref_fl_low, abs=1e-12),
        pytest.approx(ref_fl_high, abs=1e-12),
    )
    assert (fleiss_ci.low, fleiss_ci.high) == (
        pytest.approx(0.496503, abs=1e-6),
        pytest.approx(0.697267, abs=1e-6),
    )

    alpha_ci = decision_alpha_interval(items)
    assert alpha_ci is not None

    def ref_alpha(drawn: list[str]) -> float:
        rows: list[list[str | None]] = [list(row) for s in drawn for row in SLIDE_DECISIONS[s]]
        return float(krippendorff.alpha(reliability(rows), level_of_measurement="nominal"))

    ref_al_low, ref_al_high = reference_bootstrap_interval(slides, ref_alpha)
    assert (alpha_ci.low, alpha_ci.high) == (
        pytest.approx(ref_al_low, abs=1e-12),
        pytest.approx(ref_al_high, abs=1e-12),
    )

    by_class, by_kind = f1_intervals(items, extras)
    f1_ci = by_kind["region"]
    assert f1_ci is not None
    assert by_class[("region", "tumor")] == f1_ci

    def ref_f1(drawn: list[str]) -> float:
        y_true: list[int] = []
        y_pred: list[int] = []
        for s in drawn:
            for row in SLIDE_DECISIONS[s]:
                if len(set(row)) == 1 and row[0] == "unsure":
                    continue
                agreed = row.count("agree") >= 2
                y_true.append(1 if agreed else 0)
                y_pred.append(1)
            for extra in extras:
                if extra.slide == s:
                    y_true.append(1)
                    y_pred.append(0)
        return float(sklearn_metrics.f1_score(y_true, y_pred))

    ref_f1_low, ref_f1_high = reference_bootstrap_interval(slides, ref_f1)
    assert overall(confusion(items, extras), "region").f1 == pytest.approx(
        ref_f1(slides), abs=1e-12
    )
    assert (f1_ci.low, f1_ci.high) == (
        pytest.approx(ref_f1_low, abs=1e-12),
        pytest.approx(ref_f1_high, abs=1e-12),
    )
    assert (f1_ci.low, f1_ci.high) == (
        pytest.approx(0.650000, abs=1e-6),
        pytest.approx(0.829268, abs=1e-6),
    )

    areas = [
        Areas("s1", "tumor", 100.0, 90.0, 82.0),
        Areas("s2", "tumor", 80.0, 100.0, 70.0),
        Areas("s3", "tumor", 120.0, 110.0, 104.0),
        Areas("s4", "tumor", 60.0, 80.0, 50.0),
    ]
    dice_out = mean_dice(areas)["tumor"]
    assert dice_out.interval is not None
    per_slide_dice = {item.slide: 2 * item.overlap / (item.ai + item.consensus) for item in areas}
    ref_d_low, ref_d_high = reference_bootstrap_interval(
        sorted(per_slide_dice),
        lambda drawn: float(numpy.mean([per_slide_dice[s] for s in drawn])),
    )
    assert (dice_out.interval.low, dice_out.interval.high) == (
        pytest.approx(ref_d_low, abs=1e-12),
        pytest.approx(ref_d_high, abs=1e-12),
    )


def test_weighted_kappa_and_ordinal_alpha_bootstrap_intervals_match_reference() -> None:
    cert_slides = sorted(SLIDE_CERTAINTY)
    items = [
        AiObject(
            slide,
            "region",
            number,
            "tumor",
            {
                "r0": ReviewDecision(COUNTS_AS[a], answer=a),
                "r1": ReviewDecision(COUNTS_AS[b], answer=b),
            },
        )
        for slide in cert_slides
        for number, (a, b) in enumerate(SLIDE_CERTAINTY[slide], start=1)
    ]
    (pair,) = pairwise_weighted_kappa(items)
    assert pair.interval is not None
    ref_w_low, ref_w_high = reference_bootstrap_interval(
        cert_slides,
        lambda drawn: float(
            sklearn_metrics.cohen_kappa_score(
                [a for s in drawn for a, _ in SLIDE_CERTAINTY[s]],
                [b for s in drawn for _, b in SLIDE_CERTAINTY[s]],
                labels=SCALE,
                weights="quadratic",
            )
        ),
    )
    assert (pair.interval.low, pair.interval.high) == (
        pytest.approx(ref_w_low, abs=1e-12),
        pytest.approx(ref_w_high, abs=1e-12),
    )
    assert mean_weighted_kappa_interval(items) == Interval(pair.interval.low, pair.interval.high)

    ans_ci = answer_alpha_interval(items)
    assert ans_ci is not None
    opinion_slides: list[list[object]] = [
        [5, 4, None],
        [2, 2, 1],
        [3, None, 3],
        [1, 2, 1],
        [None, 4, 5],
    ]
    op_ci = opinion_alpha_interval("scale", opinion_slides)
    assert isinstance(op_ci, Interval)
    assert op_ci.low <= (opinion_alpha("scale", opinion_slides) or 0.0) <= op_ci.high


@pytest.mark.parametrize("size", [2, 7, 44])
def test_the_drawn_slides_are_the_ones_python_draws(size: int) -> None:
    generator = random.Random(42)
    expected = [Counter(generator.choices(range(size), k=size)) for _ in range(50)]
    drawn = times_drawn(size, 50, 42)
    assert [
        {place: int(times) for place, times in enumerate(row) if times} for row in drawn
    ] == expected


def test_the_intervals_of_a_large_study_take_a_fraction_of_a_second() -> None:
    generator = random.Random(3)
    values = ("agree", "disagree", "unsure")
    slides = [
        (generator.choices(values, k=200), generator.choices(values, k=200)) for _ in range(300)
    ]
    bootstrap_cohen(slides)
    started = time.process_time()
    assert bootstrap_cohen(slides) is not None
    assert time.process_time() - started < 0.5
