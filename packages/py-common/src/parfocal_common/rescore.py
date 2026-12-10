import itertools
import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from parfocal_common.agreement import BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED, Interval, bootstrap
from parfocal_common.evaluation import Counts, Ratio, f1_from_counts, ratio

REGION = "region"
CELL = "cell"

type Point = tuple[float, float]
type Ring = list[Point]


@dataclass(frozen=True)
class Item:
    kind: str
    class_name: str
    geometry: Mapping[str, Any]


@dataclass(frozen=True)
class SlideSides:
    slide: str
    reference: Sequence[Item]
    scored: Sequence[Item]
    ignored: Sequence[Item] = ()
    microns_per_pixel: float = 1.0


@dataclass(frozen=True)
class ClassScore:
    kind: str
    class_name: str
    true_positives: int
    false_positives: int
    false_negatives: int
    precision: Ratio
    recall: Ratio
    f1: float | None
    f1_interval: Interval | None = None


@dataclass(frozen=True)
class Thresholds:
    iou: float
    distance_um: float


@dataclass
class SlideMatch:
    counts: dict[tuple[str, str], Counts] = field(default_factory=dict[tuple[str, str], Counts])

    def of(self, kind: str, class_name: str) -> Counts:
        return self.counts.setdefault((kind, class_name), Counts())


def rings_of(geometry: Mapping[str, Any]) -> list[Ring]:
    coordinates = geometry["coordinates"]
    kind = geometry["type"]
    if kind == "Polygon":
        polygons = [coordinates]
    elif kind == "MultiPolygon":
        polygons = coordinates
    else:
        return []
    return [[(float(x), float(y)) for x, y, *_ in ring] for polygon in polygons for ring in polygon]


def edges_of(rings: Sequence[Ring]) -> list[tuple[Point, Point]]:
    found: list[tuple[Point, Point]] = []
    for ring in rings:
        for first, second in itertools.pairwise(ring):
            if first[0] != second[0]:
                found.append((first, second))
    return found


def height_at(edge: tuple[Point, Point], x: float) -> float:
    (x1, y1), (x2, y2) = edge
    return y1 + (y2 - y1) * (x - x1) / (x2 - x1)


def crossing(first: tuple[Point, Point], second: tuple[Point, Point]) -> float | None:
    (x1, y1), (x2, y2) = first
    (x3, y3), (x4, y4) = second
    slope_a = (y2 - y1) / (x2 - x1)
    slope_b = (y4 - y3) / (x4 - x3)
    if slope_a == slope_b:
        return None
    x = (y3 - y1 + slope_a * x1 - slope_b * x3) / (slope_a - slope_b)
    low = max(min(x1, x2), min(x3, x4))
    high = min(max(x1, x2), max(x3, x4))
    return x if low < x < high else None


def spans(edges: Sequence[tuple[Point, Point]], left: float, right: float) -> list[tuple[Any, Any]]:
    middle = (left + right) / 2
    live = [
        edge
        for edge in edges
        if min(edge[0][0], edge[1][0]) <= middle <= max(edge[0][0], edge[1][0])
    ]
    live.sort(key=lambda edge: height_at(edge, middle))
    return list(zip(live[0::2], live[1::2], strict=False))


def ring_area(ring: Ring) -> float:
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in itertools.pairwise(ring))) / 2


def area_of(geometry: Mapping[str, Any]) -> float:
    edges = edges_of(rings_of(geometry))
    xs = sorted({point[0] for edge in edges for point in edge})
    total = 0.0
    for left, right in itertools.pairwise(xs):
        for lower, upper in spans(edges, left, right):
            total += (
                (right - left)
                * (
                    (height_at(upper, left) - height_at(lower, left))
                    + (height_at(upper, right) - height_at(lower, right))
                )
                / 2
            )
    return total


def intersection_area(first: Mapping[str, Any], second: Mapping[str, Any]) -> float:
    edges_a = edges_of(rings_of(first))
    edges_b = edges_of(rings_of(second))
    if not edges_a or not edges_b:
        return 0.0
    xs = {point[0] for edge in (*edges_a, *edges_b) for point in edge}
    for edge_a in edges_a:
        for edge_b in edges_b:
            found = crossing(edge_a, edge_b)
            if found is not None:
                xs.add(found)
    ordered = sorted(xs)
    total = 0.0
    for left, right in itertools.pairwise(ordered):
        if right - left < 1e-12:
            continue
        for lower_a, upper_a in spans(edges_a, left, right):
            for lower_b, upper_b in spans(edges_b, left, right):
                heights = [
                    min(height_at(upper_a, x), height_at(upper_b, x))
                    - max(height_at(lower_a, x), height_at(lower_b, x))
                    for x in (left, right)
                ]
                if min(heights) < -1e-9 and max(heights) > 1e-9:
                    continue
                total += (right - left) * max(0.0, sum(heights) / 2)
    return total


