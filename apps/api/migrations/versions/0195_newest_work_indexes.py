from collections.abc import Sequence

from alembic import op

revision: str = "0195"
down_revision: str | None = "0194"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

INDEXES = {
    "ix_review_decisions_user_id_updated_at": "review_decisions (user_id, updated_at)",
    "ix_review_edits_user_id_updated_at": "review_edits (user_id, updated_at)",
    "ix_annotations_created_by_user_id": "annotations (created_by_user_id)",
    "ix_result_sets_job_id": "result_sets (job_id)",
}


def upgrade() -> None:
    with op.get_context().autocommit_block():
        for name, columns in INDEXES.items():
            op.execute(f"CREATE INDEX CONCURRENTLY IF NOT EXISTS {name} ON {columns}")


def downgrade() -> None:
    with op.get_context().autocommit_block():
        for name in INDEXES:
            op.execute(f"DROP INDEX CONCURRENTLY IF EXISTS {name}")
