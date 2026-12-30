import asyncio
import hashlib
import io
import json
import uuid
import zipfile
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import StrEnum
from typing import Any, Literal, cast

from fastapi import APIRouter
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import DateTime, Uuid, func, literal, null, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.adjudications import letter_at, reviewers_of
from parfocal_api.annotation_exports import chunk_rows, path_of
from parfocal_api.annotations import LETTERS, PERSON_MADE_AI_KINDS
from parfocal_api.beside_the_loop import with_chunk, with_objects
from parfocal_api.check_options import CheckOptions, UncheckedExport, check_of
from parfocal_api.class_colours import fallback_colour, rgb_of
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.count_dataset import (
    COUNT_CLASSES,
    CountedCells,
    counted_cells,
    ready_slides,
)
from parfocal_api.final_layers import (
    FinalState,
    LayerRow,
    current_layers,
    layer_classes,
    layer_rows,
)
from parfocal_api.outlines import cell_shape
from parfocal_api.permissions import Permission, require
from parfocal_api.problems import ConflictError, ForbiddenError
from parfocal_api.review_order import CheckState, Results, state_of
from parfocal_api.review_tasks import code_of, readable_task
from parfocal_api.reviewed_export import path_parts
from parfocal_api.stain_counts import require_counts_shown
from parfocal_api.tables import (
    AnnotationKind,
    ResultSource,
    TaskKind,
    annotation_versions,
    annotations,
    result_objects,
    result_set_classes,
    result_sets,
    review_task_slides,
    slides,
)
from parfocal_api.taxonomy import ProjectClass, classes_of
from parfocal_api.validation_split import (
    PlacedSlide,
    SplitChoice,
    SplitCounts,
    SplitSide,
    counted,
    side_of,
    split_groups,
)
from parfocal_common.chunk_store import cells_in, chunk_of
from parfocal_common.model_runs import model_runs
from parfocal_common.object_ids import Letter, ObjectId
from parfocal_common.result_store import ResultStore

FORMAT = "parfocal-training-dataset"
FORMAT_VERSION = 2
MANIFEST = "manifest.json"
EXPORTED_KINDS = (AnnotationKind.ROI, AnnotationKind.REGION, AnnotationKind.CELL)
LEFT_OUT_KINDS = (AnnotationKind.MEASUREMENT, AnnotationKind.ARROW, AnnotationKind.TEXT)
AI_KINDS = {"region": AnnotationKind.REGION, "cell": AnnotationKind.CELL}
FEATURE_NAMESPACE = uuid.UUID("5b0f7c51-8f0e-4d55-9a57-3c1b2f6e9d10")


class DatasetOrigin(StrEnum):
    HUMAN = "human"
    AI_CONFIRMED = "ai-confirmed"
    AI_EDITED = "ai-edited"
    AI_UNCHECKED = "ai-unchecked"
    DRAWN_CONFIRMED = "drawn-confirmed"
    DRAWN_EDITED = "drawn-edited"


DRAWN_ORIGINS = {
    DatasetOrigin.AI_CONFIRMED: DatasetOrigin.DRAWN_CONFIRMED,
    DatasetOrigin.AI_EDITED: DatasetOrigin.DRAWN_EDITED,
}


class AiDifference(StrEnum):
    SAME = "same"
    SHAPE = "shape"
    CLASS = "class"
    BOTH = "both"


class NothingSignedOffError(ConflictError):
    code = "nothing-signed-off"
    title = "Sign off at least one slide of this task before exporting the dataset"


class DatasetHiddenError(ForbiddenError):
    code = "dataset-hidden"
    title = "Only people who see the whole task export its dataset"


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ManifestClass(Strict):
    id: uuid.UUID
    key: int
    name: str
    colour: str


class ManifestAnnotator(Strict):
    letter: str
    assigned: bool


class ManifestSignOff(Strict):
    signed_off_at: datetime
    signed_off_by: str | None


class ManifestFile(Strict):
    path: str
    sha256: str
    bytes: int


