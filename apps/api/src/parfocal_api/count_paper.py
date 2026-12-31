import asyncio
import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.count_bodies import body_of, model_cells_of, placed_cells
from parfocal_api.count_results import agreement_from, first_counts, names_of
from parfocal_api.count_seats import CountSeat, count_row, seat_of
from parfocal_api.evaluation_exports import Version, checksum_of, task_layout
from parfocal_api.locales import Locale, day, translated
from parfocal_api.principals import Principal
from parfocal_api.report_style import LAYOUT
from parfocal_api.report_template import RenderedReport, typst_text
from parfocal_api.review_tasks import code_of
from parfocal_api.stain_counts import counts_hidden
from parfocal_api.stain_rules import StainNotMeasuredError, StainRules
from parfocal_api.stain_table import whole_numbers
from parfocal_api.tables import (
    CountWay,
    projects,
    review_task_slides,
    review_tasks,
    slides,
)
from parfocal_api.task_count_models import PairNumbers
from parfocal_common.report_blocks import ReportFormat
from parfocal_common.report_layout import ReportPage
from parfocal_common.result_store import ResultStore

FEW_CELLS = 30
MESSAGES: Mapping[str, str] = {
    "title": "Counting report",
    "all": "All slides submitted",
    "some": "Not every slide is submitted",
    "submitted": "Submitted",
    "project": "Project",
    "task": "Task",
    "checksum": "Checksum",
    "how": "How people count",
    "together": "One shared count on each slide",
    "own": "Each person counts alone",
    "inside": "Only inside",
    "last": "Last submitted",
    "sample": "This project holds sample data.",
    "slides": "Slides",
    "slide": "Slide",
    "person": "Person",
    "share": "Positive share",
    "range": "With the undefined cells",
    "positive": "Positive",
    "negative": "Negative",
    "undefined": "Undefined",
    "cutoff": "Cutoff",
    "status": "Status",
    "done": "Submitted",
    "open": "Not submitted yet",
    "waiting": "Numbers show once everyone on the slide has submitted.",
    "hidden": "Numbers show once you have submitted your own count of this slide.",
    "unmeasured": "The stain is not measured yet.",
    "uncountable": "Not countable",
    "few": "few cells",
    "none": "No cells",
    "mean": "Mean share",
    "spread": "Range of the people",
    "agreement": "Agreement",
    "pair": "Pair",
    "which": "Which cells",
    "doubtful": "Set by hand or near the cutoff",
    "whole": "All cells",
    "cells": "Cells",
    "same": "Same state",
    "kappa": "Cohen's kappa",
    "kappa_cells": "Cells in kappa",
    "no_kappa": "Cannot be computed",
    "reading": "How to read the numbers",
    "reading_share": "The positive share is the positive cells out of the positive and negative "
    "cells. Undefined cells are not in it. The range shows the share if every undefined cell "
    "were negative and if every one were positive.",
    "reading_cutoff": "The cutoff is the optical density of the brown stain from which a cell is "
    "positive. Cells within the band after the sign ± stay undefined until a person decides.",
    "reading_few": "A share marked with few cells stands on fewer than 30 cells.",
    "reading_own": "The numbers of a person are the ones they submitted first. Kappa leaves out "
    "cells that either person kept undefined.",
}


class PaperNumbers(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    positive: int = 0
    negative: int = 0
    undefined: int = 0
    positive_share: float | None = None
    share_low: float | None = None
    share_high: float | None = None
    not_countable: str | None = None


class PaperPerson(BaseModel):
    name: str
    cutoff: str
    numbers: PaperNumbers


class PaperPair(BaseModel):
    first: str
    second: str
    all: PairNumbers
    doubtful: PairNumbers


class PaperSlide(BaseModel):
    label: str
    submitted: bool
    note: str | None = None
    people: list[PaperPerson] = []
    mean: float | None = None
    lowest: float | None = None
    highest: float | None = None
    pairs: list[PaperPair] = []


class CountPaper(BaseModel):
    way: CountWay
    inside: list[str] | None
    slides: list[PaperSlide]


@dataclass(frozen=True)
class PaperHead:
    project: str
    task: str
    code: str
    sample: bool
    last: datetime | None


def rounded_text(value: float, places: int) -> str:
    return str(Decimal(value).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP))


def share_text(share: float | None) -> str | None:
    return None if share is None else f"{rounded_text(share * 100, 1)}%"


def range_text(low: float | None, high: float | None) -> str:
    first, last = share_text(low), share_text(high)
    return "" if first is None or last is None or first == last else f"{first} to {last}"


def kappa_text(kappa: float | None) -> str | None:
    if kappa is None:
        return None
    shown = rounded_text(kappa, 2)
    return "over 0.99" if shown == "1.00" and kappa < 1 else shown


def cutoff_text(rules: StainRules) -> str:
    cutoffs = ", ".join(rounded_text(value, 2) for value in rules.cutoffs)
    return f"{cutoffs} ± {rounded_text(rules.undefined, 2)}" if rules.undefined else cutoffs


