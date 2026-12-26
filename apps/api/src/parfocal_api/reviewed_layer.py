import json
import uuid
from collections.abc import Collection, Mapping, Sequence
from datetime import datetime
from types import SimpleNamespace
from typing import Annotated, Any

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import delete, func, insert, literal, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.ai_outlines import keep_ai_outline
from parfocal_api.annotations import COLUMNS as ANNOTATION_COLUMNS
from parfocal_api.annotations import (
    SHAPES,
    Annotation,
    AnnotationDraft,
    Geometry,
    InvalidShapeError,
    add,
    annotation_of,
    check_classes,
    check_shapes,
    checked,
)
from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.blinding import (
    ai_hidden_on,
    require_judging_allowed,
    require_seeing_reviewer,
    user_of,
)
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.outlines_in_force import absorbed
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal
from parfocal_api.problems import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from parfocal_api.project_access import require_slide_reading
from parfocal_api.projects import ProjectArchivedError
from parfocal_api.review_locks import assignment_held, hold_task
from parfocal_api.tables import (
    AnnotationKind,
    ReviewEditChange,
    annotations,
    projects,
    result_objects,
    result_sets,
    review_edit_versions,
    review_edits,
    review_task_slides,
    review_tasks,
    slide_counters,
)
from parfocal_api.task_kinds import TaskSignedOffError, TaskWithdrawnError, review_only
from parfocal_common.object_ids import (
    Letter,
    ObjectId,
    ObjectIdError,
    merge_keeper,
    parse,
    split_into,
)
from parfocal_common.object_lineage import Fate, Key, Retired, descendants, resolve

BASED_ON = (
    "The version of the object this change is based on, which is the sum of the numbers in "
    "`versions` for the object and for every part it was split into. Left out, it counts as 0, "
    "so the change is refused once the reviewer has changed the object before."
)
KEEP_CLASS = (
    "Leaves the class as it is saved now, for a change of the outline alone. A decision that sets "
    "a class does not count as a version, so the page may not know that class yet."
)
VERSIONS = "How many times the reviewer changed each object, also when the change is undone"

KINDS = {Letter.REGION: AnnotationKind.REGION, Letter.CELL: AnnotationKind.CELL}


class EditDraft(BaseModel):
    class_id: uuid.UUID | None = None
    geometry: Geometry | None = None
    deleted: bool = False
    keep_class: bool = Field(default=False, description=KEEP_CLASS)
    version: int | None = Field(default=None, ge=0, description=BASED_ON)

    @model_validator(mode="after")
    def changes_something(self) -> EditDraft:
        if self.keep_class and (self.geometry is None or self.class_id is not None):
            raise ValueError("Only a new outline without a class can keep the saved class")
        if self.geometry is not None:
            checked(self.geometry)
        if not self.deleted and self.class_id is None and self.geometry is None:
            raise ValueError("Retype, reshape or delete the object")
        return self


class SplitPart(BaseModel):
    geometry: Geometry
    class_id: uuid.UUID | None = None


class SplitDraft(BaseModel):
    parts: list[SplitPart] = Field(min_length=2, max_length=26)
    version: int | None = Field(default=None, ge=0, description=BASED_ON)


class MergeDraft(BaseModel):
    objects: list[str] = Field(min_length=2, max_length=100)
    geometry: Geometry
    class_id: uuid.UUID | None = None
    versions: dict[str, Annotated[int, Field(ge=0)]] = Field(
        default_factory=dict, description=f"Per object of the merge. {BASED_ON}"
    )


class ObjectResolution(BaseModel):
    task_id: uuid.UUID
    slide_id: uuid.UUID
    reviewer_id: uuid.UUID
    object: str
    current: list[str]


OBJECT_KINDS = frozenset({AnnotationKind.REGION, AnnotationKind.CELL})


class AddedDraft(AnnotationDraft):
    pass


class ReviewEdit(BaseModel):
    object: str
    kind: AnnotationKind
    number: int
    split: str
    class_id: uuid.UUID | None
    geometry: dict[str, Any] | None
    deleted: bool
    retired: Retired | None
    merged_into: str | None
    updated_at: datetime


class SavedReviewEdit(ReviewEdit):
    versions: dict[str, int] = Field(description=VERSIONS)


class ClearedReviewEdit(BaseModel):
    versions: dict[str, int] = Field(description=VERSIONS)


class ReviewEditState(BaseModel):
    object: str
    edit: ReviewEdit | None
    versions: dict[str, int] = Field(description=VERSIONS)


class LayerSummary(BaseModel):
    regions: int | None
    cells: int | None
    retyped: int
    reshaped: int
    deleted: int
    split: int
    merged: int
    added: int


