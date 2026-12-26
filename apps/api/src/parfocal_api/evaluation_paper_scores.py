from __future__ import annotations

from bisect import bisect_right
from collections.abc import Sequence
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from parfocal_api.evaluation_rates import RateOut
    from parfocal_api.evaluation_scores import (
        BandQuality,
        GroupQuality,
        ScoreCoverage,
    )

NOT_MEASURED = (
    "This version was signed before the app measured the AI's scores. A signed version stays "
    "as it was signed."
)
NOTHING_JUDGED = (
    "No reviewer has judged an object with an AI score yet. It takes 20 regions or 20 cells "
    "with a clear answer to show how far the score can be trusted."
)
MEASURES = (
    "Right means the reviewers' consensus agrees with the AI. Precision is the share of what "
    "is kept that is right. Sensitivity is the share of what the reviewers confirmed or added "
    "that is kept. Objects that both the AI and the reviewers missed are in neither."
)
FEW = 5
EXACT = 1e-9
STEPS = 100
NAMES = {"region": ("region", "regions"), "cell": ("cell", "cells")}
BLUE = "#1d5fd1"
INK = "#111111"
SOFT = "#cccccc"
WIDTH, HEIGHT = 532, 232
LEFT, SPAN = 34, 400
COLUMNS_TOP, COLUMNS_BASE = 20, 96
ROOM_TOP = 4
LABEL_ROOM = 14
LINES_TOP, LINES_BASE = 116, 206
NAME_GAP = 13
INSET = 10
NAME_ROOM = 50

type Rows = tuple[tuple[str, ...], ...]
type Curve = list[tuple[int, float]]


def many(count: int, kind: str) -> str:
    return f"{count:,} {NAMES[kind][0 if count == 1 else 1]}"


def percent_of(value: float) -> str:
    shown = int(100 * value + 0.5)
    if value < 1 - EXACT and shown == 100:
        return "over 99%"
    return "under 1%" if value > EXACT and shown == 0 else f"{shown}%"


def fine_percent_of(value: float) -> str:
    if value <= EXACT or value >= 1 - EXACT or 0.01 < value < 0.99:
        return percent_of(value)
    return f"{min(99.9, max(0.1, int(1000 * value + 0.5) / 10)):.1f}%"


def share(part: int, whole: int) -> str:
    return percent_of(part / whole)


def spanned(found: RateOut) -> str:
    value = found.value or 0
    if found.interval is None:
        return percent_of(value)
    low, high = fine_percent_of(found.interval.low), fine_percent_of(found.interval.high)
    return f"{fine_percent_of(value)} ({low} to {high})"


def step_of(cutoff: float) -> int:
    return round(cutoff * STEPS)


def lead(group: GroupQuality, cutoff: float) -> str:
    at = step_of(cutoff)
    right = group.kept_right[at]
    kept = right + group.kept_wrong[at]
    name, names = NAMES[group.kind]
    level = f"{cutoff:.2f}" if at == STEPS else f"{cutoff:.2f} or higher"
    if not kept:
        return f"None of the judged {names} has an AI score of {level}."
    if kept < FEW:
        counted = f"1 judged {name} has" if kept == 1 else f"{kept} judged {names} have"
        return f"Only {counted} an AI score of {level}. That is too few for a percentage."
    scored = f" the AI scores {level}" if at else ""
    real = f"{names} the reviewers confirmed or added"
    if not right:
        added = "" if group.real else f" The reviewers confirmed and added no {names}."
        return f"None of the {kept:,} judged {names}{scored} is right.{added}"
    held = "all" if right == group.real else f"{share(right, group.real)} of the"
    if right == kept:
        opening = f"Every one of the {kept:,} judged {names}{scored} is right."
    else:
        first = f"the {names}{scored}" if at else f"all {names} the AI scored"
        opening = f"Of {first}, {share(right, kept)} are right."
    return f"{opening} They hold {held} {real}."


def left_out(count: int, kind: str, missing: str) -> str:
    return f"{many(count, kind)} without {missing} {'is' if count == 1 else 'are'} left out."


def coverage_line(row: ScoreCoverage) -> str | None:
    every = row.judged + row.left_out + row.without_score
    parts: list[str] = []
    if every < row.found:
        parts.append(
            f"Reviewers judged {every:,} of the {many(row.found, row.kind)} the AI found, and "
            "these numbers are about those only."
        )
    if row.left_out:
        parts.append(left_out(row.left_out, row.kind, "a clear answer"))
    if row.without_score:
        parts.append(left_out(row.without_score, row.kind, "an AI score"))
    return " ".join(parts) or None


