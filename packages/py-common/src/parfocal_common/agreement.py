import math
import random
from collections import Counter, defaultdict
from collections.abc import Callable, Hashable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from functools import lru_cache
from statistics import NormalDist
from typing import Literal

import numpy as np
from numpy.typing import NDArray

type Level = Literal["nominal", "ordinal", "interval"]
type Weights = Literal["linear", "quadratic"]
type Rating = str | float
type Real = NDArray[np.float64]

BOOTSTRAP_RESAMPLES = 2000
BOOTSTRAP_SEED = 42
DEFAULT_CONFIDENCE = 0.95
STANDARD_NORMAL = NormalDist()


@dataclass(frozen=True)
class Interval:
    low: float
    high: float


def wilson(
    numerator: int, denominator: int, confidence: float = DEFAULT_CONFIDENCE
) -> Interval | None:
    if denominator <= 0 or numerator < 0 or numerator > denominator:
        return None
    z = STANDARD_NORMAL.inv_cdf(0.5 + confidence / 2)
    value = numerator / denominator
    spread = z * z / denominator
    centre = (value + spread / 2) / (1 + spread)
    margin = (
        z * math.sqrt(value * (1 - value) / denominator + spread / denominator / 4) / (1 + spread)
    )
    return Interval(max(0.0, centre - margin), min(1.0, centre + margin))


def quantile(ordered: Sequence[float], share: float) -> float:
    position = share * (len(ordered) - 1)
    lower = math.floor(position)
    upper = math.ceil(position)
    return ordered[lower] + (position - lower) * (ordered[upper] - ordered[lower])


@lru_cache(maxsize=16)
def times_drawn(size: int, resamples: int, seed: int) -> Real:
    _, state, _ = random.Random(seed).getstate()
    generator = np.random.RandomState()
    generator.set_state(("MT19937", np.array(state[:-1], dtype=np.uint32), int(state[-1]), 0, 0.0))
    places = (generator.random_sample((resamples, size)) * size).astype(np.int64)
    places += np.arange(resamples, dtype=np.int64)[:, None] * size
    drawn = (
        np.bincount(places.ravel(), minlength=resamples * size)
        .reshape(resamples, size)
        .astype(np.float64)
    )
    drawn.flags.writeable = False
    return drawn


def bootstrap(
    size: int,
    statistic: Callable[[Real], Real],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
    confidence: float = DEFAULT_CONFIDENCE,
) -> Interval | None:
    if size < 2 or resamples < 2:
        return None
    values = statistic(times_drawn(size, resamples, seed))
    known = np.sort(values[~np.isnan(values)])
    if known.size < 2:
        return None
    ordered: list[float] = known.tolist()
    tail = (1 - confidence) / 2
    return Interval(quantile(ordered, tail), quantile(ordered, 1 - tail))


def shares(numerator: Real, denominator: Real) -> Real:
    out = np.full(np.broadcast_shapes(numerator.shape, denominator.shape), np.nan)
    np.divide(numerator, denominator, out=out, where=denominator != 0)
    return out


