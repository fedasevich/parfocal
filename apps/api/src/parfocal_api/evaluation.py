import asyncio
import json
import statistics
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import Float, Uuid, func, select, text
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.beside_the_loop import with_objects
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.disagreements import choice_value
from parfocal_api.display_settings import TaskDisplaySettings, display_of
from parfocal_api.drawn_sources import drawn_task_slides, reviews_ai
from parfocal_api.evaluation_rates import IntervalOut, RateOut, interval_out, rate
from parfocal_api.evaluation_scores import (
    SCORES_MEANING,
    ScoreQuality,
    object_totals,
    score_quality,
)
from parfocal_api.opinions import form_of
from parfocal_api.outlines_in_force import Facts, Key, Redraw, left_of, swallowed, task_facts
from parfocal_api.permissions import Permission, require
from parfocal_api.problems import ForbiddenError
from parfocal_api.queue_rulings import Rulings, rulings_in_force
from parfocal_api.review_locks import answers_in_force, drawn_in_force
from parfocal_api.review_order import Results, read_chunk
from parfocal_api.review_tasks import readable_task
from parfocal_api.reviewed_layer import KINDS
from parfocal_api.shared_reads import Later, ready, shared_reads
from parfocal_api.tables import (
    DecisionStyle,
    DecisionValue,
    ResultSource,
    TaskScope,
    annotations,
    opinions,
    project_classes,
    projects,
    result_chunks,
    result_objects,
    result_set_classes,
    result_sets,
    review_decisions,
    review_order,
    review_task_slides,
)
from parfocal_api.task_kinds import review_only
from parfocal_common import evaluation as engine
from parfocal_common.agreement import BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED, Interval
from parfocal_common.result_store import ResultStore
from parfocal_common.review_order import unpack

UNCLASSIFIED = "unclassified"
REGION_SCOPES = {TaskScope.ALL_REGIONS, TaskScope.INSIDE_ROIS}
CELL_PIXELS = 16.0
CELL_MICRONS = 4.0


COUNTING_RULES = 5
PARALLEL_CHUNK_READS = 16


class ClassMetrics(BaseModel):
    kind: str
    class_name: str
    true_positives: int
    false_positives: int
    false_negatives: int
    unsure: int
    undecided: int
    precision: RateOut
    sensitivity: RateOut
    f1: float | None = None
    f1_interval: IntervalOut | None = None


class KappaOut(BaseModel):
    first: uuid.UUID
    second: uuid.UUID
    value: float | None
    objects: int
    interval: IntervalOut | None = None


class OpinionOut(BaseModel):
    key: str
    count: int
    mean: float | None
    spread: float | None
    counts: dict[str, int]
    texts: list[str]
    alpha: float | None = None
    alpha_interval: IntervalOut | None = None


class DecisionCounts(BaseModel):
    style: DecisionStyle
    counts_as: list[DecisionValue]
    counted: dict[DecisionValue, int]
    answers: dict[str, int]


class PresetUse(BaseModel):
    user_id: uuid.UUID
    preset: str | None
    objects: int


class Evaluation(BaseModel):
    task_id: uuid.UUID
    sample: bool
    rules: int = 1
    ai_result: bool = True
    decisions: DecisionCounts
    classes: list[ClassMetrics]
    overall: list[ClassMetrics]
    dice: dict[str, RateOut]
    overall_dice: RateOut | None = None
    kappa: list[KappaOut]
    mean_kappa: float | None
    mean_kappa_interval: IntervalOut | None = None
    fleiss_kappa: float | None
    fleiss_kappa_interval: IntervalOut | None = None
    krippendorff_alpha: float | None = None
    krippendorff_alpha_interval: IntervalOut | None = None
    weighted_kappa: list[KappaOut] = []
    mean_weighted_kappa: float | None = None
    mean_weighted_kappa_interval: IntervalOut | None = None
    certainty_alpha: float | None = None
    certainty_alpha_interval: IntervalOut | None = None
    bootstrap_seed: int = BOOTSTRAP_SEED
    bootstrap_resamples: int = BOOTSTRAP_RESAMPLES
    cell_agreement_with_ai: RateOut
    cell_agreement_between_reviewers: RateOut
    reasons: list[tuple[str, int]]
    opinions: list[OpinionOut]
    display: TaskDisplaySettings
    presets: list[PresetUse]
    scores: ScoreQuality | None = Field(default=None, description=SCORES_MEANING)