class ReviewedLayer(BaseModel):
    task_id: uuid.UUID
    slide_id: uuid.UUID
    result_set_id: uuid.UUID
    reviewer_id: uuid.UUID
    edits: list[ReviewEdit]
    added: list[Annotation]
    marks: list[Annotation] = []
    versions: dict[str, int] = Field(description=VERSIONS)
    summary: LayerSummary


class NotAssignedError(ForbiddenError):
    code = "not-assigned"
    title = "Only the reviewer assigned to this slide changes their review of it"


class NotAnAiObjectError(BadRequestError):
    code = "not-an-ai-object"
    title = "Only AI regions and cells are edited in a review"


class NotARegionError(BadRequestError):
    code = "not-a-region"
    title = "Only regions are split or merged in a review"


class RetiredObjectError(ConflictError):
    code = "retired-object"
    title = "The object was split or merged and is kept only in the history"


class SplitPartError(ConflictError):
    code = "split-part"
    title = "A part of a split is undone by undoing the split"


class UnknownObjectError(NotFoundError):
    code = "unknown-object"
    title = "The result set has no such object"


class ReviewEditChangedError(ConflictError):
    code = "review-edit-changed"
    title = "You changed this object somewhere else since it was loaded"

    def __init__(self, current: ReviewEditState) -> None:
        super().__init__(f"{current.object} was changed since this page read it")
        self.current = current.model_dump(mode="json")


router = APIRouter(prefix="/api/review-tasks/{task_id}/slides/{slide_id}", tags=["review-tasks"])


async def task_slide(
    connection: AsyncConnection, principal: Principal, task_id: uuid.UUID, slide_id: uuid.UUID
) -> Any:
    row = (
        await connection.execute(
            select(
                review_task_slides.c.task_id,
                review_task_slides.c.slide_id,
                review_task_slides.c.result_set_id,
                review_tasks.c.project_id,
                review_tasks.c.tenant_id,
                review_tasks.c.kind,
                review_tasks.c.signed_off_at,
                review_tasks.c.withdrawn_at,
                review_task_slides.c.signed_off_at.label("slide_signed_off_at"),
                review_tasks.c.decision_style,
                review_tasks.c.counts_as,
                review_tasks.c.blind_first,
                projects.c.archived_at,
            )
            .join(review_tasks, review_tasks.c.id == review_task_slides.c.task_id)
            .join(projects, projects.c.id == review_tasks.c.project_id)
            .where(
                review_task_slides.c.task_id == task_id,
                review_task_slides.c.slide_id == slide_id,
                review_tasks.c.archived_at.is_(None),
            )
        )
    ).one_or_none()
    if row is None:
        raise NotFoundError("Task slide not found")
    await require_slide_reading(
        connection, principal, row.project_id, slide_id, "Task slide not found"
    )
    return row


async def review_slide(
    connection: AsyncConnection, principal: Principal, task_id: uuid.UUID, slide_id: uuid.UUID
) -> Any:
    row = await task_slide(connection, principal, task_id, slide_id)
    review_only(row.kind)
    return row


async def assigned_slide(
    connection: AsyncConnection,
    principal: Principal,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    *,
    review: bool = True,
    changing: bool = False,
) -> Any:
    await hold_task(connection, task_id)
    row = await (review_slide if review else task_slide)(connection, principal, task_id, slide_id)
    assigned = await assignment_held(
        connection, task_id, slide_id, user_of(principal), changing=changing
    )
    if assigned is None:
        raise NotAssignedError
    if row.signed_off_at is not None:
        raise TaskSignedOffError
    if row.withdrawn_at is not None:
        raise TaskWithdrawnError
    if row.archived_at is not None:
        raise ProjectArchivedError
    return row


def ai_object(text: str) -> ObjectId:
    try:
        found = parse(text)
    except ObjectIdError as error:
        raise NotAnAiObjectError(str(error)) from error
    if found.letter not in KINDS or found.person:
        raise NotAnAiObjectError
    return ObjectId(found.letter, found.number, found.split)


def region(text: str) -> ObjectId:
    found = ai_object(text)
    if found.letter is not Letter.REGION:
        raise NotARegionError
    return found


def key_of(found: ObjectId) -> Key:
    return found.number, found.split


def text_of(letter: Letter, key: Key) -> str:
    return ObjectId(letter, *key).text(ascii=True)


