from collections.abc import Sequence

from alembic import op

revision: str = "0173"
down_revision: str | None = "0172"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

RENAMED_CONSTRAINTS = (
    ("folders", "pk_cases", "pk_folders"),
    ("folders", "fk_cases_created_by_user_id_users", "fk_folders_created_by_user_id_users"),
    (
        "folders",
        "fk_cases_project_id_tenant_id_projects",
        "fk_folders_project_id_tenant_id_projects",
    ),
    ("folders", "fk_cases_tenant_id_tenants", "fk_folders_tenant_id_tenants"),
    ("folders", "uq_cases_id_project_id", "uq_folders_id_project_id"),
    ("folders", "uq_cases_id_project_id_tenant_id", "uq_folders_id_project_id_tenant_id"),
    ("folders", "uq_cases_id_tenant_id", "uq_folders_id_tenant_id"),
    (
        "slides",
        "fk_slides_case_id_project_id_tenant_id_cases",
        "fk_slides_folder_id_project_id_tenant_id_folders",
    ),
    (
        "uploads",
        "fk_uploads_case_id_project_id_tenant_id_cases",
        "fk_uploads_folder_id_project_id_tenant_id_folders",
    ),
)

RENAMED_INDEXES = (
    ("ix_cases_project_id", "ix_folders_project_id"),
    ("ix_cases_tenant_id", "ix_folders_tenant_id"),
    ("ix_slides_case_id", "ix_slides_folder_id"),
    ("ix_slides_case_id_label", "ix_slides_folder_id_label"),
)


def rename_constraints(pairs: Sequence[tuple[str, str, str]]) -> None:
    for table, old, new in pairs:
        op.execute(f"ALTER TABLE {table} RENAME CONSTRAINT {old} TO {new}")


def rename_indexes(pairs: Sequence[tuple[str, str]]) -> None:
    for old, new in pairs:
        op.execute(f"ALTER INDEX {old} RENAME TO {new}")


def upgrade() -> None:
    op.execute("ALTER TABLE cases RENAME TO folders")
    op.execute("ALTER TABLE folders RENAME COLUMN label TO name")
    op.execute("ALTER TABLE folders RENAME COLUMN label_lower TO name_lower")
    op.execute("ALTER TABLE slides RENAME COLUMN case_id TO folder_id")
    op.execute("ALTER TABLE uploads RENAME COLUMN case_id TO folder_id")
    op.execute("ALTER TRIGGER cases_touch_updated_at ON folders RENAME TO folders_touch_updated_at")
    rename_constraints(RENAMED_CONSTRAINTS)
    rename_indexes(RENAMED_INDEXES)
    op.execute("ALTER TABLE folders DROP CONSTRAINT uq_cases_project_id_label")
    op.execute(
        "CREATE UNIQUE INDEX ix_folders_project_id_name ON folders (project_id, name) "
        "WHERE deleted_at IS NULL"
    )


def downgrade() -> None:
    op.execute("DROP INDEX ix_folders_project_id_name")
    op.execute(
        "ALTER TABLE folders ADD CONSTRAINT uq_cases_project_id_label UNIQUE (project_id, name)"
    )
    rename_indexes([(new, old) for old, new in RENAMED_INDEXES])
    rename_constraints([(table, new, old) for table, old, new in RENAMED_CONSTRAINTS])
    op.execute("ALTER TRIGGER folders_touch_updated_at ON folders RENAME TO cases_touch_updated_at")
    op.execute("ALTER TABLE uploads RENAME COLUMN folder_id TO case_id")
    op.execute("ALTER TABLE slides RENAME COLUMN folder_id TO case_id")
    op.execute("ALTER TABLE folders RENAME COLUMN name_lower TO label_lower")
    op.execute("ALTER TABLE folders RENAME COLUMN name TO label")
    op.execute("ALTER TABLE folders RENAME TO cases")
