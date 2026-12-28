import uuid
from enum import StrEnum

from geoalchemy2 import Geometry
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    Integer,
    LargeBinary,
    SmallInteger,
    String,
    Table,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

from parfocal_api.tables.base import one_of, timestamps
from parfocal_api.tables.projects import owned_ids
from parfocal_common.data_classes import OPERATIONAL, PERSONAL, PHI
from parfocal_common.db import metadata, tenant_foreign_key, tenant_unique
from parfocal_common.disagreements import OUTLINE_OVERLAP


class TaskSplit(StrEnum):
    EVERYONE = "everyone"
    EVEN = "even"
    CHOSEN = "chosen"


class TaskScope(StrEnum):
    ALL_REGIONS = "all-regions"
    RANDOM_CELLS = "random-cells"
    CELLS_BELOW_SCORE = "cells-below-score"
    INSIDE_ROIS = "inside-rois"
    UNSURE_ZONES = "unsure-zones"
    WHOLE_SLIDE = "whole-slide"


class TaskKind(StrEnum):
    REVIEW = "review"
    ANNOTATE = "annotate"
    COUNT = "count"


class StartMode(StrEnum):
    GUIDED = "guided"
    VIEWER = "viewer"


class DecisionStyle(StrEnum):
    CERTAINTY = "certainty"
    AGREE = "agree"
    YES_NO = "yes-no"
    BLIND = "blind"


DEFAULT_COUNTS_AS = ("disagree", "disagree", "unsure", "agree", "agree")


