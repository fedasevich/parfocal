from collections.abc import Sequence

from alembic import op

revision: str = "0170"
down_revision: str | None = "0169"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

REMOVED_KIND = "emergency-access"
CONSTRAINTS = (
    ("notifications", "ck_notifications_kind"),
    ("notification_preferences", "ck_notification_preferences_kind"),
)
KINDS = (
    "mention",
    "reply",
    "task-assigned",
    "model-run-finished",
    "model-run-paused",
    "upload-done",
    "upload-refused",
    "disagreements-ready",
    "task-signed-off",
    "task-due-soon",
    "task-nudged",
    "task-reassigned",
    "task-due-changed",
    "result-set-added",
    "integration-down",
    "adjudication-requested",
    "slide-moved",
    "workspace-access-asked",
    "template-offered",
    "project-access-asked",
    "result-import-done",
)

REBUILD = [
    """
CREATE TABLE emergency_grants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    project_id uuid NOT NULL,
    privacy_mode varchar(20) DEFAULT 'clinical' NOT NULL,
    reason varchar(500) NOT NULL,
    granted_at timestamptz DEFAULT now() NOT NULL,
    expires_at timestamptz NOT NULL,
    CONSTRAINT pk_emergency_grants PRIMARY KEY (id),
    CONSTRAINT ck_emergency_grants_clinical_only CHECK (privacy_mode = 'clinical'),
    CONSTRAINT fk_emergency_grants_project_id_tenant_id_projects
        FOREIGN KEY (project_id, tenant_id) REFERENCES projects (id, tenant_id),
    CONSTRAINT fk_emergency_grants_project_id_privacy_mode_tenant_id_projects
        FOREIGN KEY (project_id, privacy_mode, tenant_id)
        REFERENCES projects (id, privacy_mode, tenant_id),
    CONSTRAINT fk_emergency_grants_tenant_id_user_id_memberships
        FOREIGN KEY (tenant_id, user_id) REFERENCES memberships (tenant_id, user_id)
)
""",
    "CREATE INDEX ix_emergency_grants_tenant_id ON emergency_grants (tenant_id)",
    "CREATE INDEX ix_emergency_grants_user_id_project_id ON emergency_grants (user_id, project_id)",
]

POLICY = """
CREATE POLICY tenant_isolation ON emergency_grants
    USING (tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)
    WITH CHECK (
        tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid
    )
"""


def listed(kinds: Sequence[str]) -> str:
    return ", ".join(f"'{kind}'" for kind in kinds)


def replace(kinds: Sequence[str]) -> None:
    for table, constraint in CONSTRAINTS:
        op.execute(f"ALTER TABLE {table} DROP CONSTRAINT {constraint}")
        op.execute(
            f"ALTER TABLE {table} ADD CONSTRAINT {constraint} CHECK (kind IN ({listed(kinds)}))"
        )


def upgrade() -> None:
    op.drop_table("emergency_grants")
    op.drop_column("session_policies", "emergency_hours")
    op.execute(f"DELETE FROM notifications WHERE kind = '{REMOVED_KIND}'")
    op.execute(f"DELETE FROM notification_preferences WHERE kind = '{REMOVED_KIND}'")
    replace(KINDS)


def downgrade() -> None:
    for statement in REBUILD:
        op.execute(statement)
    op.execute("ALTER TABLE emergency_grants ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE emergency_grants FORCE ROW LEVEL SECURITY")
    op.execute(POLICY)
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON emergency_grants TO parfocal_app")
    op.execute(
        "ALTER TABLE session_policies ADD COLUMN emergency_hours smallint DEFAULT 4 NOT NULL"
    )
    op.execute(
        "ALTER TABLE session_policies ADD CONSTRAINT ck_session_policies_emergency_hours "
        "CHECK (emergency_hours BETWEEN 1 AND 24)"
    )
    replace((*KINDS, REMOVED_KIND))
