from collections.abc import Sequence

from alembic import op

revision: str = "0183"
down_revision: str | None = "0182"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "study_trace_parts"
ONE_PLACE = "ck_study_trace_parts_one_place"


def upgrade() -> None:
    op.execute(
        f"ALTER TABLE {TABLE}"
        " ADD COLUMN object_key character varying(255),"
        " ALTER COLUMN body DROP NOT NULL,"
        f" ADD CONSTRAINT {ONE_PLACE} CHECK ((body IS NULL) <> (object_key IS NULL))"
    )


def downgrade() -> None:
    op.execute(f"DELETE FROM {TABLE} WHERE body IS NULL")
    op.execute(
        f"ALTER TABLE {TABLE}"
        f" DROP CONSTRAINT {ONE_PLACE},"
        " ALTER COLUMN body SET NOT NULL,"
        " DROP COLUMN object_key"
    )