review_tasks = Table(
    "review_tasks",
    metadata,
    *owned_ids(),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("number", Integer, nullable=False, info=OPERATIONAL),
    Column("name", String(120), nullable=False, info=OPERATIONAL),
    Column("description", Text, nullable=True, info=OPERATIONAL),
    Column(
        "kind", String(10), nullable=False, server_default=TaskKind.REVIEW.value, info=OPERATIONAL
    ),
    Column("class_snapshot", JSONB(none_as_null=True), nullable=True, info=OPERATIONAL),
    Column("split", String(10), nullable=False, info=OPERATIONAL),
    Column("scope", String(20), nullable=False, info=OPERATIONAL),
    Column("scope_count", Integer, nullable=True, info=OPERATIONAL),
    Column("scope_seed", BigInteger, nullable=True, info=OPERATIONAL),
    Column("scope_score", SmallInteger, nullable=True, info=OPERATIONAL),
    Column(
        "extra_scopes", JSONB, nullable=False, server_default=text("'[]'::jsonb"), info=OPERATIONAL
    ),
    Column("scope_zones", ARRAY(Integer), nullable=True, info=OPERATIONAL),
    Column("scope_inside", ARRAY(Text), nullable=True, info=OPERATIONAL),
    Column("opinion_form_version", SmallInteger, nullable=False, info=OPERATIONAL),
    Column("blinded", Boolean, nullable=False, server_default=text("true"), info=OPERATIONAL),
    Column(
        "ai_hidden_first_read",
        Boolean,
        nullable=False,
        server_default=text("false"),
        info=OPERATIONAL,
    ),
    Column("start_mode", String(10), nullable=False, info=OPERATIONAL),
    Column("due_on", Date, nullable=True, info=OPERATIONAL),
    Column(
        "reminder_days",
        ARRAY(SmallInteger),
        nullable=False,
        server_default=text("'{}'"),
        info=OPERATIONAL,
    ),
    Column(
        "created_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    Column("archived_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column("withdrawn_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column(
        "withdrawn_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    Column("signed_off_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column(
        "signed_off_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    Column("study_template_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    Column("study_template_version", SmallInteger, nullable=True, info=OPERATIONAL),
    Column(
        "decision_style",
        String(10),
        nullable=False,
        server_default=DecisionStyle.CERTAINTY.value,
        info=OPERATIONAL,
    ),
    Column(
        "counts_as",
        ARRAY(String(10)),
        nullable=False,
        server_default=text("'{" + ",".join(DEFAULT_COUNTS_AS) + "}'"),
        info=OPERATIONAL,
    ),
    Column(
        "counts_as_changes",
        JSONB,
        nullable=False,
        server_default=text("'[]'::jsonb"),
        info=PERSONAL,
    ),
    Column("question", String(200), nullable=True, info=OPERATIONAL),
    Column("display", JSONB, nullable=False, server_default=text("'{}'::jsonb"), info=OPERATIONAL),
    Column("check_options", JSONB(none_as_null=True), nullable=True, info=OPERATIONAL),
    Column("blind_first", Boolean, nullable=False, server_default=text("false"), info=OPERATIONAL),
    Column("blind_first_since", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column("count_settings", JSONB(none_as_null=True), nullable=True, info=OPERATIONAL),
    Column("report_layout", JSONB(none_as_null=True), nullable=True, info=OPERATIONAL),
    Column(
        "outline_overlap",
        SmallInteger,
        nullable=False,
        server_default=text(str(OUTLINE_OVERLAP)),
        info=OPERATIONAL,
    ),
    *timestamps(),
    UniqueConstraint("project_id", "number"),
    UniqueConstraint("id", "project_id"),
    UniqueConstraint("id", "kind"),
    tenant_unique(),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
    ForeignKeyConstraint(
        ["project_id", "opinion_form_version", "tenant_id"],
        ["opinion_forms.project_id", "opinion_forms.version", "opinion_forms.tenant_id"],
        name="fk_review_tasks_project_id_opinion_form_version_tenant_id",
    ),
    ForeignKeyConstraint(
        ["study_template_id", "study_template_version", "tenant_id"],
        [
            "study_template_versions.template_id",
            "study_template_versions.version",
            "study_template_versions.tenant_id",
        ],
        name="fk_review_tasks_study_template_versions",
    ),
    CheckConstraint(
        "(study_template_id IS NULL) = (study_template_version IS NULL)", name="study_template"
    ),
    one_of("kind", TaskKind),
    one_of("split", TaskSplit),
    one_of("scope", TaskScope),
    CheckConstraint("(kind = 'annotate') = (class_snapshot IS NOT NULL)", name="class_snapshot"),
    CheckConstraint("(kind = 'review') = (scope <> 'whole-slide')", name="whole_slide"),
    CheckConstraint("(kind = 'count') = (count_settings IS NOT NULL)", name="count_settings"),
    CheckConstraint("kind = 'annotate' OR check_options IS NULL", name="check_options"),
    CheckConstraint("kind = 'annotate' OR NOT blind_first", name="blind_first"),
    one_of("start_mode", StartMode),
    one_of("decision_style", DecisionStyle),
    CheckConstraint(
        "cardinality(counts_as) = 5 AND "
        "counts_as <@ ARRAY['agree', 'disagree', 'unsure']::varchar[] AND "
        "'agree' = ANY(counts_as) AND 'disagree' = ANY(counts_as)",
        name="counts_as",
    ),
    CheckConstraint("number > 0", name="number"),
    CheckConstraint(
        "(scope = 'random-cells') = (scope_count IS NOT NULL AND scope_seed IS NOT NULL)",
        name="random_cells",
    ),
    CheckConstraint("scope_count IS NULL OR scope_count BETWEEN 1 AND 10000", name="scope_count"),
    CheckConstraint(
        "(scope = 'cells-below-score') = (scope_score IS NOT NULL)", name="cells_below_score"
    ),
    CheckConstraint("scope_score IS NULL OR scope_score BETWEEN 0 AND 255", name="scope_score"),
    CheckConstraint(
        "scope_zones IS NULL OR (kind = 'review' AND cardinality(scope_zones) BETWEEN 1 AND 500)",
        name="scope_zones",
    ),
    CheckConstraint(
        "scope_inside IS NULL OR (kind IN ('review', 'count') "
        "AND cardinality(scope_inside) BETWEEN 1 AND 500)",
        name="scope_inside",
    ),
    CheckConstraint("cardinality(reminder_days) <= 3", name="reminders"),
    CheckConstraint("outline_overlap BETWEEN 1 AND 99", name="outline_overlap"),
    tenant_unique("id", "project_id"),
    tenant_unique("id", "kind"),
)

review_task_slides = Table(
    "review_task_slides",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), primary_key=True, index=True, info=OPERATIONAL),
    Column("position", Integer, nullable=False, info=OPERATIONAL),
    Column(
        "kind", String(10), nullable=False, server_default=TaskKind.REVIEW.value, info=OPERATIONAL
    ),
    Column("result_set_id", Uuid[uuid.UUID](), nullable=True, index=True, info=OPERATIONAL),
    Column(
        "run_set_ids",
        ARRAY(Uuid[uuid.UUID]()),
        nullable=False,
        server_default=text("'{}'"),
        info=OPERATIONAL,
    ),
    Column("signed_off_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column(
        "signed_off_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    Column("layer_groups", JSONB(none_as_null=True), nullable=True, info=PHI),
    UniqueConstraint("task_id", "position"),
    ForeignKeyConstraint(
        ["task_id", "project_id", "tenant_id"],
        ["review_tasks.id", "review_tasks.project_id", "review_tasks.tenant_id"],
    ),
    ForeignKeyConstraint(
        ["task_id", "kind", "tenant_id"],
        ["review_tasks.id", "review_tasks.kind", "review_tasks.tenant_id"],
    ),
    CheckConstraint("kind = 'annotate' OR result_set_id IS NOT NULL", name="result_set"),
    CheckConstraint("kind = 'annotate' OR cardinality(run_set_ids) = 0", name="run_sets"),
    CheckConstraint("kind = 'annotate' OR signed_off_at IS NULL", name="slide_sign_off"),
    ForeignKeyConstraint(
        ["slide_id", "project_id", "tenant_id"],
        ["slides.id", "slides.project_id", "slides.tenant_id"],
    ),
    ForeignKeyConstraint(
        ["result_set_id", "project_id", "tenant_id"],
        ["result_sets.id", "result_sets.project_id", "result_sets.tenant_id"],
        name="fk_review_task_slides_result_set_id_project_id_tenant_id",
    ),
    tenant_unique("task_id", "slide_id"),
)

review_assignments = Table(
    "review_assignments",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("user_id", Uuid[uuid.UUID](), primary_key=True, index=True, info=PERSONAL),
    Column("submitted_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column(
        "assigned_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
    Column("first_submitted_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column("first_read_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column("first_read", JSONB(none_as_null=True), nullable=True, info=PHI),
    Column("released_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column(
        "reviewer_number",
        SmallInteger,
        nullable=False,
        server_default=text("0"),
        info=OPERATIONAL,
    ),
    Column(
        "nothing_to_mark", Boolean, nullable=False, server_default=text("false"), info=OPERATIONAL
    ),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "tenant_id"],
        [
            "review_task_slides.task_id",
            "review_task_slides.slide_id",
            "review_task_slides.tenant_id",
        ],
        name="fk_review_assignments_task_id_slide_id_tenant_id",
    ),
    ForeignKeyConstraint(
        ["tenant_id", "user_id"], ["memberships.tenant_id", "memberships.user_id"]
    ),
    CheckConstraint("(first_read_at IS NULL) = (first_read IS NULL)", name="first_read_pair"),
    CheckConstraint("NOT nothing_to_mark OR submitted_at IS NOT NULL", name="nothing_to_mark"),
    tenant_unique("task_id", "slide_id", "user_id"),
)


class ReassignWhat(StrEnum):
    NOT_STARTED = "not-started"
    ALL = "all"


task_nudges = Table(
    "task_nudges",
    metadata,
    *owned_ids(),
    Column(
        "task_id",
        Uuid[uuid.UUID](),
        nullable=False,
        index=True,
        info=OPERATIONAL,
    ),
    tenant_foreign_key("task_id", "review_tasks"),
    Column("user_id", Uuid[uuid.UUID](), ForeignKey("users.id"), nullable=False, info=PERSONAL),
    Column(
        "sent_by_user_id", Uuid[uuid.UUID](), ForeignKey("users.id"), nullable=True, info=PERSONAL
    ),
    Column(
        "sent_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
)

task_reassignments = Table(
    "task_reassignments",
    metadata,
    *owned_ids(),
    Column(
        "task_id",
        Uuid[uuid.UUID](),
        nullable=False,
        index=True,
        info=OPERATIONAL,
    ),
    tenant_foreign_key("task_id", "review_tasks"),
    Column(
        "from_user_id", Uuid[uuid.UUID](), ForeignKey("users.id"), nullable=False, info=PERSONAL
    ),
    Column("to_user_id", Uuid[uuid.UUID](), ForeignKey("users.id"), nullable=False, info=PERSONAL),
    Column("what", String(12), nullable=False, info=OPERATIONAL),
    Column("slide_ids", ARRAY(Uuid[uuid.UUID]()), nullable=False, info=OPERATIONAL),
    Column("kept_slide_ids", ARRAY(Uuid[uuid.UUID]()), nullable=False, info=OPERATIONAL),
    Column(
        "created_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
    Column("undone_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    one_of("what", ReassignWhat),
    CheckConstraint("from_user_id <> to_user_id", name="two_people"),
)

review_order = Table(
    "review_order",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("seed", BigInteger, nullable=False, info=OPERATIONAL),
    Column("count", Integer, nullable=False, info=OPERATIONAL),
    Column("objects", LargeBinary, nullable=False, info=OPERATIONAL),
    Column(
        "created_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "tenant_id"],
        [
            "review_task_slides.task_id",
            "review_task_slides.slide_id",
            "review_task_slides.tenant_id",
        ],
    ),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
    CheckConstraint("count >= 0", name="count"),
    CheckConstraint("octet_length(objects) = 5 * count", name="packed"),
)


review_edits = Table(
    "review_edits",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("user_id", Uuid[uuid.UUID](), primary_key=True, info=PERSONAL),
    Column("kind", String(10), primary_key=True, info=OPERATIONAL),
    Column("number", Integer, primary_key=True, info=OPERATIONAL),
    Column("split", String(26), primary_key=True, server_default=text("''"), info=OPERATIONAL),
    Column("class_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    Column[object]("geometry", Geometry(spatial_index=False), nullable=True, info=OPERATIONAL),
    Column("deleted", Boolean, nullable=False, server_default=text("false"), info=OPERATIONAL),
    Column("retired", String(10), nullable=True, info=OPERATIONAL),
    Column("merged_into_number", Integer, nullable=True, info=OPERATIONAL),
    Column("merged_into_split", String(26), nullable=True, info=OPERATIONAL),
    *timestamps(),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "user_id", "tenant_id"],
        [
            "review_assignments.task_id",
            "review_assignments.slide_id",
            "review_assignments.user_id",
            "review_assignments.tenant_id",
        ],
        name="fk_review_edits_task_id_slide_id_user_id_tenant_id",
    ),
    ForeignKeyConstraint(
        ["class_id", "project_id", "tenant_id"],
        ["project_classes.id", "project_classes.project_id", "project_classes.tenant_id"],
    ),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
    CheckConstraint("kind IN ('region', 'cell')", name="kind"),
    CheckConstraint("number > 0", name="number"),
    CheckConstraint(
        "deleted OR retired IS NOT NULL OR class_id IS NOT NULL OR geometry IS NOT NULL",
        name="changes_something",
    ),
    CheckConstraint("geometry IS NULL OR ST_IsValid(geometry)", name="geometry_valid"),
    CheckConstraint("split ~ '^[a-z]*$'", name="split"),
    CheckConstraint("retired IN ('split', 'merged')", name="retired"),
    CheckConstraint(
        "(retired = 'merged') = (merged_into_number IS NOT NULL AND merged_into_split IS NOT NULL)",
        name="merged_into",
    ),
    Index("ix_review_edits_user_id_updated_at", "user_id", "updated_at"),
)


class ReviewEditChange(StrEnum):
    EDITED = "edited"
    CLEARED = "cleared"
    RESTORED = "restored"
    SPLIT = "split"
    PART = "part"
    MERGED = "merged"
    MERGED_INTO = "merged-into"


review_ai_outlines = Table(
    "review_ai_outlines",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("kind", String(10), primary_key=True, info=OPERATIONAL),
    Column("number", Integer, primary_key=True, info=OPERATIONAL),
    Column[object]("outline", Geometry(spatial_index=False), nullable=False, info=OPERATIONAL),
    Column(
        "created_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "tenant_id"],
        [
            "review_task_slides.task_id",
            "review_task_slides.slide_id",
            "review_task_slides.tenant_id",
        ],
        name="fk_review_ai_outlines_task_id_slide_id_tenant_id",
    ),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
    CheckConstraint("kind IN ('region', 'cell')", name="kind"),
    CheckConstraint("number > 0", name="number"),
    CheckConstraint("ST_IsValid(outline)", name="outline_valid"),
)

review_edit_versions = Table(
    "review_edit_versions",
    metadata,
    *owned_ids(),
    Column("sequence", BigInteger, Identity(), nullable=False, info=OPERATIONAL),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("user_id", Uuid[uuid.UUID](), nullable=False, info=PERSONAL),
    Column("kind", String(10), nullable=False, info=OPERATIONAL),
    Column("number", Integer, nullable=False, info=OPERATIONAL),
    Column("split", String(26), nullable=False, server_default=text("''"), info=OPERATIONAL),
    Column("change", String(12), nullable=False, info=OPERATIONAL),
    Column("class_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    Column[object]("geometry", Geometry(spatial_index=False), nullable=True, info=OPERATIONAL),
    Column("deleted", Boolean, nullable=False, server_default=text("false"), info=OPERATIONAL),
    Column(
        "related",
        ARRAY(String(30)),
        nullable=False,
        server_default=text("'{}'"),
        info=OPERATIONAL,
    ),
    Column(
        "changed_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "user_id", "tenant_id"],
        [
            "review_assignments.task_id",
            "review_assignments.slide_id",
            "review_assignments.user_id",
            "review_assignments.tenant_id",
        ],
        name="fk_review_edit_versions_task_id_slide_id_user_id_tenant_id",
    ),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
    Index(
        "ix_review_edit_versions_object",
        "task_id",
        "slide_id",
        "user_id",
        "kind",
        "number",
    ),
    CheckConstraint("kind IN ('region', 'cell')", name="kind"),
    CheckConstraint("number > 0", name="number"),
    one_of("change", ReviewEditChange),
    CheckConstraint("geometry IS NULL OR ST_IsValid(geometry)", name="geometry_valid"),
    CheckConstraint("split ~ '^[a-z]*$'", name="split"),
)


class DecisionValue(StrEnum):
    AGREE = "agree"
    DISAGREE = "disagree"
    UNSURE = "unsure"


class DecisionReason(StrEnum):
    NOT_CLASS = "not_class"
    BOUNDARY_OFF = "boundary_off"
    TWO_REGIONS = "two_regions"
    ARTEFACT = "artefact"
    NOT_A_CELL = "not_a_cell"
    WRONG_CLASS = "wrong_class"
    NEED_DEEPER_LEVEL = "need_deeper_level"
    NEED_IHC = "need_ihc"
    BORDER_UNCLEAR = "border_unclear"
    OUT_OF_FOCUS = "out_of_focus"
    NEED_SECOND_LOOK = "need_second_look"


REASON_TEXT: dict[str, str] = {
    DecisionReason.NOT_CLASS: "Not this class",
    DecisionReason.BOUNDARY_OFF: "Boundary is off",
    DecisionReason.TWO_REGIONS: "Two regions, not one",
    DecisionReason.ARTEFACT: "Artefact or fold",
    DecisionReason.NOT_A_CELL: "Not a cell",
    DecisionReason.WRONG_CLASS: "Wrong class",
    DecisionReason.NEED_DEEPER_LEVEL: "Need a deeper level",
    DecisionReason.NEED_IHC: "Need IHC",
    DecisionReason.BORDER_UNCLEAR: "Border unclear",
    DecisionReason.OUT_OF_FOCUS: "Out of focus",
    DecisionReason.NEED_SECOND_LOOK: "Need a second look",
}


AI_CALL = {
    **OPERATIONAL,
    "note": "The AI call at decision time, read from the result set for a region and reported "
    "by the reviewer's client for a cell, unchecked against the cell chunks",
}

review_decisions = Table(
    "review_decisions",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("user_id", Uuid[uuid.UUID](), primary_key=True, info=PERSONAL),
    Column("kind", String(10), primary_key=True, info=OPERATIONAL),
    Column("number", Integer, primary_key=True, info=OPERATIONAL),
    Column("value", String(10), nullable=False, info=OPERATIONAL),
    Column("style", String(10), nullable=False, info=OPERATIONAL),
    Column("answer", String(10), nullable=False, info=OPERATIONAL),
    Column("answer_class_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    Column("reasons", ARRAY(String(20)), nullable=False, server_default="{}", info=OPERATIONAL),
    Column("reason_class_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    Column("note", String(500), nullable=True, info=PHI),
    Column("reopened_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column("reopened_note", String(500), nullable=True, info=PHI),
    Column("preset", String(40), nullable=True, info=PERSONAL),
    Column("ai_class_id", Uuid[uuid.UUID](), nullable=True, info=AI_CALL),
    Column("ai_score", SmallInteger, nullable=True, info=AI_CALL),
    *timestamps(),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "user_id", "tenant_id"],
        [
            "review_assignments.task_id",
            "review_assignments.slide_id",
            "review_assignments.user_id",
            "review_assignments.tenant_id",
        ],
        name="fk_review_decisions_task_id_slide_id_user_id_tenant_id",
    ),
    ForeignKeyConstraint(
        ["reason_class_id", "project_id", "tenant_id"],
        ["project_classes.id", "project_classes.project_id", "project_classes.tenant_id"],
        name="fk_review_decisions_reason_class_id_project_id_tenant_id",
    ),
    ForeignKeyConstraint(
        ["ai_class_id", "project_id", "tenant_id"],
        ["project_classes.id", "project_classes.project_id", "project_classes.tenant_id"],
        name="fk_review_decisions_ai_class_id_project_id_tenant_id",
    ),
    CheckConstraint("ai_score BETWEEN 0 AND 255", name="ai_score"),
    ForeignKeyConstraint(
        ["answer_class_id", "project_id", "tenant_id"],
        ["project_classes.id", "project_classes.project_id", "project_classes.tenant_id"],
        name="fk_review_decisions_answer_class_id_project_id_tenant_id",
    ),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
    CheckConstraint("kind IN ('region', 'cell')", name="kind"),
    CheckConstraint("number > 0", name="number"),
    one_of("value", DecisionValue),
    one_of("style", DecisionStyle),
    CheckConstraint(
        "(style = 'certainty' AND answer IN ('1', '2', '3', '4', '5', 'unsure')) OR "
        "(style = 'agree' AND answer IN ('agree', 'disagree', 'unsure')) OR "
        "(style = 'yes-no' AND answer IN ('yes', 'no', 'unsure')) OR "
        "(style = 'blind' AND answer IN ('class', 'unsure'))",
        name="answer_fits_style",
    ),
    CheckConstraint(
        "(answer = 'class') = (answer_class_id IS NOT NULL)", name="answer_names_class"
    ),
    CheckConstraint(
        "(value = 'agree' AND cardinality(reasons) = 0) OR "
        "(value = 'unsure' AND reasons <@ ARRAY['need_deeper_level', 'need_ihc', "
        "'border_unclear', 'out_of_focus', 'need_second_look']::varchar[]) OR "
        "(value = 'disagree' AND kind = 'region' AND reasons <@ ARRAY['not_class', "
        "'boundary_off', 'two_regions', 'artefact']::varchar[]) OR "
        "(value = 'disagree' AND kind = 'cell' AND reasons <@ ARRAY['not_a_cell', "
        "'wrong_class', 'boundary_off', 'artefact']::varchar[])",
        name="reasons_fit",
    ),
    CheckConstraint(
        "('wrong_class' = ANY(reasons)) = (reason_class_id IS NOT NULL)",
        name="wrong_class_names_class",
    ),
    Index("ix_review_decisions_user_id_updated_at", "user_id", "updated_at"),
)

review_skips = Table(
    "review_skips",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("user_id", Uuid[uuid.UUID](), primary_key=True, info=PERSONAL),
    Column("kind", String(10), primary_key=True, info=OPERATIONAL),
    Column("number", Integer, primary_key=True, info=OPERATIONAL),
    Column("ai_class_id", Uuid[uuid.UUID](), nullable=True, info=AI_CALL),
    Column("ai_score", SmallInteger, nullable=True, info=AI_CALL),
    *timestamps(),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "user_id", "tenant_id"],
        [
            "review_assignments.task_id",
            "review_assignments.slide_id",
            "review_assignments.user_id",
            "review_assignments.tenant_id",
        ],
        name="fk_review_skips_task_id_slide_id_user_id_tenant_id",
    ),
    ForeignKeyConstraint(
        ["ai_class_id", "project_id", "tenant_id"],
        ["project_classes.id", "project_classes.project_id", "project_classes.tenant_id"],
        name="fk_review_skips_ai_class_id_project_id_tenant_id",
    ),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
    CheckConstraint("kind IN ('region', 'cell')", name="kind"),
    CheckConstraint("number > 0", name="number"),
    CheckConstraint("ai_score BETWEEN 0 AND 255", name="ai_score"),
)

display_presets = Table(
    "display_presets",
    metadata,
    *owned_ids(),
    Column("user_id", Uuid[uuid.UUID](), ForeignKey("users.id"), nullable=False, info=PERSONAL),
    Column("task_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    tenant_foreign_key("task_id", "review_tasks"),
    Column("name", String(40), nullable=False, info=PERSONAL),
    Column("settings", JSONB, nullable=False, info=PERSONAL),
    *timestamps(),
    Index(
        "ix_display_presets_tenant_id_user_id_name",
        "tenant_id",
        "user_id",
        func.lower(text("name")),
        unique=True,
    ),
    tenant_unique(),
)

display_choices = Table(
    "display_choices",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column(
        "task_id",
        Uuid[uuid.UUID](),
        primary_key=True,
        info=OPERATIONAL,
    ),
    tenant_foreign_key("task_id", "review_tasks"),
    Column("user_id", Uuid[uuid.UUID](), ForeignKey("users.id"), primary_key=True, info=PERSONAL),
    Column(
        "preset_id",
        Uuid[uuid.UUID](),
        nullable=True,
        info=PERSONAL,
    ),
    tenant_foreign_key("preset_id", "display_presets", ondelete="SET NULL (preset_id)"),
    Column("settings", JSONB, nullable=False, info=PERSONAL),
    *timestamps(),
)


adjudications = Table(
    "adjudications",
    metadata,
    *owned_ids(),
    Column(
        "task_id",
        Uuid[uuid.UUID](),
        nullable=False,
        index=True,
        info=OPERATIONAL,
    ),
    tenant_foreign_key("task_id", "review_tasks"),
    Column(
        "adjudicator_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=False,
        index=True,
        info=PERSONAL,
    ),
    Column(
        "sent_by_user_id", Uuid[uuid.UUID](), ForeignKey("users.id"), nullable=True, info=PERSONAL
    ),
    Column("note", String(300), nullable=True, info=PHI),
    Column(
        "sent_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
    Column("declined_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column("declined_note", String(300), nullable=True, info=PHI),
    CheckConstraint("declined_note IS NULL OR declined_at IS NOT NULL", name="declined_with_note"),
    tenant_unique(),
)

adjudication_objects = Table(
    "adjudication_objects",
    metadata,
    Column("adjudication_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column(
        "tenant_id",
        Uuid[uuid.UUID](),
        ForeignKey("tenants.id"),
        nullable=False,
        index=True,
        info=OPERATIONAL,
    ),
    tenant_foreign_key("adjudication_id", "adjudications"),
    Column("task_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("kind", String(10), primary_key=True, info=OPERATIONAL),
    Column("number", Integer, primary_key=True, info=OPERATIONAL),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "tenant_id"],
        [
            "review_task_slides.task_id",
            "review_task_slides.slide_id",
            "review_task_slides.tenant_id",
        ],
        name="fk_adjudication_objects_task_id_slide_id_tenant_id",
    ),
    CheckConstraint("kind IN ('region', 'cell')", name="kind"),
    CheckConstraint("number > 0", name="number"),
)


class Decision(StrEnum):
    KEEP_AI = "keep-ai"
    GO_WITH_REVIEWERS = "go-with-reviewers"


disagreement_decisions = Table(
    "disagreement_decisions",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("kind", String(10), primary_key=True, info=OPERATIONAL),
    Column("number", Integer, primary_key=True, info=OPERATIONAL),
    Column("decision", String(20), nullable=True, info=OPERATIONAL),
    Column("style", String(10), nullable=True, info=OPERATIONAL),
    Column("answer", String(10), nullable=True, info=OPERATIONAL),
    Column("answer_class_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    Column("kept_class_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    Column("value", String(10), nullable=True, info=OPERATIONAL),
    Column("left_open", Boolean, nullable=False, server_default=text("false"), info=OPERATIONAL),
    Column("edits_settled_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column("note", String(500), nullable=True, info=PHI),
    Column(
        "decided_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    Column[object]("outline", Geometry(spatial_index=False), nullable=True, info=OPERATIONAL),
    Column("outline_parts", JSONB, nullable=True, info=OPERATIONAL),
    Column(
        "outline_from_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    Column(
        "outline_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    Column("outline_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    *timestamps(),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "tenant_id"],
        [
            "review_task_slides.task_id",
            "review_task_slides.slide_id",
            "review_task_slides.tenant_id",
        ],
        name="fk_disagreement_decisions_task_id_slide_id_tenant_id",
    ),
    CheckConstraint("outline IS NULL OR ST_IsValid(outline)", name="outline_valid"),
    CheckConstraint(
        "(outline IS NULL) = (outline_at IS NULL) "
        "AND (outline IS NOT NULL OR outline_from_user_id IS NULL)",
        name="outline_settled",
    ),
    CheckConstraint(
        "outline_parts IS NULL OR outline_from_user_id IS NOT NULL", name="outline_parts_picked"
    ),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
    CheckConstraint("kind IN ('region', 'cell')", name="kind"),
    CheckConstraint("number > 0", name="number"),
    one_of("decision", Decision),
    ForeignKeyConstraint(
        ["answer_class_id", "project_id", "tenant_id"],
        ["project_classes.id", "project_classes.project_id", "project_classes.tenant_id"],
        name="fk_disagreement_decisions_answer_class_id_project_id_tenant_id",
    ),
    ForeignKeyConstraint(
        ["kept_class_id", "project_id", "tenant_id"],
        ["project_classes.id", "project_classes.project_id", "project_classes.tenant_id"],
        name="fk_disagreement_decisions_kept_class_id_project_id_tenant_id",
    ),
    CheckConstraint(
        "kept_class_id IS NULL OR (answer IS NULL AND value = 'disagree')", name="kept_type"
    ),
    CheckConstraint(
        "style IS NULL OR style IN ('certainty', 'agree', 'yes-no', 'blind')", name="style"
    ),
    CheckConstraint(
        "style IS NULL OR "
        "(style = 'certainty' AND answer IN ('1', '2', '3', '4', '5', 'unsure')) OR "
        "(style = 'agree' AND answer IN ('agree', 'disagree', 'unsure')) OR "
        "(style = 'yes-no' AND answer IN ('yes', 'no', 'unsure')) OR "
        "(style = 'blind' AND answer IN ('class', 'unsure'))",
        name="answer_fits_style",
    ),
    CheckConstraint("(style IS NULL) = (answer IS NULL)", name="style_with_answer"),
    CheckConstraint(
        "(answer = 'class') = (answer_class_id IS NOT NULL) "
        "AND (answer IS NOT NULL OR answer_class_id IS NULL)",
        name="answer_names_class",
    ),
    CheckConstraint("value IS NULL OR value IN ('agree', 'disagree', 'unsure')", name="value"),
    CheckConstraint(
        "NOT (left_open AND value IS NOT NULL) "
        "AND (left_open OR value IS NOT NULL OR edits_settled_at IS NOT NULL "
        "OR outline IS NOT NULL)",
        name="decided_or_left_open",
    ),
)

opinions = Table(
    "opinions",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("user_id", Uuid[uuid.UUID](), primary_key=True, info=PERSONAL),
    Column("form_version", SmallInteger, nullable=False, info=OPERATIONAL),
    Column("answers", JSONB, nullable=False, server_default=text("'{}'::jsonb"), info=PHI),
    *timestamps(),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "user_id", "tenant_id"],
        [
            "review_assignments.task_id",
            "review_assignments.slide_id",
            "review_assignments.user_id",
            "review_assignments.tenant_id",
        ],
        name="fk_opinions_task_id_slide_id_user_id_tenant_id",
    ),
    ForeignKeyConstraint(
        ["project_id", "form_version", "tenant_id"],
        ["opinion_forms.project_id", "opinion_forms.version", "opinion_forms.tenant_id"],
    ),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
)


class AnnouncementKind(StrEnum):
    MODEL = "model"
    SLOWDOWN = "slowdown"
    CHANGE = "change"


announcements = Table(
    "announcements",
    metadata,
    *owned_ids(),
    Column("kind", String(10), nullable=False, info=OPERATIONAL),
    Column("text", String(280), nullable=False, info=OPERATIONAL),
    Column("ends_at", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column(
        "created_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    *timestamps(),
    Index("ix_announcements_tenant_id_created_at", "tenant_id", "created_at"),
    one_of("kind", AnnouncementKind),
    tenant_unique(),
)


site_validations = Table(
    "site_validations",
    metadata,
    *owned_ids(),
    Column("model_name", String(80), nullable=False, info=OPERATIONAL),
    Column("model_version", String(40), nullable=False, info=OPERATIONAL),
    Column("specimen_type", String(80), nullable=False, info=OPERATIONAL),
    Column("threshold", Float[float](), nullable=False, info=OPERATIONAL),
    Column("true_positives", Integer, nullable=False, info=OPERATIONAL),
    Column("false_positives", Integer, nullable=False, info=OPERATIONAL),
    Column("true_negatives", Integer, nullable=False, info=OPERATIONAL),
    Column("false_negatives", Integer, nullable=False, info=OPERATIONAL),
    Column(
        "announcement_id",
        Uuid[uuid.UUID](),
        nullable=False,
        info=OPERATIONAL,
    ),
    tenant_foreign_key("announcement_id", "announcements"),
    Column(
        "created_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    *timestamps(),
    Index("ix_site_validations_tenant_id_created_at", "tenant_id", "created_at"),
    CheckConstraint(
        "least(true_positives, false_positives, true_negatives, false_negatives) >= 0",
        name="counts",
    ),
    CheckConstraint("threshold >= 0 AND threshold <= 1", name="threshold"),
)


dataset_versions = Table(
    "dataset_versions",
    metadata,
    *owned_ids(),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("number", Integer, nullable=False, info=OPERATIONAL),
    Column("note", String(500), nullable=False, server_default=text("''"), info=PHI),
    Column("filters", JSONB, nullable=False, info=OPERATIONAL),
    Column("counts", JSONB, nullable=False, info=OPERATIONAL),
    Column("object_key", String(200), nullable=False, info=OPERATIONAL),
    Column("sha256", String(64), nullable=False, info=OPERATIONAL),
    Column("bytes", BigInteger, nullable=False, info=OPERATIONAL),
    Column(
        "created_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    Column(
        "created_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
    UniqueConstraint("task_id", "number"),
    ForeignKeyConstraint(
        ["task_id", "project_id", "tenant_id"],
        ["review_tasks.id", "review_tasks.project_id", "review_tasks.tenant_id"],
    ),
    CheckConstraint("number > 0", name="number"),
    CheckConstraint("sha256 ~ '^[0-9a-f]{64}$'", name="sha256"),
    CheckConstraint("bytes > 0", name="bytes"),
)

evaluation_rescores = Table(
    "evaluation_rescores",
    metadata,
    *owned_ids(),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("number", Integer, nullable=False, info=OPERATIONAL),
    Column("note", String(500), nullable=False, server_default=text("''"), info=PHI),
    Column("result_set_ids", ARRAY(Uuid[uuid.UUID]()), nullable=False, info=OPERATIONAL),
    Column("result_set_name", String(200), nullable=False, info=OPERATIONAL),
    Column("model_version", String(60), nullable=True, info=OPERATIONAL),
    Column("original_name", String(200), nullable=False, info=OPERATIONAL),
    Column("match_iou", Float[float](), nullable=False, info=OPERATIONAL),
    Column("match_distance_um", Float[float](), nullable=False, info=OPERATIONAL),
    Column("task_version", Integer, nullable=False, info=OPERATIONAL),
    Column("final_build", Integer, nullable=False, info=OPERATIONAL),
    Column("slides", Integer, nullable=False, info=OPERATIONAL),
    Column("scores", JSONB, nullable=False, info=OPERATIONAL),
    Column("original", JSONB, nullable=False, info=OPERATIONAL),
    Column(
        "created_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    Column(
        "created_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
    UniqueConstraint("task_id", "number"),
    ForeignKeyConstraint(
        ["task_id", "project_id", "tenant_id"],
        ["review_tasks.id", "review_tasks.project_id", "review_tasks.tenant_id"],
    ),
    CheckConstraint("number > 0", name="number"),
    CheckConstraint("slides > 0", name="slides"),
)

final_layers = Table(
    "final_layers",
    metadata,
    *owned_ids(),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("build", Integer, nullable=False, info=OPERATIONAL),
    Column("task_version", Integer, nullable=False, info=OPERATIONAL),
    Column("objects", JSONB, nullable=False, info=PERSONAL),
    Column("counts", JSONB, nullable=False, info=OPERATIONAL),
    Column("classes", JSONB(none_as_null=True), nullable=True, info=OPERATIONAL),
    Column(
        "built_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    Column(
        "built_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        info=OPERATIONAL,
    ),
    UniqueConstraint("task_id", "slide_id", "build"),
    ForeignKeyConstraint(
        ["task_id", "project_id", "tenant_id"],
        ["review_tasks.id", "review_tasks.project_id", "review_tasks.tenant_id"],
    ),
    ForeignKeyConstraint(
        ["task_id", "slide_id", "tenant_id"],
        [
            "review_task_slides.task_id",
            "review_task_slides.slide_id",
            "review_task_slides.tenant_id",
        ],
        name="fk_final_layers_task_id_slide_id_tenant_id",
    ),
    CheckConstraint("build > 0", name="build"),
    CheckConstraint("task_version > 0", name="task_version"),
)
