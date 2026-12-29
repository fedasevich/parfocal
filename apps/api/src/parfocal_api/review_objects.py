import uuid
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import Float, Text, and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotate_layer import TOP_SCORE
from parfocal_api.annotations import code_of as added_code
from parfocal_api.beside_the_loop import with_chunk, with_objects
from parfocal_api.blinding import AiShown, ai_hidden_on, ai_shown_on, sees_reviewer, user_of
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.display import reviewed_task, usable_on
from parfocal_api.display_settings import FIELD_OF, display_of
from parfocal_api.drawn_sources import Drawer, drawers_of
from parfocal_api.outlines import cell_shape, outline_in, parsed, whole_in
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal
from parfocal_api.result_membership import cells_of, stored_chunk
from parfocal_api.review_order import Results, order_wait, temperatures_of
from parfocal_api.review_tasks import code_of
from parfocal_api.reviewed_layer import absorbed_regions, review_slide, task_slide
from parfocal_api.shared_reads import shared_reads
from parfocal_api.tables import (
    AnnotationKind,
    DrawingTool,
    annotations,
    display_presets,
    folders,
    project_classes,
    result_chunks,
    result_objects,
    result_set_classes,
    review_assignments,
    review_decisions,
    review_order,
    slides,
)
from parfocal_common.chunk_store import Cell
from parfocal_common.object_ids import Letter, ObjectId
from parfocal_common.result_store import ResultStore
from parfocal_common.review_order import (
    UNCALIBRATED,
    calibrated_shares,
    certainty_of,
    unpack,
)

CLAIM_HIDDEN = (
    "The AI's class stays hidden from this reviewer until they submit the slide. Each object then "
    "has an empty class name and no score, except for a person who reads the whole project."
)

type ObjectKey = tuple[Letter, int]
type SettingValue = str | float | bool


class SlideFacts(BaseModel):
    label: str
    folder_name: str | None
    stain: str
    width: int | None
    height: int | None


class ClassShare(BaseModel):
    class_name: str
    probability: float = Field(ge=0, le=1)


class ReviewObject(BaseModel):
    object: str
    kind: Literal["region", "cell"]
    number: int
    class_name: str
    score: float | None = Field(ge=0, le=1)
    size_mm: float | None
    other_class: str | None
    probabilities: list[ClassShare] | None = None
    detector_score: float | None = None
    foreground: float | None = None
    outline: list[float] | None = Field(
        default=None,
        description="x and y of each corner in slide pixels. A cell the AI placed as a point "
        "has only its one x and y.",
    )
    whole: dict[str, Any] | None = None
    drawn: bool = False
    drawn_by_user_id: uuid.UUID | None = None
    tool: DrawingTool | None = None
    merged_into: str | None = None


class AddedObject(BaseModel):
    object: str
    note: str | None
    outline: list[float] | None = None
    whole: dict[str, Any] | None = None


class ReviewObjects(BaseModel):
    task_id: uuid.UUID
    slide_id: uuid.UUID
    slide: SlideFacts
    objects: list[ReviewObject]
    added: list[AddedObject]
    order: Literal["ready", "preparing"] = "ready"
    ready_in_seconds: int | None = None
    claim_hidden: bool = Field(default=False, description=CLAIM_HIDDEN)


class SlideAgreement(BaseModel):
    task_id: uuid.UUID
    slide_id: uuid.UUID
    with_user_id: uuid.UUID | None
    agree: int
    total: int


class DisplayLock(BaseModel):
    setting: str
    value: SettingValue
    reason: str


class TaskPreset(BaseModel):
    name: str
    key: str
    settings: dict[str, SettingValue]


class TaskDisplay(BaseModel):
    task_id: uuid.UUID
    task_code: str
    locks: list[DisplayLock]
    presets: list[TaskPreset]


@dataclass(frozen=True)
class AiClaim:
    class_name: str
    score: float
    size_mm: float | None = None
    other_class: str | None = None
    outline: list[float] | None = None
    probabilities: list[ClassShare] | None = None
    whole: dict[str, Any] | None = None
    place: dict[str, Any] | None = None


UNKNOWN = AiClaim(class_name="", score=0.0)
FIRST_PRESET_KEY = 2

router = APIRouter(prefix="/api/review-tasks/{task_id}", tags=["review-tasks"])


def share(value: int | None) -> float:
    return 0.0 if value is None else min(max(value / TOP_SCORE, 0.0), 1.0)


