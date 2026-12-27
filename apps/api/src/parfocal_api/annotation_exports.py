import json
import uuid
from collections.abc import AsyncIterator, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from enum import StrEnum
from typing import Any

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from sqlalchemy import ColumnElement, func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotate_layer import readable_layer
from parfocal_api.annotations import LETTERS as ANNOTATION_LETTERS
from parfocal_api.annotations import PERSON_MADE_AI_KINDS
from parfocal_api.blind_first import seen_by
from parfocal_api.blinding import ai_shown_on, claim_hidden_on, require_ai_shown, user_of
from parfocal_api.class_colours import classification_in, colour_of, project_colours
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.evaluation import class_names
from parfocal_api.outlines import cell_shape
from parfocal_api.permissions import Permission, require
from parfocal_api.problems import ConflictError, NotFoundError
from parfocal_api.result_sets import set_row, slide_row
from parfocal_api.review_order import Results
from parfocal_api.reviewed_export import path_parts
from parfocal_api.reviewed_layer import task_slide
from parfocal_api.tables import (
    AnnotationKind,
    ResultStatus,
    TaskKind,
    annotations,
    result_chunks,
    result_objects,
    result_set_classes,
    result_sets,
    slides,
)
from parfocal_common import flatgeobuf
from parfocal_common.chunk_store import Cell, read_chunk
from parfocal_common.flatgeobuf import ColumnType
from parfocal_common.object_ids import Letter, ObjectId, ObjectPath
from parfocal_common.result_store import ResultStore

AI_LETTERS = {"region": Letter.REGION, "zone": Letter.ZONE}
COLUMNS = [
    ("id", ColumnType.STRING),
    ("kind", ColumnType.STRING),
    ("class", ColumnType.STRING),
    ("origin", ColumnType.STRING),
    ("score", ColumnType.DOUBLE),
    ("path", ColumnType.STRING),
    ("text", ColumnType.STRING),
]
MEDIA_TYPES = {
    "geojson": "application/geo+json",
    "flatgeobuf": "application/flatgeobuf",
    "parfocal": "application/json",
}
SUFFIXES = {"geojson": "geojson", "flatgeobuf": "fgb", "parfocal": "json"}


class ExportFormat(StrEnum):
    GEOJSON = "geojson"
    FLATGEOBUF = "flatgeobuf"
    PARFOCAL = "parfocal"


class RunNotReadyError(ConflictError):
    code = "run-not-ready"
    title = "Export a run once its import has finished"


@dataclass(frozen=True)
class Feature:
    kind: str
    object_id: ObjectId
    geometry: dict[str, Any]
    class_name: str | None
    origin: str
    score: float | None
    text: str | None = None
    probabilities: dict[str, float] | None = None


@dataclass(frozen=True)
class Plan:
    where: tuple[str, str | None, str]
    model: str
    count: int
    rows: list[Feature]
    chunk_keys: list[str]
    cell_classes: dict[int, str]
    unscored: bool = False
    colours: dict[str, str] | None = None
    slide: dict[str, Any] = field(default_factory=dict[str, Any])
    run: dict[str, Any] = field(default_factory=dict[str, Any])


router = APIRouter(prefix="/api/slides/{slide_id}/export", tags=["annotations"])


def confidence_of(score: int | None) -> float | None:
    return None if score is None else round(score / 255, 4)


def probabilities_of(
    stored: Sequence[int] | None, classes: Mapping[int, str]
) -> dict[str, float] | None:
    if stored is None or not classes:
        return None
    sums: dict[str, int] = {}
    for position, value in enumerate(stored):
        if (name := classes.get(position)) is not None:
            sums[name] = min(255, sums.get(name, 0) + value)
    return {name: round(value / 255, 4) for name, value in sums.items()}


def path_of(where: tuple[str, str | None, str], object_id: ObjectId) -> str:
    return ObjectPath(where[0], where[1], where[2], object_id).text()


def properties_of(feature: Feature, where: tuple[str, str | None, str]) -> dict[str, Any]:
    details: dict[str, Any] = {
        "id": feature.object_id.text(ascii=True),
        "path": path_of(where, feature.object_id),
        "kind": feature.kind,
        "origin": feature.origin,
    }
    if feature.score is not None:
        details["score"] = feature.score
    if feature.text is not None:
        details["text"] = feature.text
    return details


def measured(confidence: float | None) -> dict[str, Any]:
    return {} if confidence is None else {"measurements": {"Confidence": confidence}}