CHECKED_ORIGINS = (
    DatasetOrigin.HUMAN,
    DatasetOrigin.AI_CONFIRMED,
    DatasetOrigin.AI_EDITED,
    DatasetOrigin.DRAWN_CONFIRMED,
    DatasetOrigin.DRAWN_EDITED,
)
UNCLASSED = "none"


class DatasetFilters(Strict):
    origins: list[DatasetOrigin] | None = None
    class_ids: list[uuid.UUID] | None = None
    slide_ids: list[uuid.UUID] | None = None
    include_unchecked: bool | None = None


class AppliedFilters(Strict):
    origins: list[DatasetOrigin]
    class_ids: list[uuid.UUID] | None
    slide_ids: list[uuid.UUID] | None
    include_unchecked: bool


def applied_filters(filters: DatasetFilters | None, options: CheckOptions) -> AppliedFilters:
    chosen = filters or DatasetFilters()
    include = (
        options.unchecked_export is UncheckedExport.INCLUDE
        if chosen.include_unchecked is None
        else chosen.include_unchecked
    )
    origins = [
        origin for origin in CHECKED_ORIGINS if chosen.origins is None or origin in chosen.origins
    ]
    return AppliedFilters(
        origins=origins,
        class_ids=None if chosen.class_ids is None else sorted(set(chosen.class_ids), key=str),
        slide_ids=None if chosen.slide_ids is None else sorted(set(chosen.slide_ids), key=str),
        include_unchecked=include,
    )


def with_classes_in_use(
    snapshot: list[ProjectClass], live: list[ProjectClass], used: set[uuid.UUID]
) -> list[ProjectClass]:
    missing = used - {item.id for item in snapshot}
    if not missing:
        return snapshot
    return sorted(
        [*snapshot, *(item for item in live if item.id in missing)], key=lambda item: item.key
    )


def class_key(class_id: uuid.UUID | None) -> str:
    return UNCLASSED if class_id is None else str(class_id)


def origin_of(row: LayerRow) -> DatasetOrigin:
    origin = DatasetOrigin(row.origin)
    return DRAWN_ORIGINS.get(origin, origin) if row.drawn else origin


def kept(shape: Shape, applied: AppliedFilters) -> bool:
    if shape.origin is not DatasetOrigin.AI_UNCHECKED and shape.origin not in applied.origins:
        return False
    return applied.class_ids is None or shape.class_id in applied.class_ids


class ManifestSlide(Strict):
    slide_id: uuid.UUID
    file: ManifestFile
    mpp_x: float | None
    mpp_y: float | None
    width: int | None
    height: int | None
    result_set_id: uuid.UUID | None
    result_set_name: str | None
    model_name: str | None
    model_version: str | None
    source: ResultSource | None
    sign_off: ManifestSignOff
    annotators: list[str]
    objects: dict[DatasetOrigin, int]
    classes: dict[str, int] = Field(default_factory=dict)
    unchecked_left_out: int
    unsure_left_out: int = 0
    open_left_out: int = 0
    filtered_out: int = 0
    marks_left_out: int
    zones_left_out: int = 0
    split: SplitSide | None = None


class ManifestTask(Strict):
    id: uuid.UUID
    code: str


class Manifest(Strict):
    format: Literal["parfocal-training-dataset"]
    version: Literal[2]
    created_at: datetime
    task: ManifestTask
    coordinates: Literal["level-0-pixels"]
    kinds: list[AnnotationKind]
    origins: list[DatasetOrigin]
    classes: list[ManifestClass]
    check_options: CheckOptions
    annotators: list[ManifestAnnotator]
    slides: list[ManifestSlide]
    unchecked_left_out: int
    unsure_left_out: int = 0
    open_left_out: int = 0
    filtered_out: int = 0
    zones_left_out: int = 0
    filters: AppliedFilters
    dataset_version: int | None = None
    split: SplitCounts | None = None


@dataclass(frozen=True)
class Shape:
    feature_id: str
    kind: AnnotationKind
    object_id: ObjectId
    geometry: dict[str, Any]
    class_id: uuid.UUID | None
    class_name: str | None
    origin: DatasetOrigin
    author: str | None
    changed_by: str | None
    source: str | None
    versions: int
    differs: AiDifference | None
    drawn_by: str | None = None
    tool: str | None = None


