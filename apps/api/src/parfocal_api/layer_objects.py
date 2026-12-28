import json
import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, model_validator
from sqlalchemy import (
    func,
    select,
)

from parfocal_api.annotations import (
    LETTERS,
    Geometry,
    checked,
    code_of,
)
from parfocal_api.problems import BadRequestError, ConflictError
from parfocal_api.tables import (
    AnnotationKind,
    AnnotationOrigin,
    annotation_versions,
    annotations,
)
from parfocal_common.object_ids import ObjectId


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


def undone(copy: LayerObject) -> bool:
    return copy.origin is AnnotationOrigin.AI_CONFIRMED and copy.deleted_at is not None
