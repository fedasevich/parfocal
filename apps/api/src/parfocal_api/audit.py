import hashlib
import json
import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum
from typing import Any
from weakref import WeakKeyDictionary

from pydantic import BaseModel
from sqlalchemy import bindparam, delete, insert, select, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection
from sqlalchemy.types import String, Uuid

from parfocal_api.principals import (
    MemberPrincipal,
    PlatformOperator,
    Principal,
    ServicePrincipal,
    SignedInUser,
)
from parfocal_api.tables import ActorKind, audit_events, audit_people

GENESIS = bytes(32)


class AuditAction(StrEnum):
    ORGANISATION_CREATED = "organisation.created"
    TENANT_CREATED = "tenant.created"
    TENANT_SUSPENDED = "tenant.suspended"
    TENANT_REACTIVATED = "tenant.reactivated"
    TENANT_DEPROVISIONED = "tenant.deprovisioned"
    WORKSPACE_SETTINGS_CHANGED = "tenant.settings-changed"
    MEMBER_ADDED = "member.added"
    WORKSPACE_ACCESS_ASKED = "workspace.access-asked"
    WORKSPACE_ACCESS_APPROVED = "workspace.access-approved"
    WORKSPACE_ACCESS_DECLINED = "workspace.access-declined"
    WORKSPACE_JOIN_SETTINGS_CHANGED = "tenant.join-settings-changed"
    MEMBER_ROLE_CHANGED = "member.role-changed"
    MEMBER_ADMIN_RIGHTS_GIVEN = "member.admin-rights-given"
    MEMBER_ADMIN_RIGHTS_REMOVED = "member.admin-rights-removed"
    MEMBER_DEACTIVATED = "member.deactivated"
    MEMBER_DEACTIVATION_SCHEDULED = "member.deactivation-scheduled"
    MEMBER_DEACTIVATION_CANCELLED = "member.deactivation-cancelled"
    MEMBER_HANDED_OVER = "member.handed-over"
    USER_SIGNED_IN = "user.signed-in"
    USER_SIGNED_OUT = "user.signed-out"
    USER_SSO_LINKED = "user.sso-linked"
    TOUR_ROLE_SWITCHED = "user.tour-role-switched"
    TOUR_ROLE_RETURNED = "user.tour-role-returned"
    SESSIONS_ENDED = "user.sessions-ended"
    PROFILE_CHANGED = "user.profile-changed"
    SESSION_POLICY_CHANGED = "tenant.session-policy-changed"
    SECURITY_CONTACT_CHANGED = "tenant.security-contact-changed"
    FOLDER_CREATED = "folder.created"
    FOLDER_RENAMED = "folder.renamed"
    FOLDER_DELETED = "folder.deleted"
    PROJECT_ACCESS_ASKED = "project.access-asked"
    PROJECT_CREATED = "project.created"
    PROJECT_CHANGED = "project.changed"
    PROJECT_ARCHIVED = "project.archived"
    PROJECT_RESTORED = "project.restored"
    PROJECT_DELETED = "project.deleted"
    PROJECT_UNDELETED = "project.undeleted"
    PROJECT_SLIDES_MOVED_OUT = "project.slides-moved-out"
    PROJECT_SLIDES_MOVED_IN = "project.slides-moved-in"
    SAMPLE_PROJECT_CREATED = "project.sample-created"
    PROJECT_MEMBER_SET = "project.member-set"
    PROJECT_MEMBER_REMOVED = "project.member-removed"
    PROJECT_TAXONOMY_CHANGED = "project.taxonomy-changed"
    PROJECT_MAPPINGS_CHANGED = "project.mappings-changed"
    PROJECT_OPINION_FORM_PUBLISHED = "project.opinion-form-published"
    STUDY_TEMPLATE_CREATED = "study-template.created"
    STUDY_TEMPLATE_EDITED = "study-template.edited"
    STUDY_TEMPLATE_RETIRED = "study-template.retired"
    STUDY_TEMPLATE_RESTORED = "study-template.restored"
    STUDY_RECORDING_DELETED = "study-session.recording-deleted"
    STUDY_SESSION_DELETED = "study-session.deleted"
    TEMPLATE_OFFERED = "template-offer.offered"
    TEMPLATE_OFFER_ACCEPTED = "template-offer.accepted"
    TEMPLATE_OFFER_DECLINED = "template-offer.declined"
    RESULT_SET_CREATED = "result-set.created"
    RESULT_SET_CHANGED = "result-set.changed"
    RESULT_SET_DELETED = "result-set.deleted"
    RESULT_SET_DOWNLOADED = "result-set.downloaded"
    UPLOAD_COMPLETED = "upload.completed"
    UPLOAD_ABORTED = "upload.aborted"
    UPLOAD_LINKED = "upload.linked"
    UPLOAD_EXPIRED = "upload.expired"
    MODEL_RUN_STARTED = "model-run.started"
    MODEL_RUN_CANCELLED = "model-run.cancelled"
    MODEL_RUN_RESUMED = "model-run.resumed"
    MODEL_RUN_RETRIED = "model-run.retried"
    AI_RUN_RENAMED = "ai-run.renamed"
    TUMOR_MAP_STARTED = "tumor-map.started"
    VIEW_MAP_SCORED = "view-map.scored"
    OUTLINES_TYPED = "outlines.typed"
    VIEW_EMBEDDED = "view.embedded"
    UPLOAD_REFUSED = "upload.refused"
    UPLOAD_PAIRED = "upload.paired"
    SLIDE_PUBLISHED = "slide.published"
    SLIDE_OPENED = "slide.opened"
    SLIDE_READ_IN_PLACE = "slide.read-in-place"
    SLIDE_COPY_ASKED = "slide.copy-asked"
    SLIDE_COPIED_IN = "slide.copied-in"
    SLIDE_COPIED = "slide.copied"
    SLIDE_DETAILS_CHANGED = "slide.details-changed"
    SLIDE_DELETED = "slide.deleted"
    SLIDE_RESTORED = "slide.restored"
    SLIDE_MOVED = "slide.moved"
    FOLDER_SLIDES_REORDERED = "folder.slides-reordered"
    FOLDER_SLIDE_MOVED = "folder.slide-moved"
    TASK_CREATED = "task.created"
    TASK_CHANGED = "task.changed"
    TASK_NUDGED = "task.nudged"
    TASK_NUDGE_CANCELLED = "task.nudge-cancelled"
    TASK_REASSIGNED = "task.reassigned"
    TASK_REASSIGNMENT_UNDONE = "task.reassignment-undone"
    TASK_REVIEWER_ADDED = "task.reviewer-added"
    TASK_REVIEW_SUBMITTED = "task.review-submitted"
    TASK_REVIEW_REOPENED = "task.review-reopened"
    TASK_FIRST_READ_SUBMITTED = "task.first-read-submitted"
    TASK_SIGNED_OFF = "task.signed-off"
    TASK_SLIDE_CHECKED = "task.slide-checked"
    ANNOTATION_IMPORTED = "annotation.imported"
    ANNOTATION_CREATED = "annotation.created"
    ANNOTATION_CHANGED = "annotation.changed"
    ANNOTATION_DELETED = "annotation.deleted"
    ANNOTATION_RESTORED = "annotation.restored"
    PAINTED_MAP_DELETED = "painted-map.deleted"
    TASK_SLIDE_UNCHECKED = "task.slide-unchecked"
    TASK_SLIDE_SIGNED_OFF = "task.slide-signed-off"
    TASK_REOPENED = "task.reopened"
    REVIEW_OBJECT_EDITED = "review.object-edited"
    REVIEW_OBJECT_RESTORED = "review.object-restored"
    REVIEW_OBJECT_SPLIT = "review.object-split"
    REVIEW_OBJECT_MERGED = "review.object-merged"
    REVIEW_OBJECT_DECIDED = "review.object-decided"
    REVIEW_OBJECT_DECISION_CLEARED = "review.object-decision-cleared"
    REVIEW_OBJECT_SKIPPED = "review.object-skipped"
    REVIEW_SKIP_CLEARED = "review.skip-cleared"
    REVIEW_DECISION_SET = "review.decision-set"
    REVIEW_DECISION_CLEARED = "review.decision-cleared"
    REVIEW_OBJECT_LEFT_OPEN = "review.object-left-open"
    REVIEW_LOOK_AGAIN_ASKED = "review.look-again-asked"
    REVIEW_DECISIONS_KEPT = "review.decisions-kept"
    REVIEW_OUTLINE_SETTLED = "review.outline-settled"
    REVIEW_OUTLINE_CLEARED = "review.outline-cleared"
    REVIEW_FINAL_LAYER_BUILT = "review.final-layer-built"
    REVIEW_RESCORED = "review.rescored"
    REVIEW_ADJUDICATION_SENT = "review.adjudication-sent"
    REVIEW_ADJUDICATION_DECLINED = "review.adjudication-declined"
    REVIEW_OPINION_SAVED = "review.opinion-saved"
    THREAD_CREATED = "thread.created"
    THREAD_REPLIED = "thread.replied"
    THREAD_RESOLVED = "thread.resolved"
    THREAD_REOPENED = "thread.reopened"
    THREAD_DELETED = "thread.deleted"
    THREAD_MOVED = "thread.moved"
    AUDIT_EXPORTED = "audit.exported"
    SERVICE_ACCOUNT_CREATED = "service-account.created"
    SERVICE_ACCOUNT_DISABLED = "service-account.disabled"
    API_TOKEN_ISSUED = "api-token.issued"
    API_TOKEN_REVOKED = "api-token.revoked"
    INVITATION_CREATED = "invitation.created"
    INVITATION_REVOKED = "invitation.revoked"
    INVITATION_RESENT = "invitation.resent"
    INVITATION_ACCEPTED = "invitation.accepted"
    INVITATION_EXPIRED = "invitation.expired"
    ANNOUNCEMENT_POSTED = "announcement.posted"
    ANNOUNCEMENT_ENDED = "announcement.ended"
    FEEDBACK_SENT = "feedback.sent"
    SITE_VALIDATION_RECORDED = "site-validation.recorded"
    MODEL_TIER_SET = "model-tier.set"
    MODEL_TIER_RESET = "model-tier.reset"
    MODEL_HIDDEN = "model.hidden"
    MODEL_SHOWN = "model.shown"
    LAB_MODEL_TESTED = "lab-model.tested"
    LAB_MODEL_CONNECTED = "lab-model.connected"
    LAB_MODEL_PROJECT_ADDED = "lab-model.project-added"
    LAB_MODEL_PROJECT_REMOVED = "lab-model.project-removed"
    LAB_MODEL_ESTIMATE_SET = "lab-model.estimate-set"
    IMPORT_SOURCE_SAVED = "import-source.saved"
    IMPORT_SOURCE_CHANGED = "import-source.changed"
    IMPORT_SOURCE_DELETED = "import-source.deleted"
    WEBHOOK_SECRET_CREATED = "webhook.secret-created"
    WEBHOOK_SECRET_RETIRED = "webhook.secret-retired"
    SOURCE_WATCH_STARTED = "source-watch.started"
    SOURCE_WATCH_STOPPED = "source-watch.stopped"
    WEBHOOK_CALLED = "webhook.called"
    WEBHOOK_REJECTED = "webhook.rejected"
    WEBHOOK_TASK_ATTACHED = "webhook.task-attached"
    EVENT_TARGET_SAVED = "event-target.saved"
    EVENT_TARGET_DELETED = "event-target.deleted"
    EVENT_TARGET_PAUSED = "event-target.paused"
    EVENT_REPLAYED = "event.replayed"
    MODEL_REGISTERED = "model.registered"
    MODEL_EVALUATED = "model.evaluated"
    MAINTENANCE_STARTED = "maintenance.started"
    MAINTENANCE_ENDED = "maintenance.ended"
    RETENTION_POLICY_SET = "retention.policy-set"
    RETENTION_PURGED = "retention.purged"
    LEGAL_HOLD_PLACED = "legal-hold.placed"
    LEGAL_HOLD_RELEASED = "legal-hold.released"
    AUDIT_PURGED = "audit.purged"
    PERSONAL_DATA_EXPORTED = "person.data-exported"
    PERSON_ERASED = "person.erased"
    ACCOUNT_DELETED = "person.account-deleted"
    TASK_COUNTS_AS_CHANGED = "task.counts-as-changed"
    TASK_DISPLAY_CHANGED = "task.display-changed"
    TASK_REPORT_LAYOUT_CHANGED = "task.report-layout-changed"
    TASK_BLIND_FIRST_CHANGED = "task.blind-first-changed"
    TASK_KIND_CHANGED = "task.kind-changed"
    TASK_WITHDRAWN = "task.withdrawn"
    TASK_RESTORED = "task.restored"
    TASK_COUNT_CHANGED = "task.count-changed"
    TASK_COUNT_SUBMITTED = "task.count-submitted"
    TASK_COUNT_REOPENED = "task.count-reopened"
    TASK_DELETED = "task.deleted"
    TASK_REVIEWER_REMOVED = "task.reviewer-removed"
    TASK_SLIDES_ADDED = "task.slides-added"
    TASK_SLIDE_REMOVED = "task.slide-removed"
    TASK_SLIDES_REORDERED = "task.slides-reordered"
    DISPLAY_PRESET_SAVED = "display-preset.saved"
    DISPLAY_PRESET_CHANGED = "display-preset.changed"
    DISPLAY_PRESET_DELETED = "display-preset.deleted"
    REPORT_LINK_CREATED = "report-link.created"
    REPORT_LINK_REVOKED = "report-link.revoked"
    REPORT_LINK_OPENED = "report-link.opened"


