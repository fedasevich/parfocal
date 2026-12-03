from collections.abc import Sequence

from alembic import op

revision: str = "0169"
down_revision: str | None = "0168"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

REBUILD = [
    """
CREATE TABLE patients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    project_id uuid NOT NULL,
    privacy_mode varchar(20) DEFAULT 'clinical' NOT NULL,
    name_ciphertext bytea NOT NULL,
    name_tokens bytea[] NOT NULL,
    mrn_ciphertext bytea,
    mrn_index bytea,
    birth_date_ciphertext bytea,
    birth_date_index bytea,
    sex varchar(10) DEFAULT 'unknown' NOT NULL,
    age_years smallint,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL,
    deleted_at timestamptz,
    CONSTRAINT pk_patients PRIMARY KEY (id),
    CONSTRAINT uq_patients_id_project_id UNIQUE (id, project_id),
    CONSTRAINT uq_patients_id_project_id_tenant_id UNIQUE (id, project_id, tenant_id),
    CONSTRAINT uq_patients_id_tenant_id UNIQUE (id, tenant_id),
    CONSTRAINT uq_patients_project_id_mrn_index UNIQUE (project_id, mrn_index),
    CONSTRAINT ck_patients_age_years CHECK (age_years BETWEEN 0 AND 150),
    CONSTRAINT ck_patients_clinical_only CHECK (privacy_mode = 'clinical'),
    CONSTRAINT ck_patients_sex CHECK (sex IN ('male', 'female', 'other', 'unknown')),
    CONSTRAINT fk_patients_tenant_id_tenants
        FOREIGN KEY (tenant_id) REFERENCES tenants (id),
    CONSTRAINT fk_patients_project_id_tenant_id_projects
        FOREIGN KEY (project_id, tenant_id) REFERENCES projects (id, tenant_id),
    CONSTRAINT fk_patients_project_id_privacy_mode_tenant_id_projects
        FOREIGN KEY (project_id, privacy_mode, tenant_id)
        REFERENCES projects (id, privacy_mode, tenant_id)
)
""",
    "CREATE INDEX ix_patients_birth_date_index ON patients (project_id, birth_date_index)",
    "CREATE INDEX ix_patients_name_tokens ON patients USING gin (name_tokens)",
    "CREATE INDEX ix_patients_project_id ON patients (project_id)",
    "CREATE INDEX ix_patients_tenant_id ON patients (tenant_id)",
    """
CREATE TRIGGER patients_touch_updated_at
    BEFORE UPDATE ON patients
    FOR EACH ROW EXECUTE FUNCTION public.parfocal_touch_updated_at()
""",
]

POLICY = """
CREATE POLICY tenant_isolation ON patients
    USING (tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)
    WITH CHECK (
        tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid
    )
"""


def upgrade() -> None:
    op.drop_column("cases", "patient_id")
    op.drop_column("cases", "clinical_note_ciphertext")
    op.drop_table("patients")


def downgrade() -> None:
    for statement in REBUILD:
        op.execute(statement)
    op.execute("ALTER TABLE patients ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE patients FORCE ROW LEVEL SECURITY")
    op.execute(POLICY)
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON patients TO parfocal_app")
    op.execute("ALTER TABLE cases ADD COLUMN patient_id uuid")
    op.execute("ALTER TABLE cases ADD COLUMN clinical_note_ciphertext bytea")
    op.execute("CREATE INDEX ix_cases_patient_id ON cases (patient_id)")
    op.execute(
        "ALTER TABLE cases ADD CONSTRAINT fk_cases_patient_id_project_id_tenant_id_patients "
        "FOREIGN KEY (patient_id, project_id, tenant_id) "
        "REFERENCES patients (id, project_id, tenant_id)"
    )
