from collections.abc import Sequence

from alembic import op

revision: str = "0176"
down_revision: str | None = "0175"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PAIRS = [
    ("slides", "uploads"),
    ("uploads", "uploads"),
    ("uploads", "result_sets"),
    ("uploads", "slides"),
    ("result_sets", "slides"),
    ("result_set_classes", "result_sets"),
    ("result_set_classes", "project_classes"),
    ("annotations", "slides"),
    ("annotations", "project_classes"),
    ("painted_maps", "slides"),
    ("model_runs", "slides"),
]


def switch(clause: str) -> None:
    for table, target in PAIRS:
        op.execute(
            f"""
            DO $$
            DECLARE found record;
            BEGIN
              FOR found IN
                SELECT c.conname FROM pg_constraint c
                JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
                WHERE c.contype = 'f'
                  AND c.conrelid = '{table}'::regclass
                  AND c.confrelid = '{target}'::regclass
                  AND a.attname = 'project_id'
              LOOP
                EXECUTE format('ALTER TABLE {table} ALTER CONSTRAINT %I {clause}', found.conname);
              END LOOP;
            END $$
            """
        )


RESULT_SET_COLUMNS = (
    "status, name, model_version, source, source_file, produced_at, "
    "error_code, cell_count, region_count, zone_count, job_id, "
    "slide_id, project_id, tenant_id, created_by_user_id, created_at"
)


def result_set_guard(moving_allowed: bool) -> str:
    new_project = (
        "CASE WHEN current_setting('parfocal.slide_move', true) = 'on' "
        "THEN OLD.project_id ELSE NEW.project_id END"
        if moving_allowed
        else "NEW.project_id"
    )
    new_values = ", ".join(
        new_project if name == "project_id" else f"NEW.{name}"
        for name in (part.strip() for part in RESULT_SET_COLUMNS.split(","))
    )
    old_values = ", ".join(
        f"OLD.{name}" for name in (part.strip() for part in RESULT_SET_COLUMNS.split(","))
    )
    return f"""
        CREATE OR REPLACE FUNCTION public.parfocal_result_set_changes() RETURNS trigger
            LANGUAGE plpgsql
            AS $$
        BEGIN
          IF OLD.status <> 'importing' AND (
               {new_values}
             ) IS DISTINCT FROM (
               {old_values}
             ) THEN
            RAISE EXCEPTION 'result set % is %, only deleting it is allowed', OLD.id, OLD.status
              USING ERRCODE = 'insufficient_privilege';
          END IF;
          RETURN NEW;
        END
        $$
        """


def upgrade() -> None:
    switch("DEFERRABLE INITIALLY IMMEDIATE")
    op.execute(result_set_guard(True))
    op.execute("GRANT UPDATE (project_id, task_id) ON model_runs TO parfocal_app")


def downgrade() -> None:
    op.execute("REVOKE UPDATE (project_id, task_id) ON model_runs FROM parfocal_app")
    op.execute(result_set_guard(False))
    switch("NOT DEFERRABLE")
