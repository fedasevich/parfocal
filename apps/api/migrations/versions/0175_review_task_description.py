from collections.abc import Sequence

from alembic import op

revision: str = "0175"
down_revision: str | None = "0174"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TABLE review_tasks ADD COLUMN description text")


def downgrade() -> None:
    op.execute("ALTER TABLE review_tasks DROP COLUMN description")
