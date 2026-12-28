import uuid
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from typing import Any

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
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.ai_run_names import among
from parfocal_api.annotations import (
    LETTERS,
    SHAPES,
    InvalidShapeError,
    author_of,
    check_shapes,
    record_versions,
)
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
from parfocal_api.principals import Principal, database_scope
from parfocal_api.problems import ProblemError
from parfocal_api.tables import (
    AnnotationChange,
    AnnotationKind,
    AnnotationOrigin,
    annotations,
)
from parfocal_common.object_ids import ObjectId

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


async def objects_in_order(
    connection: AsyncConnection, row: Any, ids: Sequence[uuid.UUID]
) -> list[LayerObject]:
    rows = await connection.execute(
        select(*COLUMNS).where(*in_layer(row.task_id, row.slide_id), among(annotations.c.id, ids))
    )
    found = {item.id: object_of(item) for item in rows}
    return [found[annotation_id] for annotation_id in ids]