async def fates_of(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    user_id: uuid.UUID | None,
    letter: Letter,
) -> dict[Key, Any]:
    rows = await connection.execute(
        select(
            review_edits.c.number,
            review_edits.c.split,
            review_edits.c.class_id,
            review_edits.c.deleted,
            review_edits.c.retired,
            review_edits.c.merged_into_number,
            review_edits.c.merged_into_split,
        ).where(*mine(task_id, slide_id, user_id), review_edits.c.kind == KINDS[letter])
    )
    return {(row.number, row.split): row for row in rows}


def lineage(rows: dict[Key, Any]) -> dict[Key, Fate]:
    return {
        key: Fate(
            deleted=row.deleted,
            retired=Retired(row.retired) if row.retired else None,
            merged_into=(
                (row.merged_into_number, row.merged_into_split)
                if row.merged_into_number is not None
                else None
            ),
        )
        for key, row in rows.items()
    }


async def absorbed_regions(
    connection: AsyncConnection, task_id: uuid.UUID, slide_id: uuid.UUID, user_id: uuid.UUID | None
) -> dict[int, int]:
    rows = await fates_of(connection, task_id, slide_id, user_id, Letter.REGION)
    return absorbed(lineage(rows))


async def require_known(
    connection: AsyncConnection, row: Any, rows: dict[Key, Any], found: ObjectId
) -> None:
    if found.split:
        if key_of(found) not in rows:
            raise UnknownObjectError(f"{found.text(ascii=True)} is not in this review")
        return
    await check_exists(connection, row, found)


async def require_live(
    connection: AsyncConnection,
    row: Any,
    rows: dict[Key, Any],
    found: ObjectId,
    *,
    deleted_too: bool = True,
) -> None:
    await require_known(connection, row, rows, found)
    fate = rows.get(key_of(found))
    if fate is None:
        return
    name = found.text(ascii=True)
    if fate.retired == Retired.SPLIT:
        raise RetiredObjectError(f"{name} was split")
    if fate.retired == Retired.MERGED:
        into = text_of(found.letter, (fate.merged_into_number, fate.merged_into_split))
        raise RetiredObjectError(f"{name} was merged into {into}")
    if fate.deleted and not deleted_too:
        raise RetiredObjectError(f"{name} is deleted")


async def check_exists(connection: AsyncConnection, row: Any, found: ObjectId) -> None:
    if found.letter is Letter.REGION:
        present = select(result_objects).where(
            result_objects.c.result_set_id == row.result_set_id,
            result_objects.c.kind == "region",
            result_objects.c.number == found.number,
        )
        exists = await connection.scalar(select(present.exists()))
    else:
        last = await connection.scalar(
            select(slide_counters.c.last).where(
                slide_counters.c.slide_id == row.slide_id,
                slide_counters.c.letter == Letter.CELL.value,
            )
        )
        exists = last is not None and found.number <= last
    if not exists:
        raise UnknownObjectError(f"{found.text(ascii=True)} is not in this result set")


def edit_of(row: Any) -> ReviewEdit:
    kind = AnnotationKind(row.kind)
    letter = Letter.REGION if kind is AnnotationKind.REGION else Letter.CELL
    merged_into = (
        text_of(letter, (row.merged_into_number, row.merged_into_split))
        if row.merged_into_number is not None
        else None
    )
    return ReviewEdit(
        object=ObjectId(letter, row.number, row.split).text(ascii=True),
        kind=kind,
        number=row.number,
        split=row.split,
        class_id=row.class_id,
        geometry=json.loads(row.geojson) if row.geojson else None,
        deleted=row.deleted,
        retired=Retired(row.retired) if row.retired else None,
        merged_into=merged_into,
        updated_at=row.updated_at,
    )


EDIT_COLUMNS = (
    review_edits.c.kind,
    review_edits.c.number,
    review_edits.c.split,
    review_edits.c.class_id,
    func.ST_AsGeoJSON(review_edits.c.geometry).label("geojson"),
    review_edits.c.deleted,
    review_edits.c.retired,
    review_edits.c.merged_into_number,
    review_edits.c.merged_into_split,
    review_edits.c.updated_at,
)

KEY_COLUMNS = [
    review_edits.c.task_id,
    review_edits.c.slide_id,
    review_edits.c.user_id,
    review_edits.c.kind,
    review_edits.c.number,
    review_edits.c.split,
]


def same(kind: AnnotationKind, key: Key) -> list[Any]:
    return [
        review_edits.c.kind == kind,
        review_edits.c.number == key[0],
        review_edits.c.split == key[1],
    ]