def bounds_of(geometry: Mapping[str, Any]) -> tuple[float, float, float, float]:
    points = [point for ring in rings_of(geometry) for point in ring]
    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    return min(xs), min(ys), max(xs), max(ys)


def overlaps(first: Mapping[str, Any], second: Mapping[str, Any]) -> bool:
    a = bounds_of(first)
    b = bounds_of(second)
    return a[0] <= b[2] and b[0] <= a[2] and a[1] <= b[3] and b[1] <= a[3]


def intersection_over_union(first: Mapping[str, Any], second: Mapping[str, Any]) -> float:
    if not rings_of(first) or not rings_of(second) or not overlaps(first, second):
        return 0.0
    shared = intersection_area(first, second)
    union = area_of(first) + area_of(second) - shared
    return shared / union if union > 0 else 0.0


def centre_of(geometry: Mapping[str, Any]) -> Point:
    if geometry["type"] == "Point":
        x, y, *_ = geometry["coordinates"]
        return float(x), float(y)
    points = [point for ring in rings_of(geometry) for point in ring]
    if len(points) > 1 and points[0] == points[-1]:
        points = points[:-1]
    return (
        sum(point[0] for point in points) / len(points),
        sum(point[1] for point in points) / len(points),
    )


def closeness(item: Item, other: Item, thresholds: Thresholds, pixels: float) -> float | None:
    if item.kind == REGION:
        found = intersection_over_union(item.geometry, other.geometry)
        return found if found >= thresholds.iou else None
    first = centre_of(item.geometry)
    second = centre_of(other.geometry)
    distance = math.dist(first, second)
    return -distance if distance <= pixels else None


def pairs_of(
    reference: Sequence[Item],
    scored: Sequence[Item],
    thresholds: Thresholds,
    pixels: float,
    same_class: bool,
) -> list[tuple[int, int]]:
    found: list[tuple[float, int, int]] = []
    for i, truth in enumerate(reference):
        for j, drawn in enumerate(scored):
            if truth.kind != drawn.kind or (same_class and truth.class_name != drawn.class_name):
                continue
            score = closeness(truth, drawn, thresholds, pixels)
            if score is not None:
                found.append((score, i, j))
    found.sort(key=lambda entry: (-entry[0], entry[1], entry[2]))
    used_reference: set[int] = set()
    used_scored: set[int] = set()
    chosen: list[tuple[int, int]] = []
    for _, i, j in found:
        if i in used_reference or j in used_scored:
            continue
        used_reference.add(i)
        used_scored.add(j)
        chosen.append((i, j))
    return chosen


def match_slide(sides: SlideSides, thresholds: Thresholds) -> SlideMatch:
    pixels = thresholds.distance_um / sides.microns_per_pixel
    chosen = pairs_of(sides.reference, sides.scored, thresholds, pixels, True)
    matched_reference = {i for i, _ in chosen}
    matched_scored = {j for _, j in chosen}
    outcome = SlideMatch()
    for i, _ in chosen:
        outcome.of(sides.reference[i].kind, sides.reference[i].class_name).true_positives += 1
    for i, truth in enumerate(sides.reference):
        outcome.of(truth.kind, truth.class_name)
        if i not in matched_reference:
            outcome.of(truth.kind, truth.class_name).false_negatives += 1
    spare = [(j, item) for j, item in enumerate(sides.scored) if j not in matched_scored]
    skipped = {
        spare[b][0]
        for _, b in pairs_of(sides.ignored, [item for _, item in spare], thresholds, pixels, False)
    }
    for j, drawn in spare:
        outcome.of(drawn.kind, drawn.class_name)
        if j not in skipped:
            outcome.of(drawn.kind, drawn.class_name).false_positives += 1
    return outcome


def rescore(
    slides: Sequence[SlideSides],
    thresholds: Thresholds,
    resamples: int = BOOTSTRAP_RESAMPLES,
    seed: int = BOOTSTRAP_SEED,
) -> list[ClassScore]:
    matches = [match_slide(sides, thresholds) for sides in slides]
    keys = sorted({key for match in matches for key in match.counts})
    scores: list[ClassScore] = []
    for key in keys:
        per_slide = [match.counts.get(key, Counts()) for match in matches]
        total = Counts(
            true_positives=sum(c.true_positives for c in per_slide),
            false_positives=sum(c.false_positives for c in per_slide),
            false_negatives=sum(c.false_negatives for c in per_slide),
        )
        scores.append(
            ClassScore(
                kind=key[0],
                class_name=key[1],
                true_positives=total.true_positives,
                false_positives=total.false_positives,
                false_negatives=total.false_negatives,
                precision=ratio(total.true_positives, total.true_positives + total.false_positives),
                recall=ratio(total.true_positives, total.true_positives + total.false_negatives),
                f1=total.f1,
                f1_interval=bootstrap(per_slide, f1_from_counts, resamples=resamples, seed=seed),
            )
        )
    return scores
