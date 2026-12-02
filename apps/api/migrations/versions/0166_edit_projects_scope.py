from collections.abc import Sequence

from alembic import op

revision: str = "0166"
down_revision: str | None = "0165"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CHECK = "ck_service_accounts_scopes"


def scopes_check(edit_scope: str) -> str:
    return (
        f"ALTER TABLE service_accounts ADD CONSTRAINT {CHECK} CHECK ("
        f"scopes <@ ARRAY['see-slides', '{edit_scope}', 'upload-slides', 'see-people']::varchar[]"
        " AND cardinality(scopes) > 0)"
    )


def replace_scope(old: str, new: str) -> str:
    return f"""
DO $$
DECLARE
  workspace uuid;
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  FOR workspace IN SELECT id FROM tenants LOOP
    PERFORM set_config('app.tenant_id', workspace::text, true);
    UPDATE service_accounts
      SET scopes = array_replace(scopes, '{old}'::varchar, '{new}'::varchar)
      WHERE '{old}' = ANY (scopes);
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
  PERFORM set_config('app.platform', '', true);
END
$$
"""


def upgrade() -> None:
    op.execute(f"ALTER TABLE service_accounts DROP CONSTRAINT {CHECK}")
    op.execute(replace_scope("create-cases", "edit-projects"))
    op.execute(scopes_check("edit-projects"))


def downgrade() -> None:
    op.execute(f"ALTER TABLE service_accounts DROP CONSTRAINT {CHECK}")
    op.execute(replace_scope("edit-projects", "create-cases"))
    op.execute(scopes_check("create-cases"))