@dataclass(frozen=True)
class AiShape:
    kind: AnnotationKind
    object_id: ObjectId
    geometry: dict[str, Any]
    class_id: uuid.UUID | None
    class_name: str | None


router = APIRouter(prefix="/api/review-tasks/{task_id}/training-dataset", tags=["review-tasks"])


class Letters:
    def __init__(self, assigned: list[uuid.UUID]) -> None:
        self.assigned = set(assigned)
        self.order: dict[uuid.UUID, str] = {}
        for person in assigned:
            self.of(person)

    def of(self, person: uuid.UUID | None) -> str | None:
        if person is None:
            return None
        if person not in self.order:
            self.order[person] = letter_at(len(self.order))
        return self.order[person]

    def listed(self) -> list[ManifestAnnotator]:
        return [
            ManifestAnnotator(letter=letter, assigned=person in self.assigned)
            for person, letter in self.order.items()
        ]


def qupath_feature(
    shape: Shape, where: tuple[str, str | None, str], classes: dict[uuid.UUID, ProjectClass]
) -> dict[str, Any]:
    found = classes.get(shape.class_id) if shape.class_id else None
    name = found.name if found else shape.class_name
    parfocal: dict[str, Any] = {
        "id": shape.object_id.text(ascii=True),
        "path": path_of(where, shape.object_id),
        "kind": shape.kind.value,
        "origin": shape.origin.value,
        "author": shape.author,
        "changed_by": shape.changed_by,
        "source": shape.source,
        "class_key": found.key if found else None,
        "versions": shape.versions,
        "differs_from_ai": shape.differs.value if shape.differs else None,
    }
    if shape.drawn_by is not None or shape.tool is not None:
        parfocal |= {"drawn_by": shape.drawn_by, "tool": shape.tool}
    classification = (
        {"name": name, "color": rgb_of(found.colour if found else fallback_colour(name))}
        if name
        else None
    )
    return {
        "type": "Feature",
        "id": shape.feature_id,
        "geometry": shape.geometry,
        "properties": {
            "objectType": "cell" if shape.kind is AnnotationKind.CELL else "annotation",
            "name": shape.object_id.text(ascii=True),
            "isLocked": True,
            **({"classification": classification} if classification else {}),
            "parfocal": parfocal,
        },
    }


async def ai_classes(
    connection: AsyncConnection, set_id: uuid.UUID
) -> dict[int, tuple[uuid.UUID | None, str]]:
    rows = await connection.execute(
        select(
            result_set_classes.c.position,
            result_set_classes.c.class_id,
            result_set_classes.c.source_name,
        ).where(result_set_classes.c.result_set_id == set_id)
    )
    return {row.position: (row.class_id, row.source_name) for row in rows}


async def ai_shapes(
    connection: AsyncConnection, store: ResultStore, set_id: uuid.UUID
) -> dict[tuple[AnnotationKind, int], AiShape]:
    classes = await ai_classes(connection, set_id)
    regions = await connection.execute(
        select(
            result_objects.c.number,
            result_objects.c.class_index,
            func.ST_AsGeoJSON(result_objects.c.geometry).label("geojson"),
        )
        .where(result_objects.c.result_set_id == set_id, result_objects.c.kind == "region")
        .order_by(result_objects.c.number)
    )
    listed = regions.all()
    found = await with_objects(len(listed), region_shapes, listed, classes)
    for chunk in await chunk_rows(connection, set_id):
        data = await store.get(chunk.object_key)
        found |= await with_chunk(data, lambda packed: cell_shapes(packed, classes))
    return found


type AiClasses = Mapping[int, tuple[uuid.UUID | None, str]]
type AiShapes = dict[tuple[AnnotationKind, int], AiShape]


def region_shapes(rows: Sequence[Any], classes: AiClasses) -> AiShapes:
    found: AiShapes = {}
    for row in rows:
        class_id, name = classes.get(row.class_index, (None, None))
        found[(AnnotationKind.REGION, row.number)] = AiShape(
            AnnotationKind.REGION,
            ObjectId(Letter.REGION, row.number),
            json.loads(row.geojson),
            class_id,
            name,
        )
    return found


