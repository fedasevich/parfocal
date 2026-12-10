from collections.abc import Sequence

from alembic import op

revision: str = "0179"
down_revision: str | None = "0178"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

FIXED_COLUMNS = (
    "status, model_version, source, source_file, produced_at, "
    "error_code, cell_count, region_count, zone_count, job_id, "
    "slide_id, project_id, tenant_id, created_by_user_id, created_at"
)


def guard(movable_name: bool) -> str:
    names = (
        FIXED_COLUMNS.replace("model_version", "name, model_version")
        if movable_name
        else FIXED_COLUMNS
    )
    new_project = (
        "CASE WHEN current_setting('parfocal.slide_move', true) = 'on' "
        "THEN OLD.project_id ELSE NEW.project_id END"
    )
    columns = [part.strip() for part in names.split(",")]
    new_values = ", ".join(
        new_project if column == "project_id" else f"NEW.{column}" for column in columns
    )
    old_values = ", ".join(f"OLD.{column}" for column in columns)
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
    op.execute("ALTER TABLE projects ADD COLUMN protocol text")
    op.execute("ALTER TABLE result_sets ADD COLUMN note text")
    op.execute(guard(False))


def downgrade() -> None:
    op.execute(guard(True))
    op.execute("ALTER TABLE result_sets DROP COLUMN note")
    op.execute("ALTER TABLE projects DROP COLUMN protocol")