def scored(feature: Feature) -> dict[str, Any]:
    return {
        **({} if feature.score is None else {"score": feature.score}),
        **({"probabilities": feature.probabilities} if feature.probabilities else {}),
    }


def geojson_feature(
    feature: Feature,
    where: tuple[str, str | None, str],
    colours: dict[str, str] | None = None,
) -> dict[str, Any]:
    return {
        "type": "Feature",
        "id": feature.object_id.text(ascii=True),
        "geometry": feature.geometry,
        "properties": {
            "objectType": "cell" if feature.kind == "cell" else "annotation",
            "name": feature.object_id.text(ascii=True),
            **classification_in(feature.class_name, colours),
            **measured(feature.score),
            **scored(feature),
            "parfocal": properties_of(feature, where),
        },
    }


def parfocal_object(
    feature: Feature,
    where: tuple[str, str | None, str],
    _colours: dict[str, str] | None = None,
) -> dict[str, Any]:
    return {
        "kind": feature.kind,
        "source_id": feature.object_id.text(ascii=True),
        **({"class": feature.class_name} if feature.class_name else {}),
        **scored(feature),
        **({"text": feature.text} if feature.text is not None else {}),
        "geometry": feature.geometry,
        "properties": {"parfocal": properties_of(feature, where)},
    }


def flatgeobuf_feature(feature: Feature, where: tuple[str, str | None, str]) -> bytes:
    values = {
        "id": feature.object_id.text(ascii=True),
        "kind": feature.kind,
        "class": feature.class_name,
        "origin": feature.origin,
        "score": feature.score,
        "path": path_of(where, feature.object_id),
        "text": feature.text,
    }
    return flatgeobuf.feature(feature.geometry, COLUMNS, values)


def cell_feature(cell: Cell, plan: Plan) -> Feature:
    return Feature(
        "cell",
        ObjectId(Letter.CELL, cell.number, region=cell.region or None),
        cell_shape(cell.ring),
        plan.cell_classes.get(cell.class_index),
        "ai",
        None if plan.unscored else confidence_of(cell.score),
        probabilities=None if plan.unscored else probabilities_of(cell.probs, plan.cell_classes),
    )


def encoded(features: Iterable[Feature], plan: Plan, format: ExportFormat, first: bool) -> bytes:
    if format is ExportFormat.FLATGEOBUF:
        return b"".join(flatgeobuf_feature(feature, plan.where) for feature in features)
    shape = geojson_feature if format is ExportFormat.GEOJSON else parfocal_object
    parts = [
        json.dumps(
            shape(feature, plan.where, plan.colours), separators=(",", ":"), ensure_ascii=False
        )
        for feature in features
    ]
    if not parts:
        return b""
    return (("" if first else ",") + ",".join(parts)).encode()


def declared_classes(plan: Plan) -> dict[str, Any]:
    names: dict[str, str] = {}
    for _, name in sorted(plan.cell_classes.items()):
        names.setdefault(name.casefold(), name)
    if not names:
        return {}
    return {
        "classes": [
            {"name": name, "color": colour_of(name, plan.colours or {})} for name in names.values()
        ]
    }


def opening(plan: Plan, format: ExportFormat) -> bytes:
    match format:
        case ExportFormat.FLATGEOBUF:
            return flatgeobuf.header(plan.where[2][:255], COLUMNS, plan.count)
        case ExportFormat.GEOJSON:
            return b'{"type":"FeatureCollection","features":['
        case ExportFormat.PARFOCAL:
            head = {
                "format": "parfocal-results",
                "version": 1,
                "slide": {"file_name": plan.where[2][:255], **plan.slide},
                "model": {"name": plan.model[:120], **plan.run},
                **declared_classes(plan),
            }
            return json.dumps(head, ensure_ascii=False)[:-1].encode() + b',"objects":['


async def body(plan: Plan, format: ExportFormat, store: ResultStore) -> AsyncIterator[bytes]:
    yield opening(plan, format)
    written = bool(plan.rows)
    yield encoded(plan.rows, plan, format, first=True)
    for key in plan.chunk_keys:
        cells = await read_chunk(store, key)
        yield encoded((cell_feature(cell, plan) for cell in cells), plan, format, not written)
        written = written or bool(cells)
    if format is not ExportFormat.FLATGEOBUF:
        yield b"]}"


@dataclass(frozen=True)
class AiSet:
    id: uuid.UUID
    store: ResultStore


