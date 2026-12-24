from collections.abc import Sequence

from alembic import op

from parfocal_common.schema_sql import (
    disable_tenant_isolation,
    enable_tenant_isolation,
    track_updated_at,
    untrack_updated_at,
)

revision: str = "0184"
down_revision: str | None = "0183"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "ai_run_names"

CREATE = (
    "CREATE TABLE ai_run_names ("
    " id uuid DEFAULT gen_random_uuid() NOT NULL,"
    " tenant_id uuid NOT NULL,"
    " launch_id uuid NOT NULL,"
    " project_id uuid NOT NULL,"
    " name character varying(120) NOT NULL,"
    " named_by_user_id uuid,"
    " created_at timestamp with time zone DEFAULT now() NOT NULL,"
    " updated_at timestamp with time zone DEFAULT now() NOT NULL,"
    " CONSTRAINT pk_ai_run_names PRIMARY KEY (id),"
    " CONSTRAINT uq_ai_run_names_tenant_id_launch_id UNIQUE (tenant_id, launch_id),"
    " CONSTRAINT fk_ai_run_names_project_id_tenant_id_projects"
    " FOREIGN KEY (project_id, tenant_id)"
    " REFERENCES projects (id, tenant_id) ON DELETE CASCADE,"
    " CONSTRAINT fk_ai_run_names_named_by_user_id_users FOREIGN KEY (named_by_user_id)"
    " REFERENCES users (id),"
    " CONSTRAINT fk_ai_run_names_tenant_id_tenants FOREIGN KEY (tenant_id)"
    " REFERENCES tenants (id))"
)


def upgrade() -> None:
    for statement in (
        CREATE,
        f"CREATE INDEX ix_{TABLE}_tenant_id ON {TABLE} (tenant_id)",
        f"CREATE INDEX ix_{TABLE}_project_id ON {TABLE} (project_id)",
        *enable_tenant_isolation(TABLE),
        *track_updated_at(TABLE),
        "ALTER TABLE result_sets ADD COLUMN original_name character varying(120)",
    ):
        op.execute(statement)


def downgrade() -> None:
    op.execute("ALTER TABLE result_sets DROP COLUMN original_name")
    for statement in (*untrack_updated_at(TABLE), *disable_tenant_isolation(TABLE)):
        op.execute(statement)
    op.execute(f"DROP TABLE {TABLE}")
