import math
import statistics
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from enum import StrEnum
from itertools import combinations

from parfocal_common.agreement import (
    BOOTSTRAP_RESAMPLES,
    BOOTSTRAP_SEED,
    Interval,
    Rating,
    Weights,
    alpha,
    bootstrap,
    bootstrap_alpha,
    bootstrap_cohen,
    bootstrap_weighted_cohen,
    cohen_from_counts,
    weighted_cohen,
    weighted_cohen_from_counts,
    weighted_pair_counts,
    wilson,
)
from parfocal_common.agreement import cohen as cohen

AGREE = "agree"
DISAGREE = "disagree"
UNSURE = "unsure"
WRONG_CLASS = "wrong_class"
KEEP_AI = "keep-ai"
GO_WITH_REVIEWERS = "go-with-reviewers"
LEFT_OPEN = "left-open"
CATEGORIES = (AGREE, DISAGREE, UNSURE)
CERTAINTY_SCALE = ("1", "2", "3", "4", "5")


class Consensus(StrEnum):
    AGREE = "agree"
    DISAGREE = "disagree"
    UNSURE = "unsure"
    UNDECIDED = "undecided"


@dataclass(frozen=True)
class ReviewDecision:
    value: str
    reasons: tuple[str, ...] = ()
    reason_class: str | None = None
    answer: str | None = None


@dataclass(frozen=True)
class AiObject:
    slide: str
    kind: str
    number: int
    class_name: str
    decisions: Mapping[str, ReviewDecision]
    decision: str | None = None
    decided_class: str | None = None


@dataclass(frozen=True)
class Added:
    slide: str
    kind: str
    class_name: str


@dataclass(frozen=True)
class Areas:
    slide: str
    class_name: str
    ai: float
    consensus: float
    overlap: float


@dataclass(frozen=True)
class Ratio:
    value: float | None
    numerator: int
    denominator: int
    interval: Interval | None = None


def f1_score(true_positives: int, false_positives: int, false_negatives: int) -> float | None:
    denominator = 2 * true_positives + false_positives + false_negatives
    return 2 * true_positives / denominator if denominator else None


@dataclass
class Counts:
    true_positives: int = 0
    false_positives: int = 0
    false_negatives: int = 0
    unsure: int = 0
    undecided: int = 0

    @property
    def precision(self) -> Ratio:
        return ratio(self.true_positives, self.true_positives + self.false_positives)

    @property
    def sensitivity(self) -> Ratio:
        return ratio(self.true_positives, self.true_positives + self.false_negatives)

    @property
    def f1(self) -> float | None:
        return f1_score(self.true_positives, self.false_positives, self.false_negatives)


@dataclass(frozen=True)
class Kappa:
    first: str
    second: str
    value: float | None
    objects: int
    interval: Interval | None = None


@dataclass(frozen=True)
class Opinion:
    key: str
    kind: str
    answers: Sequence[object]


@dataclass(frozen=True)
class OpinionSummary:
    key: str
    count: int
    mean: float | None = None
    spread: float | None = None
    counts: Mapping[str, int] = field(default_factory=dict[str, int])
    texts: Sequence[str] = ()


def ratio(numerator: int, denominator: int) -> Ratio:
    if not denominator:
        return Ratio(None, numerator, denominator)
    return Ratio(numerator / denominator, numerator, denominator, wilson(numerator, denominator))


def ordered_slides(
    objects: Sequence[AiObject],
    added: Sequence[Added] = (),
    slides: Iterable[str] | None = None,
) -> list[str]:
    if slides is not None:
        return sorted(set(slides))
    return sorted({item.slide for item in objects} | {item.slide for item in added})


def consensus(item: AiObject) -> Consensus:
    values = {decision.value for decision in item.decisions.values()}
    if not values:
        return Consensus.UNDECIDED
    if item.decision in CATEGORIES:
        return Consensus(item.decision)
    if item.decision == LEFT_OPEN:
        return Consensus.UNDECIDED
    if len(values) == 1:
        return Consensus(values.pop())
    if item.decision == KEEP_AI:
        return Consensus.AGREE
    if item.decision == GO_WITH_REVIEWERS:
        return Consensus.DISAGREE
    return Consensus.UNDECIDED