class AuditTarget(StrEnum):
    ORGANISATION = "organisation"
    TENANT = "tenant"
    PERSON = "person"
    FOLDER = "folder"
    PROJECT = "project"
    RESULT_SET = "result-set"
    UPLOAD = "upload"
    MODEL_RUN = "model-run"
    AI_RUN = "ai-run"
    REVIEW_TASK = "review-task"
    STUDY_TEMPLATE = "study-template"
    TEMPLATE_OFFER = "template-offer"
    SERVICE_ACCOUNT = "service-account"
    INVITATION = "invitation"
    ANNOUNCEMENT = "announcement"
    SITE_VALIDATION = "site-validation"
    ANNOTATION = "annotation"
    PAINTED_MAP = "painted-map"
    SLIDE = "slide"
    LEGAL_HOLD = "legal-hold"
    THREAD = "thread"
    DISPLAY_PRESET = "display-preset"
    REPORT_LINK = "report-link"
    LAB_MODEL = "lab-model"
    IMPORT_SOURCE = "import-source"
    WEBHOOK = "webhook"
    SOURCE_WATCH = "source-watch"
    EVENT_TARGET = "event-target"
    REGISTERED_MODEL = "registered-model"
    MAINTENANCE = "maintenance"
    FEEDBACK = "feedback"
    ACCESS_REQUEST = "access-request"