def class_shares(
    probabilities: Sequence[int] | None, names: Mapping[int, str], temperature: float
) -> list[ClassShare] | None:
    if not probabilities or len(probabilities) < 2:
        return None
    shares = calibrated_shares(probabilities, temperature)
    listed = [
        ClassShare(class_name=names[position], probability=share(round(TOP_SCORE * value)))
        for position, value in enumerate(shares)
        if position in names
    ]
    return sorted(listed, key=lambda item: -item.probability)


def runner_up(probabilities: Sequence[int] | None, top: int | None) -> int | None:
    if not probabilities or len(probabilities) < 2:
        return None
    ranked = sorted(
        (position for position in range(len(probabilities)) if position != top),
        key=lambda position: -probabilities[position],
    )
    return ranked[0] if ranked else None


async def class_names(
    connection: AsyncConnection, set_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, dict[int, str]]:
    rows = await connection.execute(
        select(
            result_set_classes.c.result_set_id,
            result_set_classes.c.position,
            func.coalesce(project_classes.c.name, result_set_classes.c.source_name).label("name"),
        )
        .select_from(result_set_classes)
        .outerjoin(project_classes, project_classes.c.id == result_set_classes.c.class_id)
        .where(result_set_classes.c.result_set_id.in_(set_ids))
    )
    names: dict[uuid.UUID, dict[int, str]] = {}
    for row in rows:
        names.setdefault(row.result_set_id, {})[row.position] = row.name
    return names


async def millimetres_per_pixel(
    connection: AsyncConnection, slide_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, float]:
    rows = await connection.execute(
        select(slides.c.id, slides.c.mpp_x).where(slides.c.id.in_(slide_ids))
    )
    return {row.id: float(row.mpp_x) / 1000 for row in rows if row.mpp_x is not None}


@dataclass(frozen=True)
class AskedSlide:
    slide_id: uuid.UUID
    set_id: uuid.UUID
    keys: list[ObjectKey]

    def numbers(self, wanted: Letter) -> set[int]:
        return {number for letter, number in self.keys if letter is wanted}


def regions_wanted(asked: Sequence[AskedSlide]) -> dict[uuid.UUID, AskedSlide]:
    return {each.set_id: each for each in asked if each.numbers(Letter.REGION)}


async def region_rows(connection: AsyncConnection, asked: Sequence[AskedSlide]) -> Sequence[Any]:
    wanted = regions_wanted(asked)
    if not wanted:
        return []
    rows = await connection.execute(
        select(
            result_objects.c.result_set_id,
            result_objects.c.number,
            result_objects.c.class_index,
            result_objects.c.score,
            result_objects.c.probabilities,
            func.greatest(
                func.ST_XMax(result_objects.c.geometry) - func.ST_XMin(result_objects.c.geometry),
                func.ST_YMax(result_objects.c.geometry) - func.ST_YMin(result_objects.c.geometry),
                type_=Float(),
            ).label("across"),
            func.ST_AsGeoJSON(result_objects.c.geometry, type_=Text()).label("shape"),
        ).where(
            result_objects.c.kind == "region",
            or_(
                *(
                    and_(
                        result_objects.c.result_set_id == set_id,
                        result_objects.c.number.in_(sorted(each.numbers(Letter.REGION))),
                    )
                    for set_id, each in wanted.items()
                )
            ),
        )
    )
    return rows.all()


def region_claims(
    rows: Sequence[Any],
    asked: Sequence[AskedSlide],
    names: Mapping[uuid.UUID, Mapping[int, str]],
    scales: Mapping[uuid.UUID, float],
    temperatures: Mapping[uuid.UUID, float],
) -> dict[uuid.UUID, dict[ObjectKey, AiClaim]]:
    wanted = regions_wanted(asked)
    claims: dict[uuid.UUID, dict[ObjectKey, AiClaim]] = {}
    for row in rows:
        slide_id = wanted[row.result_set_id].slide_id
        named = names.get(row.result_set_id, {})
        mm = scales.get(slide_id)
        temperature = temperatures.get(row.result_set_id, UNCALIBRATED)
        other = runner_up(row.probabilities, row.class_index)
        geometry = parsed(row.shape)
        claims.setdefault(slide_id, {})[(Letter.REGION, row.number)] = AiClaim(
            class_name=named.get(row.class_index, "") if row.class_index is not None else "",
            score=share(certainty_of(row.class_index, row.score, row.probabilities, temperature)),
            size_mm=None if mm is None else round(float(row.across) * mm, 3),
            other_class=None if other is None else named.get(other),
            outline=outline_in(geometry),
            whole=whole_in(geometry),
            probabilities=class_shares(row.probabilities, named, temperature),
        )
    return claims


