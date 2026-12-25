import math
import random
from collections import Counter, defaultdict
from collections.abc import Callable, Collection, Hashable, Iterable, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from itertools import combinations, pairwise
from statistics import fmean, pstdev

Rect = tuple[int, int, int, int]
Key = tuple[int, str, int]

UNCLASSIFIED = "unclassified"
VALUES = ("agree", "disagree", "unsure")


@dataclass(frozen=True)
class Slide:
    position: int
    microns: float | None


@dataclass
class Assignment:
    slide: int
    reviewer: str
    submitted: datetime | None = None
    released: bool = False
    first_read: datetime | None = None


@dataclass(frozen=True)
class Found:
    slide: int
    kind: str
    number: int
    class_name: str
    shape: Rect
    in_scope: bool = True

    @property
    def key(self) -> Key:
        return self.slide, self.kind, self.number


@dataclass
class Answer:
    slide: int
    reviewer: str
    kind: str
    number: int
    value: str
    raw: str
    at: datetime
    reasons: tuple[str, ...] = ()
    named_class: str | None = None

    @property
    def key(self) -> Key:
        return self.slide, self.kind, self.number


@dataclass(frozen=True)
class Piece:
    shape: Rect
    class_name: str | None = None


@dataclass(frozen=True)
class Redraw:
    slide: int
    reviewer: str
    kind: str
    number: int
    shape: Rect
    at: datetime
    pieces: tuple[Piece, ...] = ()

    @property
    def key(self) -> Key:
        return self.slide, self.kind, self.number


@dataclass
class Ruling:
    slide: int
    kind: str
    number: int
    value: str | None
    raw: str | None = None
    named_class: str | None = None
    kept_class: str | None = None
    left_open: bool = False
    outline: Rect | None = None
    pieces: tuple[Piece, ...] = ()
    picked_from: str | None = None

    @property
    def key(self) -> Key:
        return self.slide, self.kind, self.number


@dataclass(frozen=True)
class Drawn:
    slide: int
    reviewer: str
    kind: str
    number: int
    class_name: str
    shape: Rect
    deleted: bool = False


@dataclass
class Opinion:
    slide: int
    reviewer: str
    answers: dict[str, object]


@dataclass
class TaskRows:
    style: str
    overlap: int
    asks_regions: bool
    slides: list[Slide]
    assignments: list[Assignment]
    found: list[Found]
    answers: list[Answer] = field(default_factory=list)
    redraws: list[Redraw] = field(default_factory=list)
    rulings: list[Ruling] = field(default_factory=list)
    drawn: list[Drawn] = field(default_factory=list)
    opinions: list[Opinion] = field(default_factory=list)
    questions: dict[str, str] = field(default_factory=dict)
    skipped: list[tuple[int, str, str, int, datetime]] = field(default_factory=list)
    drawn_at: dict[int, datetime] = field(default_factory=dict)
    opinion_at: dict[tuple[int, str], datetime] = field(default_factory=dict)


@dataclass
class Tally:
    tp: int = 0
    fp: int = 0
    fn: int = 0
    unsure: int = 0
    undecided: int = 0

    @property
    def precision(self) -> float | None:
        return share(self.tp, self.tp + self.fp)

    @property
    def sensitivity(self) -> float | None:
        return share(self.tp, self.tp + self.fn)

    @property
    def f1(self) -> float | None:
        return share(2 * self.tp, 2 * self.tp + self.fp + self.fn)


@dataclass(frozen=True)
class Consensus:
    value: str
    ruled: bool
    named_class: str | None