class EvaluationHiddenError(ForbiddenError):
    code = "evaluation-hidden"
    title = "Reviewers do not see the evaluation"


router = APIRouter(prefix="/api/review-tasks/{task_id}/evaluation", tags=["review-tasks"])


def metrics(
    kind: str, class_name: str, counts: engine.Counts, f1_interval: Interval | None = None
) -> ClassMetrics:
    return ClassMetrics(
        kind=kind,
        class_name=class_name,
        true_positives=counts.true_positives,
        false_positives=counts.false_positives,
        false_negatives=counts.false_negatives,
        unsure=counts.unsure,
        undecided=counts.undecided,
        precision=rate(counts.precision),
        sensitivity=rate(counts.sensitivity),
        f1=counts.f1,
        f1_interval=interval_out(f1_interval),
    )


async def class_names(connection: AsyncConnection, project_id: uuid.UUID) -> dict[uuid.UUID, str]:
    rows = await connection.execute(
        select(project_classes.c.id, project_classes.c.name).where(
            project_classes.c.project_id == project_id
        )
    )
    return {row.id: row.name for row in rows}


async def region_rows(connection: AsyncConnection, task_id: uuid.UUID) -> Sequence[Any]:
    rows = await connection.execute(
        select(
            review_task_slides.c.slide_id,
            result_objects.c.kind,
            result_objects.c.number,
            result_objects.c.score,
            result_set_classes.c.class_id,
            result_set_classes.c.source_name,
            result_sets.c.source,
        )
        .join(result_objects, result_objects.c.result_set_id == review_task_slides.c.result_set_id)
        .outerjoin(result_sets, result_sets.c.id == review_task_slides.c.result_set_id)
        .outerjoin(
            result_set_classes,
            (result_set_classes.c.result_set_id == result_objects.c.result_set_id)
            & (result_set_classes.c.position == result_objects.c.class_index),
        )
        .where(review_task_slides.c.task_id == task_id, result_objects.c.kind == "region")
    )
    return rows.all()


def class_name_of(row: Any, names: dict[uuid.UUID, str]) -> str:
    source = row.source_name or UNCLASSIFIED
    return names.get(row.class_id, source) if row.class_id else source


def classes_of_regions(
    rows: Sequence[Any], names: dict[uuid.UUID, str]
) -> dict[tuple[uuid.UUID, int], str]:
    return {(row.slide_id, row.number): class_name_of(row, names) for row in rows}


def scores_of_regions(rows: Sequence[Any]) -> dict[tuple[uuid.UUID, str, int], int]:
    return {
        (row.slide_id, row.kind, row.number): row.score
        for row in rows
        if row.score is not None and row.source != ResultSource.DRAWN
    }


@dataclass(frozen=True)
class CellCall:
    class_name: str
    score: int | None


async def cell_class_rows(connection: AsyncConnection, task_id: uuid.UUID) -> Sequence[Any]:
    rows = await connection.execute(
        select(
            review_task_slides.c.slide_id,
            review_task_slides.c.result_set_id,
            result_set_classes.c.position,
            result_set_classes.c.class_id,
            result_set_classes.c.source_name,
        )
        .outerjoin(
            result_set_classes,
            result_set_classes.c.result_set_id == review_task_slides.c.result_set_id,
        )
        .where(review_task_slides.c.task_id == task_id)
    )
    return rows.all()


