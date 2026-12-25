from collections.abc import Sequence

from alembic import op

revision: str = "0185"
down_revision: str | None = "0184"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NUMBER_REVIEWER = """
CREATE FUNCTION parfocal_number_reviewer() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM review_tasks t WHERE t.id = NEW.task_id FOR NO KEY UPDATE;
  SELECT coalesce(
    min(a.reviewer_number) FILTER (WHERE a.user_id = NEW.user_id),
    max(a.reviewer_number) + 1,
    1
  )
  INTO NEW.reviewer_number
  FROM review_assignments a
  WHERE a.task_id = NEW.task_id;
  RETURN NEW;
END;
$$
"""

BACKFILL = """
UPDATE review_assignments a SET reviewer_number = n.number
FROM (
  SELECT task_id, user_id,
         row_number() OVER (PARTITION BY task_id ORDER BY min(assigned_at), user_id) AS number
  FROM review_assignments
  GROUP BY task_id, user_id
) n
WHERE n.task_id = a.task_id AND n.user_id = a.user_id
"""


def upgrade() -> None:
    for statement in (
        "ALTER TABLE review_assignments ADD COLUMN reviewer_number smallint DEFAULT 0 NOT NULL",
        "ALTER TABLE review_assignments NO FORCE ROW LEVEL SECURITY",
        BACKFILL,
        "ALTER TABLE review_assignments FORCE ROW LEVEL SECURITY",
        NUMBER_REVIEWER,
        "CREATE TRIGGER review_assignments_number_reviewer BEFORE INSERT ON review_assignments "
        "FOR EACH ROW EXECUTE FUNCTION parfocal_number_reviewer()",
    ):
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TRIGGER review_assignments_number_reviewer ON review_assignments")
    op.execute("DROP FUNCTION parfocal_number_reviewer()")
    op.drop_column("review_assignments", "reviewer_number")
