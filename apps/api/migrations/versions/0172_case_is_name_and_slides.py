from collections.abc import Sequence

from alembic import op

revision: str = "0172"
down_revision: str | None = "0171"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

REBUILD = [
    """
CREATE TABLE specimens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    case_id uuid NOT NULL,
    letter varchar(2) NOT NULL,
    type varchar(200),
    site varchar(200),
    laterality varchar(20) DEFAULT 'unknown' NOT NULL,
    procedure varchar(200),
    collected_at timestamptz,
    received_at timestamptz,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    deleted_at timestamptz,
    CONSTRAINT pk_specimens PRIMARY KEY (id),
    CONSTRAINT uq_specimens_case_id_letter UNIQUE (case_id, letter),
    CONSTRAINT uq_specimens_id_case_id_tenant_id UNIQUE (id, case_id, tenant_id),
    CONSTRAINT ck_specimens_laterality CHECK (
        laterality IN ('left', 'right', 'bilateral', 'not-applicable', 'unknown')
    ),
    CONSTRAINT ck_specimens_letter CHECK (letter ~ '^[A-Z]{1,2}$'),
    CONSTRAINT fk_specimens_case_id_tenant_id_cases
        FOREIGN KEY (case_id, tenant_id) REFERENCES cases (id, tenant_id),
    CONSTRAINT fk_specimens_tenant_id_tenants
        FOREIGN KEY (tenant_id) REFERENCES tenants (id)
)
""",
    "CREATE INDEX ix_specimens_case_id ON specimens (case_id)",
    "CREATE INDEX ix_specimens_tenant_id ON specimens (tenant_id)",
    """
CREATE TRIGGER specimens_touch_updated_at
    BEFORE UPDATE ON specimens
    FOR EACH ROW EXECUTE FUNCTION public.parfocal_touch_updated_at()
""",
    """
CREATE TABLE blocks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    case_id uuid NOT NULL,
    specimen_id uuid NOT NULL,
    number smallint NOT NULL,
    description varchar(200),
    stains varchar(60)[] DEFAULT '{}'::varchar[] NOT NULL,
    levels smallint DEFAULT 1 NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    deleted_at timestamptz,
    CONSTRAINT pk_blocks PRIMARY KEY (id),
    CONSTRAINT uq_blocks_id_case_id UNIQUE (id, case_id),
    CONSTRAINT uq_blocks_id_case_id_tenant_id UNIQUE (id, case_id, tenant_id),
    CONSTRAINT uq_blocks_specimen_id_number UNIQUE (specimen_id, number),
    CONSTRAINT ck_blocks_levels CHECK (levels BETWEEN 1 AND 50),
    CONSTRAINT ck_blocks_number CHECK (number BETWEEN 1 AND 999),
    CONSTRAINT fk_blocks_specimen_id_case_id_tenant_id_specimens
        FOREIGN KEY (specimen_id, case_id, tenant_id)
        REFERENCES specimens (id, case_id, tenant_id),
    CONSTRAINT fk_blocks_tenant_id_tenants
        FOREIGN KEY (tenant_id) REFERENCES tenants (id)
)
""",
    "CREATE INDEX ix_blocks_case_id ON blocks (case_id)",
    "CREATE INDEX ix_blocks_specimen_id ON blocks (specimen_id)",
    "CREATE INDEX ix_blocks_tenant_id ON blocks (tenant_id)",
    """
CREATE TRIGGER blocks_touch_updated_at
    BEFORE UPDATE ON blocks
    FOR EACH ROW EXECUTE FUNCTION public.parfocal_touch_updated_at()
""",
    """
CREATE TABLE case_requests (
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    request_key varchar(100) NOT NULL,
    case_id uuid NOT NULL,
    created_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT pk_case_requests PRIMARY KEY (tenant_id, user_id, request_key),
    CONSTRAINT fk_case_requests_case_id_tenant_id_cases
        FOREIGN KEY (case_id, tenant_id) REFERENCES cases (id, tenant_id),
    CONSTRAINT fk_case_requests_tenant_id_tenants
        FOREIGN KEY (tenant_id) REFERENCES tenants (id),
    CONSTRAINT fk_case_requests_user_id_users
        FOREIGN KEY (user_id) REFERENCES users (id)
)
""",
]

DROPPED_TABLES = ("specimens", "blocks", "case_requests")


def tenant_policy(table: str) -> str:
    return f"""
CREATE POLICY tenant_isolation ON {table}
    USING (tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)
    WITH CHECK (
        tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid
    )
"""


def upgrade() -> None:
    op.execute("ALTER TABLE slides DROP CONSTRAINT fk_slides_block_id_case_id_tenant_id_blocks")
    op.execute("ALTER TABLE slides DROP CONSTRAINT ck_slides_block_in_case")
    op.drop_index("ix_slides_block_id", table_name="slides")
    op.drop_column("slides", "block_id")
    op.drop_column("slides", "level")
    op.drop_table("blocks")
    op.drop_table("specimens")
    op.drop_table("case_requests")
    op.execute("ALTER TABLE cases DROP CONSTRAINT ck_cases_source")
    op.drop_column("cases", "source")
    op.drop_column("cases", "requested_by")
    op.drop_column("notifications", "case_id")
    op.execute("DELETE FROM notification_mutes WHERE subject = 'case'")
    op.execute("ALTER TABLE notification_mutes DROP CONSTRAINT ck_notification_mutes_subject")
    op.execute(
        "ALTER TABLE notification_mutes "
        "ADD CONSTRAINT ck_notification_mutes_subject CHECK (subject IN ('project', 'task'))"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE notification_mutes DROP CONSTRAINT ck_notification_mutes_subject")
    op.execute(
        "ALTER TABLE notification_mutes "
        "ADD CONSTRAINT ck_notification_mutes_subject "
        "CHECK (subject IN ('project', 'task', 'case'))"
    )
    op.execute("ALTER TABLE notifications ADD COLUMN case_id uuid")
    op.execute("ALTER TABLE cases ADD COLUMN requested_by varchar(200)")
    op.execute("ALTER TABLE cases ADD COLUMN source varchar(10) DEFAULT 'manual' NOT NULL")
    op.execute("ALTER TABLE cases ALTER COLUMN source DROP DEFAULT")
    op.execute(
        "ALTER TABLE cases "
        "ADD CONSTRAINT ck_cases_source CHECK (source IN ('manual', 'upload', 'import', 'copy'))"
    )
    for statement in REBUILD:
        op.execute(statement)
    for table in DROPPED_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(tenant_policy(table))
        op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO parfocal_app")
    op.execute("ALTER TABLE slides ADD COLUMN block_id uuid")
    op.execute("ALTER TABLE slides ADD COLUMN level smallint")
    op.execute("CREATE INDEX ix_slides_block_id ON slides (block_id)")
    op.execute(
        "ALTER TABLE slides ADD CONSTRAINT ck_slides_block_in_case "
        "CHECK (block_id IS NULL OR case_id IS NOT NULL)"
    )
    op.execute(
        "ALTER TABLE slides ADD CONSTRAINT fk_slides_block_id_case_id_tenant_id_blocks "
        "FOREIGN KEY (block_id, case_id, tenant_id) REFERENCES blocks (id, case_id, tenant_id)"
    )
