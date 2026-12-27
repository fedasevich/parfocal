from collections.abc import Sequence

from alembic import op

from parfocal_common.schema_sql import (
    disable_tenant_isolation,
    enable_tenant_isolation,
    track_updated_at,
    untrack_updated_at,
)

revision: str = "0194"
down_revision: str | None = "0193"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NOBODY = "'00000000-0000-0000-0000-000000000000'::uuid"

WIDER_CHECKS = {
    "kind": "kind IN ('review', 'annotate', 'count')",
    "whole_slide": "(kind = 'review') = (scope <> 'whole-slide')",
    "scope_inside": (
        "scope_inside IS NULL OR (kind IN ('review', 'count') "
        "AND cardinality(scope_inside) BETWEEN 1 AND 500)"
    ),
}
FORMER_CHECKS = {
    "kind": "kind IN ('review', 'annotate')",
    "whole_slide": "(kind = 'annotate') = (scope = 'whole-slide')",
    "scope_inside": (
        "scope_inside IS NULL OR (kind = 'review' AND cardinality(scope_inside) BETWEEN 1 AND 500)"
    ),
}

NOTICE = "counts-submitted"
NOTICE_CHECKS = (
    ("notifications", "ck_notifications_kind"),
    ("notification_preferences", "ck_notification_preferences_kind"),
)
KINDS = (
    "mention",
    "reply",
    "task-assigned",
    "model-run-finished",
    "model-run-paused",
    "upload-done",
    "upload-refused",
    "disagreements-ready",
    "task-signed-off",
    "task-due-soon",
    "task-nudged",
    "task-reassigned",
    "task-due-changed",
    "result-set-added",
    "integration-down",
    "adjudication-requested",
    "slide-moved",
    "workspace-access-asked",
    "template-offered",
    "project-access-asked",
    "result-import-done",
)

EDITS = (
    (
        "CREATE TABLE stain_edits (id UUID DEFAULT gen_random_uuid() NOT NULL, tenant_id UUID "
        "NOT NULL, count_id UUID NOT NULL, kind VARCHAR(10) NOT NULL, outline FLOAT[] NOT NULL, "
        "hides BIGINT[] NOT NULL, state VARCHAR(10) NOT NULL, density INTEGER[], "
        "edited_by_user_id UUID, edited_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, "
        "created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, "
        "updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, "
        "CONSTRAINT pk_stain_edits PRIMARY KEY (id), "
        "CONSTRAINT ck_stain_edits_kind CHECK (kind IN ('add', 'merge', 'reshape')), "
        "CONSTRAINT ck_stain_edits_state CHECK (state IN ('positive', 'negative')), "
        "CONSTRAINT ck_stain_edits_density CHECK (cardinality(density) = 3), "
        "CONSTRAINT ck_stain_edits_outline CHECK (cardinality(outline) BETWEEN 6 AND 800 "
        "AND cardinality(outline) % 2 = 0), "
        "CONSTRAINT ck_stain_edits_hides CHECK (CASE kind WHEN 'add' THEN cardinality(hides) = 0 "
        "WHEN 'reshape' THEN cardinality(hides) = 1 ELSE cardinality(hides) >= 2 END), "
        "CONSTRAINT fk_stain_edits_count_id_tenant_id_stain_counts FOREIGN KEY(count_id, "
        "tenant_id) REFERENCES stain_counts (id, tenant_id) ON DELETE CASCADE, "
        "CONSTRAINT fk_stain_edits_tenant_id_tenants FOREIGN KEY(tenant_id) REFERENCES "
        "tenants (id), CONSTRAINT fk_stain_edits_edited_by_user_id_users FOREIGN "
        "KEY(edited_by_user_id) REFERENCES users (id))"
    ),
    "CREATE INDEX ix_stain_edits_tenant_id ON stain_edits (tenant_id)",
    "CREATE INDEX ix_stain_edits_count_id ON stain_edits (count_id)",
)