async def cell_calls(
    connection: AsyncConnection,
    store: ResultStore,
    class_rows: Sequence[Any],
    names: dict[uuid.UUID, str],
    cells: set[tuple[uuid.UUID, int]],
) -> dict[tuple[uuid.UUID, str, int], CellCall]:
    found: dict[tuple[uuid.UUID, str, int], CellCall] = {}
    if not cells:
        return found
    wanted: dict[uuid.UUID, set[int]] = {}
    for slide_id, number in cells:
        wanted.setdefault(slide_id, set()).add(number)
    slide_of: dict[uuid.UUID, uuid.UUID] = {}
    by_position: dict[uuid.UUID, dict[int, str]] = {}
    for row in class_rows:
        if row.slide_id not in wanted or row.result_set_id is None:
            continue
        slide_of[row.result_set_id] = row.slide_id
        if row.position is not None:
            named = by_position.setdefault(row.result_set_id, {})
            named[row.position] = class_name_of(row, names)
    chunks = await connection.execute(
        select(result_chunks.c.result_set_id, result_chunks.c.object_key)
        .where(result_chunks.c.result_set_id.in_(slide_of))
        .order_by(result_chunks.c.result_set_id, result_chunks.c.chunk)
    )
    gate = asyncio.Semaphore(PARALLEL_CHUNK_READS)

    async def read_classes(set_id: uuid.UUID, key: str) -> None:
        slide_id = slide_of[set_id]
        async with gate:
            if not wanted[slide_id]:
                return
            chunk = await read_chunk(store, key)
        named = by_position.get(set_id, {})
        for number, position, score in zip(chunk.numbers, chunk.classes, chunk.scores, strict=True):
            if number in wanted[slide_id]:
                found[(slide_id, "cell", int(number))] = CellCall(
                    named.get(int(position), UNCLASSIFIED), int(score) or None
                )
                wanted[slide_id].discard(number)

    await asyncio.gather(*(read_classes(set_id, key) for set_id, key in chunks.all()))
    return found


async def region_classes(
    connection: AsyncConnection, task_id: uuid.UUID, names: dict[uuid.UUID, str]
) -> dict[tuple[uuid.UUID, int], str]:
    return classes_of_regions(await region_rows(connection, task_id), names)


async def scoped_keys(
    connection: AsyncConnection, task_id: uuid.UUID
) -> set[tuple[uuid.UUID, str, int]]:
    rows = await connection.execute(
        select(review_order.c.slide_id, review_order.c.objects).where(
            review_order.c.task_id == task_id
        )
    )
    return {
        (row.slide_id, KINDS[letter].value, number)
        for row in rows
        for letter, number in unpack(bytes(row.objects))
    }


async def ai_objects(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    project_names: Later[dict[uuid.UUID, str]],
    store: ResultStore | None = None,
    rulings: Later[Rulings] | None = None,
    regions: Later[Sequence[Any]] | None = None,
) -> list[engine.AiObject]:
    async with shared_reads(connection) as reads:
        shared = reads.connection
        found: Later[Sequence[Any]] = (
            reads.start(region_rows(shared, task_id)) if regions is None else regions
        )
        ruled: Later[Rulings] = (
            reads.start(rulings_in_force(shared, task_id)) if rulings is None else rulings
        )
        given = reads.start(
            shared.execute(
                select(review_decisions).where(
                    review_decisions.c.task_id == task_id, answers_in_force(review_decisions)
                )
            )
        )
        scoped = reads.start(scoped_keys(shared, task_id))
        cell_classes = None if store is None else reads.start(cell_class_rows(shared, task_id))
        answers = (await given).all()
        in_task = await scoped
        every_key = in_task | {(row.slide_id, row.kind, row.number) for row in answers}
        names = await ready(project_names)
        calls: dict[tuple[uuid.UUID, str, int], CellCall] = {}
        if store is not None and cell_classes is not None:
            cells = {(slide, number) for slide, kind, number in every_key if kind == "cell"}
            calls = await cell_calls(shared, store, await cell_classes, names, cells)
        region_found: Sequence[Any] = await ready(found)
        in_force: Rulings = await ready(ruled)
    return await with_objects(
        len(every_key),
        judged_objects,
        answers,
        every_key,
        names,
        calls,
        region_found,
        in_force,
        store is not None,
    )


