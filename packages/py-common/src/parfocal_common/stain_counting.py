import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from enum import StrEnum

from parfocal_common.cell_stain import DENSITY_STEPS, UNMEASURED

HEMATOXYLIN = (0.650, 0.704, 0.286)
DAB = (0.268, 0.570, 0.776)
START_CUTOFF = 0.2
START_UNDEFINED = 0.03
MIN_ANGLE_SINE = 0.05

type Direction = tuple[float, float, float]


class CellState(StrEnum):
    NEGATIVE = "negative"
    UNDEFINED = "undefined"
    POSITIVE = "positive"
    WEAK = "weak"
    MODERATE = "moderate"
    STRONG = "strong"
    LEFT_OUT = "left-out"
    UNMEASURED = "unmeasured"


class Mark(StrEnum):
    NEGATIVE = "negative"
    UNDEFINED = "undefined"
    POSITIVE = "positive"
    LEFT_OUT = "left-out"


GRADES = (CellState.WEAK, CellState.MODERATE, CellState.STRONG)
COUNTED_POSITIVE = (CellState.POSITIVE, *GRADES)


class SameStainColoursError(ValueError):
    pass


@dataclass(frozen=True)
class CountRules:
    cutoffs: tuple[float, ...] = (START_CUTOFF,)
    undefined: float = START_UNDEFINED
    hematoxylin: Direction = HEMATOXYLIN
    dab: Direction = DAB
    classes_left_out: frozenset[int] = field(default_factory=frozenset)


def unit(direction: Direction) -> Direction:
    x, y, z = direction
    length = math.sqrt(x * x + y * y + z * z)
    if length == 0:
        raise SameStainColoursError
    return x / length, y / length, z / length


def cross(a: Direction, b: Direction) -> Direction:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def brown_weights(hematoxylin: Direction, dab: Direction) -> Direction:
    blue, brown = unit(hematoxylin), unit(dab)
    rest = cross(blue, brown)
    sine = math.sqrt(rest[0] * rest[0] + rest[1] * rest[1] + rest[2] * rest[2])
    if sine < MIN_ANGLE_SINE:
        raise SameStainColoursError
    against = cross(rest, blue)
    scale = against[0] * brown[0] + against[1] * brown[1] + against[2] * brown[2]
    return against[0] / scale, against[1] / scale, against[2] / scale


def darkness(red: int, green: int, blue: int, weights: Direction) -> float:
    return (red * weights[0] + green * weights[1] + blue * weights[2]) / DENSITY_STEPS


def grade_of(value: float, cutoffs: Sequence[float]) -> CellState:
    if value >= cutoffs[2]:
        return CellState.STRONG
    return CellState.MODERATE if value >= cutoffs[1] else CellState.WEAK


def state_of(
    value: float | None, class_index: int, mark: Mark | None, rules: CountRules
) -> CellState:
    graded = len(rules.cutoffs) == len(GRADES)
    if mark is Mark.POSITIVE:
        return grade_of(value or 0.0, rules.cutoffs) if graded else CellState.POSITIVE
    if mark is not None:
        return CellState(mark.value)
    if class_index in rules.classes_left_out:
        return CellState.LEFT_OUT
    if value is None:
        return CellState.UNMEASURED
    lowest = rules.cutoffs[0]
    if graded:
        return CellState.NEGATIVE if value < lowest else grade_of(value, rules.cutoffs)
    if value < lowest - rules.undefined:
        return CellState.NEGATIVE
    return CellState.POSITIVE if value >= lowest + rules.undefined else CellState.UNDEFINED


def states_of(
    densities: tuple[Sequence[int], Sequence[int], Sequence[int]],
    numbers: Sequence[int],
    classes: Sequence[int],
    marks: Mapping[int, Mark],
    rules: CountRules,
) -> list[CellState]:
    weights = brown_weights(rules.hematoxylin, rules.dab)
    return [
        state_of(
            None if red == UNMEASURED else darkness(red, green, blue, weights),
            class_index,
            marks.get(number),
            rules,
        )
        for red, green, blue, number, class_index in zip(*densities, numbers, classes, strict=True)
    ]


@dataclass(frozen=True)
class StainNumbers:
    counts: dict[CellState, int]
    positive: int
    negative: int
    undefined: int
    positive_share: float | None
    h_score: float | None


def numbers_from(counts: Mapping[CellState, int], *, graded: bool) -> StainNumbers:
    full = {state: counts.get(state, 0) for state in CellState}
    positive = sum(full[state] for state in COUNTED_POSITIVE)
    negative = full[CellState.NEGATIVE]
    counted = positive + negative
    score = sum(full[grade] * step for step, grade in enumerate(GRADES, start=1))
    return StainNumbers(
        full,
        positive,
        negative,
        full[CellState.UNDEFINED],
        positive / counted if counted else None,
        100 * score / counted if graded and counted else None,
    )
