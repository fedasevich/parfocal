from collections.abc import Sequence

from alembic import op

revision: str = "0167"
down_revision: str | None = "0166"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

REBUILD = [
    """
CREATE TABLE clinical_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    project_id uuid NOT NULL,
    case_id uuid NOT NULL,
    template varchar(30) NOT NULL,
    template_version smallint NOT NULL,
    state varchar(10) NOT NULL,
    specimen varchar(200),
    category varchar(10),
    confirmed_against varchar(10),
    nodes_examined smallint,
    extranodal varchar(10),
    diagnosis varchar(2000),
    microscopic varchar(5000),
    comment varchar(2000),
    cosigner_user_id uuid,
    sent_by_user_id uuid,
    sent_content jsonb,
    sent_at timestamptz,
    return_note varchar(300),
    version integer DEFAULT 0 NOT NULL,
    created_by_user_id uuid,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT pk_clinical_reports PRIMARY KEY (id),
    CONSTRAINT uq_clinical_reports_case_id UNIQUE (case_id),
    CONSTRAINT uq_clinical_reports_id_tenant_id UNIQUE (id, tenant_id),
    CONSTRAINT ck_clinical_reports_category
        CHECK (category IN ('none', 'itc', 'micro', 'macro')),
    CONSTRAINT ck_clinical_reports_confirmed_against
        CHECK (confirmed_against IN ('none', 'itc', 'micro', 'macro')),
    CONSTRAINT ck_clinical_reports_extranodal CHECK (extranodal IN ('present', 'absent', 'na')),
    CONSTRAINT ck_clinical_reports_nodes_examined
        CHECK (nodes_examined IS NULL OR nodes_examined >= 0),
    CONSTRAINT ck_clinical_reports_state
        CHECK (state IN ('draft', 'sent', 'returned', 'signed', 'amended')),
    CONSTRAINT ck_clinical_reports_template
        CHECK (template IN ('sentinel-node', 'lymph-node-excision')),
    CONSTRAINT ck_clinical_reports_template_version CHECK (template_version >= 1),
    CONSTRAINT ck_clinical_reports_version CHECK (version >= 0),
    CONSTRAINT fk_clinical_reports_tenant_id_tenants
        FOREIGN KEY (tenant_id) REFERENCES tenants (id),
    CONSTRAINT fk_clinical_reports_project_id_tenant_id_projects
        FOREIGN KEY (project_id, tenant_id) REFERENCES projects (id, tenant_id),
    CONSTRAINT fk_clinical_reports_case_id_project_id_tenant_id_cases
        FOREIGN KEY (case_id, project_id, tenant_id) REFERENCES cases (id, project_id, tenant_id),
    CONSTRAINT fk_clinical_reports_cosigner_user_id_users
        FOREIGN KEY (cosigner_user_id) REFERENCES users (id),
    CONSTRAINT fk_clinical_reports_sent_by_user_id_users
        FOREIGN KEY (sent_by_user_id) REFERENCES users (id),
    CONSTRAINT fk_clinical_reports_created_by_user_id_users
        FOREIGN KEY (created_by_user_id) REFERENCES users (id)
)
""",
    "CREATE INDEX ix_clinical_reports_project_id ON clinical_reports (project_id)",
    "CREATE INDEX ix_clinical_reports_tenant_id ON clinical_reports (tenant_id)",
    """
CREATE TABLE clinical_deposits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    report_id uuid NOT NULL,
    slide_id uuid NOT NULL,
    object_id varchar(40),
    size_mm double precision,
    note varchar(300),
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT pk_clinical_deposits PRIMARY KEY (id),
    CONSTRAINT ck_clinical_deposits_size_mm CHECK (size_mm IS NULL OR size_mm > 0),
    CONSTRAINT ck_clinical_deposits_source CHECK (object_id IS NOT NULL OR size_mm IS NOT NULL),
    CONSTRAINT fk_clinical_deposits_tenant_id_tenants
        FOREIGN KEY (tenant_id) REFERENCES tenants (id),
    CONSTRAINT fk_clinical_deposits_report_id_tenant_id_clinical_reports
        FOREIGN KEY (report_id, tenant_id) REFERENCES clinical_reports (id, tenant_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_clinical_deposits_slide_id_tenant_id_slides
        FOREIGN KEY (slide_id, tenant_id) REFERENCES slides (id, tenant_id)
)
""",
    "CREATE INDEX ix_clinical_deposits_report_id ON clinical_deposits (report_id)",
    "CREATE INDEX ix_clinical_deposits_tenant_id ON clinical_deposits (tenant_id)",
    """
CREATE TABLE clinical_report_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    report_id uuid NOT NULL,
    number integer NOT NULL,
    content jsonb NOT NULL,
    reason varchar(300),
    signed_by_user_id uuid,
    reported_by_user_id uuid,
    signed_at timestamptz DEFAULT now() NOT NULL,
    CONSTRAINT pk_clinical_report_versions PRIMARY KEY (id),
    CONSTRAINT uq_clinical_report_versions_report_id_number UNIQUE (report_id, number),
    CONSTRAINT ck_clinical_report_versions_number CHECK (number >= 1),
    CONSTRAINT ck_clinical_report_versions_reason CHECK ((number = 1) = (reason IS NULL)),
    CONSTRAINT fk_clinical_report_versions_tenant_id_tenants
        FOREIGN KEY (tenant_id) REFERENCES tenants (id),
    CONSTRAINT fk_clinical_report_versions_report_tenant_clinical_reports
        FOREIGN KEY (report_id, tenant_id) REFERENCES clinical_reports (id, tenant_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_clinical_report_versions_signed_by_user_id_users
        FOREIGN KEY (signed_by_user_id) REFERENCES users (id),
    CONSTRAINT fk_clinical_report_versions_reported_by_user_id_users
        FOREIGN KEY (reported_by_user_id) REFERENCES users (id)
)
""",
    "CREATE INDEX ix_clinical_report_versions_report_id ON clinical_report_versions (report_id)",
    "CREATE INDEX ix_clinical_report_versions_tenant_id ON clinical_report_versions (tenant_id)",
]

POLICY = """
CREATE POLICY tenant_isolation ON {table}
    USING (tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)
    WITH CHECK (
        tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid
    )
"""

TABLES = ["clinical_reports", "clinical_deposits", "clinical_report_versions"]


def upgrade() -> None:
    op.drop_table("clinical_report_versions")
    op.drop_table("clinical_deposits")
    op.drop_table("clinical_reports")
    op.drop_column("project_members", "sign_out")
    op.drop_column("projects", "clinical_template")


def downgrade() -> None:
    for statement in REBUILD:
        op.execute(statement)
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(POLICY.format(table=table))
        op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO parfocal_app")
    op.execute("ALTER TABLE project_members ADD COLUMN sign_out varchar(10)")
    op.execute(
        "ALTER TABLE project_members ADD CONSTRAINT ck_project_members_sign_out "
        "CHECK (sign_out IN ('own', 'any', 'never'))"
    )
    op.execute(
        "ALTER TABLE projects ADD COLUMN clinical_template varchar(30) "
        "DEFAULT 'sentinel-node' NOT NULL"
    )
    op.execute(
        "ALTER TABLE projects ADD CONSTRAINT ck_projects_clinical_template "
        "CHECK (clinical_template IN ('sentinel-node', 'lymph-node-excision'))"
    )