@dataclass(frozen=True)
class Actor:
    kind: ActorKind
    subject: str | None = None
    service_id: uuid.UUID | None = None


class AuditEvent(BaseModel):
    id: uuid.UUID
    tenant_id: uuid.UUID | None
    seq: int
    occurred_at: datetime
    actor_kind: ActorKind
    actor_id: uuid.UUID | None
    action: str
    target_type: str
    target_id: uuid.UUID | None
    details: str
    prev_hash: str
    hash: str
    actor_subject: str | None = None
    target_subject: str | None = None


def actor_of(principal: Principal) -> Actor:
    match principal:
        case MemberPrincipal(subject=subject):
            return Actor(ActorKind.MEMBER, subject)
        case SignedInUser(subject=subject):
            return Actor(ActorKind.USER, subject)
        case PlatformOperator(subject=subject):
            return Actor(ActorKind.OPERATOR, subject)
        case ServicePrincipal(account_id=account_id):
            return Actor(ActorKind.SERVICE, service_id=account_id)


def canonical(details: dict[str, Any]) -> str:
    return json.dumps(details, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


_pseudonyms: WeakKeyDictionary[object, dict[str, uuid.UUID]] = WeakKeyDictionary()


def pseudonyms_in(connection: AsyncConnection) -> dict[str, uuid.UUID]:
    current = connection.sync_connection
    if current is None:
        return {}
    transaction = current.get_nested_transaction() or current.get_transaction()
    return {} if transaction is None else _pseudonyms.setdefault(transaction, {})


async def pseudonym_of(connection: AsyncConnection, subject: str) -> uuid.UUID:
    read_before = pseudonyms_in(connection).get(subject)
    if read_before is not None:
        return read_before
    known = select(audit_people.c.id).where(audit_people.c.subject == subject)
    pseudonym = await connection.scalar(known)
    if pseudonym is None:
        await connection.execute(
            upsert(audit_people)
            .values(subject=subject)
            .on_conflict_do_nothing(index_elements=[audit_people.c.subject])
        )
        pseudonym = await connection.scalar(known)
    assert isinstance(pseudonym, uuid.UUID)
    pseudonyms_in(connection)[subject] = pseudonym
    return pseudonym


async def forget(connection: AsyncConnection, subject: str) -> bool:
    pseudonyms_in(connection).pop(subject, None)
    forgotten = await connection.scalar(
        delete(audit_people).where(audit_people.c.subject == subject).returning(audit_people.c.id)
    )
    return forgotten is not None


async def record(
    connection: AsyncConnection,
    actor: Actor,
    action: AuditAction,
    target_type: AuditTarget,
    target_id: uuid.UUID | None = None,
    *,
    person: str | None = None,
    tenant_id: uuid.UUID | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    actor_id = actor.service_id
    if actor.subject is not None:
        actor_id = await pseudonym_of(connection, actor.subject)
    if person is not None:
        target_id = await pseudonym_of(connection, person)
    await connection.execute(
        insert(audit_events).values(
            tenant_id=tenant_id,
            actor_kind=actor.kind,
            actor_id=actor_id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            details=canonical(details or {}),
        )
    )


async def record_many(
    connection: AsyncConnection,
    actor: Actor,
    action: AuditAction,
    target_type: AuditTarget,
    target_ids: Sequence[uuid.UUID],
    *,
    tenant_id: uuid.UUID | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    if not target_ids:
        return
    shared = canonical(details or {})
    await insert_events(
        connection,
        actor,
        action,
        target_type,
        tenant_id,
        list(target_ids),
        [shared] * len(target_ids),
    )


INSERT_EVENTS = text(
    "INSERT INTO audit_events "
    "(tenant_id, actor_kind, actor_id, action, target_type, target_id, details) "
    "SELECT :tenant_id, :actor_kind, :actor_id, :action, :target_type, target_id, details "
    "FROM unnest(:target_ids, :details) WITH ORDINALITY AS given(target_id, details, position) "
    "ORDER BY position"
).bindparams(
    bindparam("tenant_id", type_=Uuid()),
    bindparam("actor_kind", type_=String()),
    bindparam("actor_id", type_=Uuid()),
    bindparam("action", type_=String()),
    bindparam("target_type", type_=String()),
    bindparam("target_ids", type_=ARRAY(Uuid())),
    bindparam("details", type_=ARRAY(String())),
)


async def insert_events(
    connection: AsyncConnection,
    actor: Actor,
    action: AuditAction,
    target_type: AuditTarget,
    tenant_id: uuid.UUID | None,
    target_ids: list[uuid.UUID | None],
    details: list[str],
) -> None:
    actor_id = actor.service_id
    if actor.subject is not None:
        actor_id = await pseudonym_of(connection, actor.subject)
    await connection.execute(
        INSERT_EVENTS,
        {
            "tenant_id": tenant_id,
            "actor_kind": actor.kind,
            "actor_id": actor_id,
            "action": action,
            "target_type": target_type,
            "target_ids": target_ids,
            "details": details,
        },
    )


async def record_each(
    connection: AsyncConnection,
    actor: Actor,
    action: AuditAction,
    target_type: AuditTarget,
    target_id: uuid.UUID,
    *,
    tenant_id: uuid.UUID | None,
    details: Sequence[dict[str, Any]],
) -> None:
    if not details:
        return
    await insert_events(
        connection,
        actor,
        action,
        target_type,
        tenant_id,
        [target_id] * len(details),
        [canonical(each) for each in details],
    )


@dataclass(frozen=True)
class Entry:
    action: AuditAction
    target_type: AuditTarget
    target_id: uuid.UUID
    details: dict[str, Any]


INSERT_ENTRIES = text(
    "INSERT INTO audit_events "
    "(tenant_id, actor_kind, actor_id, action, target_type, target_id, details) "
    "SELECT :tenant_id, :actor_kind, :actor_id, action, target_type, target_id, details "
    "FROM unnest(:actions, :target_types, :target_ids, :details) "
    "WITH ORDINALITY AS given(action, target_type, target_id, details, position) "
    "ORDER BY position"
).bindparams(
    bindparam("tenant_id", type_=Uuid()),
    bindparam("actor_kind", type_=String()),
    bindparam("actor_id", type_=Uuid()),
    bindparam("actions", type_=ARRAY(String())),
    bindparam("target_types", type_=ARRAY(String())),
    bindparam("target_ids", type_=ARRAY(Uuid())),
    bindparam("details", type_=ARRAY(String())),
)


async def record_entries(
    connection: AsyncConnection,
    actor: Actor,
    tenant_id: uuid.UUID | None,
    entries: Sequence[Entry],
) -> None:
    if not entries:
        return
    actor_id = actor.service_id
    if actor.subject is not None:
        actor_id = await pseudonym_of(connection, actor.subject)
    await connection.execute(
        INSERT_ENTRIES,
        {
            "tenant_id": tenant_id,
            "actor_kind": actor.kind,
            "actor_id": actor_id,
            "actions": [entry.action.value for entry in entries],
            "target_types": [entry.target_type.value for entry in entries],
            "target_ids": [entry.target_id for entry in entries],
            "details": [canonical(entry.details) for entry in entries],
        },
    )


def event_of(row: Any) -> AuditEvent:
    values = dict(row._mapping)
    values["prev_hash"] = bytes(values["prev_hash"]).hex()
    values["hash"] = bytes(values["hash"]).hex()
    return AuditEvent.model_validate(values)


def field(value: object | None) -> str:
    if value is None:
        return "-"
    text = str(value)
    return f"{len(text)}:{text}"


def timestamp(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def event_hash(event: AuditEvent) -> str:
    payload = "".join(
        field(value)
        for value in (
            event.id,
            event.tenant_id,
            event.seq,
            timestamp(event.occurred_at),
            event.actor_kind,
            event.actor_id,
            event.action,
            event.target_type,
            event.target_id,
            event.details,
        )
    )
    return hashlib.sha256(bytes.fromhex(event.prev_hash) + payload.encode()).hexdigest()


def anchor_of(ordered: list[AuditEvent]) -> tuple[int, str]:
    if not ordered or ordered[0].seq == 1:
        return 1, GENESIS.hex()
    for event in ordered:
        if event.action == AuditAction.AUDIT_PURGED:
            details = json.loads(event.details)
            if details.get("through_seq") == ordered[0].seq - 1:
                return ordered[0].seq, str(details["last_hash"])
    return 1, GENESIS.hex()


def chain_breaks(events: Iterable[AuditEvent]) -> list[int]:
    ordered = sorted(events, key=lambda item: item.seq)
    expected_seq, expected_prev = anchor_of(ordered)
    breaks: list[int] = []
    for event in ordered:
        if (
            event.seq != expected_seq
            or event.prev_hash != expected_prev
            or event.hash != event_hash(event)
        ):
            breaks.append(event.seq)
        expected_seq = event.seq + 1
        expected_prev = event.hash
    return breaks