def cell_shapes(data: bytes, classes: AiClasses) -> AiShapes:
    found: AiShapes = {}
    for cell in cells_in(*chunk_of(data)):
        class_id, name = classes.get(cell.class_index, (None, None))
        found[(AnnotationKind.CELL, cell.number)] = AiShape(
            AnnotationKind.CELL,
            ObjectId(Letter.CELL, cell.number, region=cell.region or None),
            cell_shape(cell.ring),
            class_id,
            name,
        )
    return found


def rounded(value: Any) -> Any:
    if isinstance(value, float):
        return round(value, 6)
    if isinstance(value, list):
        return [rounded(item) for item in cast("list[Any]", value)]
    if isinstance(value, dict):
        return {key: rounded(item) for key, item in cast("dict[str, Any]", value).items()}
    return value


def difference_of(
    geometry: dict[str, Any], class_id: uuid.UUID | None, source: AiShape | None
) -> AiDifference | None:
    if source is None:
        return None
    shape_differs = rounded(geometry) != rounded(source.geometry)
    class_differs = class_id is not None and class_id != source.class_id
    if shape_differs and class_differs:
        return AiDifference.BOTH
    if shape_differs:
        return AiDifference.SHAPE
    return AiDifference.CLASS if class_differs else AiDifference.SAME


def is_checked(row: LayerRow) -> bool:
    return state_of(row.origin, row.deleted) is not CheckState.UNCHECKED


@dataclass(frozen=True)
class SlideObjects:
    shapes: list[Shape]
    left_out: int
    marks: int
    undecided: Counter[str] = field(default_factory=Counter[str])
    skipped: list[AiShape] = field(default_factory=list[AiShape])
    zones: int = 0


async def annotate_rows(connection: AsyncConnection, slide: Any) -> list[LayerRow]:
    rows = (
        await connection.execute(
            select(
                annotations.c.id,
                annotations.c.kind,
                annotations.c.number,
                annotations.c.origin,
                annotations.c.source_number,
                annotations.c.class_id,
                annotations.c.version,
                annotations.c.created_by_user_id,
                annotations.c.deleted_at,
                func.ST_AsGeoJSON(annotations.c.geometry).label("geojson"),
            )
            .where(annotations.c.task_id == slide.task_id, annotations.c.slide_id == slide.slide_id)
            .order_by(annotations.c.kind, annotations.c.number)
        )
    ).all()
    changers = await last_changers(connection, [row.id for row in rows])
    return [
        LayerRow(
            id=str(row.id),
            kind=row.kind,
            number=row.number,
            person=AnnotationKind(row.kind) in PERSON_MADE_AI_KINDS,
            origin=row.origin,
            source_number=row.source_number,
            class_id=row.class_id,
            version=row.version,
            created_by_user_id=row.created_by_user_id,
            changed_by_user_id=changers.get(row.id),
            deleted=row.deleted_at is not None,
            geojson=row.geojson,
        )
        for row in rows
    ]


async def zone_count(connection: AsyncConnection, set_id: uuid.UUID | None) -> int:
    if set_id is None:
        return 0
    found = await connection.scalar(
        select(func.count())
        .select_from(result_objects)
        .where(result_objects.c.result_set_id == set_id, result_objects.c.kind == "zone")
    )
    return found or 0


async def slide_objects(
    connection: AsyncConnection,
    store: ResultStore,
    slide: Any,
    letters: Letters,
    unchecked: UncheckedExport,
    final: Any = None,
) -> SlideObjects:
    undecided: dict[tuple[str, int], str] = {}
    if final is None:
        rows = await annotate_rows(connection, slide)
    else:
        rows, undecided = await with_objects(len(final.objects), layer_rows, final.objects)
    ai = (
        {}
        if slide.result_set_id is None
        else await ai_shapes(connection, store, slide.result_set_id)
    )
    zones = await zone_count(connection, slide.result_set_id)
    return await with_objects(
        len(rows) + len(ai),
        placed_objects,
        slide.slide_id,
        rows,
        undecided,
        ai,
        letters,
        unchecked,
        zones,
    )


