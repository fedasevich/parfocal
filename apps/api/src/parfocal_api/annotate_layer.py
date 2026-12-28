import json
import uuid
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import datetime
from types import SimpleNamespace
from typing import Annotated, Any, Literal

from fastapi import APIRouter, BackgroundTasks, Query, Response
from pydantic import BaseModel, Field, TypeAdapter, model_validator
from sqlalchemy import (
    Boolean,
    ColumnElement,
    Integer,
    String,
    Uuid,
    bindparam,
    cast,
    func,
    select,
    text,
    tuple_,
    update,
)
from sqlalchemy.dialects.postgresql import ARRAY, insert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.ai_run_names import among
from parfocal_api.annotate_sign_off import (
    LayerChange,
    log_layer_change,
    log_layer_changes,
    owner_change_allowed,
)
from parfocal_api.annotations import (
    LETTERS,
    SHAPES,
    AnnotationDraft,
    AnnotationEdit,
    AnnotationVersion,
    Geometry,
    InvalidShapeError,
    MultiPolygonGeometry,
    PointGeometry,
    PolygonGeometry,
    add_once,
    author_of,
    check_classes,
    check_shapes,
    checked,
    code_of,
    record_versions,
    words_for,
)
from parfocal_api.audit import AuditAction, AuditTarget
from parfocal_api.blind_first import held_by, holders_of, seen_by
from parfocal_api.blinding import ai_shown_on, require_ai_shown
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.numbering import reserve
from parfocal_api.outlines import cell_shape
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal, database_scope
from parfocal_api.problems import BadRequestError, ConflictError, NotFoundError, ProblemError
from parfocal_api.realtime import Realtime, RealtimeClient, RoomEvent
from parfocal_api.result_membership import require_in_set, stored_cells
from parfocal_api.review_locks import hold_task
from parfocal_api.review_order import (
    CheckState,
    Results,
    check_states,
    temperature_of,
)
from parfocal_api.reviewed_layer import (
    KINDS,
    NotAnAiObjectError,
    ai_object,
    assigned_slide,
    outline,
    task_slide,
)
from parfocal_api.room_access import RoomKind, room_name
from parfocal_api.tables import (
    AnnotationChange,
    AnnotationKind,
    AnnotationOrigin,
    annotation_versions,
    annotations,
    audit_events,
    result_chunks,
    result_objects,
    result_set_classes,
    result_sets,
)
from parfocal_api.task_kinds import annotate_only
from parfocal_common.chunk_store import Cell
from parfocal_common.object_ids import Letter, ObjectId
from parfocal_common.result_store import ResultStore
from parfocal_common.review_order import UNCALIBRATED, calibrated_shares

CHANGED_EVENT = "layer.object-changed"
SOURCE_INDEX = ["task_id", "slide_id", "kind", "source_number"]
SOURCE_WHERE = text("source_number IS NOT NULL")
AI_PAGE = 1000
MAX_AI_PAGE = 5000
TOP_SCORE = 255


class AiObjectEdit(BaseModel):
    geometry: Geometry | None = None
    class_id: uuid.UUID | None = None
    deleted: bool = False

    @model_validator(mode="after")
    def changes_something(self) -> AiObjectEdit:
        if self.geometry is not None:
            checked(self.geometry)
        if not self.deleted and self.class_id is None and self.geometry is None:
            raise ValueError("Retype, reshape or delete the object")
        return self


class AiObjectConfirm(BaseModel):
    geometry: Geometry | None = None

    @model_validator(mode="after")
    def valid_shape(self) -> AiObjectConfirm:
        if self.geometry is not None:
            checked(self.geometry)
        return self


class LayerObject(BaseModel):
    id: uuid.UUID
    slide_id: uuid.UUID
    kind: AnnotationKind
    number: int
    code: str
    origin: AnnotationOrigin
    source: str | None
    geometry: dict[str, Any]
    class_id: uuid.UUID | None
    text: str | None
    version: int
    created_by_user_id: uuid.UUID | None
    changed_by_user_id: uuid.UUID | None
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None


MAX_AI_BATCH = 5000


class AiObjectChange(BaseModel):
    object: str = Field(max_length=32)
    geometry: Geometry | None = None
    class_id: uuid.UUID | None = None
    deleted: bool = False
    version: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def valid_shape(self) -> AiObjectChange:
        if self.geometry is not None:
            checked(self.geometry)
        return self


MAX_BATCH_PARTS = 26


class RemovedObject(BaseModel):
    id: uuid.UUID
    version: int = Field(ge=1)


class AiObjectChanges(BaseModel):
    changes: list[AiObjectChange] = Field(min_length=1, max_length=MAX_AI_BATCH)
    added: list[AnnotationDraft] = Field(default_factory=list, max_length=MAX_BATCH_PARTS)
    removed: list[RemovedObject] = Field(default_factory=list, max_length=MAX_BATCH_PARTS)

    @model_validator(mode="after")
    def one_change_per_object(self) -> AiObjectChanges:
        if len({change.object for change in self.changes}) != len(self.changes):
            raise ValueError("Change each AI object once in a batch")
        return self


class ChangedAiObjects(BaseModel):
    objects: list[LayerObject]
    added: list[LayerObject] = []


class SharedLayer(BaseModel):
    task_id: uuid.UUID
    slide_id: uuid.UUID
    result_set_id: uuid.UUID | None
    objects: list[LayerObject]


type AiOutline = Annotated[
    PointGeometry | PolygonGeometry | MultiPolygonGeometry, Field(discriminator="type")
]