def judged_objects(
    answers: Sequence[Any],
    every_key: set[tuple[uuid.UUID, str, int]],
    names: dict[uuid.UUID, str],
    calls: dict[tuple[uuid.UUID, str, int], CellCall],
    region_found: Sequence[Any],
    in_force: Rulings,
    with_scores: bool,
) -> list[engine.AiObject]:
    classes = {
        (slide_id, "region", number): name
        for (slide_id, number), name in classes_of_regions(region_found, names).items()
    }
    scores = scores_of_regions(region_found) if with_scores else {}
    decisions = {key: choice_value(row) for key, row in in_force.items()}
    decided_classes = {
        key: names.get(class_id)
        for key, row in in_force.items()
        if (class_id := row.kept_class_id or row.answer_class_id) is not None
    }
    grouped: dict[tuple[uuid.UUID, str, int], dict[str, engine.ReviewDecision]] = {}
    for row in answers:
        grouped.setdefault((row.slide_id, row.kind, row.number), {})[str(row.user_id)] = (
            engine.ReviewDecision(
                row.value,
                tuple(row.reasons),
                names.get(picked)
                if (picked := row.reason_class_id or row.answer_class_id)
                else None,
                row.answer if row.style == DecisionStyle.CERTAINTY else None,
            )
        )
    for key, call in calls.items():
        classes[key] = call.class_name
        if call.score is not None:
            scores[key] = call.score
    every = sorted(every_key, key=str)
    return [
        engine.AiObject(
            slide=str(slide_id),
            kind=kind,
            number=number,
            class_name=classes.get((slide_id, kind, number), UNCLASSIFIED),
            decisions=given,
            decision=decisions.get((slide_id, kind, number)),
            decided_class=decided_classes.get((slide_id, kind, number)),
            score=scores.get((slide_id, kind, number)),
        )
        for slide_id, kind, number in every
        for given in [grouped.get((slide_id, kind, number), {})]
    ]


OVERLAPPING = (
    "a.kind = 'region' AND ST_Intersects(a.geometry, b.geometry) "
    "AND ST_Area(ST_Intersection(a.geometry, b.geometry)) "
    ">= 0.5 * ST_Area(ST_Union(a.geometry, b.geometry))"
)
SAME_ADDED = text(
    "SELECT a.id AS first, b.id AS second, "
    "a.created_by_user_id AS first_by, b.created_by_user_id AS second_by, "
    f"CASE WHEN {OVERLAPPING} THEN 1 - ST_Area(ST_Intersection(a.geometry, b.geometry)) "
    "/ NULLIF(ST_Area(ST_Union(a.geometry, b.geometry)), 0) "
    "ELSE ST_Distance(ST_Centroid(a.geometry), ST_Centroid(b.geometry)) END AS apart "
    "FROM annotations a JOIN annotations b "
    "ON a.slide_id = b.slide_id AND a.kind = b.kind AND a.id < b.id "
    "AND a.created_by_user_id IS DISTINCT FROM b.created_by_user_id "
    "AND a.class_id IS NOT DISTINCT FROM b.class_id "
    "JOIN slides s ON s.id = a.slide_id "
    "WHERE a.task_id = :task_id AND b.task_id = :task_id "
    "AND a.deleted_at IS NULL AND b.deleted_at IS NULL "
    f"AND (({OVERLAPPING}) "
    "OR (a.kind = 'cell' AND ST_DWithin(ST_Centroid(a.geometry), ST_Centroid(b.geometry), "
    "COALESCE(:microns / NULLIF(s.mpp_x, 0), :pixels))))"
).columns(first=Uuid, second=Uuid, first_by=Uuid, second_by=Uuid, apart=Float)


async def same_added(connection: AsyncConnection, task_id: uuid.UUID) -> Sequence[Any]:
    given = {"task_id": task_id, "microns": CELL_MICRONS, "pixels": CELL_PIXELS}
    return (await connection.execute(SAME_ADDED, given)).all()


async def first_of_each_match(
    connection: AsyncConnection, task_id: uuid.UUID, in_order: list[uuid.UUID]
) -> set[uuid.UUID]:
    return first_of_each(await same_added(connection, task_id), in_order)


def first_of_each(same: Sequence[Any], in_order: list[uuid.UUID]) -> set[uuid.UUID]:
    rank = {identifier: position for position, identifier in enumerate(in_order)}
    group = {identifier: [identifier] for identifier in in_order}
    drawn_by: dict[uuid.UUID, uuid.UUID | None] = {}
    matches: list[tuple[float, int, int]] = []
    for row in same:
        if row.first in rank and row.second in rank:
            drawn_by |= {row.first: row.first_by, row.second: row.second_by}
            earlier, later = sorted((rank[row.first], rank[row.second]))
            matches.append((round(row.apart or 0.0, 9), earlier, later))
    for _, earlier, later in sorted(matches):
        one, other = group[in_order[earlier]], group[in_order[later]]
        if {drawn_by[item] for item in one} & {drawn_by[item] for item in other}:
            continue
        joined = [*one, *other]
        for item in joined:
            group[item] = joined
    return {min(items, key=rank.__getitem__) for items in group.values()}