def placed_objects(
    slide_id: uuid.UUID,
    rows: Sequence[LayerRow],
    undecided: Mapping[tuple[str, int], str],
    ai: AiShapes,
    letters: Letters,
    unchecked: UncheckedExport,
    zones: int,
) -> SlideObjects:
    shapes: list[Shape] = []
    covered: set[tuple[AnnotationKind, int]] = set()
    marks = 0
    for row in rows:
        kind = AnnotationKind(row.kind)
        if row.source_number is not None and is_checked(row):
            covered.add((kind, row.source_number))
        if row.deleted:
            continue
        if kind not in EXPORTED_KINDS:
            marks += 1
            continue
        source = ai.get((kind, row.source_number)) if row.source_number is not None else None
        if row.geojson is not None:
            geometry = json.loads(row.geojson)
        elif source is not None:
            geometry = source.geometry
        else:
            continue
        shapes.append(
            Shape(
                row.id,
                kind,
                ObjectId(LETTERS[kind], row.number, row.split, person=row.person),
                geometry,
                row.class_id or (source.class_id if source else None),
                None if row.class_id or source is None else source.class_name,
                origin_of(row),
                letters.of(row.created_by_user_id),
                letters.of(row.changed_by_user_id),
                None
                if row.source_number is None
                else ObjectId(LETTERS[kind], row.source_number).text(ascii=True),
                row.version,
                difference_of(geometry, row.class_id, source),
                letters.of(row.drawn_by_user_id),
                row.tool,
            )
        )
    covered.update((AnnotationKind(kind), number) for kind, number in undecided)
    skipped = [
        ai[(AnnotationKind(kind), number)]
        for kind, number in undecided
        if (AnnotationKind(kind), number) in ai
    ]
    left_out = 0
    for key, item in ai.items():
        if key in covered:
            continue
        if unchecked is UncheckedExport.LEAVE_OUT:
            left_out += 1
            skipped.append(item)
            continue
        shapes.append(
            Shape(
                str(uuid.uuid5(FEATURE_NAMESPACE, f"{slide_id}/{item.object_id.text()}")),
                item.kind,
                item.object_id,
                item.geometry,
                item.class_id,
                item.class_name,
                DatasetOrigin.AI_UNCHECKED,
                None,
                None,
                None,
                0,
                None,
            )
        )
    return SlideObjects(shapes, left_out, marks, Counter(undecided.values()), skipped, zones)


async def last_changers(
    connection: AsyncConnection, ids: list[uuid.UUID]
) -> dict[uuid.UUID, uuid.UUID]:
    if not ids:
        return {}
    rows = await connection.execute(
        select(annotation_versions.c.annotation_id, annotation_versions.c.changed_by_user_id)
        .where(annotation_versions.c.annotation_id.in_(ids))
        .order_by(annotation_versions.c.annotation_id, annotation_versions.c.version)
    )
    return {row.annotation_id: row.changed_by_user_id for row in rows if row.changed_by_user_id}


@dataclass(frozen=True)
class CountedSlide:
    row: Any
    signed_off_at: datetime
    signed_off_by_user_id: uuid.UUID | None

    def __getattr__(self, name: str) -> Any:
        return getattr(self.row, name)


async def counted_slides(connection: AsyncConnection, task: Any) -> list[Any]:
    ready = await ready_slides(connection, task.id)
    rows = await connection.execute(slides_query(task, null(), null()))
    return [
        CountedSlide(
            row,
            ready[row.slide_id].signed_off_at,
            ready[row.slide_id].people[0] if len(ready[row.slide_id].people) == 1 else None,
        )
        for row in rows
        if row.slide_id in ready
    ]


async def count_objects(
    connection: AsyncConnection, store: ResultStore, task: Any, slide: Any
) -> SlideObjects:
    result_set = (
        await connection.execute(select(result_sets).where(result_sets.c.id == slide.result_set_id))
    ).one()
    found = await counted_cells(connection, store, task, result_set)
    ai = await ai_shapes(connection, store, slide.result_set_id)
    return await with_objects(len(ai), placed_counts, slide.slide_id, found, ai)