AI_OUTLINE: TypeAdapter[AiOutline] = TypeAdapter(AiOutline)


class ClassProbability(BaseModel):
    position: int
    class_id: uuid.UUID | None
    probability: float


class SharedAiObject(BaseModel):
    object: str
    kind: Literal["region", "cell"]
    number: int
    class_id: uuid.UUID | None
    score: float | None
    probabilities: list[ClassProbability] | None
    geometry: AiOutline
    check: CheckState


class SharedAiObjects(BaseModel):
    task_id: uuid.UUID
    slide_id: uuid.UUID
    result_set_id: uuid.UUID | None
    result_name: str | None
    total: int
    offset: int
    objects: list[SharedAiObject]


class LayerObjectChangedError(ConflictError):
    code = "annotation-changed"
    title = "This object changed since you loaded it"

    def __init__(self, current: LayerObject) -> None:
        deleted = " and deleted" if current.deleted_at else ""
        super().__init__(f"It is at version {current.version}{deleted}")
        self.current = current.model_dump(mode="json")


class CellShapeNeededError(BadRequestError):
    code = "cell-shape-needed"
    title = "Send the cell's outline when you change an AI cell"


class NotConfirmedError(ConflictError):
    code = "not-confirmed"
    title = "This AI object is not confirmed"


class NoAiResultsError(BadRequestError):
    code = "no-ai-results"
    title = "This task slide has no AI results"


router = APIRouter(
    prefix="/api/review-tasks/{task_id}/slides/{slide_id}/shared-layer", tags=["review-tasks"]
)

LAST_CHANGE = (
    select(annotation_versions.c.changed_by_user_id)
    .where(annotation_versions.c.annotation_id == annotations.c.id)
    .order_by(annotation_versions.c.version.desc())
    .limit(1)
    .scalar_subquery()
)

COLUMNS = (
    annotations.c.id,
    annotations.c.slide_id,
    annotations.c.kind,
    annotations.c.number,
    annotations.c.origin,
    annotations.c.source_number,
    func.ST_AsGeoJSON(annotations.c.geometry).label("geojson"),
    annotations.c.class_id,
    annotations.c.text,
    annotations.c.version,
    annotations.c.created_by_user_id,
    LAST_CHANGE.label("changed_by_user_id"),
    annotations.c.created_at,
    annotations.c.updated_at,
    annotations.c.deleted_at,
)


def object_of(row: Any) -> LayerObject:
    kind = AnnotationKind(row.kind)
    source = (
        None
        if row.source_number is None
        else ObjectId(LETTERS[kind], row.source_number).text(ascii=True)
    )
    return LayerObject(
        id=row.id,
        slide_id=row.slide_id,
        kind=kind,
        number=row.number,
        code=code_of(kind, row.number),
        origin=AnnotationOrigin(row.origin),
        source=source,
        geometry=json.loads(row.geojson),
        class_id=row.class_id,
        text=row.text,
        version=row.version,
        created_by_user_id=row.created_by_user_id,
        changed_by_user_id=row.changed_by_user_id,
        created_at=row.created_at,
        updated_at=row.updated_at,
        deleted_at=row.deleted_at,
    )


def in_layer(task_id: uuid.UUID, slide_id: uuid.UUID) -> list[Any]:
    return [annotations.c.task_id == task_id, annotations.c.slide_id == slide_id]


async def layer_object(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    annotation_id: uuid.UUID,
    seen: Sequence[ColumnElement[bool]] = (),
) -> LayerObject:
    row = (
        await connection.execute(
            select(*COLUMNS).where(
                *in_layer(task_id, slide_id), annotations.c.id == annotation_id, *seen
            )
        )
    ).one_or_none()
    if row is None:
        raise NotFoundError("Object not found")
    return object_of(row)


async def readable_layer(
    connection: AsyncConnection, principal: Principal, task_id: uuid.UUID, slide_id: uuid.UUID
) -> Any:
    row = await task_slide(connection, principal, task_id, slide_id)
    annotate_only(row.kind)
    return row


async def editable_layer(
    connection: AsyncConnection,
    principal: Principal,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    reason: str | None = None,
) -> Any:
    await hold_task(connection, task_id)
    row = await readable_layer(connection, principal, task_id, slide_id)
    if await owner_change_allowed(connection, principal, row, reason):
        return row
    return await assigned_slide(connection, principal, task_id, slide_id, review=False)


async def logged(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    code: str,
    change: LayerChange,
    reason: str | None,
) -> None:
    if row.slide_signed_off_at is not None and reason is not None:
        await log_layer_change(connection, principal, row, code, change, reason)


async def imported_from(connection: AsyncConnection, annotation_id: uuid.UUID) -> str | None:
    details = await connection.scalar(
        select(audit_events.c.details)
        .where(
            audit_events.c.target_type == AuditTarget.ANNOTATION,
            audit_events.c.target_id == annotation_id,
            audit_events.c.action == AuditAction.ANNOTATION_IMPORTED,
        )
        .order_by(audit_events.c.seq)
        .limit(1)
    )
    name = None if details is None else json.loads(details).get("file_name")
    return name if isinstance(name, str) else None


async def announce(
    connection: AsyncConnection,
    background: BackgroundTasks,
    live: Realtime,
    row: Any,
    annotation_id: uuid.UUID,
) -> None:
    author = await held_by(connection, row, annotation_id)
    publish_change(background, live, row, annotation_id, author)


