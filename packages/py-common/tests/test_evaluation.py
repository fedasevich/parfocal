import json
from pathlib import Path
from typing import Any

import pytest

from parfocal_common.agreement import Interval, wilson
from parfocal_common.evaluation import (
    Added,
    AiObject,
    Areas,
    Consensus,
    Opinion,
    Ratio,
    ReadPair,
    ReviewDecision,
    cell_agreement,
    confusion,
    consensus,
    decision_fleiss,
    decision_fleiss_interval,
    f1_intervals,
    fleiss,
    mean_dice,
    mean_kappa_interval,
    overall,
    overall_dice,
    pairwise_kappa,
    read_changes,
    reasons,
    retyped_to,
    summarise,
)

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "evaluation-task.json").read_text())
EXPECTED = FIXTURE["expected"]


def decision(given: list[str]) -> ReviewDecision:
    return ReviewDecision(given[0], tuple(given[1:2]), *given[2:])


def objects() -> list[AiObject]:
    return [
        AiObject(
            item["slide"],
            item["kind"],
            item["number"],
            item["class"],
            {"a": decision(item["a"]), "b": decision(item["b"])},
            item.get("decision"),
        )
        for item in FIXTURE["objects"]
    ]


def added() -> list[Added]:
    return [Added(item["slide"], item["kind"], item["class"]) for item in FIXTURE["added"]]


@pytest.mark.parametrize(
    ("kind", "class_name"), [("region", "tumor"), ("cell", "tumor"), ("cell", "lymphocyte")]
)
def test_precision_and_sensitivity_match_the_hand_counts(kind: str, class_name: str) -> None:
    expected: dict[str, Any] = EXPECTED[f"{kind}s"][class_name]
    counts = confusion(objects(), added())[(kind, class_name)]
    assert (
        counts.true_positives,
        counts.false_positives,
        counts.false_negatives,
        counts.unsure,
        counts.undecided,
    ) == (expected["tp"], expected["fp"], expected["fn"], expected["unsure"], expected["undecided"])
    precision, sensitivity = counts.precision, counts.sensitivity
    assert (precision.numerator, precision.denominator) == tuple(expected["precision"])
    assert (sensitivity.numerator, sensitivity.denominator) == tuple(expected["sensitivity"])
    assert precision.value == pytest.approx(expected["precision"][0] / expected["precision"][1])


def test_the_overall_cell_counts_add_up_the_classes() -> None:
    total = overall(confusion(objects(), added()), "cell")
    assert (total.true_positives, total.false_positives, total.false_negatives) == (3, 2, 1)
    assert total.precision == Ratio(0.6, 3, 5, wilson(3, 5))
    assert total.f1 == pytest.approx(2 * 3 / (2 * 3 + 2 + 1))


def test_the_consensus_follows_unanimity_then_the_decision() -> None:
    by_number = {(item.kind, item.number): consensus(item) for item in objects()}
    assert by_number[("region", 4)] is Consensus.AGREE
    assert by_number[("region", 5)] is Consensus.DISAGREE
    assert by_number[("region", 6)] is Consensus.UNSURE
    assert by_number[("cell", 4)] is Consensus.UNDECIDED


@pytest.mark.parametrize(
    ("decision", "expected"),
    [
        ("agree", Consensus.AGREE),
        ("disagree", Consensus.DISAGREE),
        ("unsure", Consensus.UNSURE),
        ("left-open", Consensus.UNDECIDED),
        (None, Consensus.DISAGREE),
    ],
)
def test_a_queue_decision_counts_as_its_mapped_value(
    decision: str | None, expected: Consensus
) -> None:
    both_against = {"a": ReviewDecision("disagree"), "b": ReviewDecision("disagree")}
    item = AiObject("s", "region", 1, "Tumor", both_against, decision)
    assert consensus(item) is expected


def test_a_class_style_answer_retypes_the_object_in_the_matrix() -> None:
    picked = ReviewDecision("disagree", (), "Lymphocyte")
    item = AiObject("s", "cell", 1, "Tumor", {"anna": picked, "ben": picked})
    assert retyped_to(item) == "Lymphocyte"
    table = confusion([item], [])
    assert table[("cell", "Tumor")].false_positives == 1
    assert table[("cell", "Lymphocyte")].false_negatives == 1


def test_two_different_picked_classes_do_not_retype() -> None:
    first = ReviewDecision("disagree", ("wrong_class",), "Lymphocyte")
    second = ReviewDecision("disagree", (), "Stroma")
    item = AiObject("s", "cell", 1, "Tumor", {"anna": first, "ben": second})
    assert retyped_to(item) is None
    assert retyped_to(AiObject("s", "cell", 1, "Tumor", {"a": ReviewDecision("disagree")})) is None