@dataclass
class Counted:
    counted: Counter[str]
    raw: Counter[str]
    classes: dict[tuple[str, str], Tally]
    overall: dict[str, Tally]
    consensus: dict[Key, Consensus]
    dice: dict[str, float]
    overall_dice: float | None
    slide_dice: dict[tuple[int, str], float]
    pairs: dict[frozenset[str], tuple[int, float | None]]
    mean_kappa: float | None
    fleiss: float | None
    alpha: float | None
    weighted: dict[frozenset[str], tuple[int, float | None]]
    mean_weighted: float | None
    certainty_alpha: float | None
    cells_with_ai: tuple[int, int]
    cells_between: tuple[int, int]
    reasons: Counter[str]
    opinions: dict[str, Question]
    times: dict[int, float]
    confusion: Counter[tuple[str, str]]
    slide_objects: Counter[int]
    slide_disagreements: Counter[int]


@dataclass
class Question:
    count: int
    mean: float | None
    spread: float | None
    counts: Counter[str]
    texts: list[str]
    alpha: float | None


def share(part: float, whole: float) -> float | None:
    return part / whole if whole else None


def mean_of(values: Iterable[float | None]) -> float | None:
    known = [value for value in values if value is not None]
    return fmean(known) if known else None


def wilson(part: int, whole: int) -> tuple[float, float]:
    z = 1.959963984540054
    rate = part / whole
    middle = (rate + z * z / (2 * whole)) / (1 + z * z / whole)
    half = z / (1 + z * z / whole) * math.sqrt(rate * (1 - rate) / whole + (z / (2 * whole)) ** 2)
    return middle - half, middle + half


def area(shapes: Sequence[Rect]) -> int:
    across = sorted({x for shape in shapes for x in (shape[0], shape[2])})
    total = 0
    for left, right in pairwise(across):
        spans = sorted((s[1], s[3]) for s in shapes if s[0] <= left and s[2] >= right)
        reached = None
        for low, high in spans:
            start = low if reached is None or low > reached else reached
            if high > start:
                total += (right - left) * (high - start)
            reached = high if reached is None else max(reached, high)
    return total


def crossing(one: Sequence[Rect], other: Sequence[Rect]) -> int:
    return area(one) + area(other) - area([*one, *other])


def overlap_of(one: Rect, other: Rect) -> float:
    shared = crossing([one], [other])
    return shared / (area([one]) + area([other]) - shared)


def centre(shape: Rect) -> tuple[float, float]:
    return (shape[0] + shape[2]) / 2, (shape[1] + shape[3]) / 2


def weighted_kappa(
    pairs: Sequence[tuple[float, float]], distance: Callable[[float, float], float]
) -> float | None:
    if not pairs:
        return None
    first = Counter(one for one, _ in pairs)
    second = Counter(other for _, other in pairs)
    seen = sum(distance(one, other) for one, other in pairs) / len(pairs)
    chance = sum(
        first[one] * second[other] * distance(one, other) for one in first for other in second
    ) / (len(pairs) ** 2)
    return 1 - seen / chance if chance else None


def cohen(pairs: Sequence[tuple[str, str]]) -> float | None:
    if not pairs:
        return None
    size = len(pairs)
    same = sum(one == other for one, other in pairs) / size
    first = Counter(one for one, _ in pairs)
    second = Counter(other for _, other in pairs)
    chance = sum(first[name] * second[name] for name in first) / size**2
    return (same - chance) / (1 - chance) if chance != 1 else None


def fleiss(units: Sequence[Sequence[str]]) -> float | None:
    if not units:
        return None
    raters = len(units[0])
    totals = Counter(value for unit in units for value in unit)
    seen = fmean(
        (sum(n * n for n in Counter(unit).values()) - raters) / (raters * (raters - 1))
        for unit in units
    )
    chance = sum((n / (len(units) * raters)) ** 2 for n in totals.values())
    return (seen - chance) / (1 - chance) if chance != 1 else None