COUNTS = (
    "ALTER TABLE stain_counts ADD COLUMN task_id UUID, ADD COLUMN slide_id UUID, "
    "ADD COLUMN not_countable VARCHAR(500), ADD COLUMN submitted_numbers JSONB, "
    "ADD COLUMN first_submitted JSONB, "
    "ADD CONSTRAINT ck_stain_counts_task_slide CHECK ((task_id IS NULL) = (slide_id IS NULL)), "
    "ADD CONSTRAINT ck_stain_counts_not_countable "
    "CHECK (not_countable IS NULL OR locked_at IS NOT NULL), "
    "ADD CONSTRAINT fk_stain_counts_task_id_slide_id_tenant_id "
    "FOREIGN KEY (task_id, slide_id, tenant_id) "
    "REFERENCES review_task_slides (task_id, slide_id, tenant_id) ON DELETE CASCADE",
    "CREATE INDEX ix_stain_counts_task_id_slide_id ON stain_counts (task_id, slide_id)",
    "CREATE UNIQUE INDEX uq_stain_counts_result_set_id_task_id_owner ON stain_counts "
    f"(result_set_id, COALESCE(task_id, {NOBODY}), COALESCE(owner_user_id, {NOBODY}))",
    "DROP INDEX uq_stain_counts_result_set_id_owner",
)


def replace_checks(checks: dict[str, str]) -> None:
    for name, condition in checks.items():
        op.execute(f"ALTER TABLE review_tasks DROP CONSTRAINT ck_review_tasks_{name}")
        op.execute(
            f"ALTER TABLE review_tasks ADD CONSTRAINT ck_review_tasks_{name} CHECK ({condition})"
        )


def replace_notices(kinds: Sequence[str]) -> None:
    listed = ", ".join(f"'{kind}'" for kind in kinds)
    for table, constraint in NOTICE_CHECKS:
        op.execute(f"ALTER TABLE {table} DROP CONSTRAINT {constraint}")
        op.execute(f"ALTER TABLE {table} ADD CONSTRAINT {constraint} CHECK (kind IN ({listed}))")


def upgrade() -> None:
    replace_notices((*KINDS, NOTICE))
    op.execute("ALTER TABLE review_tasks ADD COLUMN count_settings JSONB")
    replace_checks(WIDER_CHECKS)
    op.execute(
        "ALTER TABLE review_tasks ADD CONSTRAINT ck_review_tasks_count_settings "
        "CHECK ((kind = 'count') = (count_settings IS NOT NULL))"
    )
    for statement in (*COUNTS, *EDITS):
        op.execute(statement)
    for statement in (*enable_tenant_isolation("stain_edits"), *track_updated_at("stain_edits")):
        op.execute(statement)


def downgrade() -> None:
    for table, _ in NOTICE_CHECKS:
        op.execute(f"DELETE FROM {table} WHERE kind = '{NOTICE}'")
    replace_notices(KINDS)
    for statement in (
        *untrack_updated_at("stain_edits"),
        *disable_tenant_isolation("stain_edits"),
    ):
        op.execute(statement)
    op.execute("DROP TABLE stain_edits")
    op.execute(
        "CREATE UNIQUE INDEX uq_stain_counts_result_set_id_owner ON stain_counts "
        f"(result_set_id, COALESCE(owner_user_id, {NOBODY}))"
    )
    op.execute("DROP INDEX uq_stain_counts_result_set_id_task_id_owner")
    op.execute(
        "ALTER TABLE stain_counts DROP COLUMN first_submitted, DROP COLUMN submitted_numbers, "
        "DROP COLUMN not_countable, DROP COLUMN slide_id, DROP COLUMN task_id"
    )
    op.execute(
        "ALTER TABLE review_tasks DROP CONSTRAINT ck_review_tasks_count_settings, "
        "DROP COLUMN count_settings"
    )
    replace_checks(FORMER_CHECKS)
