from __future__ import annotations

from collections.abc import Callable, Sequence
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
    "No reviewer has judged an object with an AI score yet. It takes 20 with a clear answer "
    "to show how far the score can be trusted."
)
MISSED_BY_BOTH = (
    "Right means the reviewers' consensus agrees with the AI. Objects that both the AI and "
    "the reviewers missed are not in these numbers."
)
STEPS = 100
NAMES = {"region": ("region", "regions"), "cell": ("cell", "cells")}
BLUE = "#1d5fd1"
INK = "#111111"
SOFT = "#cccccc"
WIDTH, HEIGHT = 532, 232
LEFT, SPAN = 34, 400
COLUMNS_TOP, COLUMNS_BASE = 20, 96
LINES_TOP, LINES_BASE = 116, 206
NAME_GAP = 10

type Show = Callable[[RateOut], str]
type Rows = tuple[tuple[str, ...], ...]
type Curve = list[tuple[int, float]]


def many(count: int, kind: str) -> str:
    return f"{count:,} {NAMES[kind][0 if count == 1 else 1]}"


def share(part: int, whole: int) -> str:
    return f"{int(100 * part / whole + 0.5)}%"


def step_of(cutoff: float) -> int:
    return round(cutoff * STEPS)


def lead(group: GroupQuality, cutoff: float) -> str:
    at = step_of(cutoff)
    right, wrong = group.kept_right[at], group.kept_wrong[at]
    names = NAMES[group.kind][1]
    if not right + wrong:
        return f"The AI scored none of the judged {names} {cutoff:.2f} or higher."
    kept = f"Keep only the {names} the AI scores {cutoff:.2f} or higher: "
    precision = f"{share(right, right + wrong)} of them are right"
    if not group.real:
        return f"{kept}{precision}. The reviewers confirmed and added none."
    return (
        f"{kept}{precision}, and they still hold {share(right, group.real)} of the {names} "
        "the reviewers confirmed or added."
    )


def coverage_line(row: ScoreCoverage) -> str | None:
    every = row.judged + row.left_out + row.without_score
    parts: list[str] = []
    if every < row.found:
        parts.append(
            f"Reviewers judged {every:,} of the {many(row.found, row.kind)} the AI found, and "
            "these numbers are about those only."
        )
    if row.left_out:
        parts.append(f"{many(row.left_out, row.kind)} without a clear answer left out.")
    if row.without_score:
        parts.append(f"{many(row.without_score, row.kind)} without an AI score left out.")
    return " ".join(parts) or None


def too_few(group: GroupQuality) -> str:
    verb = "has" if group.judged == 1 else "have"
    return (
        f"{many(group.judged, group.kind)} {verb} an AI score and a clear answer. It takes "
        f"{group.needed} to show how far the score can be trusted."
    )


def band_name(bands: Sequence[BandQuality], at: int) -> str:
    lowest = bands[at].lowest
    if at == 0:
        return f"{lowest:.2f} and higher"
    above = bands[at - 1].lowest
    return f"Below {above:.2f}" if lowest == 0 else f"{lowest:.2f} to {above:.2f}"


def band_table(group: GroupQuality, show: Show) -> tuple[tuple[str, ...], Rows]:
    names = NAMES[group.kind][1].capitalize()
    return ("AI score", f"{names} judged", "Right", "Share right"), tuple(
        (
            band_name(group.bands, at),
            f"{band.judged:,}",
            f"{band.right:,}",
            "Fewer than 5 judged" if band.share is None else show(band.share),
        )
        for at, band in enumerate(group.bands)
    )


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
            share(right, right + wrong) if right + wrong else "None kept",
            share(right, group.real) if group.real else "None confirmed",
        )

    head = ("Class", "Judged", f"Precision at {cutoff:.2f}", f"Sensitivity at {cutoff:.2f}")
    return head, tuple(row(group) for group in groups)


def x_of(step: float) -> float:
    return round(LEFT + SPAN * step / STEPS, 2)


def y_of(value: float) -> float:
    return round(LINES_BASE - (LINES_BASE - LINES_TOP) * value, 2)


def curves(group: GroupQuality) -> list[tuple[str, str, str, Curve]]:
    precision = [
        (step, right / (right + wrong))
        for step, (right, wrong) in enumerate(zip(group.kept_right, group.kept_wrong, strict=True))
        if right + wrong
    ]
    sensitivity = [
        (step, right / group.real) for step, right in enumerate(group.kept_right) if group.real
    ]
    return [
        ("Precision", BLUE, "", precision),
        ("Sensitivity", INK, ' stroke-dasharray="4 2"', sensitivity),
    ]