def retyped_to(item: AiObject) -> str | None:
    if consensus(item) is not Consensus.DISAGREE:
        return None
    if item.decision == DISAGREE and item.decided_class is not None:
        return item.decided_class
    disagreeing = [v for v in item.decisions.values() if v.value == DISAGREE]
    classes = {v.reason_class for v in disagreeing}
    if disagreeing and len(classes) == 1 and None not in classes:
        return classes.pop()
    return None


def confusion(objects: Iterable[AiObject], added: Iterable[Added]) -> dict[tuple[str, str], Counts]:
    table: dict[tuple[str, str], Counts] = {}

    def counts(kind: str, class_name: str) -> Counts:
        return table.setdefault((kind, class_name), Counts())

    for item in objects:
        found = consensus(item)
        bucket = counts(item.kind, item.class_name)
        match found:
            case Consensus.AGREE:
                bucket.true_positives += 1
            case Consensus.DISAGREE:
                bucket.false_positives += 1
                if (other := retyped_to(item)) is not None:
                    counts(item.kind, other).false_negatives += 1
            case Consensus.UNSURE:
                bucket.unsure += 1
            case Consensus.UNDECIDED:
                bucket.undecided += 1
    for extra in added:
        counts(extra.kind, extra.class_name).false_negatives += 1
    return table


def overall(table: Mapping[tuple[str, str], Counts], kind: str) -> Counts:
    total = Counts()
    for (bucket_kind, _), counts in table.items():
        if bucket_kind != kind:
            continue
        total.true_positives += counts.true_positives
        total.false_positives += counts.false_positives
        total.false_negatives += counts.false_negatives
        total.unsure += counts.unsure
        total.undecided += counts.undecided
    return total


def f1_from_counts(drawn: Sequence[Counts]) -> float | None:
    return f1_score(
        sum(item.true_positives for item in drawn),
        sum(item.false_positives for item in drawn),
        sum(item.false_negatives for item in drawn),
    )