async def shared_slide(
    connection: AsyncConnection, results: ResultStore, seat: CountSeat, label: str
) -> PaperSlide:
    body = await body_of(connection, await count_row(connection, seat, None), seat.start)
    if body.not_countable is not None:
        numbers = PaperNumbers(not_countable=body.not_countable)
    else:
        cells = await model_cells_of(results, seat.result_set)
        placed = await asyncio.to_thread(placed_cells, cells, body)
        numbers = PaperNumbers.model_validate(
            await whole_numbers(connection, seat.task.slide_id, placed, body, seat.inside)
        )
    person = PaperPerson(name="", cutoff=cutoff_text(body.rules), numbers=numbers)
    return PaperSlide(label=label, submitted=body.locked, people=[person])


async def own_slide(
    connection: AsyncConnection, results: ResultStore, seat: CountSeat, label: str
) -> PaperSlide:
    bodies = await first_counts(connection, seat)
    found = await agreement_from(connection, results, seat, bodies)
    names = await names_of(connection, list(bodies))
    return PaperSlide(
        label=label,
        submitted=True,
        people=[
            PaperPerson(
                name=names[item.user_id],
                cutoff=cutoff_text(bodies[item.user_id].rules),
                numbers=PaperNumbers.model_validate(item),
            )
            for item in found.people
        ],
        mean=found.mean_share,
        lowest=found.lowest_share,
        highest=found.highest_share,
        pairs=[
            PaperPair(
                first=names[pair.first_user_id],
                second=names[pair.second_user_id],
                all=pair.all,
                doubtful=pair.doubtful,
            )
            for pair in found.pairs
        ],
    )


async def paper_slide(
    connection: AsyncConnection,
    principal: Principal,
    results: ResultStore,
    seat: CountSeat,
    label: str,
) -> PaperSlide:
    if seat.own and (seat.waiting or not seat.people):
        return PaperSlide(label=label, submitted=False, note="waiting")
    if await counts_hidden(connection, principal, seat.task.slide_id):
        return PaperSlide(label=label, submitted=False, note="hidden")
    try:
        make = own_slide if seat.own else shared_slide
        return await make(connection, results, seat, label)
    except StainNotMeasuredError:
        return PaperSlide(label=label, submitted=False, note="unmeasured")


async def paper_of_count(
    connection: AsyncConnection, principal: Principal, task: Any, results: ResultStore
) -> tuple[CountPaper, PaperHead]:
    placed = (
        await connection.execute(
            select(slides.c.id, slides.c.label)
            .join(review_task_slides, review_task_slides.c.slide_id == slides.c.id)
            .where(review_task_slides.c.task_id == task.id)
            .order_by(review_task_slides.c.position)
        )
    ).all()
    stored = (
        await connection.execute(
            select(review_tasks.c.count_settings, review_tasks.c.scope_inside, projects)
            .join(projects, projects.c.id == review_tasks.c.project_id)
            .where(review_tasks.c.id == task.id)
        )
    ).one()
    found: list[PaperSlide] = []
    times: list[datetime] = []
    for slide in placed:
        seat = await seat_of(connection, principal, task.id, slide.id)
        found.append(await paper_slide(connection, principal, results, seat, slide.label or ""))
        times += [at for at in seat.people.values() if at is not None]
    done = bool(found) and all(slide.submitted for slide in found)
    return (
        CountPaper(
            way=CountWay(stored.count_settings["way"]), inside=stored.scope_inside, slides=found
        ),
        PaperHead(
            project=str(stored.name),
            task=str(task.name),
            code=code_of(task.number),
            sample=bool(stored.sample),
            last=max(times, default=None) if done else None,
        ),
    )


def cells_text(cells: Sequence[str]) -> str:
    return "(" + "".join(f"[{typst_text(cell)}], " for cell in cells) + ")"


def table_lines(header: Sequence[str], rows: Sequence[Sequence[str]]) -> list[str]:
    return [
        f"#report-table({cells_text(header)}, (",
        *(f"  {cells_text(row)}," for row in rows),
        "))",
    ]


def count_text(cells: int) -> str:
    return f"{cells:,}"


def number_cells(person: PaperPerson, said: Mapping[str, str]) -> list[str]:
    told = person.numbers
    if told.not_countable is not None:
        return [said["uncountable"], "", "", "", "", ""]
    share = share_text(told.positive_share)
    counted = told.positive + told.negative
    if share is None:
        share = said["none"]
    elif counted < FEW_CELLS:
        share = f"{share} ({said['few']})"
    return [
        share,
        range_text(told.share_low, told.share_high),
        count_text(told.positive),
        count_text(told.negative),
        count_text(told.undefined),
        person.cutoff,
    ]


def number_header(said: Mapping[str, str]) -> list[str]:
    return [said[key] for key in ("share", "range", "positive", "negative", "undefined", "cutoff")]


def pair_cells(numbers: PairNumbers, said: Mapping[str, str]) -> list[str]:
    return [
        count_text(numbers.cells),
        share_text(numbers.same_share) or said["none"],
        kappa_text(numbers.kappa) or said["no_kappa"],
        count_text(numbers.kappa_cells),
    ]