def krippendorff[T: Hashable](
    units: Iterable[Sequence[T]], distance: Callable[[T, T, Counter[T]], float]
) -> float | None:
    paired = [unit for unit in units if len(unit) > 1]
    totals: Counter[T] = Counter(value for unit in paired for value in unit)
    size = sum(totals.values())
    if not size:
        return None
    seen = (
        sum(
            2 * sum(distance(a, b, totals) for a, b in combinations(unit, 2)) / (len(unit) - 1)
            for unit in paired
        )
        / size
    )
    chance = sum(
        totals[a] * totals[b] * distance(a, b, totals) for a in totals for b in totals if a != b
    ) / (size * (size - 1))
    return 1 - seen / chance if chance else None


def nominal(one: object, other: object, _: object) -> float:
    return float(one != other)


def ordinal(one: float, other: float, totals: Counter[float]) -> float:
    low, high = sorted((one, other))
    between = sum(n for value, n in totals.items() if low <= value <= high)
    return (between - (totals[low] + totals[high]) / 2) ** 2


def cut_alike(one: Sequence[Piece], other: Sequence[Piece], ai_class: str, overlap: int) -> bool:
    if len(one) != len(other):
        return False
    left, right = list(one), list(other)
    while left:
        fitting = [
            (overlap_of(a.shape, b.shape), a, b)
            for a in left
            for b in right
            if (a.class_name or ai_class) == (b.class_name or ai_class)
            and overlap_of(a.shape, b.shape) * 100 >= overlap
        ]
        if not fitting:
            return False
        _, a, b = max(fitting, key=lambda pair: pair[0])
        left.remove(a)
        right.remove(b)
    return True


def cut_apart(
    item: Found, redraws: Sequence[Redraw], readers: Collection[str], overlap: int
) -> bool:
    if not any(redraw.pieces for redraw in redraws):
        return False
    held = {reader: (Piece(item.shape),) for reader in readers}
    held |= {r.reviewer: r.pieces or (Piece(r.shape),) for r in redraws}
    return any(
        not cut_alike(held[a], held[b], item.class_name, overlap)
        for a, b in combinations(sorted(held), 2)
    )


def in_queue(values: Sequence[Answer], redraws: Sequence[Redraw], overlap: int) -> bool:
    given = [answer.value for answer in values]
    if len(set(given)) > 1 or given.count("disagree") * 2 > len(given):
        return True
    if any(a.value == "unsure" and "need_second_look" in a.reasons for a in values):
        return True
    return any(
        overlap_of(one.shape, other.shape) * 100 < overlap
        for one, other in combinations([r for r in redraws if not r.pieces], 2)
    )


def asked(rows: TaskRows, item: Found, values: Sequence[Answer], redraws: Sequence[Redraw]) -> bool:
    readers = {a.reviewer for a in rows.assignments if a.slide == item.slide and not a.released}
    return in_queue(values, redraws, rows.overlap) or cut_apart(
        item, [r for r in redraws if r.reviewer in readers], readers, rows.overlap
    )


def same_object(one: Drawn, other: Drawn, microns: float | None) -> bool:
    if one.kind != other.kind or one.slide != other.slide or one.reviewer == other.reviewer:
        return False
    if one.kind == "region":
        return overlap_of(one.shape, other.shape) >= 0.5
    apart = math.dist(centre(one.shape), centre(other.shape))
    return apart <= 16 if microns is None else apart * microns <= 4


def farness(one: Drawn, other: Drawn) -> float:
    if one.kind == "region":
        return 1 - overlap_of(one.shape, other.shape)
    return math.dist(centre(one.shape), centre(other.shape))


def once_each(in_order: Sequence[Drawn], microns: dict[int, float | None]) -> list[Drawn]:
    group_of = {place: [place] for place in range(len(in_order))}
    matches = sorted(
        (farness(in_order[one], in_order[other]), one, other)
        for one, other in combinations(group_of, 2)
        if in_order[one].class_name == in_order[other].class_name
        and same_object(in_order[one], in_order[other], microns[in_order[one].slide])
    )
    for _, one, other in matches:
        mine, theirs = group_of[one], group_of[other]
        if {in_order[a].reviewer for a in mine} & {in_order[b].reviewer for b in theirs}:
            continue
        joined = sorted([*mine, *theirs])
        for place in joined:
            group_of[place] = joined
    return [item for place, item in enumerate(in_order) if group_of[place][0] == place]