async def ai_class_names(
    connection: AsyncConnection,
    ai: AiSet,
    names: dict[uuid.UUID, str],
    wanted: set[tuple[str, int]],
) -> dict[tuple[str, int], str]:
    if not wanted:
        return {}
    classes = await set_classes(connection, ai.id, names)
    regions = await connection.execute(
        select(result_objects.c.number, result_objects.c.class_index).where(
            result_objects.c.result_set_id == ai.id,
            result_objects.c.kind == "region",
            result_objects.c.number.in_([number for kind, number in wanted if kind == "region"]),
        )
    )
    found = {("region", row.number): classes.get(row.class_index) for row in regions}
    cells = {number for kind, number in wanted if kind == "cell"}
    for chunk in await chunk_rows(connection, ai.id) if cells else ():
        if not cells:
            break
        for cell in await read_chunk(ai.store, chunk.object_key):
            if cell.number in cells:
                cells.discard(cell.number)
                found["cell", cell.number] = classes.get(cell.class_index)
    return {key: name for key, name in found.items() if name is not None}


async def annotation_rows(
    connection: AsyncConnection,
    slide_id: uuid.UUID,
    names: dict[uuid.UUID, str],
    task_id: uuid.UUID | None = None,
    seen: Sequence[ColumnElement[bool]] = (),
    ai: AiSet | None = None,
) -> list[Feature]:
    found = await connection.execute(
        select(
            annotations.c.kind,
            annotations.c.number,
            annotations.c.class_id,
            annotations.c.text,
            annotations.c.origin,
            annotations.c.source_number,
            func.ST_AsGeoJSON(annotations.c.geometry).label("geojson"),
        )
        .where(
            annotations.c.slide_id == slide_id,
            annotations.c.deleted_at.is_(None),
            annotations.c.task_id.is_(None)
            if task_id is None
            else annotations.c.task_id == task_id,
            *seen,
        )
        .order_by(annotations.c.kind, annotations.c.number)
    )
    rows = found.all()
    unnamed = {
        (str(row.kind), int(row.source_number))
        for row in rows
        if row.class_id is None and row.source_number is not None
    }
    from_ai = {} if ai is None else await ai_class_names(connection, ai, names, unnamed)
    return [
        Feature(
            row.kind,
            ObjectId(
                ANNOTATION_LETTERS[AnnotationKind(row.kind)],
                row.number,
                person=AnnotationKind(row.kind) in PERSON_MADE_AI_KINDS,
            ),
            json.loads(row.geojson),
            names.get(row.class_id)
            if row.class_id
            else from_ai.get((str(row.kind), row.source_number)),
            str(row.origin),
            None,
            row.text,
        )
        for row in rows
    ]


async def task_annotation_rows(
    connection: AsyncConnection,
    principal: CurrentPrincipal,
    slide_id: uuid.UUID,
    names: dict[uuid.UUID, str],
    task_id: uuid.UUID | None,
    store: ResultStore,
) -> list[Feature]:
    if task_id is None:
        return await annotation_rows(connection, slide_id, names)
    task = await task_slide(connection, principal, task_id, slide_id)
    if task.kind != TaskKind.ANNOTATE:
        mine = [annotations.c.created_by_user_id == user_of(principal)]
        return [
            *await annotation_rows(connection, slide_id, names),
            *await annotation_rows(connection, slide_id, names, task_id, mine),
        ]
    layer = await readable_layer(connection, principal, task_id, slide_id)
    ai = None if layer.result_set_id is None else AiSet(layer.result_set_id, store)
    if ai is not None and await claim_hidden_on(connection, principal, layer.project_id, slide_id):
        ai = None
    return await annotation_rows(
        connection,
        slide_id,
        names,
        task_id,
        seen_by(layer.blind_first, principal),
        ai,
    )


async def set_classes(
    connection: AsyncConnection, set_id: uuid.UUID, names: dict[uuid.UUID, str]
) -> dict[int, str]:
    rows = await connection.execute(
        select(
            result_set_classes.c.position,
            result_set_classes.c.class_id,
            result_set_classes.c.source_name,
        ).where(result_set_classes.c.result_set_id == set_id)
    )
    return {row.position: names.get(row.class_id) or str(row.source_name) for row in rows}


