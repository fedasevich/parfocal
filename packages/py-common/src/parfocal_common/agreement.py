from collections import Counter, defaultdict
from collections.abc import Hashable, Iterable, Sequence
from typing import Literal

type Level = Literal["nominal", "ordinal", "interval"]
type Weights = Literal["linear", "quadratic"]
type Rating = str | float


def cohen[V: Hashable](first: Sequence[V], second: Sequence[V]) -> float | None:
    pairs = list(zip(first, second, strict=True))
    total = len(pairs)
    if total == 0:
        return None
    observed = sum(a == b for a, b in pairs) / total
    left, right = Counter(first), Counter(second)
    expected = sum(left[c] * right[c] for c in left.keys() & right.keys()) / total**2
    return (observed - expected) / (1 - expected) if expected < 1 else None


def weighted_cohen[V: Hashable](
    first: Sequence[V], second: Sequence[V], scale: Sequence[V], weights: Weights = "quadratic"
) -> float | None:
    position = {value: index for index, value in enumerate(scale)}
    pairs = [
        (position[a], position[b])
        for a, b in zip(first, second, strict=True)
        if a in position and b in position
    ]
    if not pairs:
        return None
    power = 1 if weights == "linear" else 2
    left = Counter(a for a, _ in pairs)
    right = Counter(b for _, b in pairs)
    observed = sum(abs(a - b) ** power for a, b in pairs)
    expected = sum(left[a] * right[b] * abs(a - b) ** power for a in left for b in right) / len(
        pairs
    )
    return 1 - observed / expected if expected else None


def coincidences(units: Iterable[Sequence[Rating]]) -> dict[tuple[Rating, Rating], float]:
    found: dict[tuple[Rating, Rating], float] = defaultdict(float)
    for unit in units:
        if len(unit) < 2:
            continue
        counts = Counter(unit)
        share = 1 / (len(unit) - 1)
        for c, n_c in counts.items():
            for k, n_k in counts.items():
                found[c, k] += n_c * (n_k - (c == k)) * share
    return found


def distances(totals: dict[Rating, float], level: Level) -> dict[tuple[Rating, Rating], float]:
    values = list(totals)
    if level == "nominal":
        return {(c, k): float(c != k) for c in values for k in values}
    if level == "interval":
        return {(c, k): (float(c) - float(k)) ** 2 for c in values for k in values}
    ordered = sorted(values, key=float)
    rank = {value: index for index, value in enumerate(ordered)}
    cumulative = [0.0]
    for value in ordered:
        cumulative.append(cumulative[-1] + totals[value])
    found: dict[tuple[Rating, Rating], float] = {}
    for c in values:
        for k in values:
            if c == k:
                found[c, k] = 0.0
                continue
            low, high = sorted((rank[c], rank[k]))
            between = cumulative[high + 1] - cumulative[low]
            found[c, k] = (between - (totals[c] + totals[k]) / 2) ** 2
    return found


def alpha(units: Iterable[Sequence[Rating]], level: Level = "nominal") -> float | None:
    matrix = coincidences(units)
    totals: dict[Rating, float] = defaultdict(float)
    for (c, _), weight in matrix.items():
        totals[c] += weight
    pairable = sum(totals.values())
    if pairable <= 1:
        return None
    delta = distances(totals, level)
    observed = sum(weight * delta[pair] for pair, weight in matrix.items())
    expected = sum(totals[c] * totals[k] * delta[c, k] for c in totals for k in totals) / (
        pairable - 1
    )
    return 1 - observed / expected if expected else None