def f1_intervals(
    objects: Iterable[AiObject],
    added: Iterable[Added],
    slides: Iterable[str] | None = None,
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> tuple[dict[tuple[str, str], Interval | None], dict[str, Interval | None]]:
    items = list(objects)
    extras = list(added)
    slide_ids = ordered_slides(items, extras, slides)
    objects_by_slide: dict[str, list[AiObject]] = {slide: [] for slide in slide_ids}
    added_by_slide: dict[str, list[Added]] = {slide: [] for slide in slide_ids}
    for item in items:
        objects_by_slide.setdefault(item.slide, []).append(item)
    for extra in extras:
        added_by_slide.setdefault(extra.slide, []).append(extra)
    slide_tables = {
        slide: confusion(objects_by_slide.get(slide, ()), added_by_slide.get(slide, ()))
        for slide in slide_ids
    }
    keys = sorted({key for table in slide_tables.values() for key in table})
    by_class = {
        key: bootstrap(
            [slide_tables[slide].get(key, Counts()) for slide in slide_ids],
            f1_from_counts,
            resamples=resamples,
            seed=seed,
        )
        for key in keys
    }
    by_kind = {
        kind: bootstrap(
            [overall(slide_tables[slide], kind) for slide in slide_ids],
            f1_from_counts,
            resamples=resamples,
            seed=seed,
        )
        for kind in ("region", "cell")
    }
    return by_class, by_kind


def dice(areas: Areas) -> float | None:
    both = areas.ai + areas.consensus
    return 2 * areas.overlap / both if both else None


def mean_dice(
    areas: Iterable[Areas],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> dict[str, Ratio]:
    by_class: dict[str, list[tuple[str, float]]] = {}
    for item in areas:
        value = dice(item)
        if value is not None:
            by_class.setdefault(item.class_name, []).append((item.slide, value))
    out: dict[str, Ratio] = {}
    for name, pairs in by_class.items():
        values = [value for _, value in sorted(pairs, key=lambda pair: pair[0])]
        interval = bootstrap(values, statistics.fmean, resamples=resamples, seed=seed)
        out[name] = Ratio(statistics.fmean(values), len(values), len(values), interval)
    return out


def overall_dice(
    areas: Iterable[Areas],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> Ratio:
    by_slide: dict[str, list[float]] = {}
    for item in areas:
        value = dice(item)
        if value is not None:
            by_slide.setdefault(item.slide, []).append(value)
    values = [statistics.fmean(by_slide[slide]) for slide in sorted(by_slide)]
    if not values:
        return Ratio(None, 0, 0)
    interval = bootstrap(values, statistics.fmean, resamples=resamples, seed=seed)
    return Ratio(statistics.fmean(values), len(values), len(values), interval)


def pairwise_kappa(
    objects: Iterable[AiObject],
    slides: Iterable[str] | None = None,
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> list[Kappa]:
    items = list(objects)
    slide_ids = ordered_slides(items, slides=slides)
    by_slide: dict[str, list[AiObject]] = {slide: [] for slide in slide_ids}
    for item in items:
        by_slide.setdefault(item.slide, []).append(item)
    reviewers = sorted({person for item in items for person in item.decisions})
    pairs: list[Kappa] = []
    for first, second in combinations(reviewers, 2):
        shared = [item for item in items if first in item.decisions and second in item.decisions]
        value = cohen(
            [item.decisions[first].value for item in shared],
            [item.decisions[second].value for item in shared],
        )
        slide_pairs = [
            (
                [item.decisions[first].value for item in slide_shared],
                [item.decisions[second].value for item in slide_shared],
            )
            for slide in slide_ids
            for slide_shared in [
                [
                    item
                    for item in by_slide.get(slide, ())
                    if first in item.decisions and second in item.decisions
                ]
            ]
        ]
        interval = bootstrap_cohen(slide_pairs, resamples=resamples, seed=seed)
        pairs.append(Kappa(first, second, value, len(shared), interval))
    return pairs


def mean_kappa_interval(
    objects: Iterable[AiObject],
    slides: Iterable[str] | None = None,
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> Interval | None:
    items = list(objects)
    slide_ids = ordered_slides(items, slides=slides)
    reviewers = sorted({person for item in items for person in item.decisions})
    reviewer_pairs = list(combinations(reviewers, 2))
    if not reviewer_pairs:
        return None
    by_slide: dict[str, list[AiObject]] = {slide: [] for slide in slide_ids}
    for item in items:
        by_slide.setdefault(item.slide, []).append(item)
    per_slide = [
        [
            Counter(
                (item.decisions[first].value, item.decisions[second].value)
                for item in by_slide.get(slide, ())
                if first in item.decisions and second in item.decisions
            )
            for first, second in reviewer_pairs
        ]
        for slide in slide_ids
    ]

    def sample_mean(drawn: Sequence[list[Counter[tuple[str, str]]]]) -> float | None:
        values: list[float] = []
        for index in range(len(reviewer_pairs)):
            combined: Counter[tuple[str, str]] = Counter()
            for row in drawn:
                combined.update(row[index])
            found = cohen_from_counts(combined)
            if found is not None:
                values.append(found)
        return statistics.fmean(values) if values else None

    return bootstrap(per_slide, sample_mean, resamples=resamples, seed=seed)


def pairwise_weighted_kappa(
    objects: Iterable[AiObject],
    scale: Sequence[str] = CERTAINTY_SCALE,
    weights: Weights = "quadratic",
    slides: Iterable[str] | None = None,
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> list[Kappa]:
    items = list(objects)
    slide_ids = ordered_slides(items, slides=slides)
    answered = [
        (
            item.slide,
            {
                person: given.answer
                for person, given in item.decisions.items()
                if given.answer is not None and given.answer in scale
            },
        )
        for item in items
    ]
    by_slide: dict[str, list[dict[str, str]]] = {slide: [] for slide in slide_ids}
    for slide, answers in answered:
        by_slide.setdefault(slide, []).append(answers)
    reviewers = sorted({person for _, answers in answered for person in answers})
    pairs: list[Kappa] = []
    for first, second in combinations(reviewers, 2):
        shared = [answers for _, answers in answered if first in answers and second in answers]
        value = weighted_cohen(
            [answers[first] for answers in shared],
            [answers[second] for answers in shared],
            scale,
            weights,
        )
        slide_pairs = [
            (
                [answers[first] for answers in slide_shared],
                [answers[second] for answers in slide_shared],
            )
            for slide in slide_ids
            for slide_shared in [
                [
                    answers
                    for answers in by_slide.get(slide, ())
                    if first in answers and second in answers
                ]
            ]
        ]
        interval = bootstrap_weighted_cohen(
            slide_pairs, scale, weights, resamples=resamples, seed=seed
        )
        pairs.append(Kappa(first, second, value, len(shared), interval))
    return pairs


def mean_weighted_kappa_interval(
    objects: Iterable[AiObject],
    scale: Sequence[str] = CERTAINTY_SCALE,
    weights: Weights = "quadratic",
    slides: Iterable[str] | None = None,
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> Interval | None:
    items = list(objects)
    slide_ids = ordered_slides(items, slides=slides)
    answered = [
        (
            item.slide,
            {
                person: given.answer
                for person, given in item.decisions.items()
                if given.answer is not None and given.answer in scale
            },
        )
        for item in items
    ]
    reviewers = sorted({person for _, answers in answered for person in answers})
    reviewer_pairs = list(combinations(reviewers, 2))
    if not reviewer_pairs:
        return None
    by_slide: dict[str, list[dict[str, str]]] = {slide: [] for slide in slide_ids}
    for slide, answers in answered:
        by_slide.setdefault(slide, []).append(answers)
    per_slide = [
        [
            weighted_pair_counts(
                [
                    answers[first]
                    for answers in by_slide.get(slide, ())
                    if first in answers and second in answers
                ],
                [
                    answers[second]
                    for answers in by_slide.get(slide, ())
                    if first in answers and second in answers
                ],
                scale,
            )
            for first, second in reviewer_pairs
        ]
        for slide in slide_ids
    ]

    def sample_mean(drawn: Sequence[list[Counter[tuple[int, int]]]]) -> float | None:
        values: list[float] = []
        for index in range(len(reviewer_pairs)):
            combined: Counter[tuple[int, int]] = Counter()
            for row in drawn:
                combined.update(row[index])
            found = weighted_cohen_from_counts(combined, weights)
            if found is not None:
                values.append(found)
        return statistics.fmean(values) if values else None

    return bootstrap(per_slide, sample_mean, resamples=resamples, seed=seed)


def decision_alpha(objects: Iterable[AiObject]) -> float | None:
    return alpha([[given.value for given in item.decisions.values()] for item in objects])


def decision_alpha_interval(
    objects: Iterable[AiObject],
    slides: Iterable[str] | None = None,
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> Interval | None:
    items = list(objects)
    slide_ids = ordered_slides(items, slides=slides)
    by_slide: dict[str, list[Sequence[Rating]]] = {slide: [] for slide in slide_ids}
    for item in items:
        by_slide.setdefault(item.slide, []).append(
            [given.value for given in item.decisions.values()]
        )
    return bootstrap_alpha(
        [by_slide.get(slide, []) for slide in slide_ids],
        "nominal",
        resamples=resamples,
        seed=seed,
    )


def answer_alpha(
    objects: Iterable[AiObject], scale: Sequence[str] = CERTAINTY_SCALE
) -> float | None:
    position = {answer: float(index) for index, answer in enumerate(scale)}
    units = [
        [position[given.answer] for given in item.decisions.values() if given.answer in position]
        for item in objects
    ]
    return alpha(units, "ordinal")


def answer_alpha_interval(
    objects: Iterable[AiObject],
    scale: Sequence[str] = CERTAINTY_SCALE,
    slides: Iterable[str] | None = None,
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> Interval | None:
    items = list(objects)
    slide_ids = ordered_slides(items, slides=slides)
    position = {answer: float(index) for index, answer in enumerate(scale)}
    by_slide: dict[str, list[Sequence[Rating]]] = {slide: [] for slide in slide_ids}
    for item in items:
        by_slide.setdefault(item.slide, []).append(
            [
                position[given.answer]
                for given in item.decisions.values()
                if given.answer in position
            ]
        )
    return bootstrap_alpha(
        [by_slide.get(slide, []) for slide in slide_ids],
        "ordinal",
        resamples=resamples,
        seed=seed,
    )


def fleiss(ratings: Sequence[Mapping[str, int]]) -> float | None:
    if not ratings:
        return None
    raters = sum(ratings[0].values())
    if raters < 2 or any(sum(row.values()) != raters for row in ratings):
        return None
    subjects = len(ratings)
    categories = sorted({c for row in ratings for c in row})
    shares = [sum(row.get(c, 0) for row in ratings) / (subjects * raters) for c in categories]
    agreement = [
        (sum(n * n for n in row.values()) - raters) / (raters * (raters - 1)) for row in ratings
    ]
    observed = statistics.fmean(agreement)
    expected = sum(share * share for share in shares)
    return (observed - expected) / (1 - expected) if expected < 1 else None


def fleiss_interval(
    slide_ratings: Sequence[Sequence[Mapping[str, int]]],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> Interval | None:
    rows = [row for slide in slide_ratings for row in slide]
    if not rows:
        return None
    raters = sum(rows[0].values())
    if raters < 2 or any(sum(row.values()) != raters for row in rows):
        return None
    categories = sorted({c for row in rows for c in row})
    summaries = [
        (
            len(slide),
            sum(
                (sum(n * n for n in row.values()) - raters) / (raters * (raters - 1))
                for row in slide
            ),
            tuple(sum(row.get(c, 0) for row in slide) for c in categories),
        )
        for slide in slide_ratings
    ]

    def sample_fleiss(drawn: Sequence[tuple[int, float, tuple[int, ...]]]) -> float | None:
        subjects = sum(item[0] for item in drawn)
        if subjects == 0:
            return None
        observed = sum(item[1] for item in drawn) / subjects
        expected = sum(
            (sum(item[2][index] for item in drawn) / (subjects * raters)) ** 2
            for index in range(len(categories))
        )
        return (observed - expected) / (1 - expected) if expected < 1 else None

    return bootstrap(summaries, sample_fleiss, resamples=resamples, seed=seed)


def full_rater_rows(objects: Iterable[AiObject]) -> tuple[list[str], list[AiObject]]:
    items = list(objects)
    reviewers = {person for item in items for person in item.decisions}
    if len(reviewers) < 3:
        return [], []
    return sorted(reviewers), [item for item in items if set(item.decisions) == reviewers]


def rater_counts(items: Iterable[AiObject]) -> list[dict[str, int]]:
    return [
        {
            category: sum(given.value == category for given in item.decisions.values())
            for category in CATEGORIES
        }
        for item in items
    ]


def decision_fleiss(objects: Iterable[AiObject]) -> float | None:
    _, full = full_rater_rows(objects)
    return fleiss(rater_counts(full)) if full else None


def decision_fleiss_interval(
    objects: Iterable[AiObject],
    slides: Iterable[str] | None = None,
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> Interval | None:
    items = list(objects)
    _, full = full_rater_rows(items)
    if not full:
        return None
    slide_ids = ordered_slides(items, slides=slides)
    by_slide: dict[str, list[AiObject]] = {slide: [] for slide in slide_ids}
    for item in full:
        by_slide.setdefault(item.slide, []).append(item)
    return fleiss_interval(
        [rater_counts(by_slide.get(slide, ())) for slide in slide_ids],
        resamples=resamples,
        seed=seed,
    )


def cell_agreement(objects: Iterable[AiObject]) -> tuple[Ratio, Ratio]:
    cells = [item for item in objects if item.kind == "cell" and item.decisions]
    decided = [item for item in cells if consensus(item) is not Consensus.UNDECIDED]
    agreeing = sum(consensus(item) is Consensus.AGREE for item in decided)
    shared = [item for item in cells if len(item.decisions) > 1]
    unanimous = sum(len({v.value for v in item.decisions.values()}) == 1 for item in shared)
    return ratio(agreeing, len(decided)), ratio(unanimous, len(shared))


def reasons(objects: Iterable[AiObject]) -> list[tuple[str, int]]:
    counted = Counter(
        reason
        for item in objects
        for decision in item.decisions.values()
        if decision.value == DISAGREE
        for reason in set(decision.reasons)
    )
    return sorted(counted.items(), key=lambda pair: (-pair[1], pair[0]))


def summarise(opinion: Opinion) -> OpinionSummary:
    answers = [answer for answer in opinion.answers if answer is not None]
    match opinion.kind:
        case "scale":
            numbers = [float(answer) for answer in answers if isinstance(answer, int | float)]
            return OpinionSummary(
                opinion.key,
                len(numbers),
                mean=statistics.fmean(numbers) if numbers else None,
                spread=statistics.pstdev(numbers) if numbers else None,
                counts=dict(Counter(f"{number:g}" for number in sorted(numbers))),
            )
        case "yesno":
            return OpinionSummary(
                opinion.key,
                len(answers),
                counts=dict(Counter("yes" if answer else "no" for answer in answers)),
            )
        case "choice":
            return OpinionSummary(
                opinion.key, len(answers), counts=dict(Counter(map(str, answers)))
            )
        case _:
            return OpinionSummary(
                opinion.key, len(answers), texts=[str(answer) for answer in answers]
            )


def opinion_rating(kind: str, answer: object) -> Rating | None:
    if answer is None or answer == "":
        return None
    if kind == "scale":
        if (
            isinstance(answer, bool)
            or not isinstance(answer, int | float)
            or not math.isfinite(answer)
        ):
            return None
        return float(answer)
    if kind == "yesno":
        return "yes" if answer else "no"
    return str(answer) if kind == "choice" else None


def opinion_alpha(kind: str, slides: Iterable[Sequence[object]]) -> float | None:
    if kind not in ("scale", "yesno", "choice"):
        return None
    units = [
        [rating for answer in answers if (rating := opinion_rating(kind, answer)) is not None]
        for answers in slides
    ]
    return alpha(units, "ordinal" if kind == "scale" else "nominal")


def opinion_alpha_interval(
    kind: str,
    slides: Iterable[Sequence[object]],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> Interval | None:
    if kind not in ("scale", "yesno", "choice"):
        return None
    per_slide = [
        [[rating for answer in answers if (rating := opinion_rating(kind, answer)) is not None]]
        for answers in slides
    ]
    return bootstrap_alpha(
        per_slide,
        "ordinal" if kind == "scale" else "nominal",
        resamples=resamples,
        seed=seed,
    )


@dataclass(frozen=True)
class ReadPair:
    key: str
    kind: str
    reviewer: str
    slide: str
    unaided: object
    aided: object


@dataclass(frozen=True)
class ReadChange:
    key: str
    reviewer: str
    answer: str
    stayed: int
    changed: int
    raised: int
    lowered: int
    moves: Mapping[str, int]
    share: Ratio


def answer_text(rating: Rating) -> str:
    if isinstance(rating, float):
        return str(int(rating)) if rating.is_integer() else str(rating)
    return str(rating)


def read_outcome(kind: str, unaided: object, aided: object) -> str | None:
    first = opinion_rating(kind, unaided)
    second = opinion_rating(kind, aided)
    if first is None or second is None:
        return None
    if first == second:
        return "stayed"
    if isinstance(first, float) and isinstance(second, float):
        return "raised" if second > first else "lowered"
    return "changed"


def read_changes(pairs: Iterable[ReadPair]) -> list[ReadChange]:
    groups: dict[tuple[str, str, str], list[tuple[str, str]]] = {}
    for pair in pairs:
        outcome = read_outcome(pair.kind, pair.unaided, pair.aided)
        first = opinion_rating(pair.kind, pair.unaided)
        second = opinion_rating(pair.kind, pair.aided)
        if outcome is None or first is None or second is None:
            continue
        groups.setdefault((pair.key, pair.reviewer, answer_text(first)), []).append(
            (outcome, answer_text(second))
        )
    rows: list[ReadChange] = []
    for (key, reviewer, answer), found in sorted(groups.items()):
        outcomes = Counter(outcome for outcome, _ in found)
        stayed = outcomes["stayed"]
        changed = len(found) - stayed
        moves = Counter(to for outcome, to in found if outcome != "stayed")
        rows.append(
            ReadChange(
                key=key,
                reviewer=reviewer,
                answer=answer,
                stayed=stayed,
                changed=changed,
                raised=outcomes["raised"],
                lowered=outcomes["lowered"],
                moves=dict(sorted(moves.items())),
                share=ratio(changed, len(found)),
            )
        )
    return rows
