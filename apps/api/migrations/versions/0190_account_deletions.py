from collections.abc import Sequence

from alembic import op

revision: str = "0190"
down_revision: str | None = "0189"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "account_deletions"
PLATFORM = "COALESCE(current_setting('app.platform', true), '') = 'on'"


def upgrade() -> None:
    for statement in (
        f"CREATE TABLE {TABLE} ("
        " id uuid DEFAULT gen_random_uuid() NOT NULL,"
        " subject character varying(200) NOT NULL,"
        " requested_at timestamp with time zone DEFAULT now() NOT NULL,"
        " attempts integer DEFAULT 0 NOT NULL,"
        " last_attempt_at timestamp with time zone,"
        " last_error character varying(60),"
        f" CONSTRAINT pk_{TABLE} PRIMARY KEY (id),"
        f" CONSTRAINT uq_{TABLE}_subject UNIQUE (subject))",
        f"ALTER TABLE {TABLE} ENABLE ROW LEVEL SECURITY",
        f"ALTER TABLE {TABLE} FORCE ROW LEVEL SECURITY",
        f"CREATE POLICY platform_only ON {TABLE} USING ({PLATFORM}) WITH CHECK ({PLATFORM})",
        f"GRANT SELECT, INSERT, UPDATE, DELETE ON {TABLE} TO parfocal_app",
    ):
        op.execute(statement)


def downgrade() -> None:
    op.execute(f"DROP TABLE {TABLE}")
