from collections.abc import Sequence

from alembic import op

from parfocal_common.schema_sql import (
    disable_tenant_isolation,
    enable_tenant_isolation,
    track_updated_at,
    untrack_updated_at,
)

revision: str = "0193"
down_revision: str | None = "0192"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("stain_measurements", "stain_counts", "stain_count_revisions", "stain_marks")

CREATE = (
    (
        "CREATE TABLE stain_measurements (id UUID DEFAULT gen_random_uuid() NOT NULL, "
        "tenant_id UUID NOT NULL, result_set_id UUID NOT NULL, status VARCHAR(10) NOT NULL, "
        "measured INTEGER, brown_outside FLOAT, asked_by_user_id UUID, created_at TIMESTAMP "
        "WITH TIME ZONE DEFAULT now() NOT NULL, updated_at TIMESTAMP WITH TIME ZONE DEFAULT "
        "now() NOT NULL, CONSTRAINT pk_stain_measurements PRIMARY KEY (id), CONSTRAINT "
        "uq_stain_measurements_tenant_id_result_set_id UNIQUE (tenant_id, result_set_id), "
        "CONSTRAINT ck_stain_measurements_status CHECK (status IN ('queued', 'ready', "
        "'failed')), CONSTRAINT fk_stain_measurements_result_set_id_tenant_id_result_sets "
        "FOREIGN KEY(result_set_id, tenant_id) REFERENCES result_sets (id, tenant_id) ON "
        "DELETE CASCADE, CONSTRAINT fk_stain_measurements_tenant_id_tenants FOREIGN "
        "KEY(tenant_id) REFERENCES tenants (id), CONSTRAINT "
        "fk_stain_measurements_asked_by_user_id_users FOREIGN KEY(asked_by_user_id) "
        "REFERENCES users (id))"
    ),
    ("CREATE INDEX ix_stain_measurements_tenant_id ON stain_measurements (tenant_id)"),
    (
        "CREATE TABLE stain_counts (id UUID DEFAULT gen_random_uuid() NOT NULL, tenant_id "
        "UUID NOT NULL, result_set_id UUID NOT NULL, owner_user_id UUID, revision INTEGER NOT "
        "NULL, rules JSONB NOT NULL, locked_at TIMESTAMP WITH TIME ZONE, locked_by_user_id "
        "UUID, created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, updated_at "
        "TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, CONSTRAINT pk_stain_counts PRIMARY "
        "KEY (id), CONSTRAINT uq_stain_counts_id_tenant_id UNIQUE (id, tenant_id), CONSTRAINT "
        "fk_stain_counts_result_set_id_tenant_id_result_sets FOREIGN KEY(result_set_id, "
        "tenant_id) REFERENCES result_sets (id, tenant_id) ON DELETE CASCADE, CONSTRAINT "
        "fk_stain_counts_tenant_id_tenants FOREIGN KEY(tenant_id) REFERENCES tenants (id), "
        "CONSTRAINT fk_stain_counts_owner_user_id_users FOREIGN KEY(owner_user_id) REFERENCES "
        "users (id), CONSTRAINT fk_stain_counts_locked_by_user_id_users FOREIGN "
        "KEY(locked_by_user_id) REFERENCES users (id))"
    ),
    ("CREATE INDEX ix_stain_counts_tenant_id ON stain_counts (tenant_id)"),
    (
        "CREATE UNIQUE INDEX uq_stain_counts_result_set_id_owner ON stain_counts "
        "(result_set_id, COALESCE(owner_user_id, "
        "'00000000-0000-0000-0000-000000000000'::uuid))"
    ),
    (
        "CREATE TABLE stain_count_revisions (id UUID DEFAULT gen_random_uuid() NOT NULL, "
        "tenant_id UUID NOT NULL, count_id UUID NOT NULL, revision INTEGER NOT NULL, rules "
        "JSONB NOT NULL, changed_by_user_id UUID, created_at TIMESTAMP WITH TIME ZONE DEFAULT "
        "now() NOT NULL, updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, "
        "CONSTRAINT pk_stain_count_revisions PRIMARY KEY (id), CONSTRAINT "
        "uq_stain_count_revisions_tenant_id_count_id_revision UNIQUE (tenant_id, count_id, "
        "revision), CONSTRAINT fk_stain_count_revisions_count_id_tenant_id_stain_counts "
        "FOREIGN KEY(count_id, tenant_id) REFERENCES stain_counts (id, tenant_id) ON DELETE "
        "CASCADE, CONSTRAINT fk_stain_count_revisions_tenant_id_tenants FOREIGN "
        "KEY(tenant_id) REFERENCES tenants (id), CONSTRAINT "
        "fk_stain_count_revisions_changed_by_user_id_users FOREIGN KEY(changed_by_user_id) "
        "REFERENCES users (id))"
    ),
    ("CREATE INDEX ix_stain_count_revisions_tenant_id ON stain_count_revisions (tenant_id)"),
    (
        "CREATE TABLE stain_marks (id UUID DEFAULT gen_random_uuid() NOT NULL, tenant_id UUID "
        "NOT NULL, count_id UUID NOT NULL, cell_number BIGINT NOT NULL, mark VARCHAR(10) NOT "
        "NULL, marked_by_user_id UUID, created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT "
        "NULL, updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, CONSTRAINT "
        "pk_stain_marks PRIMARY KEY (id), CONSTRAINT "
        "uq_stain_marks_tenant_id_count_id_cell_number UNIQUE (tenant_id, count_id, "
        "cell_number), CONSTRAINT ck_stain_marks_mark CHECK (mark IN ('negative', "
        "'undefined', 'positive', 'left-out')), CONSTRAINT "
        "fk_stain_marks_count_id_tenant_id_stain_counts FOREIGN KEY(count_id, tenant_id) "
        "REFERENCES stain_counts (id, tenant_id) ON DELETE CASCADE, CONSTRAINT "
        "fk_stain_marks_tenant_id_tenants FOREIGN KEY(tenant_id) REFERENCES tenants (id), "
        "CONSTRAINT fk_stain_marks_marked_by_user_id_users FOREIGN KEY(marked_by_user_id) "
        "REFERENCES users (id))"
    ),
    ("CREATE INDEX ix_stain_marks_tenant_id ON stain_marks (tenant_id)"),
)


def upgrade() -> None:
    for statement in CREATE:
        op.execute(statement)
    for table in TABLES:
        for statement in (*enable_tenant_isolation(table), *track_updated_at(table)):
            op.execute(statement)


def downgrade() -> None:
    for table in reversed(TABLES):
        for statement in (*untrack_updated_at(table), *disable_tenant_isolation(table)):
            op.execute(statement)
        op.execute(f"DROP TABLE {table}")
