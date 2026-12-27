import uuid
from enum import StrEnum

from sqlalchemy import (
    BigInteger,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Table,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB

from parfocal_api.tables.base import one_of, timestamps
from parfocal_api.tables.projects import owned_ids
from parfocal_common.data_classes import OPERATIONAL, PERSONAL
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
    person("owner_user_id"),
    Column("revision", Integer, nullable=False, info=OPERATIONAL),
    Column("rules", JSONB(), nullable=False, info=OPERATIONAL),
    Column("locked_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    person("locked_by_user_id"),
    *timestamps(),
    tenant_unique(),
    tenant_foreign_key("result_set_id", "result_sets", ondelete="CASCADE"),
    Index(
        "uq_stain_counts_result_set_id_owner",
        "result_set_id",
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
