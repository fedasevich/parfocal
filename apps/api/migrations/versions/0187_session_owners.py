from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0187"
down_revision: str | None = "0186"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

STUDY_TABLES = ("study_sessions", "study_trace_parts")


def upgrade() -> None:
    op.add_column("sessions", sa.Column("tour_origin_subject", sa.String(200), nullable=True))
    for table in STUDY_TABLES:
        op.add_column(table, sa.Column("uploader_hash", sa.LargeBinary(), nullable=True))


def downgrade() -> None:
    for table in STUDY_TABLES:
        op.drop_column(table, "uploader_hash")
    op.drop_column("sessions", "tour_origin_subject")
