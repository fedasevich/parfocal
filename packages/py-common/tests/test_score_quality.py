from parfocal_common.evaluation import AGREE, DISAGREE, UNSURE, Added, AiObject, ReviewDecision
from parfocal_common.score_quality import scored_groups

HIGH, MIDDLE, LOW = 230, 153, 51


def cells(count: int, score: int | None, value: str, start: int, other: str | None = None):
    given = ReviewDecision(value, ("wrong_class",) if other else (), other)
    return [
        AiObject("s", "cell", start + at, "Tumor", {"a": given}, score=score) for at in range(count)
    ]


OBJECTS = [
    *cells(10, HIGH, AGREE, 1),
    *cells(4, MIDDLE, AGREE, 100),
    *cells(2, LOW, AGREE, 200),
    *cells(1, HIGH, DISAGREE, 300),
    *cells(2, MIDDLE, DISAGREE, 400),
    *cells(1, MIDDLE, DISAGREE, 500, "Stroma"),
    *cells(2, LOW, DISAGREE, 600),
    *cells(1, HIGH, UNSURE, 700),
    *cells(1, None, AGREE, 800),
    AiObject("s", "cell", 900, "Tumor", {}, score=HIGH),
]
MISSED = [Added("s", "cell", "Tumor")] * 4


def test_the_counts_match_a_case_counted_by_hand() -> None:
    every, stroma, tumor = scored_groups(OBJECTS, MISSED)
    assert (every.class_name, stroma.class_name, tumor.class_name) == ("all", "Stroma", "Tumor")
    assert (every.judged, every.real) == (22, 16 + 4 + 1)
    assert (tumor.judged, tumor.real) == (22, 16 + 4)
    assert (stroma.judged, stroma.real) == (0, 1)
    right, wrong = every.kept_right(), every.kept_wrong()
    assert (len(right), len(wrong)) == (101, 101)
    assert {step: (right[step], wrong[step]) for step in (0, 20, 21, 60, 61, 90, 91, 100)} == {
        0: (16, 6),
        20: (16, 6),
        21: (14, 4),
        60: (14, 4),
        61: (10, 1),
        90: (10, 1),
        91: (0, 0),
        100: (0, 0),
    }


def test_with_no_cutoff_the_counts_are_the_ones_the_evaluation_shows() -> None:
    tumor = scored_groups(OBJECTS, MISSED)[2]
    assert tumor.counts.true_positives == tumor.kept_right()[0]
    assert tumor.counts.false_positives == tumor.kept_wrong()[0]


def test_a_kind_without_a_score_has_no_group() -> None:
    region = AiObject("s", "region", 1, "Tumor", {"a": ReviewDecision(AGREE)})
    assert scored_groups([region], [Added("s", "region", "Tumor")]) == []