def count(rows: TaskRows) -> Counted:
    active = {(a.slide, a.reviewer): a for a in rows.assignments if not a.released}
    reviewers = sorted({reviewer for _, reviewer in active})
    answers = [a for a in rows.answers if (a.slide, a.reviewer) in active]
    redraws = [r for r in rows.redraws if (r.slide, r.reviewer) in active]
    drawn = [d for d in rows.drawn if not d.deleted and (d.slide, d.reviewer) in active]
    opinions = [o for o in rows.opinions if (o.slide, o.reviewer) in active]
    done = {
        slide.position: all(a.submitted for (s, _), a in active.items() if s == slide.position)
        for slide in rows.slides
    }
    by_object: dict[Key, list[Answer]] = defaultdict(list)
    for answer in answers:
        by_object[answer.key].append(answer)
    drawn_over: dict[Key, list[Redraw]] = defaultdict(list)
    for redraw in sorted(redraws, key=lambda one: one.at):
        drawn_over[redraw.key].append(redraw)
    found = {item.key: item for item in rows.found}
    rulings = {
        ruling.key: ruling
        for ruling in rows.rulings
        if done[ruling.slide]
        and ruling.key in by_object
        and asked(rows, found[ruling.key], by_object[ruling.key], drawn_over[ruling.key])
    }
    consensus = {
        key: settled(given, rulings.get(key), found[key].class_name)
        for key, given in by_object.items()
    }

    classes: dict[tuple[str, str], Tally] = defaultdict(Tally)
    for key, outcome in consensus.items():
        kind, name = key[1], found[key].class_name
        tally = classes[kind, name]
        if outcome.value == "agree":
            tally.tp += 1
        elif outcome.value == "disagree":
            tally.fp += 1
            if outcome.named_class is not None and outcome.named_class != name:
                classes[kind, outcome.named_class].fn += 1
        elif outcome.value == "unsure":
            tally.unsure += 1
        else:
            tally.undecided += 1
    for item in rows.found:
        if item.in_scope and item.key not in consensus:
            classes[item.kind, item.class_name].undecided += 1
    drawn.sort(key=lambda item: (rows.drawn_at[item.number], item.number))
    missed = once_each(drawn, {slide.position: slide.microns for slide in rows.slides})
    for item in missed:
        classes[item.kind, item.class_name].fn += 1
    overall = {
        kind: Tally(
            *(
                sum(getattr(tally, name) for (k, _), tally in classes.items() if k == kind)
                for name in ("tp", "fp", "fn", "unsure", "undecided")
            )
        )
        for kind in ("region", "cell")
    }

    slide_dice = dice_of(rows, consensus, rulings, drawn_over, by_object, missed)
    dice = {
        name: fmean(value for (_, n), value in slide_dice.items() if n == name)
        for name in {name for _, name in slide_dice}
    }
    per_slide = [
        fmean(value for (s, _), value in slide_dice.items() if s == slide)
        for slide in sorted({slide for slide, _ in slide_dice})
    ]

    values = {key: {a.reviewer: a.value for a in given} for key, given in by_object.items()}
    steps = {
        key: {a.reviewer: float(a.raw) for a in given if a.raw.isdigit()}
        for key, given in by_object.items()
    }
    pairs: dict[frozenset[str], tuple[int, float | None]] = {}
    weighted: dict[frozenset[str], tuple[int, float | None]] = {}
    for one, other in combinations(reviewers, 2):
        both = [(v[one], v[other]) for v in values.values() if one in v and other in v]
        pairs[frozenset((one, other))] = len(both), cohen(both)
        ranked = [(v[one], v[other]) for v in steps.values() if one in v and other in v]
        weighted[frozenset((one, other))] = (
            len(ranked),
            weighted_kappa(ranked, lambda a, b: (a - b) ** 2),
        )
    raters = max(map(len, values.values()), default=0)
    full = [list(v.values()) for v in values.values() if len(v) == raters]
    cells = {key: v for key, v in values.items() if key[1] == "cell"}
    shared_cells = [v for v in cells.values() if len(v) > 1]
    return Counted(
        counted=Counter(a.value for a in answers),
        raw=Counter(a.raw for a in answers),
        classes=dict(classes),
        overall=overall,
        consensus=consensus,
        dice=dice,
        overall_dice=fmean(per_slide) if per_slide else None,
        slide_dice=slide_dice,
        pairs=pairs,
        mean_kappa=mean_of(value for _, value in pairs.values()),
        fleiss=fleiss(full) if raters > 2 else None,
        alpha=krippendorff([list(v.values()) for v in values.values()], nominal),
        weighted=weighted if rows.style == "certainty" else {},
        mean_weighted=mean_of(value for _, value in weighted.values())
        if rows.style == "certainty"
        else None,
        certainty_alpha=krippendorff([list(v.values()) for v in steps.values()], ordinal)
        if rows.style == "certainty"
        else None,
        cells_with_ai=(
            sum(consensus[key].value == "agree" for key in cells),
            sum(consensus[key].value != "undecided" for key in cells),
        ),
        cells_between=(sum(len(set(v.values())) == 1 for v in shared_cells), len(shared_cells)),
        reasons=Counter(
            code for a in answers if a.value == "disagree" for code in sorted(set(a.reasons))
        ),
        opinions={name: question(name, kind, opinions) for name, kind in rows.questions.items()},
        times=times_of(rows, answers, redraws, drawn, opinions),
        confusion=Counter(
            (found[key].class_name, outcome.named_class or found[key].class_name)
            for key, outcome in consensus.items()
            if key[1] == "cell"
            and (
                outcome.value == "agree"
                or (outcome.value == "disagree" and outcome.named_class is not None)
            )
        ),
        slide_objects=Counter(
            slide
            for slide, _, _ in {item.key for item in rows.found if item.in_scope} | {*consensus}
        ),
        slide_disagreements=Counter(
            key[0]
            for key, given in values.items()
            if len(set(given.values())) > 1 or "disagree" in given.values()
        ),
    )


