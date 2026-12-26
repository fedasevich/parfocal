from collections.abc import Sequence

from alembic import op

revision: str = "0192"
down_revision: str | None = "0191"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("study_templates", "study_template_versions")

ADD_BLOCK = """
UPDATE study_template_versions v SET blocks = (
  SELECT jsonb_agg(part.block ORDER BY part.place, part.added)
  FROM (
    SELECT item.block, item.place, 0 AS added
    FROM jsonb_array_elements(v.blocks) WITH ORDINALITY AS item (block, place)
    UNION ALL
    SELECT
      jsonb_build_object(
        'kind', 'ai-scores', 'title', 'How far to trust the AI''s score', 'show_title', true,
        'width', 'full', 'page_break', false, 'cutoff', NULL
      ),
      (
        SELECT max(item.place)
        FROM jsonb_array_elements(v.blocks) WITH ORDINALITY AS item (block, place)
        WHERE item.block ->> 'kind' = 'worst-objects'
      ),
      1
  ) part
)
FROM study_templates t
WHERE t.id = v.template_id
  AND t.built_in IN ('sentinel-node', 'detection', 'cell-typing')
  AND v.blocks @> '[{"kind": "worst-objects"}]'
  AND NOT v.blocks @> '[{"kind": "ai-scores"}]'
"""

DROP_BLOCK = """
UPDATE study_template_versions v SET blocks = (
  SELECT coalesce(jsonb_agg(item.block ORDER BY item.place), '[]'::jsonb)
  FROM jsonb_array_elements(v.blocks) WITH ORDINALITY AS item (block, place)
  WHERE item.block ->> 'kind' <> 'ai-scores'
)
WHERE v.blocks @> '[{"kind": "ai-scores"}]'
"""


def without_row_security(statement: str) -> None:
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
    op.execute(statement)
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")


def upgrade() -> None:
    without_row_security(ADD_BLOCK)


def downgrade() -> None:
    without_row_security(DROP_BLOCK)