def publish_change(
    background: BackgroundTasks,
    live: Realtime,
    row: Any,
    annotation_id: uuid.UUID,
    author: uuid.UUID | None,
) -> None:
    event = RoomEvent(
        kind=CHANGED_EVENT,
        ids={"task": row.task_id, "slide": row.slide_id, "annotation": annotation_id},
    )
    room = (
        room_name(RoomKind.TASK, row.task_id)
        if author is None
        else room_name(RoomKind.USER, author)
    )
    background.add_task(live.publish, row.tenant_id, [room], event)


@router.get("", operation_id="getSharedLayer", **require(Permission.SEE_SLIDES))
async def get_shared_layer(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> SharedLayer:
    row = await readable_layer(connection, principal, task_id, slide_id)
    rows = await connection.execute(
        select(*COLUMNS)
        .where(
            *in_layer(task_id, slide_id),
            annotations.c.deleted_at.is_(None)
            | (annotations.c.origin == AnnotationOrigin.AI_EDITED),
            *seen_by(row.blind_first, principal),
        )
        .order_by(annotations.c.kind, annotations.c.number)
    )
    return SharedLayer(
        task_id=task_id,
        slide_id=slide_id,
        result_set_id=row.result_set_id,
        objects=[object_of(item) for item in rows],
    )


@router.post(
    "/objects",
    operation_id="createSharedObject",
    status_code=201,
    **require(Permission.REVIEW, write=True),
)
async def create_shared_object(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    draft: AnnotationDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
    reason: Annotated[str | None, Query(max_length=500)] = None,
) -> LayerObject:
    row = await editable_layer(connection, principal, task_id, slide_id, reason)
    slide = SimpleNamespace(id=slide_id, project_id=row.project_id)
    made = await add_once(connection, principal, slide, [draft], task_id=task_id)
    result = await layer_object(connection, task_id, slide_id, made.refs[0].id)
    if made.new:
        await announce(connection, background, live, row, result.id)
        await logged(connection, principal, row, result.code, LayerChange.ADDED, reason)
    return result


async def ai_shape(
    connection: AsyncConnection,
    row: Any,
    kind: AnnotationKind,
    found: ObjectId,
    geometry: Geometry | None,
) -> Any:
    if geometry is not None:
        return await outline(connection, kind, geometry)
    if kind is AnnotationKind.CELL:
        raise CellShapeNeededError
    return (
        select(result_objects.c.geometry)
        .where(
            result_objects.c.result_set_id == row.result_set_id,
            result_objects.c.kind == "region",
            result_objects.c.number == found.number,
        )
        .scalar_subquery()
    )


async def copy_of(
    connection: AsyncConnection, row: Any, kind: AnnotationKind, number: int
) -> LayerObject | None:
    found = (
        await connection.execute(
            select(*COLUMNS).where(
                *in_layer(row.task_id, row.slide_id),
                annotations.c.kind == kind,
                annotations.c.source_number == number,
            )
        )
    ).one_or_none()
    return None if found is None else object_of(found)


def undone(copy: LayerObject) -> bool:
    return copy.origin is AnnotationOrigin.AI_CONFIRMED and copy.deleted_at is not None


def parsed_source(row: Any, object_id: str) -> tuple[ObjectId, AnnotationKind]:
    found = ai_object(object_id)
    if found.split:
        raise NotAnAiObjectError("Only whole AI objects are copied into the layer")
    if row.result_set_id is None:
        raise NoAiResultsError
    return found, KINDS[found.letter]


async def source_of(
    connection: AsyncConnection, store: ResultStore, row: Any, object_id: str
) -> tuple[ObjectId, AnnotationKind]:
    found, kind = parsed_source(row, object_id)
    await require_in_set(connection, store, row.result_set_id, [found])
    return found, kind


async def open_copy(
    connection: AsyncConnection, row: Any, kind: AnnotationKind, found: ObjectId
) -> LayerObject | None:
    existing = await copy_of(connection, row, kind, found.number)
    if existing is not None and not undone(existing):
        raise LayerObjectChangedError(existing)
    return existing


async def copy_in(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    kind: AnnotationKind,
    found: ObjectId,
    values: dict[str, Any],
    change: AnnotationChange,
) -> uuid.UUID:
    tenant_id = database_scope(principal).tenant_id
    assert tenant_id is not None
    number = await reserve(connection, tenant_id, row.slide_id, LETTERS[kind], 1)
    made = await connection.scalar(
        insert(annotations)
        .values(
            tenant_id=tenant_id,
            project_id=row.project_id,
            slide_id=row.slide_id,
            task_id=row.task_id,
            kind=kind,
            number=number,
            source_number=found.number,
            created_by_user_id=author_of(principal),
            **values,
        )
        .on_conflict_do_nothing(index_elements=SOURCE_INDEX, index_where=SOURCE_WHERE)
        .returning(annotations.c.id)
    )
    if made is None:
        raced = await copy_of(connection, row, kind, found.number)
        assert raced is not None
        raise LayerObjectChangedError(raced)
    await record_versions(connection, [made], change, principal)
    return made


async def revive(
    connection: AsyncConnection,
    principal: Principal,
    copy: LayerObject,
    values: dict[str, Any],
    change: AnnotationChange,
) -> uuid.UUID:
    revived = await connection.scalar(
        update(annotations)
        .where(
            annotations.c.id == copy.id,
            annotations.c.version == copy.version,
            annotations.c.origin == AnnotationOrigin.AI_CONFIRMED,
            annotations.c.deleted_at.is_not(None),
        )
        .values(version=annotations.c.version + 1, updated_at=func.now(), **values)
        .returning(annotations.c.id)
    )
    if revived is None:
        raise LayerObjectChangedError(copy)
    await record_versions(connection, [copy.id], change, principal)
    return copy.id


@router.put(
    "/ai/{object_id}",
    operation_id="changeAiObject",
    status_code=201,
    **require(Permission.REVIEW, write=True),
)
async def change_ai_object(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    draft: AiObjectEdit,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
    results: Results,
    reason: Annotated[str | None, Query(max_length=500)] = None,
) -> LayerObject:
    row = await editable_layer(connection, principal, task_id, slide_id, reason)
    found, kind = await source_of(connection, results, row, object_id)
    existing = await open_copy(connection, row, kind, found)
    if draft.class_id is not None:
        await check_classes(connection, row.project_id, {draft.class_id})
    values = {
        "geometry": await ai_shape(connection, row, kind, found, draft.geometry),
        "class_id": draft.class_id,
        "origin": AnnotationOrigin.AI_EDITED,
        "deleted_at": func.now() if draft.deleted else None,
    }
    change = AnnotationChange.DELETED if draft.deleted else AnnotationChange.EDITED
    made = (
        await copy_in(connection, principal, row, kind, found, values, change)
        if existing is None
        else await revive(connection, principal, existing, values, change)
    )
    await announce(connection, background, live, row, made)
    logged_as = LayerChange.DELETED if draft.deleted else LayerChange.EDITED
    await logged(connection, principal, row, found.text(ascii=True), logged_as, reason)
    return await layer_object(connection, task_id, slide_id, made)


INSERT_COPIES = text(
    "INSERT INTO annotations (tenant_id, project_id, slide_id, task_id, kind, number, "
    "source_number, created_by_user_id, geometry, class_id, origin, deleted_at) "
    "SELECT :tenant_id, :project_id, :slide_id, :task_id, kind, number, source, :user_id, "
    "CASE WHEN shape IS NULL THEN (SELECT geometry FROM result_objects "
    "WHERE result_set_id = :set_id AND result_objects.kind = 'region' "
    "AND result_objects.number = source) "
    "ELSE ST_SetSRID(ST_GeomFromGeoJSON(shape), 0) END, "
    "class_id, :origin, CASE WHEN deleted THEN now() END "
    "FROM unnest(:kinds, :numbers, :sources, :shapes, :class_ids, :deleted) "
    "AS given(kind, number, source, shape, class_id, deleted) "
    "ORDER BY kind, source "
    "ON CONFLICT (task_id, slide_id, kind, source_number) WHERE source_number IS NOT NULL "
    "DO NOTHING RETURNING id, kind, source_number"
).bindparams(
    bindparam("tenant_id", type_=Uuid()),
    bindparam("project_id", type_=Uuid()),
    bindparam("slide_id", type_=Uuid()),
    bindparam("task_id", type_=Uuid()),
    bindparam("user_id", type_=Uuid()),
    bindparam("set_id", type_=Uuid()),
    bindparam("origin", type_=String()),
    bindparam("kinds", type_=ARRAY(String())),
    bindparam("numbers", type_=ARRAY(Integer())),
    bindparam("sources", type_=ARRAY(Integer())),
    bindparam("shapes", type_=ARRAY(String())),
    bindparam("class_ids", type_=ARRAY(Uuid())),
    bindparam("deleted", type_=ARRAY(Boolean())),
)

UPDATE_COPIES = text(
    "UPDATE annotations AS held SET version = held.version + 1, updated_at = now(), "
    "origin = :origin, deleted_at = CASE WHEN given.deleted THEN now() END, "
    "geometry = CASE "
    "WHEN given.shape IS NOT NULL THEN ST_SetSRID(ST_GeomFromGeoJSON(given.shape), 0) "
    "WHEN given.revive THEN (SELECT geometry FROM result_objects "
    "WHERE result_set_id = :set_id AND result_objects.kind = 'region' "
    "AND result_objects.number = held.source_number) "
    "ELSE held.geometry END, "
    "class_id = CASE WHEN given.set_class THEN given.class_id ELSE held.class_id END "
    "FROM unnest(:ids, :versions, :revives, :shapes, :set_classes, :class_ids, :deleted) "
    "AS given(id, version, revive, shape, set_class, class_id, deleted) "
    "WHERE held.id = given.id AND held.version = given.version "
    "AND (NOT given.revive OR (held.origin = :confirmed AND held.deleted_at IS NOT NULL)) "
    "RETURNING held.id"
).bindparams(
    bindparam("set_id", type_=Uuid()),
    bindparam("origin", type_=String()),
    bindparam("confirmed", type_=String()),
    bindparam("ids", type_=ARRAY(Uuid())),
    bindparam("versions", type_=ARRAY(Integer())),
    bindparam("revives", type_=ARRAY(Boolean())),
    bindparam("shapes", type_=ARRAY(String())),
    bindparam("set_classes", type_=ARRAY(Boolean())),
    bindparam("class_ids", type_=ARRAY(Uuid())),
    bindparam("deleted", type_=ARRAY(Boolean())),
)


@dataclass(frozen=True)
class Sourced:
    draft: AiObjectChange
    found: ObjectId
    kind: AnnotationKind

    @property
    def key(self) -> tuple[AnnotationKind, int]:
        return self.kind, self.found.number


def without_repeats(changes: Sequence[Sourced]) -> Iterator[list[Sourced]]:
    part: list[Sourced] = []
    taken: set[tuple[AnnotationKind, int]] = set()
    for change in changes:
        if change.key in taken:
            yield part
            part, taken = [], set()
        part.append(change)
        taken.add(change.key)
    yield part


def sourced_in(keys: Sequence[tuple[AnnotationKind, int]]) -> ColumnElement[bool]:
    wanted = (
        func.unnest(
            cast([str(kind) for kind, _ in keys], ARRAY(String())),
            cast([number for _, number in keys], ARRAY(Integer())),
        )
        .table_valued("kind", "number")
        .render_derived()
    )
    return tuple_(annotations.c.kind, annotations.c.source_number).in_(
        select(wanted.c.kind, wanted.c.number)
    )


async def lock_in_order(
    connection: AsyncConnection,
    row: Any,
    changes: Sequence[Sourced],
    others: Sequence[uuid.UUID],
) -> None:
    await connection.execute(
        select(annotations.c.id)
        .where(
            *in_layer(row.task_id, row.slide_id),
            sourced_in([change.key for change in changes]) | among(annotations.c.id, others),
        )
        .order_by(annotations.c.id)
        .with_for_update(key_share=True)
    )


async def copies_of(
    connection: AsyncConnection, row: Any, keys: Sequence[tuple[AnnotationKind, int]]
) -> dict[tuple[AnnotationKind, int], LayerObject]:
    rows = await connection.execute(
        select(*COLUMNS).where(*in_layer(row.task_id, row.slide_id), sourced_in(keys))
    )
    return {(AnnotationKind(item.kind), item.source_number): object_of(item) for item in rows}


def refusal(change: Sourced, copy: LayerObject | None) -> ProblemError | None:
    geometry = change.draft.geometry
    if copy is not None and not undone(copy):
        if change.draft.version != copy.version:
            return LayerObjectChangedError(copy)
    elif geometry is None and change.kind is AnnotationKind.CELL:
        return CellShapeNeededError()
    if geometry is not None and geometry.type not in SHAPES[change.kind]:
        return InvalidShapeError(f"A {change.kind} cannot be a {geometry.type}")
    return None


async def require_all_allowed(
    connection: AsyncConnection,
    changes: Sequence[Sourced],
    copies: dict[tuple[AnnotationKind, int], LayerObject],
) -> None:
    shapes: list[str] = []
    failure: ProblemError | None = None
    for change in changes:
        failure = refusal(change, copies.get(change.key))
        if failure is not None:
            break
        if change.draft.geometry is not None:
            shapes.append(change.draft.geometry.model_dump_json())
    if shapes:
        await check_shapes(connection, shapes, numbered=False)
    if failure is not None:
        raise failure


def shape_of(change: Sourced) -> str | None:
    geometry = change.draft.geometry
    return None if geometry is None else geometry.model_dump_json()


async def insert_copies(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    new: Sequence[Sourced],
) -> dict[tuple[AnnotationKind, int], uuid.UUID]:
    if not new:
        return {}
    tenant_id = database_scope(principal).tenant_id
    assert tenant_id is not None
    numbers: dict[tuple[AnnotationKind, int], int] = {}
    for kind in AnnotationKind:
        of_kind = [change for change in new if change.kind is kind]
        if not of_kind:
            continue
        first = await reserve(connection, tenant_id, row.slide_id, LETTERS[kind], len(of_kind))
        for offset, change in enumerate(of_kind):
            numbers[change.key] = first + offset
    made = await connection.execute(
        INSERT_COPIES,
        {
            "tenant_id": tenant_id,
            "project_id": row.project_id,
            "slide_id": row.slide_id,
            "task_id": row.task_id,
            "user_id": author_of(principal),
            "set_id": row.result_set_id,
            "origin": AnnotationOrigin.AI_EDITED,
            "kinds": [change.kind.value for change in new],
            "numbers": [numbers[change.key] for change in new],
            "sources": [change.found.number for change in new],
            "shapes": [shape_of(change) for change in new],
            "class_ids": [change.draft.class_id for change in new],
            "deleted": [change.draft.deleted for change in new],
        },
    )
    ids = {(AnnotationKind(item.kind), item.source_number): item.id for item in made}
    raced = [change.key for change in new if change.key not in ids]
    if raced:
        raise LayerObjectChangedError((await copies_of(connection, row, raced[:1]))[raced[0]])
    return ids


async def update_copies(
    connection: AsyncConnection,
    row: Any,
    stored: Sequence[tuple[Sourced, LayerObject]],
) -> dict[tuple[AnnotationKind, int], uuid.UUID]:
    if not stored:
        return {}
    revived = [undone(copy) for _, copy in stored]
    written = set(
        await connection.scalars(
            UPDATE_COPIES,
            {
                "set_id": row.result_set_id,
                "origin": AnnotationOrigin.AI_EDITED,
                "confirmed": AnnotationOrigin.AI_CONFIRMED,
                "ids": [copy.id for _, copy in stored],
                "versions": [copy.version for _, copy in stored],
                "revives": revived,
                "shapes": [shape_of(change) for change, _ in stored],
                "set_classes": [
                    revive or "class_id" in change.draft.model_fields_set
                    for (change, _), revive in zip(stored, revived, strict=True)
                ],
                "class_ids": [change.draft.class_id for change, _ in stored],
                "deleted": [change.draft.deleted for change, _ in stored],
            },
        )
    )
    for _, copy in stored:
        if copy.id not in written:
            raise LayerObjectChangedError(copy)
    return {change.key: copy.id for change, copy in stored}


async def change_together(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    changes: Sequence[Sourced],
) -> list[uuid.UUID]:
    copies = await copies_of(connection, row, [change.key for change in changes])
    await require_all_allowed(connection, changes, copies)
    new = [change for change in changes if change.key not in copies]
    stored = [(change, copies[change.key]) for change in changes if change.key in copies]
    ids = await insert_copies(connection, principal, row, new)
    ids |= await update_copies(connection, row, stored)
    for recorded, deleted in ((AnnotationChange.EDITED, False), (AnnotationChange.DELETED, True)):
        those = [ids[change.key] for change in changes if change.draft.deleted is deleted]
        if those:
            await record_versions(connection, those, recorded, principal)
    return [ids[change.key] for change in changes]


async def announce_each(
    connection: AsyncConnection,
    background: BackgroundTasks,
    live: Realtime,
    row: Any,
    ids: Sequence[uuid.UUID],
) -> None:
    authors = await holders_of(connection, row, ids)
    for annotation_id in ids:
        publish_change(background, live, row, annotation_id, authors.get(annotation_id))


async def logged_each(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    changes: Sequence[Sourced],
    reason: str | None,
) -> None:
    if row.slide_signed_off_at is None or reason is None:
        return
    await log_layer_changes(
        connection,
        principal,
        row,
        [
            (
                change.found.text(ascii=True),
                LayerChange.DELETED if change.draft.deleted else LayerChange.EDITED,
            )
            for change in changes
        ],
        reason,
    )


async def objects_in_order(
    connection: AsyncConnection, row: Any, ids: Sequence[uuid.UUID]
) -> list[LayerObject]:
    rows = await connection.execute(
        select(*COLUMNS).where(*in_layer(row.task_id, row.slide_id), among(annotations.c.id, ids))
    )
    found = {item.id: object_of(item) for item in rows}
    return [found[annotation_id] for annotation_id in ids]


@router.post(
    "/ai-changes",
    operation_id="changeAiObjects",
    **require(Permission.REVIEW, write=True),
)
async def change_ai_objects(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    batch: AiObjectChanges,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
    results: Results,
    reason: Annotated[str | None, Query(max_length=500)] = None,
) -> ChangedAiObjects:
    row = await editable_layer(connection, principal, task_id, slide_id, reason)
    sources = [Sourced(change, *parsed_source(row, change.object)) for change in batch.changes]
    await require_in_set(
        connection, results, row.result_set_id, [change.found for change in sources]
    )
    class_ids = {change.class_id for change in batch.changes if change.class_id is not None}
    if class_ids:
        await check_classes(connection, row.project_id, class_ids)
    saved: list[LayerObject] = []
    async with connection.begin_nested():
        await lock_in_order(connection, row, sources, [gone.id for gone in batch.removed])
        for part in without_repeats(sources):
            made = await change_together(connection, principal, row, part)
            await announce_each(connection, background, live, row, made)
            await logged_each(connection, principal, row, part, reason)
            saved.extend(await objects_in_order(connection, row, made))
        added = await add_parts(connection, principal, row, batch.added, background, live, reason)
        for gone in batch.removed:
            removed = await save(
                connection,
                principal,
                row,
                gone.id,
                gone.version,
                {"deleted_at": func.now()},
                AnnotationChange.DELETED,
            )
            await announce(connection, background, live, row, gone.id)
            await logged(connection, principal, row, removed.code, LayerChange.DELETED, reason)
    return ChangedAiObjects(objects=saved, added=added)


async def add_parts(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    drafts: Sequence[AnnotationDraft],
    background: BackgroundTasks,
    live: Realtime,
    reason: str | None,
) -> list[LayerObject]:
    if not drafts:
        return []
    slide = SimpleNamespace(id=row.slide_id, project_id=row.project_id)
    made = await add_once(connection, principal, slide, drafts, task_id=row.task_id)
    added: list[LayerObject] = []
    for ref in made.refs:
        part = await layer_object(connection, row.task_id, row.slide_id, ref.id)
        if ref.id in made.new:
            await announce(connection, background, live, row, ref.id)
            await logged(connection, principal, row, part.code, LayerChange.ADDED, reason)
        added.append(part)
    return added


@router.post(
    "/ai/{object_id}/confirm",
    operation_id="confirmAiObject",
    status_code=201,
    **require(Permission.REVIEW, write=True),
)
async def confirm_ai_object(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    draft: AiObjectConfirm,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
    results: Results,
    reason: Annotated[str | None, Query(max_length=500)] = None,
) -> LayerObject:
    row = await editable_layer(connection, principal, task_id, slide_id, reason)
    found, kind = await source_of(connection, results, row, object_id)
    existing = await open_copy(connection, row, kind, found)
    values = {
        "geometry": await ai_shape(
            connection,
            row,
            kind,
            found,
            draft.geometry if kind is AnnotationKind.CELL else None,
        ),
        "class_id": None,
        "origin": AnnotationOrigin.AI_CONFIRMED,
        "deleted_at": None,
    }
    made = (
        await copy_in(connection, principal, row, kind, found, values, AnnotationChange.CREATED)
        if existing is None
        else await revive(connection, principal, existing, values, AnnotationChange.RESTORED)
    )
    await announce(connection, background, live, row, made)
    await logged(connection, principal, row, found.text(ascii=True), LayerChange.EDITED, reason)
    return await layer_object(connection, task_id, slide_id, made)


@router.delete(
    "/ai/{object_id}/confirm",
    operation_id="undoAiConfirm",
    status_code=204,
    **require(Permission.REVIEW, write=True),
)
async def undo_ai_confirm(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    version: Annotated[int, Query(ge=1)],
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
    reason: Annotated[str | None, Query(max_length=500)] = None,
) -> Response:
    row = await editable_layer(connection, principal, task_id, slide_id, reason)
    found, kind = parsed_source(row, object_id)
    existing = await copy_of(connection, row, kind, found.number)
    if existing is None or existing.origin is not AnnotationOrigin.AI_CONFIRMED or undone(existing):
        raise NotConfirmedError
    await save(
        connection,
        principal,
        row,
        existing.id,
        version,
        {"deleted_at": func.now()},
        AnnotationChange.DELETED,
    )
    await announce(connection, background, live, row, existing.id)
    await logged(connection, principal, row, found.text(ascii=True), LayerChange.EDITED, reason)
    return Response(status_code=204)


async def save(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    annotation_id: uuid.UUID,
    version: int,
    values: dict[str, Any],
    change: AnnotationChange,
) -> LayerObject:
    seen = seen_by(row.blind_first, principal)
    current = await layer_object(connection, row.task_id, row.slide_id, annotation_id, seen)
    changed = await connection.scalar(
        update(annotations)
        .where(
            *in_layer(row.task_id, row.slide_id),
            annotations.c.id == annotation_id,
            annotations.c.version == version,
            annotations.c.deleted_at.is_(None),
        )
        .values(version=annotations.c.version + 1, updated_at=func.now(), **values)
        .returning(annotations.c.id)
    )
    if changed is None:
        raise LayerObjectChangedError(current)
    await record_versions(connection, [annotation_id], change, principal)
    return await layer_object(connection, row.task_id, row.slide_id, annotation_id)


@router.patch(
    "/objects/{annotation_id}",
    operation_id="changeSharedObject",
    **require(Permission.REVIEW, write=True),
)
async def change_shared_object(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    annotation_id: uuid.UUID,
    edit: AnnotationEdit,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
    reason: Annotated[str | None, Query(max_length=500)] = None,
) -> LayerObject:
    row = await editable_layer(connection, principal, task_id, slide_id, reason)
    current = await layer_object(
        connection, task_id, slide_id, annotation_id, seen_by(row.blind_first, principal)
    )
    values: dict[str, Any] = {}
    if edit.geometry is not None:
        values["geometry"] = await outline(connection, current.kind, edit.geometry)
    if "class_id" in edit.model_fields_set:
        if edit.class_id is not None:
            await check_classes(connection, row.project_id, {edit.class_id})
        values["class_id"] = edit.class_id
    if "text" in edit.model_fields_set:
        values["text"] = words_for(current.kind, edit.text)
    if current.origin is AnnotationOrigin.AI_CONFIRMED:
        values["origin"] = AnnotationOrigin.AI_EDITED
    saved = await save(
        connection, principal, row, annotation_id, edit.version, values, AnnotationChange.EDITED
    )
    await announce(connection, background, live, row, annotation_id)
    await logged(connection, principal, row, saved.code, LayerChange.EDITED, reason)
    return saved


@router.delete(
    "/objects/{annotation_id}",
    operation_id="deleteSharedObject",
    status_code=204,
    **require(Permission.REVIEW, write=True),
)
async def delete_shared_object(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    annotation_id: uuid.UUID,
    version: Annotated[int, Query(ge=1)],
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
    reason: Annotated[str | None, Query(max_length=500)] = None,
) -> Response:
    row = await editable_layer(connection, principal, task_id, slide_id, reason)
    current = await layer_object(
        connection, task_id, slide_id, annotation_id, seen_by(row.blind_first, principal)
    )
    values: dict[str, Any] = {"deleted_at": func.now()}
    if current.origin is AnnotationOrigin.AI_CONFIRMED:
        values["origin"] = AnnotationOrigin.AI_EDITED
    gone = await save(
        connection, principal, row, annotation_id, version, values, AnnotationChange.DELETED
    )
    await announce(connection, background, live, row, annotation_id)
    await logged(connection, principal, row, gone.code, LayerChange.DELETED, reason)
    return Response(status_code=204)


@router.get(
    "/objects/{annotation_id}/history",
    operation_id="listSharedObjectHistory",
    **require(Permission.SEE_SLIDES),
)
async def list_shared_object_history(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    annotation_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> list[AnnotationVersion]:
    row = await readable_layer(connection, principal, task_id, slide_id)
    await layer_object(
        connection, task_id, slide_id, annotation_id, seen_by(row.blind_first, principal)
    )
    rows = await connection.execute(
        select(
            annotation_versions.c.version,
            annotation_versions.c.change,
            func.ST_AsGeoJSON(annotation_versions.c.geometry).label("geojson"),
            annotation_versions.c.class_id,
            annotation_versions.c.text,
            annotation_versions.c.changed_by_user_id,
            annotation_versions.c.changed_at,
        )
        .where(annotation_versions.c.annotation_id == annotation_id)
        .order_by(annotation_versions.c.version)
    )
    file_name = await imported_from(connection, annotation_id)
    return [
        AnnotationVersion(
            version=item.version,
            change=AnnotationChange(item.change),
            geometry=json.loads(item.geojson),
            class_id=item.class_id,
            text=item.text,
            changed_by_user_id=item.changed_by_user_id,
            changed_at=item.changed_at,
            file_name=file_name if item.change == AnnotationChange.CREATED else None,
        )
        for item in rows
    ]


def fraction(score: int | None) -> float | None:
    return None if score is None else score / TOP_SCORE


async def class_ids(connection: AsyncConnection, set_id: uuid.UUID) -> dict[int, uuid.UUID]:
    rows = await connection.execute(
        select(result_set_classes.c.position, result_set_classes.c.class_id).where(
            result_set_classes.c.result_set_id == set_id,
            result_set_classes.c.class_id.is_not(None),
        )
    )
    return {row.position: row.class_id for row in rows}


async def ai_regions(
    connection: AsyncConnection, set_id: uuid.UUID, offset: int, limit: int
) -> list[Any]:
    rows = await connection.execute(
        select(
            result_objects.c.number,
            result_objects.c.class_index,
            result_objects.c.score,
            func.ST_AsGeoJSON(result_objects.c.geometry).label("geojson"),
        )
        .where(result_objects.c.result_set_id == set_id, result_objects.c.kind == "region")
        .order_by(result_objects.c.number)
        .offset(offset)
        .limit(limit)
    )
    return list(rows)


async def ai_cells(
    connection: AsyncConnection, store: ResultStore, set_id: uuid.UUID, offset: int, limit: int
) -> list[Cell]:
    chunks = await connection.execute(
        select(result_chunks.c.object_key, result_chunks.c.cell_count)
        .where(result_chunks.c.result_set_id == set_id)
        .order_by(result_chunks.c.chunk)
    )
    found: list[Cell] = []
    skip = offset
    for chunk in chunks:
        if len(found) == limit:
            break
        if skip >= chunk.cell_count:
            skip -= chunk.cell_count
            continue
        cells = await stored_cells(store, chunk.object_key)
        found.extend(cells[skip : skip + limit - len(found)])
        skip = 0
    return found


def class_probabilities(
    cell: Cell, classes: dict[int, uuid.UUID], temperature: float
) -> list[ClassProbability] | None:
    if not cell.probs:
        return None
    return [
        ClassProbability(position=position, class_id=classes.get(position), probability=share)
        for position, share in enumerate(calibrated_shares(cell.probs, temperature))
    ]


def cell_outline(ring: Sequence[float]) -> AiOutline:
    return AI_OUTLINE.validate_python(cell_shape(ring))


async def ai_counts(connection: AsyncConnection, set_id: uuid.UUID) -> tuple[int, int]:
    regions = await connection.scalar(
        select(func.count()).where(
            result_objects.c.result_set_id == set_id, result_objects.c.kind == "region"
        )
    )
    cells = await connection.scalar(
        select(func.coalesce(func.sum(result_chunks.c.cell_count), 0)).where(
            result_chunks.c.result_set_id == set_id
        )
    )
    return int(regions or 0), int(cells or 0)


@router.get(
    "/ai",
    operation_id="listSharedAiObjects",
    **require(Permission.SEE_SLIDES),
)
async def list_shared_ai_objects(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=MAX_AI_PAGE)] = AI_PAGE,
) -> SharedAiObjects:
    row = await readable_layer(connection, principal, task_id, slide_id)
    set_id = row.result_set_id
    if set_id is None:
        return SharedAiObjects(
            task_id=task_id,
            slide_id=slide_id,
            result_set_id=None,
            result_name=None,
            total=0,
            offset=offset,
            objects=[],
        )
    await require_ai_shown(connection, principal, row.project_id, slide_id)
    name = await connection.scalar(select(result_sets.c.name).where(result_sets.c.id == set_id))
    region_total, cell_total = await ai_counts(connection, set_id)
    states = await check_states(connection, task_id, [slide_id])
    shown = await ai_shown_on(connection, principal, row.project_id, slide_id)
    classes = await class_ids(connection, set_id) if shown.claim else {}

    def check(letter: Letter, number: int) -> CheckState:
        return states.get((slide_id, letter, number), CheckState.UNCHECKED)

    objects = [
        SharedAiObject(
            object=ObjectId(Letter.REGION, item.number).text(ascii=True),
            kind="region",
            number=item.number,
            class_id=None if item.class_index is None else classes.get(item.class_index),
            score=fraction(item.score) if shown.confidence else None,
            probabilities=None,
            geometry=json.loads(item.geojson),
            check=check(Letter.REGION, item.number),
        )
        for item in await ai_regions(connection, set_id, offset, limit)
    ]
    if len(objects) < limit:
        cells = await ai_cells(
            connection, results, set_id, max(offset - region_total, 0), limit - len(objects)
        )
        temperature = await temperature_of(connection, set_id) if cells else UNCALIBRATED
        objects.extend(
            SharedAiObject(
                object=ObjectId(Letter.CELL, cell.number).text(ascii=True),
                kind="cell",
                number=cell.number,
                class_id=classes.get(cell.class_index),
                score=fraction(cell.score) if shown.confidence else None,
                probabilities=class_probabilities(cell, classes, temperature)
                if shown.confidence
                else None,
                geometry=cell_outline(cell.ring),
                check=check(Letter.CELL, cell.number),
            )
            for cell in cells
        )
    return SharedAiObjects(
        task_id=task_id,
        slide_id=slide_id,
        result_set_id=set_id,
        result_name=name,
        total=region_total + cell_total,
        offset=offset,
        objects=objects,
    )