async def versions_of(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    user_id: uuid.UUID | None,
) -> dict[str, int]:
    letters = {kind: letter for letter, kind in KINDS.items()}
    table = review_edit_versions.c
    rows = await connection.execute(
        select(table.kind, table.number, table.split, func.count())
        .where(table.task_id == task_id, table.slide_id == slide_id, table.user_id == user_id)
        .group_by(table.kind, table.number, table.split)
        .order_by(table.kind, table.number, table.split)
    )
    return {
        text_of(letters[AnnotationKind(kind)], (number, split)): count
        for kind, number, split, count in rows
    }


async def versions_at(
    connection: AsyncConnection,
    row: Any,
    user_id: uuid.UUID | None,
    letter: Letter,
    numbers: Collection[int],
) -> dict[Key, int]:
    table = review_edit_versions.c
    rows = await connection.execute(
        select(table.number, table.split, func.count())
        .where(
            table.task_id == row.task_id,
            table.slide_id == row.slide_id,
            table.user_id == user_id,
            table.kind == KINDS[letter],
            table.number.in_(numbers),
        )
        .group_by(table.number, table.split)
    )
    return {(number, split): count for number, split, count in rows}


async def saved_versions(
    connection: AsyncConnection,
    row: Any,
    user_id: uuid.UUID | None,
    letter: Letter,
    touched: Sequence[Key],
) -> dict[str, int]:
    saved = await versions_at(connection, row, user_id, letter, {number for number, _ in touched})
    return {text_of(letter, key): saved[key] for key in touched}


async def require_current(
    connection: AsyncConnection,
    row: Any,
    user_id: uuid.UUID | None,
    letter: Letter,
    based_on: Mapping[ObjectId, int | None],
) -> None:
    numbers = {found.number for found in based_on}
    saved = await versions_at(connection, row, user_id, letter, numbers)
    for found, version in based_on.items():
        family = {
            key: count
            for key, count in sorted(saved.items())
            if key[0] == found.number and key[1].startswith(found.split)
        }
        if sum(family.values()) == (version or 0):
            continue
        edit = (
            await connection.execute(
                select(*EDIT_COLUMNS).where(
                    *mine(row.task_id, row.slide_id, user_id),
                    *same(KINDS[letter], key_of(found)),
                )
            )
        ).one_or_none()
        raise ReviewEditChangedError(
            ReviewEditState(
                object=found.text(ascii=True),
                edit=None if edit is None else edit_of(edit),
                versions={text_of(letter, key): count for key, count in family.items()},
            )
        )


async def saved_edit(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    user_id: uuid.UUID | None,
    kind: AnnotationKind,
    key: Key,
    versions: dict[str, int],
) -> SavedReviewEdit:
    saved = (
        await connection.execute(
            select(*EDIT_COLUMNS).where(*mine(task_id, slide_id, user_id), *same(kind, key))
        )
    ).one()
    return SavedReviewEdit(**edit_of(saved).model_dump(), versions=versions)


async def outline(connection: AsyncConnection, kind: AnnotationKind, geometry: Geometry) -> Any:
    if geometry.type not in SHAPES[kind]:
        raise InvalidShapeError(f"A {kind} cannot be a {geometry.type}")
    shape = geometry.model_dump_json()
    await check_shapes(connection, [shape])
    return func.ST_SetSRID(func.ST_GeomFromGeoJSON(shape), 0)


def mine(task_id: uuid.UUID, slide_id: uuid.UUID, user_id: uuid.UUID | None) -> list[Any]:
    return [
        review_edits.c.task_id == task_id,
        review_edits.c.slide_id == slide_id,
        review_edits.c.user_id == user_id,
    ]


async def remember(
    connection: AsyncConnection,
    row: Any,
    user_id: uuid.UUID | None,
    kind: AnnotationKind,
    key: Key,
    change: ReviewEditChange,
    related: list[str] | None = None,
) -> None:
    fixed = {
        "tenant_id": row.tenant_id,
        "project_id": row.project_id,
        "task_id": row.task_id,
        "slide_id": row.slide_id,
        "user_id": user_id,
        "kind": kind,
        "number": key[0],
        "split": key[1],
        "change": change,
        "related": related or [],
    }
    copied = select(
        *(literal(value, type_=review_edit_versions.c[name].type) for name, value in fixed.items()),
        review_edits.c.class_id,
        review_edits.c.geometry,
        review_edits.c.deleted,
    ).where(*mine(row.task_id, row.slide_id, user_id), *same(kind, key))
    written = await connection.execute(
        insert(review_edit_versions)
        .from_select([*fixed, "class_id", "geometry", "deleted"], copied)
        .returning(review_edit_versions.c.id)
    )
    if written.first() is None:
        await connection.execute(insert(review_edit_versions).values(**fixed))