def test_objects_no_reviewer_decided_count_as_unchecked() -> None:
    sample = [
        AiObject("s", "region", 1, "Tumor", {"anna": ReviewDecision("agree")}),
        AiObject("s", "region", 2, "Tumor", {}),
        AiObject("s", "region", 3, "Tumor", {}),
    ]
    counts = confusion(sample, [])[("region", "Tumor")]
    assert (counts.true_positives, counts.undecided) == (1, 2)


def test_kappa_between_the_two_reviewers_matches_the_hand_value() -> None:
    (pair,) = pairwise_kappa(objects())
    numerator, denominator, shared = EXPECTED["kappa"]
    assert (pair.first, pair.second, pair.objects) == ("a", "b", shared)
    assert pair.value == pytest.approx(numerator / denominator)


def test_fleiss_kappa_reproduces_the_textbook_example() -> None:
    table = [
        [0, 0, 0, 0, 14],
        [0, 2, 6, 4, 2],
        [0, 0, 3, 5, 6],
        [0, 3, 9, 2, 0],
        [2, 2, 8, 1, 1],
        [7, 7, 0, 0, 0],
        [3, 2, 6, 3, 0],
        [2, 5, 3, 2, 2],
        [6, 5, 2, 1, 0],
        [0, 2, 2, 3, 7],
    ]
    ratings = [{str(index): n for index, n in enumerate(row)} for row in table]
    assert fleiss(ratings) == pytest.approx(0.20993, abs=1e-5)
    assert fleiss([]) is None


def test_dice_is_the_mean_over_slides_per_class() -> None:
    areas = [
        Areas(item["slide"], item["class"], item["ai"], item["consensus"], item["overlap"])
        for item in FIXTURE["areas"]
    ]
    value, slides = EXPECTED["dice"]["tumor"]
    found = mean_dice(areas)["tumor"]
    assert (found.value, found.denominator) == (pytest.approx(value), slides)
    assert mean_dice([Areas("s", "x", 0, 0, 0)]) == {}


def test_cell_agreement_and_reasons_match_the_hand_counts() -> None:
    with_ai, between = cell_agreement(objects())
    assert [[with_ai.numerator, with_ai.denominator], [between.numerator, between.denominator]] == (
        EXPECTED["cell_agreement"]
    )
    assert [list(pair) for pair in reasons(objects())] == EXPECTED["reasons"]


def test_agreement_between_reviewers_has_no_value_with_one_reviewer() -> None:
    alone = [
        AiObject("s", "cell", number, "Tumor", {"anna": ReviewDecision(value, ())})
        for number, value in enumerate(("agree", "disagree", "unsure"))
    ]
    with_ai, between = cell_agreement(alone)
    assert (with_ai.numerator, with_ai.denominator) == (1, 3)
    assert between == Ratio(None, 0, 0)


def test_each_code_of_a_decision_counts_once() -> None:
    several = ReviewDecision(
        "disagree", ("wrong_class", "boundary_off", "wrong_class"), "lymphocyte"
    )
    bare = ReviewDecision("disagree")
    unsure = ReviewDecision("unsure", ("need_ihc",))
    item = AiObject("s", "cell", 1, "tumor", {"a": several, "b": bare, "c": unsure})
    assert reasons([item]) == [("boundary_off", 1), ("wrong_class", 1)]
    assert retyped_to(item) is None
    both = AiObject("s", "cell", 2, "tumor", {"a": several, "b": several})
    assert reasons([both]) == [("boundary_off", 2), ("wrong_class", 2)]
    assert retyped_to(both) == "lymphocyte"


def test_opinions_are_summarised_by_kind() -> None:
    summaries = {
        item["key"]: summarise(Opinion(item["key"], item["kind"], item["answers"]))
        for item in FIXTURE["opinions"]
    }
    assert (summaries["acceptable"].mean, summaries["acceptable"].spread) == (3.0, 1.0)
    assert summaries["main_error"].counts == {"Boundaries": 2}
    assert summaries["sign_as_is"].counts == {"yes": 1, "no": 1}
    assert (summaries["comment"].count, list(summaries["comment"].texts)) == (
        1,
        ["Edges are loose"],
    )


def test_empty_denominators_are_not_available() -> None:
    empty = confusion([], [])
    assert empty == {}
    assert overall(empty, "region").precision == Ratio(None, 0, 0)
    assert overall(empty, "region").f1 is None