async def added_objects(
    connection: AsyncConnection, task_id: uuid.UUID, project_names: Later[dict[uuid.UUID, str]]
) -> tuple[list[engine.Added], dict[tuple[uuid.UUID, str], list[uuid.UUID]]]:
    async with shared_reads(connection) as reads:
        listed = reads.start(
            reads.connection.execute(
                select(
                    annotations.c.id,
                    annotations.c.slide_id,
                    annotations.c.kind,
                    annotations.c.class_id,
                )
                .where(
                    annotations.c.task_id == task_id,
                    annotations.c.deleted_at.is_(None),
                    annotations.c.kind.in_(["region", "cell"]),
                    drawn_in_force(),
                )
                .order_by(annotations.c.created_at, annotations.c.id)
            )
        )
        same = reads.start(same_added(reads.connection, task_id))
        names = await ready(project_names)
    rows = listed.result().all()
    roots = first_of_each(same.result(), [row.id for row in rows])
    kept = [row for row in rows if row.id in roots]
    region_ids: dict[tuple[uuid.UUID, str], list[uuid.UUID]] = {}
    for row in kept:
        if row.kind == "region":
            name = names.get(row.class_id, UNCLASSIFIED) if row.class_id else UNCLASSIFIED
            region_ids.setdefault((row.slide_id, name), []).append(row.id)
    return [
        engine.Added(
            str(row.slide_id),
            row.kind,
            names.get(row.class_id, UNCLASSIFIED) if row.class_id else UNCLASSIFIED,
        )
        for row in kept
    ], region_ids


AREAS = text(
    "SELECT asked.place, one.ai, one.consensus, one.overlap "
    "FROM jsonb_to_recordset(CAST(:asked AS jsonb)) AS asked(place integer, set_id uuid, "
    "ai_numbers integer[], whole_numbers integer[], shapes text[], added_ids uuid[]) "
    "CROSS JOIN LATERAL ("
    "WITH ai AS (SELECT ST_Union(geometry) AS g FROM result_objects "
    "WHERE result_set_id = asked.set_id AND kind = 'region' "
    "AND number = ANY(asked.ai_numbers)), "
    "agreed AS (SELECT geometry AS g FROM result_objects "
    "WHERE result_set_id = asked.set_id AND kind = 'region' "
    "AND number = ANY(asked.whole_numbers) "
    "UNION ALL SELECT ST_SetSRID(ST_GeomFromGeoJSON(drawn.shape), 0) "
    "FROM unnest(asked.shapes) AS drawn(shape)), "
    "added AS (SELECT geometry AS g FROM annotations WHERE id = ANY(asked.added_ids)), "
    "consensus AS (SELECT ST_Union(g) AS g FROM (SELECT g FROM agreed UNION ALL "
    "SELECT g FROM added) AS parts) "
    "SELECT COALESCE(ST_Area(ai.g), 0) AS ai, COALESCE(ST_Area(consensus.g), 0) AS consensus, "
    "COALESCE(ST_Area(ST_Intersection(ai.g, consensus.g)), 0) AS overlap FROM ai, consensus"
    ") AS one"
)


@dataclass(frozen=True)
class AreaParts:
    set_id: uuid.UUID | None
    ai_numbers: Sequence[int]
    whole_numbers: Sequence[int]
    shapes: Sequence[str]
    added_ids: Sequence[uuid.UUID]


async def measured_areas(connection: AsyncConnection, asked: Sequence[AreaParts]) -> list[Any]:
    if not asked:
        return []
    listed = [
        {
            "place": place,
            "set_id": None if parts.set_id is None else str(parts.set_id),
            "ai_numbers": list(parts.ai_numbers),
            "whole_numbers": list(parts.whole_numbers),
            "shapes": list(parts.shapes),
            "added_ids": [str(added) for added in parts.added_ids],
        }
        for place, parts in enumerate(asked)
    ]
    rows = await connection.execute(AREAS, {"asked": json.dumps(listed)})
    return sorted(rows, key=lambda row: int(row.place))