async def audit(
    connection: AsyncConnection,
    principal: Principal,
    action: AuditAction,
    row: Any,
    details: dict[str, Any],
) -> None:
    await record(
        connection,
        actor_of(principal),
        action,
        AuditTarget.REVIEW_TASK,
        row.task_id,
        tenant_id=row.tenant_id,
        details={"slide_id": str(row.slide_id), **details},
    )


@router.put(
    "/edits/{object_id}",
    operation_id="saveReviewEdit",
    **require(Permission.REVIEW, write=True),
)
async def save_review_edit(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    draft: EditDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    request: Request,
) -> SavedReviewEdit:
    row = await assigned_slide(connection, principal, task_id, slide_id, changing=True)
    await require_judging_allowed(connection, principal, row.project_id, task_id, slide_id)
    found = ai_object(object_id)
    user_id = user_of(principal)
    rows = await fates_of(connection, task_id, slide_id, user_id, found.letter)
    await require_live(connection, row, rows, found)
    await require_current(connection, row, user_id, found.letter, {found: draft.version})
    kind = KINDS[found.letter]
    geometry = None if draft.geometry is None else await outline(connection, kind, draft.geometry)
    if draft.class_id is not None:
        await check_classes(connection, row.project_id, {draft.class_id})
    values: dict[str, Any] = {"deleted": draft.deleted}
    if not draft.keep_class:
        values["class_id"] = draft.class_id
    if geometry is not None or not found.split:
        values["geometry"] = geometry
    if geometry is not None and not found.split:
        await keep_ai_outline(connection, request.app.results, row, kind, found.number)
    await connection.execute(
        upsert(review_edits)
        .values(
            tenant_id=row.tenant_id,
            project_id=row.project_id,
            task_id=task_id,
            slide_id=slide_id,
            user_id=user_id,
            kind=kind,
            number=found.number,
            split=found.split,
            **values,
        )
        .on_conflict_do_update(
            index_elements=KEY_COLUMNS, set_={**values, "updated_at": func.now()}
        )
    )
    await remember(connection, row, user_id, kind, key_of(found), ReviewEditChange.EDITED)
    changes = [
        name
        for name, present in (
            ("retyped", draft.class_id is not None),
            ("reshaped", draft.geometry is not None),
            ("deleted", draft.deleted),
        )
        if present
    ]
    await audit(
        connection,
        principal,
        AuditAction.REVIEW_OBJECT_EDITED,
        row,
        {"object": found.text(ascii=True), "changes": changes},
    )
    versions = await saved_versions(connection, row, user_id, found.letter, [key_of(found)])
    return await saved_edit(connection, task_id, slide_id, user_id, kind, key_of(found), versions)


REGROUPED = frozenset(
    {ReviewEditChange.SPLIT, ReviewEditChange.MERGED, ReviewEditChange.MERGED_INTO}
)
STARTS_AFRESH = frozenset({ReviewEditChange.CLEARED, ReviewEditChange.RESTORED})


async def restore(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    user_id: uuid.UUID | None,
    kind: AnnotationKind,
    keys: list[Key],
) -> None:
    for number, split in keys:
        where = [*mine(task_id, slide_id, user_id), *same(kind, (number, split))]
        changed = (
            review_edits.c.class_id.is_not(None)
            | review_edits.c.geometry.is_not(None)
            | review_edits.c.deleted
        )
        kept = await connection.execute(
            update(review_edits)
            .where(*where, *(() if split else (changed,)))
            .values(retired=None, merged_into_number=None, merged_into_split=None)
            .returning(review_edits.c.number)
        )
        if kept.first() is None:
            await connection.execute(delete(review_edits).where(*where))


async def clear_outline(
    connection: AsyncConnection,
    row: Any,
    user_id: uuid.UUID | None,
    kind: AnnotationKind,
    key: Key,
) -> bool:
    cleared = await connection.execute(
        update(review_edits)
        .where(
            *mine(row.task_id, row.slide_id, user_id),
            *same(kind, key),
            review_edits.c.class_id.is_not(None),
            review_edits.c.retired.is_(None),
        )
        .values(geometry=None, deleted=False, updated_at=func.now())
        .returning(review_edits.c.number)
    )
    if cleared.first() is None:
        return False
    await remember(connection, row, user_id, kind, key, ReviewEditChange.EDITED)
    return True