async def chunks_of(
    connection: AsyncConnection, set_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[str]]:
    if not set_ids:
        return {}
    keys: dict[uuid.UUID, list[str]] = {}
    for row in await connection.execute(
        select(result_chunks.c.result_set_id, result_chunks.c.object_key)
        .where(result_chunks.c.result_set_id.in_(set_ids))
        .order_by(result_chunks.c.result_set_id, result_chunks.c.chunk)
    ):
        keys.setdefault(row.result_set_id, []).append(row.object_key)
    return keys


def claims_of_cells(
    cells: Iterable[Cell], names: Mapping[int, str], temperature: float
) -> dict[ObjectKey, AiClaim]:
    claims: dict[ObjectKey, AiClaim] = {}
    for cell in cells:
        other = cell.alt_class
        if other is None:
            other = runner_up(cell.probs, cell.class_index)
        claims[(Letter.CELL, cell.number)] = AiClaim(
            class_name=names.get(cell.class_index, ""),
            score=share(certainty_of(cell.class_index, cell.score, cell.probs, temperature)),
            other_class=None if other is None else names.get(other),
            outline=list(cell.ring if len(cell.ring) >= 6 else cell.ring[:2]),
            probabilities=class_shares(cell.probs, names, temperature),
            place=cell_shape(cell.ring),
        )
    return claims


async def cell_claims(
    store: ResultStore,
    chunks: Sequence[str],
    numbers: Iterable[int],
    names: Mapping[int, str],
    temperature: float,
) -> dict[ObjectKey, AiClaim]:
    wanted = set(numbers)
    if not wanted:
        return {}
    claims: dict[ObjectKey, AiClaim] = {}
    for object_key in chunks:
        data = await stored_chunk(store, object_key)
        claims |= await with_chunk(
            data, lambda packed: claims_of_cells(cells_of(packed, wanted), names, temperature)
        )
        if len(claims) == len(wanted):
            break
    return claims


async def ai_claims(
    connection: AsyncConnection,
    store: ResultStore,
    set_id: uuid.UUID | None,
    slide_id: uuid.UUID,
    keys: Iterable[ObjectKey],
) -> dict[ObjectKey, AiClaim]:
    if set_id is None:
        return {}
    asked = [AskedSlide(slide_id, set_id, list(keys))]
    return (await ai_claims_of_slides(connection, store, asked)).get(slide_id, {})


async def ai_claims_of_slides(
    connection: AsyncConnection, store: ResultStore, slides_asked: Iterable[AskedSlide]
) -> dict[uuid.UUID, dict[ObjectKey, AiClaim]]:
    asked = [each for each in slides_asked if each.keys]
    if not asked:
        return {}
    set_ids = [each.set_id for each in asked]
    async with shared_reads(connection) as reads:
        shared = reads.connection
        named = reads.start(class_names(shared, set_ids))
        warmed = reads.start(temperatures_of(shared, set_ids))
        scaled = reads.start(millimetres_per_pixel(shared, [each.slide_id for each in asked]))
        regions = reads.start(region_rows(shared, asked))
        listed = reads.start(
            chunks_of(shared, [each.set_id for each in asked if each.numbers(Letter.CELL)])
        )
    names, temperatures, chunks = named.result(), warmed.result(), listed.result()
    rows = regions.result()
    claims = await with_objects(
        len(rows), region_claims, rows, asked, names, scaled.result(), temperatures
    )
    for each in asked:
        cells = await cell_claims(
            store,
            chunks.get(each.set_id, []),
            each.numbers(Letter.CELL),
            names.get(each.set_id, {}),
            temperatures.get(each.set_id, UNCALIBRATED),
        )
        claims.setdefault(each.slide_id, {}).update(cells)
    return claims


async def slide_facts(connection: AsyncConnection, slide_id: uuid.UUID) -> SlideFacts:
    row = (
        await connection.execute(
            select(
                slides.c.label,
                slides.c.stain,
                slides.c.width,
                slides.c.height,
                folders.c.name.label("folder_name"),
            )
            .select_from(slides)
            .outerjoin(folders, folders.c.id == slides.c.folder_id)
            .where(slides.c.id == slide_id)
        )
    ).one()
    return SlideFacts(
        label=row.label,
        folder_name=row.folder_name,
        stain=row.stain,
        width=row.width if row.width and row.width > 0 else None,
        height=row.height if row.height and row.height > 0 else None,
    )