def placed_counts(slide_id: uuid.UUID, found: CountedCells, ai: AiShapes) -> SlideObjects:
    def shape(
        object_id: ObjectId, geometry: dict[str, Any], of: ProjectClass, origin: DatasetOrigin
    ) -> Shape:
        return Shape(
            str(uuid.uuid5(FEATURE_NAMESPACE, f"{slide_id}/count/{object_id.text()}")),
            AnnotationKind.CELL,
            object_id,
            geometry,
            of.id,
            None,
            origin,
            None,
            None,
            None,
            1,
            None,
        )

    shapes = [
        shape(item.object_id, item.geometry, found.classes[number], DatasetOrigin.AI_CONFIRMED)
        for (kind, number), item in ai.items()
        if kind is AnnotationKind.CELL and number in found.classes
    ]
    shapes += [
        shape(
            ObjectId(Letter.CELL, at, person=True),
            cell_shape(edit.outline),
            of,
            DatasetOrigin.AI_EDITED if edit.hides else DatasetOrigin.HUMAN,
        )
        for at, (edit, of) in enumerate(found.drawn, start=1)
    ]
    return SlideObjects(
        shapes, found.left_out, 0, Counter({FinalState.UNSURE.value: found.undefined})
    )


async def signed_off_slides(connection: AsyncConnection, task: Any) -> list[Any]:
    if task.kind == TaskKind.COUNT:
        return await counted_slides(connection, task)
    review = task.kind == TaskKind.REVIEW
    if review and task.signed_off_at is None:
        return []
    signed_at = (
        literal(task.signed_off_at, DateTime(timezone=True))
        if review
        else review_task_slides.c.signed_off_at
    )
    signed_by = (
        literal(task.signed_off_by_user_id, Uuid())
        if review
        else review_task_slides.c.signed_off_by_user_id
    )
    query = slides_query(task, signed_at, signed_by)
    if not review:
        query = query.where(review_task_slides.c.signed_off_at.is_not(None))
    return list(await connection.execute(query))


def slides_query(task: Any, signed_at: Any, signed_by: Any) -> Any:
    return (
        select(
            review_task_slides.c.task_id,
            review_task_slides.c.slide_id,
            review_task_slides.c.result_set_id,
            signed_at.label("signed_off_at"),
            signed_by.label("signed_off_by_user_id"),
            slides.c.mpp_x,
            slides.c.mpp_y,
            slides.c.width,
            slides.c.height,
            result_sets.c.name.label("result_set_name"),
            result_sets.c.source.label("result_set_source"),
            func.coalesce(model_runs.c.typer, model_runs.c.detector).label("model_name"),
            func.coalesce(
                model_runs.c.typer_version,
                model_runs.c.detector_version,
                result_sets.c.model_version,
            ).label("model_version"),
        )
        .join(slides, slides.c.id == review_task_slides.c.slide_id)
        .outerjoin(result_sets, result_sets.c.id == review_task_slides.c.result_set_id)
        .outerjoin(model_runs, model_runs.c.job_id == result_sets.c.job_id)
        .where(review_task_slides.c.task_id == task.id)
        .order_by(review_task_slides.c.position)
    )


COMPACT = json.JSONEncoder(ensure_ascii=False, separators=(",", ":"))


def encoded(value: Any) -> bytes:
    return COMPACT.encode(value).encode()


def collection_of(features: Iterable[dict[str, Any]]) -> bytes:
    return (
        b'{"type":"FeatureCollection","features":['
        + b",".join(encoded(feature) for feature in features)
        + b"]}"
    )


@dataclass(frozen=True)
class CutSlide:
    sha256: str
    bytes: int
    objects: Counter[DatasetOrigin]
    classes: Counter[str]
    class_ids: set[uuid.UUID]
    annotators: set[str]
    undecided: Counter[str]
    left_out: int
    filtered_out: int
    marks: int
    zones: int