def settled(given: Sequence[Answer], ruling: Ruling | None, ai_class: str) -> Consensus:
    if ruling is not None and ruling.left_open:
        return Consensus("undecided", True, None)
    if ruling is not None and ruling.value is not None:
        picked = ruling.kept_class or ruling.named_class
        if picked is not None or ruling.value != "disagree":
            return Consensus(ruling.value, True, picked)
        return Consensus(ruling.value, True, shared_class(given, ai_class))
    values = {answer.value for answer in given}
    if len(values) > 1:
        return Consensus("undecided", False, None)
    value = values.pop()
    return Consensus(value, False, shared_class(given, ai_class) if value == "disagree" else None)


def shared_class(given: Sequence[Answer], ai_class: str) -> str | None:
    named = {a.named_class for a in given if a.value == "disagree"}
    if len(named) != 1:
        return None
    only = named.pop()
    return None if only == ai_class else only


def dice_of(
    rows: TaskRows,
    consensus: dict[Key, Consensus],
    rulings: dict[Key, Ruling],
    drawn_over: dict[Key, list[Redraw]],
    by_object: dict[Key, list[Answer]],
    missed: Sequence[Drawn],
) -> dict[tuple[int, str], float]:
    claimed: dict[tuple[int, str], list[Rect]] = defaultdict(list)
    held: dict[tuple[int, str], list[Rect]] = defaultdict(list)
    regions = [item.in_scope for item in rows.found if item.kind == "region"]
    if not rows.asks_regions or (regions and not any(regions)):
        return {}
    for item in rows.found:
        if item.kind != "region" or not item.in_scope:
            continue
        outcome = consensus.get(item.key)
        if outcome is None or outcome.value not in ("agree", "disagree"):
            continue
        place = item.slide, item.class_name
        claimed[place].append(item.shape)
        if outcome.value != "agree":
            continue
        ruling = rulings.get(item.key)
        upheld = {a.reviewer for a in by_object[item.key] if a.value == "agree"}
        shapes = [
            r.pieces or (Piece(r.shape),)
            for r in drawn_over[item.key]
            if not outcome.ruled or r.reviewer in upheld
        ]
        if ruling is not None and ruling.pieces:
            shapes = [ruling.pieces]
        elif ruling is not None and ruling.outline is not None:
            shapes = [(Piece(ruling.outline),)]
        for piece in shapes[0] if shapes else (Piece(item.shape),):
            held[item.slide, piece.class_name or item.class_name].append(piece.shape)
    for added in missed:
        if added.kind == "region":
            held[added.slide, added.class_name].append(added.shape)
    return {
        place: 2
        * crossing(claimed[place], held[place])
        / (area(claimed[place]) + area(held[place]))
        for place in sorted({*claimed, *held})
    }


