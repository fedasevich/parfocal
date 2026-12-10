from collections.abc import Sequence

from alembic import op

revision: str = "0178"
down_revision: str | None = "0177"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TABLE report_links ADD COLUMN version integer")
    op.execute("ALTER TABLE evaluation_versions ADD COLUMN snapshot jsonb")


def downgrade() -> None:
    op.execute("ALTER TABLE evaluation_versions DROP COLUMN snapshot")
    op.execute("ALTER TABLE report_links DROP COLUMN version")