def cut_slide(
    found: SlideObjects,
    applied: AppliedFilters,
    where: tuple[str, str | None, str],
    classes: dict[uuid.UUID, ProjectClass],
    with_file: bool = True,
) -> tuple[bytes, CutSlide]:
    shapes = [shape for shape in found.shapes if kept(shape, applied)]
    content = (
        collection_of(qupath_feature(shape, where, classes) for shape in shapes)
        if with_file
        else b""
    )
    named = {shape.author for shape in shapes} | {shape.changed_by for shape in shapes}
    return content, CutSlide(
        sha256=hashlib.sha256(content).hexdigest(),
        bytes=len(content),
        objects=Counter(shape.origin for shape in shapes),
        classes=Counter(class_key(shape.class_id) for shape in shapes),
        class_ids={shape.class_id for shape in shapes if shape.class_id is not None},
        annotators={letter for letter in named if letter is not None},
        undecided=found.undecided,
        left_out=found.left_out,
        filtered_out=len(found.shapes) - len(shapes),
        marks=found.marks,
        zones=found.zones,
    )


async def cut_beside(
    found: SlideObjects,
    applied: AppliedFilters,
    where: tuple[str, str | None, str],
    classes: dict[uuid.UUID, ProjectClass],
    with_file: bool,
) -> tuple[bytes, CutSlide]:
    return await with_objects(
        len(found.shapes), cut_slide, found, applied, where, classes, with_file
    )


async def folder_sides(connection: AsyncConnection, task: Any) -> dict[uuid.UUID, SplitSide]:
    placed = await connection.execute(
        select(slides.c.id, slides.c.folder_id, slides.c.sha256).where(
            slides.c.project_id == task.project_id
        )
    )
    groups = split_groups(PlacedSlide(row.id, row.folder_id, row.sha256) for row in placed)
    return {slide_id: side_of(task.tenant_id, group) for slide_id, group in groups.items()}