def question(name: str, kind: str, opinions: Sequence[Opinion]) -> Question:
    given = [
        (o.slide, {True: "yes", False: "no"}[bool(answer)] if kind == "yesno" else answer)
        for o in opinions
        if (answer := o.answers.get(name)) not in (None, "")
    ]
    by_slide: dict[int, list[object]] = defaultdict(list)
    for slide, answer in given:
        by_slide[slide].append(answer)
    numbers = [float(str(answer)) for _, answer in given] if kind == "scale" else []
    alpha = None
    if kind == "scale":
        alpha = krippendorff([[float(str(a)) for a in unit] for unit in by_slide.values()], ordinal)
    elif kind != "text":
        alpha = krippendorff([list(map(str, unit)) for unit in by_slide.values()], nominal)
    return Question(
        count=len(given),
        mean=fmean(numbers) if numbers else None,
        spread=pstdev(numbers) if numbers else None,
        counts=Counter() if kind == "text" else Counter(str(answer) for _, answer in given),
        texts=[str(answer) for _, answer in given] if kind == "text" else [],
        alpha=alpha,
    )


def times_of(
    rows: TaskRows,
    answers: Sequence[Answer],
    redraws: Sequence[Redraw],
    drawn: Sequence[Drawn],
    opinions: Sequence[Opinion],
) -> dict[int, float]:
    moments: dict[tuple[int, str], list[datetime]] = defaultdict(list)
    for work in (*answers, *redraws):
        moments[work.slide, work.reviewer].append(work.at)
    for item in drawn:
        moments[item.slide, item.reviewer].append(rows.drawn_at[item.number])
    for opinion in opinions:
        place = opinion.slide, opinion.reviewer
        moments[place].append(rows.opinion_at[place])
    for slide, reviewer, _, _, at in rows.skipped:
        moments[slide, reviewer].append(at)
    spans: dict[int, list[float]] = defaultdict(list)
    for a in rows.assignments:
        if a.first_read is not None:
            moments[a.slide, a.reviewer].append(a.first_read)
        if not a.released and a.submitted is not None and moments[a.slide, a.reviewer]:
            began = min(moments[a.slide, a.reviewer])
            spans[a.slide].append((a.submitted - began).total_seconds())
    return {slide: fmean(found) for slide, found in spans.items()}


def resampled[S](
    slides: Sequence[S], statistic: Callable[[list[S]], float | None], rounds: int, seed: int
) -> list[float]:
    chance = random.Random(seed)
    drawn = (statistic(chance.choices(slides, k=len(slides))) for _ in range(rounds))
    return sorted(value for value in drawn if value is not None)
