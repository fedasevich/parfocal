import json
import uuid
from collections.abc import Mapping, Sequence
from types import SimpleNamespace
from typing import Annotated, Any, Literal

from fastapi import APIRouter, BackgroundTasks, Query, Response
from pydantic import BaseModel, Field, TypeAdapter, model_validator
from sqlalchemy import (
    ColumnElement,
    func,
    select,
    text,
    update,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotate_batch import (
    Sourced,
    change_together,
    lock_in_order,
    objects_in_order,
    without_repeats,
)
from parfocal_api.annotate_sign_off import (
    LayerChange,
    log_layer_change,
    log_layer_changes,
    owner_change_allowed,
)
from parfocal_api.annotations import (
    LETTERS,
    AnnotationDraft,
    AnnotationEdit,
    AnnotationVersion,
    Geometry,
    MultiPolygonGeometry,
    PointGeometry,
    PolygonGeometry,
    add_once,
    author_of,
    check_classes,
    checked,
    record_versions,
    words_for,
)
from parfocal_api.audit import AuditAction, AuditTarget
from parfocal_api.beside_the_loop import with_chunk, with_objects
from parfocal_api.blind_first import held_by, holders_of, seen_by
from parfocal_api.blinding import AiShown, ai_shown_on, require_ai_shown
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.layer_objects import (
    COLUMNS,
    AiObjectChange,
    CellShapeNeededError,
    LayerObject,
    LayerObjectChangedError,
    in_layer,
    object_of,
    undone,
)
from parfocal_api.numbering import reserve
from parfocal_api.outlines import cell_shape
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal, database_scope
from parfocal_api.problems import BadRequestError, ConflictError, NotFoundError
from parfocal_api.realtime import Realtime, RealtimeClient, RoomEvent
from parfocal_api.result_membership import cells_of, require_in_set, stored_chunk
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


MAX_AI_BATCH = 5000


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


class NotConfirmedError(ConflictError):
    code = "not-confirmed"
    title = "This AI object is not confirmed"


class NoAiResultsError(BadRequestError):
    code = "no-ai-results"
    title = "This task slide has no AI results"


router = APIRouter(
    prefix="/api/review-tasks/{task_id}/slides/{slide_id}/shared-layer", tags=["review-tasks"]
)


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
        cells = await with_chunk(await stored_chunk(store, chunk.object_key), cells_of)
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


def shared_objects(
    regions: Sequence[Any],
    cells: Sequence[Cell],
    classes: dict[int, uuid.UUID],
    temperature: float,
    shown: AiShown,
    checks: Mapping[tuple[Letter, int], CheckState],
) -> list[SharedAiObject]:
    def check(letter: Letter, number: int) -> CheckState:
        return checks.get((letter, number), CheckState.UNCHECKED)

    return [
        *(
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
            for item in regions
        ),
        *(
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
        ),
    ]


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

    checks = {
        (letter, number): state for (on, letter, number), state in states.items() if on == slide_id
    }
    regions = await ai_regions(connection, set_id, offset, limit)
    left = limit - len(regions)
    cells = (
        await ai_cells(connection, results, set_id, max(offset - region_total, 0), left)
        if left
        else []
    )
    temperature = await temperature_of(connection, set_id) if cells else UNCALIBRATED
    objects = await with_objects(
        len(regions) + len(cells),
        shared_objects,
        regions,
        cells,
        classes,
        temperature,
        shown,
        checks,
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
