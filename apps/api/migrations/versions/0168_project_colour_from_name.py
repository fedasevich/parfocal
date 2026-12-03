from collections.abc import Sequence

from alembic import op

revision: str = "0168"
down_revision: str | None = "0167"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def recolour(colour: str) -> str:
    return f"""
DO $$
DECLARE
  workspace uuid;
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  FOR workspace IN SELECT id FROM tenants LOOP
    PERFORM set_config('app.tenant_id', workspace::text, true);
    UPDATE projects SET colour = {colour};
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
  PERFORM set_config('app.platform', '', true);
END
$$
"""


def upgrade() -> None:
    op.execute(recolour("get_byte(sha256(convert_to(lower(btrim(name)), 'UTF8')), 0) % 12"))


def downgrade() -> None:
    op.execute(recolour("0"))