def reason_lines(slide: PaperSlide, said: Mapping[str, str]) -> list[str]:
    return [
        typst_text(
            f"{person.name or slide.label}: {said['uncountable']}. {person.numbers.not_countable}"
        )
        + " \\"
        for person in slide.people
        if person.numbers.not_countable is not None
    ]


def shared_lines(paper: CountPaper, said: Mapping[str, str]) -> list[str]:
    rows = [
        [
            slide.label,
            *number_cells(person, said),
            said["done"] if slide.submitted else said["open"],
        ]
        for slide in paper.slides
        for person in slide.people
    ]
    lines = [f"#report-section([{typst_text(said['slides'])}], capitals: false)"]
    if rows:
        lines += table_lines([said["slide"], *number_header(said), said["status"]], rows)
    for slide in paper.slides:
        lines += ["", *reason_lines(slide, said)]
        if slide.note is not None:
            lines.append(typst_text(f"{slide.label}: {said[slide.note]}") + " \\")
    return lines


def own_lines(paper: CountPaper, said: Mapping[str, str]) -> list[str]:
    lines: list[str] = []
    for slide in paper.slides:
        lines += ["", f"#report-section([{typst_text(slide.label)}], capitals: false)"]
        if slide.note is not None:
            lines.append(typst_text(said[slide.note]))
            continue
        lines += table_lines(
            [said["person"], *number_header(said)],
            [[person.name, *number_cells(person, said)] for person in slide.people],
        )
        lines += ["", *reason_lines(slide, said)]
        mean = share_text(slide.mean)
        if mean is not None:
            spread = range_text(slide.lowest, slide.highest)
            told = f"{said['mean']}: {mean}" + (f". {said['spread']}: {spread}" if spread else "")
            lines += ["", typst_text(told)]
        if slide.pairs:
            rows = [
                [name, said[key], *pair_cells(numbers, said)]
                for pair in slide.pairs
                for name, key, numbers in (
                    (f"{pair.first}, {pair.second}", "doubtful", pair.doubtful),
                    ("", "whole", pair.all),
                )
            ]
            header = ("pair", "which", "cells", "same", "kappa", "kappa_cells")
            lines += [
                "",
                f"#strong[{typst_text(said['agreement'])}]",
                "",
                *table_lines([said[key] for key in header], rows),
            ]
    return lines


def rendered_count(
    paper: CountPaper,
    head: PaperHead,
    version: Version,
    form: ReportFormat,
    locale: Locale,
    zone: ZoneInfo | None,
) -> RenderedReport:
    said = translated(MESSAGES, locale)
    own = paper.way is CountWay.OWN
    done = head.last is not None
    meta = [
        (said["project"], head.project),
        (said["task"], f"{head.code} {head.task}"),
        (said["how"], said["own"] if own else said["together"]),
        *([(said["inside"], ", ".join(paper.inside))] if paper.inside else []),
        *(
            [(said["last"], day(head.last.astimezone(zone or UTC).date(), locale))]
            if head.last is not None
            else []
        ),
    ]
    submitted = sum(slide.submitted for slide in paper.slides)
    progress = f"{said['submitted']}: {submitted} / {len(paper.slides)}"
    reading = ("reading_share", "reading_cutoff", "reading_few", *(("reading_own",) if own else ()))
    lines = [
        LAYOUT,
        f'#set page(paper: "{"us-letter" if form.paper == "letter" else "a4"}", '
        f"flipped: {'true' if form.orientation == 'landscape' else 'false'}, "
        'margin: report-margin, numbering: "1 / 1")',
        "#set text(size: 9pt)",
        "",
        f"#report-head([{typst_text(said['title'])}], (), "
        f"[{typst_text(said['all'] if done else said['some'])}], [{typst_text(progress)}])",
        "#report-meta((",
        *(f"  ([{typst_text(label)}], [{typst_text(value)}])," for label, value in meta),
        "))",
        f"#report-small([{typst_text(said['checksum'] + ': ' + version.checksum)}])",
        *(["", typst_text(said["sample"])] if head.sample else []),
        "",
        *(own_lines(paper, said) if own else shared_lines(paper, said)),
        "",
        f"#report-section([{typst_text(said['reading'])}], capitals: false)",
        *(line for key in reading for line in (typst_text(said[key]), "")),
    ]
    return RenderedReport(
        locale=locale,
        source="\n".join(lines),
        inputs={"locale": str(locale), "messages": json.dumps(dict(said), ensure_ascii=False)},
        pages=(ReportPage(),),
        format=form,
    )


async def count_paper(
    connection: AsyncConnection,
    principal: Principal,
    task: Any,
    results: ResultStore,
    locale: Locale,
    zone: ZoneInfo | None = None,
) -> tuple[RenderedReport, Version]:
    paper, head = await paper_of_count(connection, principal, task, results)
    version = Version(number=1, checksum=checksum_of(paper), signed_at=head.last)
    _, form = await task_layout(connection, task)
    return rendered_count(paper, head, version, form, locale, zone), version