def bootstrap_mean(
    values: Sequence[float],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> Interval | None:
    column = np.array(values, dtype=np.float64)
    return bootstrap(
        len(values), lambda drawn: drawn @ column / len(values), resamples=resamples, seed=seed
    )


def mean_of_known(columns: Sequence[Real]) -> Real:
    stacked = np.stack(columns)
    known = ~np.isnan(stacked)
    return shares(np.where(known, stacked, 0.0).sum(axis=0), known.sum(axis=0))


def cohen_from_counts[V: Hashable](counts: Mapping[tuple[V, V], int]) -> float | None:
    total = sum(counts.values())
    if total == 0:
        return None
    observed = sum(count for (a, b), count in counts.items() if a == b) / total
    left: Counter[V] = Counter()
    right: Counter[V] = Counter()
    for (a, b), count in counts.items():
        left[a] += count
        right[b] += count
    expected = sum(left[c] * right[c] for c in left.keys() & right.keys()) / total**2
    return (observed - expected) / (1 - expected) if expected < 1 else None


def cohen[V: Hashable](first: Sequence[V], second: Sequence[V]) -> float | None:
    return cohen_from_counts(Counter(zip(first, second, strict=True)))


@dataclass(frozen=True)
class PairTables[V: Hashable]:
    pairs: list[tuple[V, V]]
    counts: Real

    def sides(self) -> tuple[list[V], Real, Real]:
        values = list(dict.fromkeys(value for pair in self.pairs for value in pair))
        left = np.array([[a == value for value in values] for a, _ in self.pairs], dtype=np.float64)
        right = np.array(
            [[b == value for value in values] for _, b in self.pairs], dtype=np.float64
        )
        return values, left, right

    def cohen(self, drawn: Real) -> Real:
        found = drawn @ self.counts
        _, left, right = self.sides()
        total = found.sum(axis=1)
        same = np.array([a == b for a, b in self.pairs])
        observed = shares(found[:, same].sum(axis=1), total)
        expected = shares(((found @ left) * (found @ right)).sum(axis=1), total**2)
        expected[expected >= 1] = np.nan
        return (observed - expected) / (1 - expected)


def pair_tables[V: Hashable](tables: Sequence[Mapping[tuple[V, V], int]]) -> PairTables[V]:
    pairs = list(dict.fromkeys(pair for table in tables for pair in table))
    counts = np.array(
        [[table.get(pair, 0) for pair in pairs] for table in tables], dtype=np.float64
    ).reshape(len(tables), len(pairs))
    return PairTables(pairs, counts)


def bootstrap_cohen[V: Hashable](
    slides: Sequence[tuple[Sequence[V], Sequence[V]]],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
    confidence: float = DEFAULT_CONFIDENCE,
) -> Interval | None:
    tables = pair_tables([Counter(zip(first, second, strict=True)) for first, second in slides])
    if not tables.pairs:
        return None
    return bootstrap(
        len(slides), tables.cohen, resamples=resamples, seed=seed, confidence=confidence
    )


def weighted_cohen_from_counts(
    counts: Mapping[tuple[int, int], int], weights: Weights = "quadratic"
) -> float | None:
    total = sum(counts.values())
    if total == 0:
        return None
    power = 1 if weights == "linear" else 2
    left: Counter[int] = Counter()
    right: Counter[int] = Counter()
    for (a, b), count in counts.items():
        left[a] += count
        right[b] += count
    observed = sum(count * abs(a - b) ** power for (a, b), count in counts.items())
    expected = sum(left[a] * right[b] * abs(a - b) ** power for a in left for b in right) / total
    return 1 - observed / expected if expected else None


def weighted_pair_counts[V: Hashable](
    first: Sequence[V], second: Sequence[V], scale: Sequence[V]
) -> Counter[tuple[int, int]]:
    position = {value: index for index, value in enumerate(scale)}
    return Counter(
        (position[a], position[b])
        for a, b in zip(first, second, strict=True)
        if a in position and b in position
    )


def weighted_cohen[V: Hashable](
    first: Sequence[V], second: Sequence[V], scale: Sequence[V], weights: Weights = "quadratic"
) -> float | None:
    return weighted_cohen_from_counts(weighted_pair_counts(first, second, scale), weights)


def weighted_cohen_drawn(
    tables: PairTables[int], drawn: Real, weights: Weights = "quadratic"
) -> Real:
    power = 1 if weights == "linear" else 2
    found = drawn @ tables.counts
    values, left, right = tables.sides()
    places = np.array(values, dtype=np.float64)
    apart = np.abs(places[:, None] - places[None, :]) ** power
    distance = np.array([abs(a - b) ** power for a, b in tables.pairs], dtype=np.float64)
    expected = shares(((found @ left) @ apart * (found @ right)).sum(axis=1), found.sum(axis=1))
    return 1 - shares(found @ distance, expected)


def bootstrap_weighted_cohen[V: Hashable](
    slides: Sequence[tuple[Sequence[V], Sequence[V]]],
    scale: Sequence[V],
    weights: Weights = "quadratic",
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
    confidence: float = DEFAULT_CONFIDENCE,
) -> Interval | None:
    tables = pair_tables([weighted_pair_counts(first, second, scale) for first, second in slides])
    if not tables.pairs:
        return None
    return bootstrap(
        len(slides),
        lambda drawn: weighted_cohen_drawn(tables, drawn, weights),
        resamples=resamples,
        seed=seed,
        confidence=confidence,
    )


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


def alpha_from_coincidences(
    matrix: Mapping[tuple[Rating, Rating], float], level: Level = "nominal"
) -> float | None:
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


def alpha(units: Iterable[Sequence[Rating]], level: Level = "nominal") -> float | None:
    return alpha_from_coincidences(coincidences(units), level)


def distances_drawn(totals: Real, values: Sequence[Rating], level: Level) -> Real:
    if level == "ordinal":
        cumulative = np.cumsum(totals, axis=1)
        middle = cumulative - totals / 2
        return (middle[:, :, None] - middle[:, None, :]) ** 2
    if level == "nominal":
        fixed = 1 - np.eye(len(values))
    else:
        places = np.array([float(value) for value in values])
        fixed = (places[:, None] - places[None, :]) ** 2
    return np.broadcast_to(fixed, (len(totals), len(values), len(values)))


def bootstrap_alpha(
    slides: Sequence[Sequence[Sequence[Rating]]],
    level: Level = "nominal",
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
    confidence: float = DEFAULT_CONFIDENCE,
) -> Interval | None:
    matrices = [coincidences(units) for units in slides]
    found = dict.fromkeys(value for matrix in matrices for pair in matrix for value in pair)
    values = list(found) if level == "nominal" else sorted(found, key=float)
    if not values:
        return None
    weights = np.array(
        [[matrix.get((c, k), 0.0) for c in values for k in values] for matrix in matrices]
    )

    def sample_alpha(drawn: Real) -> Real:
        size = len(values)
        combined = (drawn @ weights).reshape(len(drawn), size, size)
        totals = combined.sum(axis=2)
        pairable = totals.sum(axis=1)
        delta = distances_drawn(totals, values, level)
        observed = (combined * delta).sum(axis=(1, 2))
        product = (totals[:, :, None] * totals[:, None, :] * delta).sum(axis=(1, 2))
        pairable[pairable <= 1] = np.nan
        return 1 - shares(observed, product / (pairable - 1))

    return bootstrap(
        len(slides), sample_alpha, resamples=resamples, seed=seed, confidence=confidence
    )