async def before_regrouping(
    connection: AsyncConnection, row: Any, user_id: uuid.UUID | None, kind: AnnotationKind, key: Key
) -> Any | None:
    versions = await connection.execute(
        select(
            review_edit_versions.c.change,
            review_edit_versions.c.class_id,
            review_edit_versions.c.geometry,
            review_edit_versions.c.deleted,
        )
        .where(
            review_edit_versions.c.task_id == row.task_id,
            review_edit_versions.c.slide_id == row.slide_id,
            review_edit_versions.c.user_id == user_id,
            review_edit_versions.c.kind == kind,
            review_edit_versions.c.number == key[0],
            review_edit_versions.c.split == key[1],
        )
        .order_by(review_edit_versions.c.sequence)
    )
    state: Any | None = None
    regrouped = False
    for version in versions:
        if version.change in REGROUPED:
            regrouped = True
        elif version.change in STARTS_AFRESH or not regrouped:
            regrouped = False
            state = version
    if not regrouped or state is None:
        return None
    changed = state.class_id is not None or state.geometry is not None or state.deleted
    return state if changed else None


@router.delete(
    "/edits/{object_id}",
    operation_id="clearReviewEdit",
    **require(Permission.REVIEW, write=True),
)
async def clear_review_edit(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    version: Annotated[int | None, Query(ge=0, description=BASED_ON)] = None,
    keep_class: Annotated[bool, Query(description=KEEP_CLASS)] = False,
) -> ClearedReviewEdit:
    row = await assigned_slide(connection, principal, task_id, slide_id, changing=True)
    await require_judging_allowed(connection, principal, row.project_id, task_id, slide_id)
    found = ai_object(object_id)
    user_id = user_of(principal)
    kind = KINDS[found.letter]
    rows = await fates_of(connection, task_id, slide_id, user_id, found.letter)
    key = key_of(found)
    fate = rows.get(key)
    if fate is None:
        known = await versions_at(connection, row, user_id, found.letter, {found.number})
        return ClearedReviewEdit(
            versions={text_of(found.letter, key): known[key]} if key in known else {}
        )
    if found.split and fate.retired is None:
        raise SplitPartError(f"Undo the split of {text_of(found.letter, (found.number, ''))}")
    await require_current(connection, row, user_id, found.letter, {found: version})
    if keep_class and await clear_outline(connection, row, user_id, kind, key):
        details = {"object": found.text(ascii=True), "changes": ["outline-restored"]}
        await audit(connection, principal, AuditAction.REVIEW_OBJECT_EDITED, row, details)
        return ClearedReviewEdit(
            versions=await saved_versions(connection, row, user_id, found.letter, [key])
        )
    fates = lineage(rows)
    earlier = None if found.split else await before_regrouping(connection, row, user_id, kind, key)
    gone = descendants(fates, key) if fate.retired == Retired.SPLIT else []
    if not found.split:
        gone.append(key)
    aliases = [
        alias
        for alias, other in fates.items()
        if other.merged_into is not None and other.merged_into in gone
    ]
    for number, split in gone:
        await connection.execute(
            delete(review_edits).where(
                *mine(task_id, slide_id, user_id), *same(kind, (number, split))
            )
        )
    restored = [alias for alias in aliases if alias not in gone] + ([key] if found.split else [])
    await restore(connection, task_id, slide_id, user_id, kind, restored)
    if earlier is not None:
        await connection.execute(
            upsert(review_edits).values(
                tenant_id=row.tenant_id,
                project_id=row.project_id,
                task_id=task_id,
                slide_id=slide_id,
                user_id=user_id,
                kind=kind,
                number=key[0],
                split=key[1],
                class_id=earlier.class_id,
                geometry=earlier.geometry,
                deleted=earlier.deleted,
            )
        )
        gone.remove(key)
        restored.append(key)
    cleared = [found.text(ascii=True)]
    for each in gone:
        await remember(connection, row, user_id, kind, each, ReviewEditChange.CLEARED, cleared)
    for each in restored:
        await remember(connection, row, user_id, kind, each, ReviewEditChange.RESTORED, cleared)
    await audit(
        connection,
        principal,
        AuditAction.REVIEW_OBJECT_RESTORED,
        row,
        {"object": found.text(ascii=True)},
    )
    return ClearedReviewEdit(
        versions=await saved_versions(connection, row, user_id, found.letter, [*gone, *restored])
    )