def outlines_agreed(
    classes: dict[tuple[uuid.UUID, int], str],
    agreed: set[tuple[uuid.UUID, int]],
    names: dict[uuid.UUID, str],
    facts: dict[uuid.UUID, Facts],
) -> tuple[dict[tuple[uuid.UUID, str], list[int]], dict[tuple[uuid.UUID, str], list[str]]]:
    whole: dict[tuple[uuid.UUID, str], list[int]] = {}
    shapes: dict[tuple[uuid.UUID, str], list[str]] = {}
    drawings: dict[uuid.UUID, dict[Key, Redraw]] = {}
    for on_slide, number in agreed:
        if drawing := facts[on_slide].agreed_drawing(("region", number)):
            drawings.setdefault(on_slide, {})[("region", number)] = drawing
    gone = {slide: swallowed(facts[slide].merges, drawn) for slide, drawn in drawings.items()}
    for on_slide, number in sorted(agreed, key=str):
        if (number, "") in gone.get(on_slide, set()):
            continue
        ai_class = classes[(on_slide, number)]
        drawing = drawings.get(on_slide, {}).get(("region", number))
        if drawing is None:
            whole.setdefault((on_slide, ai_class), []).append(number)
        elif drawing.parts:
            for part in left_of(number, drawing, gone[on_slide]):
                name = names.get(part.class_id, ai_class) if part.class_id else ai_class
                shapes.setdefault((on_slide, name), []).append(part.geometry)
        elif drawing.geometry is not None:
            shapes.setdefault((on_slide, ai_class), []).append(drawing.geometry)
    return whole, shapes


def has_regions(task: Any) -> bool:
    return bool({task.scope, *(part["kind"] for part in task.extra_scopes)} & REGION_SCOPES)


async def region_areas(
    connection: AsyncConnection,
    objects: list[engine.AiObject],
    added_regions: dict[tuple[uuid.UUID, str], list[uuid.UUID]],
    names: dict[uuid.UUID, str],
    sets: dict[uuid.UUID, uuid.UUID | None],
    regions: Sequence[Any],
    facts: dict[uuid.UUID, Facts],
) -> list[engine.Areas]:
    every_region = classes_of_regions(regions, names)
    asked = {(uuid.UUID(item.slide), item.number) for item in objects if item.kind == "region"}
    if every_region and not asked:
        return []
    outcomes = {
        (uuid.UUID(item.slide), item.number): engine.consensus(item)
        for item in objects
        if item.kind == "region"
    }
    settled = {engine.Consensus.AGREE, engine.Consensus.DISAGREE}
    classes = {key: name for key, name in every_region.items() if outcomes.get(key) in settled}
    agreed = {key for key, outcome in outcomes.items() if outcome is engine.Consensus.AGREE}
    whole_numbers, shapes = outlines_agreed(classes, agreed, names, facts)
    keys = {(slide, name) for (slide, _), name in classes.items()} | {*added_regions, *shapes}
    listed = sorted(keys, key=str)
    ai_numbers: dict[tuple[uuid.UUID, str], list[int]] = {}
    for (slide_id, number), name in classes.items():
        ai_numbers.setdefault((slide_id, name), []).append(number)
    rows = await measured_areas(
        connection,
        [
            AreaParts(
                sets[key[0]],
                ai_numbers.get(key, []),
                whole_numbers.get(key, []),
                shapes.get(key, []),
                added_regions.get(key, []),
            )
            for key in listed
        ],
    )
    return [
        engine.Areas(str(slide_id), name, row.ai, row.consensus, row.overlap)
        for (slide_id, name), row in zip(listed, rows, strict=True)
    ]


