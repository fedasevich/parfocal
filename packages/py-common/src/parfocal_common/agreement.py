import math
import random
from collections import Counter, defaultdict
from collections.abc import Callable, Hashable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from statistics import NormalDist
from typing import Literal

type Level = Literal["nominal", "ordinal", "interval"]
type Weights = Literal["linear", "quadratic"]
type Rating = str | float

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


def bootstrap[S](
    slides: Sequence[S],
    statistic: Callable[[Sequence[S]], float | None],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
    confidence: float = DEFAULT_CONFIDENCE,
) -> Interval | None:
    if len(slides) < 2 or resamples < 2:
        return None
    generator = random.Random(seed)
    size = len(slides)
    values = [
        found
        for _ in range(resamples)
        if (found := statistic(generator.choices(slides, k=size))) is not None
    ]
    if len(values) < 2:
        return None
    ordered = sorted(values)
    tail = (1 - confidence) / 2
    return Interval(quantile(ordered, tail), quantile(ordered, 1 - tail))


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
    slides: list[tuple[int, ...]]

    @classmethod
    def of(cls, tables: Sequence[Mapping[tuple[V, V], int]]) -> PairTables[V]:
        pairs = list(dict.fromkeys(pair for table in tables for pair in table))
        return cls(pairs, [tuple(table.get(pair, 0) for pair in pairs) for table in tables])

    def cohen(self, drawn: Sequence[tuple[int, ...]]) -> float | None:
        sums = map(sum, zip(*drawn, strict=True))
        return cohen_from_counts(dict(zip(self.pairs, sums, strict=True)))


def bootstrap_cohen[V: Hashable](
    slides: Sequence[tuple[Sequence[V], Sequence[V]]],
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
    confidence: float = DEFAULT_CONFIDENCE,
) -> Interval | None:
    tables = PairTables.of([Counter(zip(first, second, strict=True)) for first, second in slides])
    if not tables.pairs:
        return None
    return bootstrap(
        tables.slides, tables.cohen, resamples=resamples, seed=seed, confidence=confidence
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


def bootstrap_weighted_cohen[V: Hashable](
    slides: Sequence[tuple[Sequence[V], Sequence[V]]],
    scale: Sequence[V],
    weights: Weights = "quadratic",
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
    confidence: float = DEFAULT_CONFIDENCE,
) -> Interval | None:
    tables = [weighted_pair_counts(first, second, scale) for first, second in slides]

    def sample_weighted(drawn: Sequence[Counter[tuple[int, int]]]) -> float | None:
        combined: Counter[tuple[int, int]] = Counter()
        for table in drawn:
            combined.update(table)
        return weighted_cohen_from_counts(combined, weights)

    return bootstrap(tables, sample_weighted, resamples=resamples, seed=seed, confidence=confidence)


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


def bootstrap_alpha(
    slides: Sequence[Sequence[Sequence[Rating]]],
    level: Level = "nominal",
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
    confidence: float = DEFAULT_CONFIDENCE,
) -> Interval | None:
    matrices = [coincidences(units) for units in slides]

    def sample_alpha(drawn: Sequence[dict[tuple[Rating, Rating], float]]) -> float | None:
        combined: dict[tuple[Rating, Rating], float] = defaultdict(float)
        for matrix in drawn:
            for pair, weight in matrix.items():
                combined[pair] += weight
        return alpha_from_coincidences(combined, level)

    return bootstrap(matrices, sample_alpha, resamples=resamples, seed=seed, confidence=confidence)