@router.post(
    "/edits/{object_id}/split",
    operation_id="splitReviewObject",
    status_code=201,
    **require(Permission.REVIEW, write=True),
)
async def split_review_object(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    draft: SplitDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> list[SavedReviewEdit]:
    row = await assigned_slide(connection, principal, task_id, slide_id, changing=True)
    await require_judging_allowed(connection, principal, row.project_id, task_id, slide_id)
    found = region(object_id)
    user_id = user_of(principal)
    rows = await fates_of(connection, task_id, slide_id, user_id, found.letter)
    await require_live(connection, row, rows, found, deleted_too=False)
    await require_current(connection, row, user_id, found.letter, {found: draft.version})
    try:
        parts = split_into(found, len(draft.parts))
    except ObjectIdError as error:
        raise BadRequestError(str(error)) from error
    await check_classes(
        connection, row.project_id, {part.class_id for part in draft.parts if part.class_id}
    )
    kind = AnnotationKind.REGION
    parent = rows.get(key_of(found))
    inherited = parent.class_id if parent is not None else None
    await connection.execute(
        upsert(review_edits)
        .values(
            tenant_id=row.tenant_id,
            project_id=row.project_id,
            task_id=task_id,
            slide_id=slide_id,
            user_id=user_id,
            kind=kind,
            number=found.number,
            split=found.split,
            retired=Retired.SPLIT,
        )
        .on_conflict_do_update(index_elements=KEY_COLUMNS, set_={"retired": Retired.SPLIT})
    )
    for part, made in zip(draft.parts, parts, strict=True):
        await connection.execute(
            upsert(review_edits).values(
                tenant_id=row.tenant_id,
                project_id=row.project_id,
                task_id=task_id,
                slide_id=slide_id,
                user_id=user_id,
                kind=kind,
                number=made.number,
                split=made.split,
                class_id=part.class_id or inherited,
                geometry=await outline(connection, kind, part.geometry),
            )
        )
    names = [made.text(ascii=True) for made in parts]
    parent_name = found.text(ascii=True)
    await remember(connection, row, user_id, kind, key_of(found), ReviewEditChange.SPLIT, names)
    for made in parts:
        await remember(
            connection, row, user_id, kind, key_of(made), ReviewEditChange.PART, [parent_name]
        )
    await audit(
        connection,
        principal,
        AuditAction.REVIEW_OBJECT_SPLIT,
        row,
        {"object": parent_name, "parts": names},
    )
    versions = await saved_versions(
        connection, row, user_id, found.letter, [key_of(found), *map(key_of, parts)]
    )
    return [
        await saved_edit(connection, task_id, slide_id, user_id, kind, key_of(made), versions)
        for made in parts
    ]


@router.post(
    "/merges",
    operation_id="mergeReviewObjects",
    status_code=201,
    **require(Permission.REVIEW, write=True),
)
async def merge_review_objects(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    draft: MergeDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> SavedReviewEdit:
    row = await assigned_slide(connection, principal, task_id, slide_id, changing=True)
    await require_judging_allowed(connection, principal, row.project_id, task_id, slide_id)
    merged = [region(text) for text in draft.objects]
    based_on = {region(text): version for text, version in draft.versions.items()}
    try:
        keeper = merge_keeper(merged)
    except ObjectIdError as error:
        raise BadRequestError(str(error)) from error
    user_id = user_of(principal)
    rows = await fates_of(connection, task_id, slide_id, user_id, Letter.REGION)
    for found in merged:
        await require_live(connection, row, rows, found, deleted_too=False)
    await require_current(
        connection,
        row,
        user_id,
        Letter.REGION,
        {found: based_on.get(found) for found in merged},
    )
    if draft.class_id is not None:
        await check_classes(connection, row.project_id, {draft.class_id})
    kind = AnnotationKind.REGION
    base = {
        "tenant_id": row.tenant_id,
        "project_id": row.project_id,
        "task_id": task_id,
        "slide_id": slide_id,
        "user_id": user_id,
        "kind": kind,
    }
    kept: dict[str, Any] = {"geometry": await outline(connection, kind, draft.geometry)}
    if draft.class_id is not None:
        kept["class_id"] = draft.class_id
    await connection.execute(
        upsert(review_edits)
        .values(**base, number=keeper.number, split=keeper.split, **kept)
        .on_conflict_do_update(index_elements=KEY_COLUMNS, set_=kept)
    )
    alias = {
        "retired": Retired.MERGED,
        "merged_into_number": keeper.number,
        "merged_into_split": keeper.split,
    }
    others = [found for found in merged if found != keeper]
    for found in others:
        await connection.execute(
            upsert(review_edits)
            .values(**base, number=found.number, split=found.split, **alias)
            .on_conflict_do_update(index_elements=KEY_COLUMNS, set_=alias)
        )
    keeper_name = keeper.text(ascii=True)
    alias_names = [found.text(ascii=True) for found in others]
    await remember(
        connection, row, user_id, kind, key_of(keeper), ReviewEditChange.MERGED, alias_names
    )
    for found in others:
        await remember(
            connection,
            row,
            user_id,
            kind,
            key_of(found),
            ReviewEditChange.MERGED_INTO,
            [keeper_name],
        )
    await audit(
        connection,
        principal,
        AuditAction.REVIEW_OBJECT_MERGED,
        row,
        {
            "object": keeper_name,
            "aliases": alias_names,
        },
    )
    versions = await saved_versions(
        connection, row, user_id, Letter.REGION, [key_of(found) for found in merged]
    )
    return await saved_edit(connection, task_id, slide_id, user_id, kind, key_of(keeper), versions)


@router.get(
    "/objects/{object_id}",
    operation_id="resolveReviewObject",
    **require(Permission.SEE_SLIDES),
)
async def resolve_review_object(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    reviewer_id: uuid.UUID | None = None,
) -> ObjectResolution:
    row = await review_slide(connection, principal, task_id, slide_id)
    reviewer = reviewer_id or user_of(principal)
    if reviewer is None:
        raise BadRequestError("Name the reviewer")
    await require_seeing_reviewer(
        connection, principal, row.project_id, task_id, slide_id, reviewer
    )
    found = ai_object(object_id)
    rows = await fates_of(connection, task_id, slide_id, reviewer, found.letter)
    await require_known(connection, row, rows, found)
    return ObjectResolution(
        task_id=task_id,
        slide_id=slide_id,
        reviewer_id=reviewer,
        object=found.text(ascii=True),
        current=[item.text(ascii=True) for item in resolve(found.letter, lineage(rows), found)],
    )


@router.post(
    "/added",
    operation_id="addReviewObject",
    status_code=201,
    **require(Permission.REVIEW, write=True),
)
async def add_review_object(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    draft: AddedDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> Annotation:
    row = await assigned_slide(connection, principal, task_id, slide_id)
    slide = SimpleNamespace(id=slide_id, project_id=row.project_id)
    (made,) = await add(connection, principal, slide, [draft], task_id=task_id)
    created = (
        await connection.execute(select(*ANNOTATION_COLUMNS).where(annotations.c.id == made.id))
    ).one()
    return annotation_of(created)


@router.get(
    "/layer",
    operation_id="getReviewedLayer",
    **require(Permission.SEE_SLIDES),
)
async def get_reviewed_layer(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    reviewer_id: uuid.UUID | None = None,
) -> ReviewedLayer:
    row = await review_slide(connection, principal, task_id, slide_id)
    reviewer = reviewer_id or user_of(principal)
    if reviewer is None:
        raise BadRequestError("Name the reviewer")
    await require_seeing_reviewer(
        connection, principal, row.project_id, task_id, slide_id, reviewer
    )
    edits = [
        edit_of(edit)
        for edit in await connection.execute(
            select(*EDIT_COLUMNS)
            .where(*mine(task_id, slide_id, reviewer))
            .order_by(review_edits.c.kind, review_edits.c.number, review_edits.c.split)
        )
    ]
    drawn = [
        annotation_of(item)
        for item in await connection.execute(
            select(*ANNOTATION_COLUMNS)
            .where(
                annotations.c.task_id == task_id,
                annotations.c.slide_id == slide_id,
                annotations.c.created_by_user_id == reviewer,
                annotations.c.deleted_at.is_(None),
            )
            .order_by(annotations.c.kind, annotations.c.number)
        )
    ]
    added = [item for item in drawn if item.kind in OBJECT_KINDS]
    marks = [item for item in drawn if item.kind not in OBJECT_KINDS]
    counts = (
        await connection.execute(
            select(result_sets.c.region_count, result_sets.c.cell_count).where(
                result_sets.c.id == row.result_set_id
            )
        )
    ).one()
    live = [edit for edit in edits if not edit.deleted and edit.retired is None]
    hidden = await ai_hidden_on(connection, principal, row.project_id, slide_id)
    return ReviewedLayer(
        task_id=task_id,
        slide_id=slide_id,
        result_set_id=row.result_set_id,
        reviewer_id=reviewer,
        edits=edits,
        added=added,
        marks=marks,
        versions=await versions_of(connection, task_id, slide_id, reviewer),
        summary=LayerSummary(
            regions=None if hidden else counts.region_count,
            cells=None if hidden else counts.cell_count,
            retyped=sum(edit.class_id is not None for edit in live),
            reshaped=sum(edit.geometry is not None and not edit.split for edit in live),
            deleted=sum(edit.deleted and edit.retired is None for edit in edits),
            split=sum(edit.retired is Retired.SPLIT for edit in edits),
            merged=sum(edit.retired is Retired.MERGED for edit in edits),
            added=len(added),
        ),
    )