async def ai_rows(
    connection: AsyncConnection, set_id: uuid.UUID, classes: dict[int, str]
) -> list[Feature]:
    rows = await connection.execute(
        select(
            result_objects.c.kind,
            result_objects.c.number,
            result_objects.c.class_index,
            result_objects.c.score,
            result_objects.c.probabilities,
            func.ST_AsGeoJSON(result_objects.c.geometry).label("geojson"),
        )
        .where(result_objects.c.result_set_id == set_id)
        .order_by(result_objects.c.kind, result_objects.c.number)
    )
    return [
        Feature(
            row.kind,
            ObjectId(AI_LETTERS[row.kind], row.number),
            json.loads(row.geojson),
            None if row.class_index is None else classes.get(row.class_index),
            "ai",
            confidence_of(row.score),
            probabilities=probabilities_of(row.probabilities, classes),
        )
        for row in rows
    ]


async def chunk_rows(connection: AsyncConnection, set_id: uuid.UUID) -> Sequence[Any]:
    return (
        await connection.execute(
            select(result_chunks.c.object_key, result_chunks.c.cell_count)
            .where(result_chunks.c.result_set_id == set_id)
            .order_by(result_chunks.c.chunk)
        )
    ).all()


async def slide_facts(connection: AsyncConnection, slide_id: uuid.UUID) -> dict[str, Any]:
    row = (
        await connection.execute(
            select(slides.c.width, slides.c.height, slides.c.mpp_x).where(slides.c.id == slide_id)
        )
    ).one()
    facts = {"width": row.width, "height": row.height, "mpp": row.mpp_x}
    return {"slide_id": str(slide_id), **{name: value for name, value in facts.items() if value}}


async def run_facts(connection: AsyncConnection, set_id: uuid.UUID) -> tuple[str, dict[str, Any]]:
    row = (
        await connection.execute(
            select(
                result_sets.c.name, result_sets.c.model_version, result_sets.c.produced_at
            ).where(result_sets.c.id == set_id)
        )
    ).one()
    return row.name, {
        **({"version": row.model_version} if row.model_version else {}),
        **({"run_at": row.produced_at.isoformat()} if row.produced_at else {}),
    }


async def plan_of(
    connection: AsyncConnection,
    principal: CurrentPrincipal,
    slide_id: uuid.UUID,
    result_set_id: uuid.UUID | None,
    task_id: uuid.UUID | None,
    store: ResultStore,
) -> Plan:
    slide = await slide_row(connection, principal, slide_id)
    names = await class_names(connection, slide.project_id)
    where = await path_parts(connection, slide_id)
    rows = await task_annotation_rows(connection, principal, slide_id, names, task_id, store)
    colours = await project_colours(connection, slide.project_id)
    facts = await slide_facts(connection, slide_id)
    if result_set_id is None:
        return Plan(where, "Annotations", len(rows), rows, [], {}, colours=colours, slide=facts)
    found = await set_row(connection, principal, result_set_id)
    if found.slide_id != slide_id:
        raise NotFoundError("Result set not found")
    if found.status != ResultStatus.READY:
        raise RunNotReadyError
    await require_ai_shown(connection, principal, found.project_id, slide_id)
    shown = await ai_shown_on(connection, principal, found.project_id, slide_id)
    classes = await set_classes(connection, result_set_id, names) if shown.claim else {}
    ai = await ai_rows(connection, result_set_id, classes)
    if not shown.confidence:
        ai = [replace(item, score=None, probabilities=None) for item in ai]
    chunks = await chunk_rows(connection, result_set_id)
    name, run = await run_facts(connection, result_set_id)
    return Plan(
        where,
        name,
        len(ai) + sum(chunk.cell_count for chunk in chunks) + len(rows),
        [*ai, *rows],
        [chunk.object_key for chunk in chunks],
        classes,
        not shown.confidence,
        colours,
        facts,
        run,
    )


@router.get(
    "",
    operation_id="exportSlideObjects",
    response_class=StreamingResponse,
    responses={
        200: {
            "description": "Every annotation on the slide and, when named, every object of a run",
            "content": {
                media: {"schema": {"type": "string", "format": "binary"}}
                for media in MEDIA_TYPES.values()
            },
        }
    },
    **require(Permission.SEE_SLIDES),
)
async def export_slide_objects(
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
    format: ExportFormat = ExportFormat.GEOJSON,
    result_set_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
) -> StreamingResponse:
    plan = await plan_of(connection, principal, slide_id, result_set_id, task_id, results)
    return StreamingResponse(
        body(plan, format, results),
        media_type=MEDIA_TYPES[format],
        headers={
            "Content-Disposition": f'attachment; filename="parfocal-export.{SUFFIXES[format]}"',
            "X-Content-Type-Options": "nosniff",
            "X-Object-Count": str(plan.count),
        },
    )