@dataclass(frozen=True, slots=True)
class OrderedKeys:
    keys: list[ObjectKey]
    ready_in_seconds: int | None = None


async def stored_order(
    connection: AsyncConnection, task_id: uuid.UUID, slide_id: uuid.UUID
) -> bytes | None:
    return await connection.scalar(
        select(review_order.c.objects).where(
            review_order.c.task_id == task_id, review_order.c.slide_id == slide_id
        )
    )


async def ordered_keys(
    connection: AsyncConnection, task_id: uuid.UUID, packed: bytes | None
) -> OrderedKeys:
    if packed is None:
        return OrderedKeys([], await order_wait(connection, task_id))
    return OrderedKeys(unpack(bytes(packed)))


def kind_of(letter: Letter) -> Literal["region", "cell"]:
    return "region" if letter is Letter.REGION else "cell"


async def added_objects(
    connection: AsyncConnection, principal: Principal, task_id: uuid.UUID, slide_id: uuid.UUID
) -> list[AddedObject]:
    me = user_of(principal)
    if me is None:
        return []
    found = await connection.execute(
        select(
            annotations.c.kind,
            annotations.c.number,
            annotations.c.text,
            func.ST_AsGeoJSON(annotations.c.geometry, type_=Text()).label("shape"),
        )
        .where(
            annotations.c.task_id == task_id,
            annotations.c.slide_id == slide_id,
            annotations.c.created_by_user_id == me,
            annotations.c.deleted_at.is_(None),
            annotations.c.kind.in_([AnnotationKind.REGION, AnnotationKind.CELL]),
        )
        .order_by(annotations.c.kind, annotations.c.number)
    )
    rows = found.all()
    return await with_objects(len(rows), listed_added, rows)


def listed_added(rows: Sequence[Any]) -> list[AddedObject]:
    return [
        AddedObject(
            object=added_code(AnnotationKind(row.kind), row.number),
            note=row.text or None,
            outline=outline_in(geometry),
            whole=whole_in(geometry),
        )
        for row in rows
        for geometry in [parsed(row.shape)]
    ]


def listed_objects(
    keys: Sequence[ObjectKey],
    claims: Mapping[ObjectKey, AiClaim],
    shown: AiShown,
    drawers: Mapping[int, Drawer],
    absorbed: Mapping[int, int],
) -> list[ReviewObject]:
    objects: list[ReviewObject] = []
    for letter, number in keys:
        claim = claims.get((letter, number), UNKNOWN)
        drawer = drawers.get(number) if letter is Letter.REGION else None
        keeper = absorbed.get(number) if letter is Letter.REGION else None
        objects.append(
            ReviewObject(
                object=ObjectId(letter, number).text(ascii=True),
                kind=kind_of(letter),
                number=number,
                class_name=claim.class_name if shown.claim else "",
                score=claim.score if shown.confidence else None,
                size_mm=claim.size_mm,
                other_class=claim.other_class if shown.claim else None,
                probabilities=claim.probabilities if shown.confidence else None,
                outline=claim.outline,
                whole=claim.whole,
                drawn=drawer is not None,
                drawn_by_user_id=None if drawer is None else drawer.user_id,
                tool=None if drawer is None or drawer.tool is None else DrawingTool(drawer.tool),
                merged_into=None if keeper is None else ObjectId(letter, keeper).text(ascii=True),
            )
        )
    return objects