def column_marks(group: GroupQuality) -> list[str]:
    most = max(1, *(band.judged for band in group.bands))
    parts: list[str] = []
    for at, band in enumerate(group.bands):
        if not band.judged:
            continue
        upper = STEPS if at == 0 else group.bands[at - 1].lowest * STEPS
        left, right = x_of(band.lowest * STEPS) + 1, x_of(upper) - 1
        tall = (COLUMNS_BASE - COLUMNS_TOP) / most
        solid, whole = round(band.right * tall, 2), round(band.judged * tall, 2)
        place = f'x="{left:.2f}" width="{right - left:.2f}"'
        parts.append(
            f'<rect {place} y="{COLUMNS_BASE - solid:.2f}" height="{solid}" fill="{BLUE}"/>'
            f'<rect {place} y="{COLUMNS_BASE - whole:.2f}" height="{whole - solid:.2f}" '
            f'fill="url(#wrong-{group.kind})" stroke="{INK}" stroke-width="0.5"/>'
            f'<text x="{(left + right) / 2:.2f}" y="{COLUMNS_BASE - whole - 4:.2f}" '
            f'text-anchor="middle">{band.judged:,}</text>'
        )
    return parts


def line_marks(group: GroupQuality, at: int) -> tuple[list[str], list[str]]:
    lines: list[str] = []
    names: list[tuple[float, float, str, str]] = []
    dots: list[str] = []
    for name, ink, dash, points in curves(group):
        if not points:
            continue
        path = "L".join(f"{x_of(step)} {y_of(value)}" for step, value in points)
        lines.append(f'<path d="M{path}" fill="none" stroke="{ink}" stroke-width="1.5"{dash}/>')
        last, value = points[-1]
        names.append((y_of(value), x_of(last), name, ink))
        if (chosen := dict(points).get(at)) is not None:
            dots.append(f'<circle cx="{x_of(at)}" cy="{y_of(chosen)}" r="2.5" fill="{ink}"/>')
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
    lines, over = line_marks(group, at)
    grid = [
        f'<path d="M{LEFT} {y_of(value)}H{LEFT + SPAN}" stroke="{SOFT}" stroke-width="0.5"/>'
        f'<text x="{LEFT - 5}" y="{y_of(value) + 2.5}" text-anchor="end">{value:.0%}</text>'
        for value in (0.0, 0.5, 1.0)
    ]
    scale = [
        f'<text x="{x_of(step)}" y="{LINES_BASE + 12}" text-anchor="middle">{step / STEPS:.1f}'
        "</text>"
        for step in range(0, STEPS + 1, 20)
    ]
    names = NAMES[group.kind][1]
    key = LEFT + SPAN + 10
    pale = x_of(at) - LEFT
    body = [
        f'<defs><pattern id="wrong-{group.kind}" width="4" height="4" '
        f'patternUnits="userSpaceOnUse">'
        f'<path d="M0 4L4 0" stroke="{INK}" stroke-width="0.7"/></pattern></defs>',
        *column_marks(group),
        f'<path d="M{LEFT} {COLUMNS_BASE}H{LEFT + SPAN}" stroke="{INK}" stroke-width="0.5"/>',
        *grid,
        *lines,
        f'<rect x="{LEFT}" y="8" width="{pale:.2f}" height="{LINES_BASE - 7}" fill="#ffffff" '
        'fill-opacity="0.68"/>',
        f'<path d="M{x_of(at)} 10V{LINES_BASE}" stroke="{INK}" stroke-width="1"/>',
        f'<text x="{x_of(at)}" y="6" text-anchor="middle" fill="{INK}" font-weight="600">'
        f"{cutoff:.2f}</text>",
        *over,
        f'<rect x="{key}" y="70" width="9" height="9" fill="{BLUE}"/>'
        f'<text x="{key + 14}" y="77.5">Right</text>',
        f'<rect x="{key}" y="84" width="9" height="9" fill="url(#wrong-{group.kind})" '
        f'stroke="{INK}" stroke-width="0.5"/><text x="{key + 14}" y="91.5">Wrong</text>',
        *scale,
        f'<text x="{LEFT + SPAN / 2}" y="{LINES_BASE + 24}" text-anchor="middle">AI score</text>',
    ]
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {HEIGHT}" '
        'font-family="IBM Plex Sans" font-size="8" fill="#444444" role="img" '
        f'aria-label="Right and wrong {names} by AI score, with precision and sensitivity">'
        f"{''.join(body)}</svg>"
    )