async def dataset(
    connection: AsyncConnection,
    task: Any,
    store: ResultStore,
    filters: DatasetFilters | None = None,
    split: SplitChoice = SplitChoice.NONE,
    with_files: bool = True,
) -> tuple[Manifest, dict[str, bytes]]:
    signed = await signed_off_slides(connection, task)
    if not signed:
        raise NothingSignedOffError
    finals = await current_layers(connection, task) if task.kind == TaskKind.REVIEW else {}
    options = check_of(task.check_options)
    applied = applied_filters(filters, options)
    unchecked = UncheckedExport.INCLUDE if applied.include_unchecked else UncheckedExport.LEAVE_OUT
    chosen = (
        signed
        if applied.slide_ids is None
        else [slide for slide in signed if slide.slide_id in applied.slide_ids]
    )
    stored: list[Any] = list(task.class_snapshot or [])
    snapshot = (
        await layer_classes(connection, task, list(finals.values()))
        if task.kind == TaskKind.REVIEW
        else [ProjectClass.model_validate(item) for item in stored]
    )
    letters = Letters(await reviewers_of(connection, task.id))
    counting = task.kind == TaskKind.COUNT
    if counting:
        snapshot = COUNT_CLASSES
    live = [] if task.kind != TaskKind.ANNOTATE else await classes_of(connection, task.project_id)
    classes = {item.id: item for item in [*live, *snapshot]}
    sides = await folder_sides(connection, task) if split is SplitChoice.FOLDER else {}
    files: dict[str, bytes] = {}
    cut: list[tuple[Any, CutSlide]] = []
    for slide in chosen:
        if task.kind == TaskKind.REVIEW and slide.slide_id not in finals:
            continue
        path = f"slides/{slide.slide_id}.geojson"
        files[path], facts = await cut_beside(
            await count_objects(connection, store, task, slide)
            if counting
            else await slide_objects(
                connection, store, slide, letters, unchecked, finals.get(slide.slide_id)
            ),
            applied,
            await path_parts(connection, slide.slide_id),
            classes,
            with_files,
        )
        cut.append((slide, facts))
    if task.kind == TaskKind.ANNOTATE:
        used = {class_id for _, facts in cut for class_id in facts.class_ids}
        snapshot = with_classes_in_use(snapshot, live, used)
    entries: list[ManifestSlide] = []
    for slide, facts in cut:
        path = f"slides/{slide.slide_id}.geojson"
        entries.append(
            ManifestSlide(
                slide_id=slide.slide_id,
                file=ManifestFile(
                    path=path,
                    sha256=facts.sha256,
                    bytes=facts.bytes,
                ),
                mpp_x=slide.mpp_x,
                mpp_y=slide.mpp_y,
                width=slide.width,
                height=slide.height,
                result_set_id=slide.result_set_id,
                result_set_name=slide.result_set_name,
                model_name=slide.model_name,
                model_version=slide.model_version,
                source=slide.result_set_source,
                sign_off=ManifestSignOff(
                    signed_off_at=slide.signed_off_at,
                    signed_off_by=letters.of(slide.signed_off_by_user_id),
                ),
                annotators=sorted(facts.annotators, key=lambda letter: (len(letter), letter)),
                objects={origin: facts.objects[origin] for origin in DatasetOrigin},
                classes=dict(sorted(facts.classes.items())),
                unchecked_left_out=facts.left_out,
                unsure_left_out=facts.undecided[FinalState.UNSURE],
                open_left_out=facts.undecided[FinalState.OPEN],
                filtered_out=facts.filtered_out,
                marks_left_out=facts.marks,
                zones_left_out=facts.zones,
                split=sides.get(slide.slide_id),
            )
        )
    manifest = Manifest(
        format=FORMAT,
        version=FORMAT_VERSION,
        created_at=datetime.now(UTC),
        task=ManifestTask(id=task.id, code=code_of(task.number)),
        coordinates="level-0-pixels",
        kinds=list(EXPORTED_KINDS),
        origins=[
            *applied.origins,
            *([DatasetOrigin.AI_UNCHECKED] if applied.include_unchecked else []),
        ],
        classes=[ManifestClass.model_validate(item.model_dump()) for item in snapshot],
        check_options=options,
        annotators=letters.listed(),
        slides=entries,
        unchecked_left_out=sum(entry.unchecked_left_out for entry in entries),
        unsure_left_out=sum(entry.unsure_left_out for entry in entries),
        open_left_out=sum(entry.open_left_out for entry in entries),
        filtered_out=sum(entry.filtered_out for entry in entries),
        zones_left_out=sum(entry.zones_left_out for entry in entries),
        filters=applied,
        split=(counted(entry.split for entry in entries) if split is SplitChoice.FOLDER else None),
    )
    return manifest, files


async def require_count_shown(connection: AsyncConnection, principal: Any, task: Any) -> None:
    if task.kind != TaskKind.COUNT:
        return
    for slide_id in await ready_slides(connection, task.id):
        await require_counts_shown(connection, principal, slide_id)


def zipped(manifest: Manifest, files: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(MANIFEST, manifest.model_dump_json(indent=2))
        for path, content in files.items():
            archive.writestr(path, content)
    return buffer.getvalue()


@router.get(
    "",
    operation_id="exportTrainingDataset",
    response_class=Response,
    responses={
        200: {
            "description": "A zip of one QuPath GeoJSON file per signed-off slide and a manifest",
            "content": {"application/zip": {"schema": {"type": "string", "format": "binary"}}},
        }
    },
    **require(Permission.SEE_SLIDES),
)
async def export_training_dataset(
    task_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
    split: SplitChoice = SplitChoice.NONE,
) -> Response:
    task, whole = await readable_task(connection, principal, task_id)
    if not whole:
        raise DatasetHiddenError
    await require_count_shown(connection, principal, task)
    manifest, files = await dataset(connection, task, results, split=split)
    return Response(
        await asyncio.to_thread(zipped, manifest, files),
        media_type="application/zip",
        headers={
            "Content-Disposition": (
                f'attachment; filename="parfocal-{code_of(task.number)}-dataset.zip"'
            ),
            "X-Content-Type-Options": "nosniff",
        },
    )