def test_single_slide_bootstrap_intervals_are_none() -> None:
    single = [
        AiObject(
            "s1", "region", 1, "tumor", {"a": ReviewDecision("agree"), "b": ReviewDecision("agree")}
        ),
        AiObject(
            "s1",
            "region",
            2,
            "tumor",
            {"a": ReviewDecision("disagree"), "b": ReviewDecision("agree")},
        ),
    ]
    (pair,) = pairwise_kappa(single)
    assert pair.interval is None
    assert mean_kappa_interval(single) is None
    by_class, by_kind = f1_intervals(single, [])
    assert by_class[("region", "tumor")] is None
    assert by_kind["region"] is None
    assert decision_fleiss(single) is None
    assert decision_fleiss_interval(single) is None
    assert isinstance(overall(confusion(single, []), "region").precision.interval, Interval)


def test_read_changes_count_stayed_changed_and_direction() -> None:
    pairs = [
        ReadPair("score", "scale", "a", "s1", 2, 4),
        ReadPair("score", "scale", "a", "s2", 2, 2),
        ReadPair("score", "scale", "a", "s3", 2, 1),
        ReadPair("score", "scale", "a", "s4", 2, 5),
        ReadPair("score", "scale", "b", "s1", 2, 2),
        ReadPair("diagnosis", "choice", "a", "s1", "No tumour", "Macrometastasis"),
        ReadPair("diagnosis", "choice", "a", "s2", "No tumour", "Macrometastasis"),
        ReadPair("diagnosis", "choice", "a", "s3", "No tumour", "No tumour"),
        ReadPair("flag", "yesno", "a", "s1", True, False),
        ReadPair("score", "scale", "a", "s5", None, 3),
        ReadPair("score", "scale", "a", "s6", 3, ""),
        ReadPair("note", "text", "a", "s1", "x", "y"),
    ]
    rows = {(row.key, row.reviewer, row.answer): row for row in read_changes(pairs)}
    assert len(rows) == 4
    score = rows[("score", "a", "2")]
    assert (score.stayed, score.changed, score.raised, score.lowered) == (1, 3, 2, 1)
    assert score.moves == {"1": 1, "4": 1, "5": 1}
    assert score.share.value == 0.75
    assert score.share.interval == wilson(3, 4)
    assert rows[("score", "b", "2")].changed == 0
    diagnosis = rows[("diagnosis", "a", "No tumour")]
    assert (diagnosis.stayed, diagnosis.changed, diagnosis.raised) == (1, 2, 0)
    assert diagnosis.moves == {"Macrometastasis": 2}
    flag = rows[("flag", "a", "yes")]
    assert flag.moves == {"no": 1}


def test_read_changes_empty_without_pairs() -> None:
    assert read_changes([]) == []


def test_the_headline_dice_is_the_mean_over_slides_of_every_class() -> None:
    areas = [
        Areas("a", "Tumor", 10, 10, 10),
        Areas("a", "Stroma", 10, 10, 0),
        Areas("b", "Tumor", 10, 10, 10),
        Areas("b", "Stroma", 0, 0, 0),
    ]
    found = overall_dice(areas)
    assert (found.value, found.denominator) == (0.75, 2)
    assert overall_dice([]).value is None


def test_a_scale_question_counts_its_answers() -> None:
    found = summarise(Opinion("score", "scale", [5, 4, 5, None]))
    assert (found.count, dict(found.counts)) == (3, {"4": 1, "5": 2})


def test_the_class_of_the_queue_decision_is_the_missed_class() -> None:
    given = {"a": ReviewDecision("agree"), "b": ReviewDecision("disagree")}
    item = AiObject("s", "region", 1, "Tumor", given, "disagree", "Stroma")
    table = confusion([item], [])
    assert table[("region", "Stroma")].false_negatives == 1
    assert table[("region", "Tumor")].false_positives == 1


def test_fleiss_takes_objects_with_the_same_number_of_ratings_after_a_hand_over() -> None:
    def judged(slide: str, **values: str) -> AiObject:
        given = {name: ReviewDecision(value) for name, value in values.items()}
        return AiObject(slide, "cell", 1, "Tumor", given)

    objects = [
        judged("one", ada="agree", ben="agree", cyd="agree"),
        judged("two", ada="agree", ben="agree", dan="disagree"),
        judged("three", ada="agree", ben="disagree"),
    ]
    assert decision_fleiss(objects) == pytest.approx(-0.2)