async def opinion_summaries(
    connection: AsyncConnection, task_id: uuid.UUID, placed: Later[dict[uuid.UUID, Any]]
) -> list[OpinionOut]:
    async with shared_reads(connection) as reads:
        form = reads.start(form_of(reads.connection, task_id))
        given = reads.start(
            reads.connection.execute(
                select(opinions.c.slide_id, opinions.c.answers)
                .where(opinions.c.task_id == task_id, answers_in_force(opinions))
                .order_by(opinions.c.slide_id, opinions.c.user_id)
            )
        )
        slide_ids = [str(slide_id) for slide_id in await ready(placed)]
    _, questions = form.result()
    rows = given.result().all()
    stored = [row.answers for row in rows]
    by_slide: dict[str, list[dict[str, Any]]] = {slide: [] for slide in slide_ids}
    for row in rows:
        by_slide.setdefault(str(row.slide_id), []).append(row.answers)
    ordered = [by_slide[slide] for slide in sorted(by_slide)]
    out: list[OpinionOut] = []
    for question in questions:
        slides = [[answers.get(question.key) for answers in given] for given in ordered]
        summary = engine.summarise(
            engine.Opinion(
                question.key, question.kind, [answers.get(question.key) for answers in stored]
            )
        )
        out.append(
            OpinionOut(
                key=summary.key,
                count=summary.count,
                mean=summary.mean,
                spread=summary.spread,
                counts=dict(summary.counts),
                texts=list(summary.texts),
                alpha=engine.opinion_alpha(question.kind, slides),
                alpha_interval=interval_out(engine.opinion_alpha_interval(question.kind, slides)),
            )
        )
    return out


async def decision_counts(
    connection: AsyncConnection, task: Any, project_names: Later[dict[uuid.UUID, str]]
) -> DecisionCounts:
    counted = dict.fromkeys(DecisionValue, 0)
    answers: dict[str, int] = {}
    rows = await connection.execute(
        select(
            review_decisions.c.value,
            review_decisions.c.answer,
            review_decisions.c.answer_class_id,
            func.count(),
        )
        .where(review_decisions.c.task_id == task.id, answers_in_force(review_decisions))
        .group_by(
            review_decisions.c.value, review_decisions.c.answer, review_decisions.c.answer_class_id
        )
    )
    names = await ready(project_names)
    for value, answer, class_id, count in rows:
        counted[DecisionValue(value)] += count
        key = names.get(class_id, UNCLASSIFIED) if class_id is not None else answer
        answers[key] = answers.get(key, 0) + count
    return DecisionCounts(
        style=DecisionStyle(task.decision_style),
        counts_as=[DecisionValue(value) for value in task.counts_as],
        counted=counted,
        answers=dict(sorted(answers.items())),
    )


async def preset_uses(connection: AsyncConnection, task_id: uuid.UUID) -> list[PresetUse]:
    rows = await connection.execute(
        select(review_decisions.c.user_id, review_decisions.c.preset, func.count())
        .where(review_decisions.c.task_id == task_id, answers_in_force(review_decisions))
        .group_by(review_decisions.c.user_id, review_decisions.c.preset)
    )
    found = [PresetUse(user_id=user, preset=preset, objects=count) for user, preset, count in rows]
    return sorted(found, key=lambda use: (str(use.user_id), use.preset or ""))


def kappa_out(pairs: list[engine.Kappa]) -> list[KappaOut]:
    return [
        KappaOut(
            first=uuid.UUID(pair.first),
            second=uuid.UUID(pair.second),
            value=pair.value,
            objects=pair.objects,
            interval=interval_out(pair.interval),
        )
        for pair in pairs
    ]


def mean_of(pairs: list[engine.Kappa]) -> float | None:
    known = [pair.value for pair in pairs if pair.value is not None]
    return statistics.fmean(known) if known else None


def fleiss_of(objects: list[engine.AiObject]) -> float | None:
    return engine.decision_fleiss(objects)


