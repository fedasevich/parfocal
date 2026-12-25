from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0186"
down_revision: str | None = "0185"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "disagreement_decisions"


def upgrade() -> None:
    op.add_column(TABLE, sa.Column("outline_parts", JSONB(), nullable=True))
    op.create_check_constraint(
        op.f("ck_disagreement_decisions_outline_parts_picked"),
        TABLE,
        "outline_parts IS NULL OR outline_from_user_id IS NOT NULL",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_disagreement_decisions_outline_parts_picked"), TABLE)
    op.drop_column(TABLE, "outline_parts")
