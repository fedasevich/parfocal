from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from parfocal_common.stain_counting import COUNTED_POSITIVE, CellState

DECIDED = (CellState.POSITIVE, CellState.NEGATIVE, CellState.LEFT_OUT)
CERTAIN = 1 - 1e-12


@dataclass(frozen=True)
class Agreement:
    cells: int
    same_share: float | None
    kappa: float | None
    kappa_cells: int


def plain(state: CellState) -> CellState:
    return CellState.POSITIVE if state in COUNTED_POSITIVE else state


def kappa_of(pairs: Mapping[tuple[CellState, CellState], int]) -> float | None:
    total = sum(pairs.values())
    if total == 0:
        return None
    first: Counter[CellState] = Counter()
    second: Counter[CellState] = Counter()
    for (one, other), cells in pairs.items():
        first[one] += cells
        second[other] += cells
    observed = sum(cells for (one, other), cells in pairs.items() if one is other) / total
    chance = sum(first[state] * second[state] for state in DECIDED) / total**2
    return None if chance >= CERTAIN else (observed - chance) / (1 - chance)


def agreement(first: Sequence[CellState], second: Sequence[CellState]) -> Agreement:
    pairs = Counter(
        (plain(one), plain(other))
        for one, other in zip(first, second, strict=True)
        if one is not CellState.UNMEASURED or other is not CellState.UNMEASURED
    )
    cells = sum(pairs.values())
    same = sum(count for (one, other), count in pairs.items() if one is other)
    decided = {
        (one, other): count
        for (one, other), count in pairs.items()
        if one in DECIDED and other in DECIDED
    }
    return Agreement(
        cells, same / cells if cells else None, kappa_of(decided), sum(decided.values())
    )
