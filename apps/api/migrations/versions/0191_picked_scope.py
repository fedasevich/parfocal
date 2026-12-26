from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0191"
down_revision: str | None = "0190"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = {"scope_zones": sa.Integer(), "scope_inside": sa.Text()}


def upgrade() -> None:
    for name, kind in COLUMNS.items():
        op.add_column("review_tasks", sa.Column(name, postgresql.ARRAY(kind), nullable=True))
        op.create_check_constraint(
            op.f(f"ck_review_tasks_{name}"),
            "review_tasks",
            f"{name} IS NULL OR (kind = 'review' AND cardinality({name}) BETWEEN 1 AND 500)",
        )


def downgrade() -> None:
    for name in COLUMNS:
        op.drop_constraint(op.f(f"ck_review_tasks_{name}"), "review_tasks", type_="check")
        op.drop_column("review_tasks", name)