def too_few(group: GroupQuality) -> str:
    verb = "has" if group.judged <= 1 else "have"
    counted = many(group.judged, group.kind) if group.judged else f"No {NAMES[group.kind][0]}"
    return (
        f"{counted} {verb} an AI score and a clear answer. It takes "
        f"{group.needed} such {NAMES[group.kind][1]} to show how far the score can be trusted."
    )


def band_name(bands: Sequence[BandQuality], at: int) -> str:
    lowest = bands[at].lowest
    if at == 0:
        return f"{lowest:.2f} and higher"
    above = bands[at - 1].lowest
    return f"Below {above:.2f}" if lowest == 0 else f"{lowest:.2f} to {above:.2f}"


def few_judged(judged: int) -> str:
    return f"Fewer than {FEW} judged" if judged else "None judged"


def band_table(group: GroupQuality) -> tuple[tuple[str, ...], Rows]:
    names = NAMES[group.kind][1].capitalize()
    return ("AI score", f"{names} judged", "Right", "Share right"), tuple(
        (
            band_name(group.bands, at),
            f"{band.judged:,}",
            f"{band.right:,}",
            spanned(band.share) if band.share else few_judged(band.judged),
        )
        for at, band in enumerate(group.bands)
    )


def few_kept(kept: int) -> str:
    return f"Fewer than {FEW} kept" if kept else "None kept"


def class_table(groups: Sequence[GroupQuality], cutoff: float) -> tuple[tuple[str, ...], Rows]:
    at = step_of(cutoff)

    def row(group: GroupQuality) -> tuple[str, ...]:
        judged = f"{group.judged:,}"
        if not group.kept_right:
            return (group.class_name, judged, f"Fewer than {group.needed} judged", "")
        right, wrong = group.kept_right[at], group.kept_wrong[at]
        return (
            group.class_name,
            judged,
            share(right, right + wrong) if right + wrong >= FEW else few_kept(right + wrong),
            share(right, group.real) if group.real else "None confirmed",
        )

    head = ("Class", "Judged", f"Precision at {cutoff:.2f}", f"Sensitivity at {cutoff:.2f}")
    return head, tuple(row(group) for group in groups)


type Edges = tuple[float, ...]


def edges_of(group: GroupQuality) -> Edges:
    return (*sorted(band.lowest * STEPS for band in group.bands), STEPS)


def x_of(step: float, edges: Edges) -> float:
    wide = (SPAN - 2 * INSET) / (len(edges) - 1)
    at = max(0, min(len(edges) - 2, bisect_right(edges, step) - 1))
    into = (step - edges[at]) / (edges[at + 1] - edges[at])
    return round(LEFT + INSET + wide * (at + into), 2)


def y_of(value: float) -> float:
    return round(LINES_BASE - (LINES_BASE - LINES_TOP) * value, 2)


def curves(group: GroupQuality) -> list[tuple[str, str, str, Curve]]:
    precision = [
        (step, right / (right + wrong))
        for step, (right, wrong) in enumerate(zip(group.kept_right, group.kept_wrong, strict=True))
        if right + wrong >= FEW
    ]
    sensitivity = [
        (step, group.kept_right[step] / group.real) for step, _ in precision if group.real
    ]
    return [
        ("Precision", BLUE, "", precision),
        ("Sensitivity", INK, ' stroke-dasharray="4 2"', sensitivity),
    ]


def label_x(middle: float, line: float) -> float:
    if abs(middle - line) >= LABEL_ROOM:
        return middle
    return line + LABEL_ROOM if middle >= line else line - LABEL_ROOM


def column_marks(group: GroupQuality, line: float) -> tuple[list[str], list[str]]:
    edges = edges_of(group)
    most = max(1, *(band.judged for band in group.bands))
    columns: list[str] = []
    counts: list[str] = []
    for at, band in enumerate(group.bands):
        upper = STEPS if at == 0 else group.bands[at - 1].lowest * STEPS
        left, right = x_of(band.lowest * STEPS, edges) + 1, x_of(upper, edges) - 1
        tall = (COLUMNS_BASE - COLUMNS_TOP) / most
        solid, whole = round(band.right * tall, 2), round(band.judged * tall, 2)
        place = f'x="{left:.2f}" width="{right - left:.2f}"'
        if band.judged:
            columns.append(
                f'<rect {place} y="{COLUMNS_BASE - solid:.2f}" height="{solid}" fill="{BLUE}"/>'
                f'<rect {place} y="{COLUMNS_BASE - whole:.2f}" height="{whole - solid:.2f}" '
                f'fill="url(#wrong-{group.kind})" stroke="{INK}" stroke-width="0.5"/>'
            )
        counts.append(
            f'<text x="{label_x((left + right) / 2, line):.2f}" '
            f'y="{COLUMNS_BASE - whole - 4:.2f}" text-anchor="middle">{band.judged:,}</text>'
        )
    return columns, counts


