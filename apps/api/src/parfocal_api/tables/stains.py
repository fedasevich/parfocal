import uuid
from enum import StrEnum

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    Table,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

from parfocal_api.tables.base import one_of, timestamps
from parfocal_api.tables.projects import owned_ids
from parfocal_common.data_classes import OPERATIONAL, PERSONAL, PHI
from parfocal_common.db import metadata, tenant_foreign_key, tenant_unique
from parfocal_common.stain_counting import Mark


class StainStatus(StrEnum):
    QUEUED = "queued"
    READY = "ready"
    FAILED = "failed"


class CountWay(StrEnum):
    TOGETHER = "together"
    OWN = "own"


class CountEditKind(StrEnum):
    ADD = "add"
    MERGE = "merge"
    RESHAPE = "reshape"


def person(name: str) -> Column[uuid.UUID]:
    return Column(name, Uuid[uuid.UUID](), ForeignKey("users.id"), nullable=True, info=PERSONAL)


stain_measurements = Table(
    "stain_measurements",
    metadata,
    *owned_ids(),
    Column("result_set_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("status", String(10), nullable=False, info=OPERATIONAL),
    Column("measured", Integer, nullable=True, info=OPERATIONAL),
    Column("brown_outside", Float[float](), nullable=True, info=OPERATIONAL),
    person("asked_by_user_id"),
    *timestamps(),
    UniqueConstraint("tenant_id", "result_set_id"),
    one_of("status", StainStatus),
    tenant_foreign_key("result_set_id", "result_sets", ondelete="CASCADE"),
)

stain_counts = Table(
    "stain_counts",
    metadata,
    *owned_ids(),
    Column("result_set_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    person("owner_user_id"),
    Column("revision", Integer, nullable=False, info=OPERATIONAL),
    Column("rules", JSONB(), nullable=False, info=OPERATIONAL),
    Column("locked_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    person("locked_by_user_id"),
    Column("not_countable", String(500), nullable=True, info=PHI),
    Column("submitted_numbers", JSONB(none_as_null=True), nullable=True, info=OPERATIONAL),
    Column("first_submitted", JSONB(none_as_null=True), nullable=True, info=PHI),
    *timestamps(),
    tenant_unique(),
    tenant_foreign_key("result_set_id", "result_sets", ondelete="CASCADE"),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "tenant_id"],
        [
            "review_task_slides.task_id",
            "review_task_slides.slide_id",
            "review_task_slides.tenant_id",
        ],
        name="fk_stain_counts_task_id_slide_id_tenant_id",
        ondelete="CASCADE",
    ),
    CheckConstraint("(task_id IS NULL) = (slide_id IS NULL)", name="task_slide"),
    CheckConstraint("not_countable IS NULL OR locked_at IS NOT NULL", name="not_countable"),
    Index("ix_stain_counts_task_id_slide_id", "task_id", "slide_id"),
    Index(
        "uq_stain_counts_result_set_id_task_id_owner",
        "result_set_id",
        text("COALESCE(task_id, '00000000-0000-0000-0000-000000000000'::uuid)"),
        text("COALESCE(owner_user_id, '00000000-0000-0000-0000-000000000000'::uuid)"),
        unique=True,
    ),
)

stain_count_revisions = Table(
    "stain_count_revisions",
    metadata,
    *owned_ids(),
    Column("count_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("revision", Integer, nullable=False, info=OPERATIONAL),
    Column("rules", JSONB(), nullable=False, info=OPERATIONAL),
    person("changed_by_user_id"),
    *timestamps(),
    UniqueConstraint("tenant_id", "count_id", "revision"),
    tenant_foreign_key("count_id", "stain_counts", ondelete="CASCADE"),
)

stain_marks = Table(
    "stain_marks",
    metadata,
    *owned_ids(),
    Column("count_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("cell_number", BigInteger, nullable=False, info=OPERATIONAL),
    Column("mark", String(10), nullable=False, info=OPERATIONAL),
    person("marked_by_user_id"),
    *timestamps(),
    UniqueConstraint("tenant_id", "count_id", "cell_number"),
    one_of("mark", Mark),
    tenant_foreign_key("count_id", "stain_counts", ondelete="CASCADE"),
)

stain_edits = Table(
    "stain_edits",
    metadata,
    *owned_ids(),
    Column("count_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("kind", String(10), nullable=False, info=OPERATIONAL),
    Column("outline", ARRAY(Float[float]()), nullable=False, info=OPERATIONAL),
    Column("hides", ARRAY(BigInteger), nullable=False, info=OPERATIONAL),
    Column("state", String(10), nullable=False, info=OPERATIONAL),
    Column("density", ARRAY(Integer), nullable=True, info=OPERATIONAL),
    person("edited_by_user_id"),
    Column(
        "edited_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
    *timestamps(),
    one_of("kind", CountEditKind),
    CheckConstraint("state IN ('positive', 'negative')", name="state"),
    CheckConstraint("cardinality(density) = 3", name="density"),
    CheckConstraint(
        "cardinality(outline) BETWEEN 6 AND 800 AND cardinality(outline) % 2 = 0", name="outline"
    ),
    CheckConstraint(
        "CASE kind WHEN 'add' THEN cardinality(hides) = 0 "
        "WHEN 'reshape' THEN cardinality(hides) = 1 ELSE cardinality(hides) >= 2 END",
        name="hides",
    ),
    tenant_foreign_key("count_id", "stain_counts", ondelete="CASCADE"),
)
