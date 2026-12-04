from collections.abc import Sequence

from alembic import op

revision: str = "0174"
down_revision: str | None = "0173"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TABLE folders ADD COLUMN position integer NOT NULL DEFAULT 0")
    op.execute("ALTER TABLE folders ADD COLUMN starts_collapsed boolean NOT NULL DEFAULT false")
    op.execute(
        """
        UPDATE folders SET position = ranked.place
        FROM (
            SELECT id, row_number() OVER (PARTITION BY project_id ORDER BY name_lower, id) AS place
            FROM folders
        ) AS ranked
        WHERE folders.id = ranked.id
        """
    )


def downgrade() -> None:
    op.execute("ALTER TABLE folders DROP COLUMN starts_collapsed")
    op.execute("ALTER TABLE folders DROP COLUMN position")