@router.get(
    "/slides/{slide_id}/objects",
    operation_id="listReviewObjects",
    **require(Permission.SEE_SLIDES),
)
async def list_review_objects(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> ReviewObjects:
    row = await task_slide(connection, principal, task_id, slide_id)
    async with shared_reads(connection) as reads:
        shared = reads.connection
        described = reads.start(slide_facts(shared, slide_id))
        drawn_by_me = reads.start(added_objects(shared, principal, task_id, slide_id))
        hidden = reads.start(ai_hidden_on(shared, principal, row.project_id, slide_id))
        stored = reads.start(stored_order(shared, task_id, slide_id))
        locks = reads.start(ai_shown_on(shared, principal, row.project_id, slide_id))
        drawn = reads.start(drawers_of(shared, row.result_set_id))
        merged = reads.start(absorbed_regions(shared, task_id, slide_id, user_of(principal)))
    facts, added = described.result(), drawn_by_me.result()
    if hidden.result():
        return ReviewObjects(
            task_id=task_id, slide_id=slide_id, slide=facts, objects=[], added=added
        )
    ordered = await ordered_keys(connection, task_id, stored.result())
    if ordered.ready_in_seconds is not None:
        return ReviewObjects(
            task_id=task_id,
            slide_id=slide_id,
            slide=facts,
            objects=[],
            added=added,
            order="preparing",
            ready_in_seconds=ordered.ready_in_seconds,
        )
    keys = ordered.keys
    claims = await ai_claims(connection, results, row.result_set_id, slide_id, keys)
    shown, drawers, absorbed = locks.result(), drawn.result(), merged.result()
    objects = await with_objects(len(keys), listed_objects, keys, claims, shown, drawers, absorbed)
    return ReviewObjects(
        task_id=task_id,
        slide_id=slide_id,
        slide=facts,
        objects=objects,
        added=added,
        claim_hidden=shown.claim_kept_back,
    )


async def submitted_reviewers(
    connection: AsyncConnection, task_id: uuid.UUID, slide_id: uuid.UUID
) -> list[uuid.UUID]:
    rows = await connection.scalars(
        select(review_assignments.c.user_id)
        .where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.slide_id == slide_id,
            review_assignments.c.released_at.is_(None),
            review_assignments.c.submitted_at.is_not(None),
        )
        .order_by(review_assignments.c.assigned_at, review_assignments.c.user_id)
    )
    return list(rows.all())


async def values_of(
    connection: AsyncConnection, task_id: uuid.UUID, slide_id: uuid.UUID, user_id: uuid.UUID
) -> dict[tuple[str, int], str]:
    rows = await connection.execute(
        select(review_decisions.c.kind, review_decisions.c.number, review_decisions.c.value).where(
            review_decisions.c.task_id == task_id,
            review_decisions.c.slide_id == slide_id,
            review_decisions.c.user_id == user_id,
        )
    )
    return {(row.kind, row.number): row.value for row in rows}


@router.get(
    "/slides/{slide_id}/agreement",
    operation_id="getSlideAgreement",
    **require(Permission.SEE_SLIDES),
)
async def get_slide_agreement(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> SlideAgreement:
    row = await review_slide(connection, principal, task_id, slide_id)
    nothing = SlideAgreement(
        task_id=task_id, slide_id=slide_id, with_user_id=None, agree=0, total=0
    )
    me = user_of(principal)
    submitted = await submitted_reviewers(connection, task_id, slide_id)
    if me is None or me not in submitted:
        return nothing
    mine = await values_of(connection, task_id, slide_id, me)
    for other in submitted:
        if other == me or not await sees_reviewer(
            connection, principal, row.project_id, task_id, slide_id, other
        ):
            continue
        theirs = await values_of(connection, task_id, slide_id, other)
        both = mine.keys() & theirs.keys()
        return SlideAgreement(
            task_id=task_id,
            slide_id=slide_id,
            with_user_id=other,
            agree=sum(mine[key] == theirs[key] for key in both),
            total=len(both),
        )
    return nothing


def scalar_settings(settings: Mapping[str, Any]) -> dict[str, SettingValue]:
    return {
        key: value for key, value in settings.items() if isinstance(value, str | int | float | bool)
    }


@router.get("/display", operation_id="getTaskDisplay", **require(Permission.REVIEW))
async def get_task_display(
    task_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> TaskDisplay:
    task = await reviewed_task(connection, principal, task_id)
    display = display_of(task.display)
    defaults = display.defaults.model_dump(mode="json")
    locks = [
        DisplayLock(setting=str(lock), value=value, reason=reason)
        for lock, reason in sorted(display.locks.items())
        if isinstance(value := defaults[FIELD_OF[lock]], str | int | float | bool)
    ]
    me = user_of(principal)
    presets = (
        []
        if me is None
        else [
            TaskPreset(
                name=preset.name,
                key=f"⇧{index + FIRST_PRESET_KEY}",
                settings=scalar_settings(preset.settings),
            )
            for index, preset in enumerate(
                await connection.execute(
                    select(display_presets.c.name, display_presets.c.settings)
                    .where(*usable_on(me, task_id))
                    .order_by(display_presets.c.created_at)
                )
            )
        ]
    )
    return TaskDisplay(
        task_id=task_id, task_code=code_of(task.number), locks=locks, presets=presets
    )