@router.get("", operation_id="getTaskEvaluation", **require(Permission.SEE_SLIDES))
async def get_task_evaluation(
    task_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> Evaluation:
    task, whole = await readable_task(connection, principal, task_id)
    review_only(task.kind)
    if not whole:
        raise EvaluationHiddenError
    from parfocal_api.evaluation_exports import evaluation_shown

    return await evaluation_shown(connection, task, results)


def worked_out(
    objects: list[engine.AiObject],
    added: list[engine.Added],
    areas: list[engine.Areas],
    slide_ids: list[str],
) -> dict[str, Any]:
    table = engine.confusion(objects, added)
    f1_by_class, f1_by_kind = engine.f1_intervals(objects, added, slides=slide_ids)
    pairs = engine.pairwise_kappa(objects, slides=slide_ids)
    weighted = engine.pairwise_weighted_kappa(objects, slides=slide_ids)
    with_ai, between = engine.cell_agreement(objects)
    return {
        "classes": [
            metrics(kind, name, counts, f1_by_class.get((kind, name)))
            for (kind, name), counts in sorted(table.items())
        ],
        "overall": [
            metrics(kind, "all", engine.overall(table, kind), f1_by_kind.get(kind))
            for kind in ("region", "cell")
        ],
        "dice": {name: rate(found) for name, found in engine.mean_dice(areas).items()},
        "overall_dice": rate(engine.overall_dice(areas)),
        "kappa": kappa_out(pairs),
        "mean_kappa": mean_of(pairs),
        "mean_kappa_interval": interval_out(engine.mean_kappa_interval(objects, slides=slide_ids)),
        "fleiss_kappa": fleiss_of(objects),
        "fleiss_kappa_interval": interval_out(
            engine.decision_fleiss_interval(objects, slides=slide_ids)
        ),
        "krippendorff_alpha": engine.decision_alpha(objects),
        "krippendorff_alpha_interval": interval_out(
            engine.decision_alpha_interval(objects, slides=slide_ids)
        ),
        "weighted_kappa": kappa_out(weighted),
        "mean_weighted_kappa": mean_of(weighted),
        "mean_weighted_kappa_interval": interval_out(
            engine.mean_weighted_kappa_interval(objects, slides=slide_ids)
        ),
        "certainty_alpha": engine.answer_alpha(objects),
        "certainty_alpha_interval": interval_out(
            engine.answer_alpha_interval(objects, slides=slide_ids)
        ),
        "cell_agreement_with_ai": rate(with_ai),
        "cell_agreement_between_reviewers": rate(between),
        "reasons": engine.reasons(objects),
    }


async def sets_of_slides(
    connection: AsyncConnection, task_id: uuid.UUID
) -> dict[uuid.UUID, uuid.UUID | None]:
    rows = await connection.execute(
        select(review_task_slides.c.slide_id, review_task_slides.c.result_set_id)
        .where(review_task_slides.c.task_id == task_id)
        .order_by(review_task_slides.c.slide_id)
    )
    return {row.slide_id: row.result_set_id for row in rows}


async def evaluate(connection: AsyncConnection, task: Any, store: ResultStore | None) -> Evaluation:
    task_id = task.id
    with_regions = has_regions(task)
    async with shared_reads(connection) as reads:
        shared = reads.connection
        placed = reads.start(sets_of_slides(shared, task_id))
        named = reads.start(class_names(shared, task.project_id))
        rulings = reads.start(rulings_in_force(shared, task_id))
        regions = reads.start(region_rows(shared, task_id))
        judged = reads.start(ai_objects(shared, task_id, named, store, rulings, regions))
        added_found = reads.start(added_objects(shared, task_id, named))
        facts = (
            reads.start(task_facts(shared, task_id, rulings, kind="region"))
            if with_regions
            else None
        )
        sample = reads.start(
            shared.scalar(select(projects.c.sample).where(projects.c.id == task.project_id))
        )
        ai_result = reads.start(reviews_ai(shared, task_id))
        decisions = reads.start(decision_counts(shared, task, named))
        summaries = reads.start(opinion_summaries(shared, task_id, placed))
        presets = reads.start(preset_uses(shared, task_id))
        found_by_hand = reads.start(drawn_task_slides(shared, [task_id]))
        totals = reads.start(object_totals(shared, task_id))
    objects = judged.result()
    added, added_regions = added_found.result()
    areas = (
        []
        if facts is None
        else await region_areas(
            connection,
            objects,
            added_regions,
            named.result(),
            placed.result(),
            regions.result(),
            facts.result(),
        )
    )
    slide_ids = [str(slide_id) for slide_id in placed.result()]
    numbers = await asyncio.to_thread(worked_out, objects, added, areas, slide_ids)
    scores = await with_objects(
        len(objects) + len(added),
        score_quality,
        totals.result(),
        found_by_hand.result(),
        objects,
        added,
    )
    return Evaluation(
        task_id=task_id,
        sample=bool(sample.result()),
        rules=COUNTING_RULES,
        ai_result=ai_result.result(),
        decisions=decisions.result(),
        **numbers,
        opinions=summaries.result(),
        display=display_of(task.display),
        presets=presets.result(),
        scores=scores,
    )