def line_marks(group: GroupQuality, at: int) -> tuple[list[str], list[str]]:
    edges = edges_of(group)
    lines: list[str] = []
    names: list[tuple[float, float, str, str]] = []
    dots: list[str] = []
    for name, ink, dash, points in curves(group):
        if not points:
            continue
        path = "L".join(f"{x_of(step, edges)} {y_of(value)}" for step, value in points)
        lines.append(f'<path d="M{path}" fill="none" stroke="{ink}" stroke-width="1.5"{dash}/>')
        last, value = points[-1]
        end = x_of(last, edges)
        crossed = end - 2 < x_of(at, edges) < end + NAME_ROOM
        names.append((y_of(value), LEFT + SPAN if crossed else end, name, ink))
        if (chosen := dict(points).get(at)) is not None:
            place = f'cx="{x_of(at, edges)}" cy="{y_of(chosen)}"'
            dots.append(f'<circle {place} r="2.5" fill="{ink}"/>')
    names.sort()
    if len(names) == 2 and names[1][0] - names[0][0] < NAME_GAP:
        middle = min((names[0][0] + names[1][0]) / 2, LINES_BASE - NAME_GAP / 2)
        names = [
            (middle - NAME_GAP / 2, *names[0][1:]),
            (middle + NAME_GAP / 2, *names[1][1:]),
        ]
    ends = [
        f'<text x="{x + 6:.2f}" y="{y + 2.5:.2f}" fill="{ink}" font-weight="600">{name}</text>'
        for y, x, name, ink in names
    ]
    return lines, [*dots, *ends]


def picture(group: GroupQuality, cutoff: float) -> str:
    at = step_of(cutoff)
    edges = edges_of(group)
    cut = x_of(at, edges)
    lines, over = line_marks(group, at)
    columns, counts = column_marks(group, cut)
    grid = [
        f'<path d="M{LEFT} {y_of(value)}H{LEFT + SPAN}" stroke="{SOFT}" stroke-width="0.5"/>'
        f'<text x="{LEFT - 5}" y="{y_of(value) + 2.5}" text-anchor="end">{value:.0%}</text>'
        for value in (0.0, 0.5, 1.0)
    ]
    scale = [
        f'<text x="{x_of(step, edges)}" y="{LINES_BASE + 12}" text-anchor="middle">'
        f"{step / STEPS:.2f}</text>"
        for step in edges
    ]
    names = NAMES[group.kind][1]
    key = LEFT + SPAN + 10
    pale = cut - LEFT
    body = [
        f'<defs><pattern id="wrong-{group.kind}" width="4" height="4" '
        f'patternUnits="userSpaceOnUse">'
        f'<path d="M0 4L4 0" stroke="{INK}" stroke-width="0.7"/></pattern></defs>',
        *columns,
        f'<path d="M{LEFT} {COLUMNS_BASE}H{LEFT + SPAN}" stroke="{INK}" stroke-width="0.5"/>',
        *grid,
        *lines,
        f'<rect x="{LEFT}" y="8" width="{pale:.2f}" height="{LINES_BASE - 7}" fill="#ffffff" '
        'fill-opacity="0.68"/>',
        f'<path d="M{cut} 10V{LINES_BASE}" stroke="{INK}" stroke-width="1"/>',
        f'<text x="{cut}" y="6" text-anchor="middle" fill="{INK}" font-weight="600">'
        f"{cutoff:.2f}</text>",
        *counts,
        *over,
        f'<text x="{key}" y="64">{names.capitalize()} judged</text>',
        f'<rect x="{key}" y="70" width="9" height="9" fill="{BLUE}"/>'
        f'<text x="{key + 14}" y="77.5">Right</text>',
        f'<rect x="{key}" y="84" width="9" height="9" fill="url(#wrong-{group.kind})" '
        f'stroke="{INK}" stroke-width="0.5"/><text x="{key + 14}" y="91.5">Wrong</text>',
        *scale,
        f'<text x="{LEFT + SPAN / 2}" y="{LINES_BASE + 24}" text-anchor="middle">'
        "AI score, in bands of different width, not to scale</text>",
    ]
    view = f"0 -{ROOM_TOP} {WIDTH} {HEIGHT + ROOM_TOP}"
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}" '
        'font-family="IBM Plex Sans" font-size="8" fill="#444444" role="img" '
        f'aria-label="Right and wrong {names} by AI score, with precision and sensitivity">'
        f"{''.join(body)}</svg>"
    )
