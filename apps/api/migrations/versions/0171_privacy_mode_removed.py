from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0171"
down_revision: str | None = "0170"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CONFIRMER_KEY = "fk_lab_model_projects_tiles_confirmed_by_user_id_users"


def upgrade() -> None:
    op.execute("ALTER TABLE projects DROP CONSTRAINT uq_projects_id_privacy_mode_tenant_id")
    op.execute("ALTER TABLE projects DROP CONSTRAINT uq_projects_id_privacy_mode")
    op.execute("ALTER TABLE projects DROP CONSTRAINT ck_projects_privacy_mode")
    op.drop_column("projects", "privacy_mode")
    op.drop_column("slides", "restricted_images")
    op.drop_constraint(CONFIRMER_KEY, "lab_model_projects", type_="foreignkey")
    op.drop_column("lab_model_projects", "tiles_confirmed_by_user_id")
    op.drop_column("lab_model_projects", "tiles_confirmed_at")
    op.execute(
        "UPDATE workspace_settings "
        "SET values = values - 'default_privacy_mode', "
        "locked = array_remove(locked, 'default_privacy_mode') "
        "WHERE values ? 'default_privacy_mode' OR 'default_privacy_mode' = ANY(locked)"
    )


def downgrade() -> None:
    op.add_column("lab_model_projects", sa.Column("tiles_confirmed_at", sa.DateTime(timezone=True)))
    op.add_column("lab_model_projects", sa.Column("tiles_confirmed_by_user_id", sa.Uuid()))
    op.create_foreign_key(
        CONFIRMER_KEY, "lab_model_projects", "users", ["tiles_confirmed_by_user_id"], ["id"]
    )
    op.execute(
        "ALTER TABLE slides "
        "ADD COLUMN restricted_images varchar(10)[] DEFAULT '{}'::varchar[] NOT NULL"
    )
    op.execute(
        "ALTER TABLE projects ADD COLUMN privacy_mode varchar(20) DEFAULT 'de-identified' NOT NULL"
    )
    op.execute(
        "ALTER TABLE projects "
        "ADD CONSTRAINT ck_projects_privacy_mode "
        "CHECK (privacy_mode IN ('de-identified', 'clinical'))"
    )
    op.execute(
        "ALTER TABLE projects ADD CONSTRAINT uq_projects_id_privacy_mode UNIQUE (id, privacy_mode)"
    )
    op.execute(
        "ALTER TABLE projects "
        "ADD CONSTRAINT uq_projects_id_privacy_mode_tenant_id UNIQUE (id, privacy_mode, tenant_id)"
    )
