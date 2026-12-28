import asyncio
import base64
import gzip
import hashlib
import io
import json
import threading
import uuid
import zipfile
from array import array
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime
from functools import cache
from pathlib import Path
from typing import Any
from urllib.parse import quote

import httpx2
import numpy as np
import pytest
from dataset_support import SEEDED_FILTERS, seeded_counts
from db_support import OWNER_URL, ApiAs, query, with_database
from folder_support import TEST_KEYRING, seed_folder, seed_project
from link_support import Served, Site
from sqlalchemy import func, insert, update
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine
from storage_support import TEST_PART_BYTES, TEST_STORAGE

from parfocal_api import study_links, study_participants, tour_switch
from parfocal_api.app import create_app
from parfocal_api.dataset_versions import dataset_version_key
from parfocal_api.identifiers import ensure_keys, seal_field
from parfocal_api.invitations import InvitationDraft
from parfocal_api.openapi import PLACEHOLDER_SETTINGS, openapi_schema
from parfocal_api.patch_exports import PATCH_KIND, patch_export_key
from parfocal_api.permissions import (
    ADMIN_RIGHTS,
    COLUMNS,
    MATRIX,
    NARROWING,
    NOT_FOR_STUDY_PARTICIPANTS_MARK,
    Grant,
    Permission,
    grant_for,
)
from parfocal_api.permissions_doc import DOC_PATH, WEB_MATRIX_PATH, render, render_web_matrix
from parfocal_api.principals import MemberPrincipal, Principal, SignedInUser
from parfocal_api.route_access_doc import route_access
from parfocal_api.slide_thumbnail import THUMBNAIL_FILE
from parfocal_api.slide_tissue import TISSUE_FILE
from parfocal_api.study_templates import seed_built_ins
from parfocal_api.tables import (
    BuiltInTemplate,
    Role,
    adjudication_objects,
    adjudications,
    annotations,
    announcements,
    api_tokens,
    dataset_versions,
    display_presets,
    event_outbox,
    event_targets,
    folders,
    import_sources,
    invitations,
    job_units,
    jobs,
    lab_model_projects,
    lab_models,
    legal_holds,
    memberships,
    opinions,
    organisations,
    painted_map_versions,
    painted_maps,
    project_classes,
    project_members,
    project_webhooks,
    projects,
    report_links,
    result_chunks,
    result_objects,
    result_sets,
    review_assignments,
    review_decisions,
    review_edits,
    review_task_slides,
    review_tasks,
    service_accounts,
    slide_counters,
    slides,
    source_watches,
    stain_counts,
    stain_edits,
    stain_measurements,
    study_sessions,
    task_nudges,
    task_reassignments,
    template_offers,
    tenants,
    thread_messages,
    threads,
    uploads,
    users,
    workspace_access_requests,
    workspace_settings,
)
from parfocal_api.users import RoleChange
from parfocal_common.cell_crops import crop_key
from parfocal_common.cell_stain import StainFacts, packed_stain, stain_key
from parfocal_common.chunk_store import Cell, build_cells, packed, write_cells
from parfocal_common.db import async_database_url, metadata
from parfocal_common.embedding_cache import (
    EMBEDDING_BYTES,
    SERVER_ENCODER,
    EmbeddingManifest,
    bitset,
    manifest_key,
)
from parfocal_common.embedding_cache import tile_key as embedding_tile_key
from parfocal_common.ingest import slide_prefix
from parfocal_common.jobs import enqueue
from parfocal_common.model_runs import (
    MODEL_STAGE,
    STAGES,
    RunScopeKind,
    RunSettings,
    enqueue_model_run,
    run_prefix,
    tile_key,
)
from parfocal_common.object_store import ObjectStore, StorageLocation
from parfocal_common.outline_types import KIND as OUTLINE_TYPES_KIND
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import ObjectResultStore
from parfocal_common.view_embeddings import KIND as VIEW_EMBEDDING_KIND
from parfocal_common.view_embeddings import reply_of as view_embedding_reply
from parfocal_common.view_maps import reply_of as view_tile_reply
from parfocal_common.view_maps import tile_size as view_tile_size
from parfocal_common.warm_gate import WarmGate
from parfocal_ingest.tissue import TissueMask
from parfocal_ingest.workflow import INGEST

OPEN_OPERATIONS = {
    "getHealth": "public",
    "getPlatformStatus": "public",
    "getSharedReport": "public",
    "redeemStudyLink": "public",
    "getInvitePreview": "public",
    "callProjectWebhook": "webhook-signature",
    "returnFromTourRole": "tour-origin",
    "getRemoteTile": "public",
    **dict.fromkeys(
        (
            "getPasswordSignIn",
            "createAccount",
            "confirmEmail",
            "resendEmailCode",
            "requestPasswordReset",
            "resetPassword",
            "signInWithPassword",
            "startPasskeySignIn",
            "finishPasskeySignIn",
        ),
        "public",
    ),
    "listPasskeys": "signed-in",
    "startPasskeyRegistration": "signed-in",
    "savePasskey": "signed-in",
    "removePasskey": "signed-in",
    "getSession": "signed-in",
    "lockSession": "signed-in",
    "confirmFreshSignIn": "signed-in",
    "reportViewerFrames": "signed-in",
    "getMe": "signed-in",
    "updateMe": "signed-in",
    "switchWorkspace": "signed-in",
    "createMyWorkspace": "signed-in",
    "listJoinableWorkspaces": "signed-in",
    "joinWorkspace": "signed-in",
    "askToJoinWorkspace": "signed-in",
    "getCurrentTenant": "member",
    "listTaxonomyTemplates": "member",
    "getOpinionFormTemplate": "member",
    "getResultsSchema": "member",
    "getResultsTemplate": "member",
    "validateResultsFile": "member",
    "listNotificationPreferences": "member",
    "setNotificationPreferences": "member",
    "getMySettingLayers": "member",
    "setMySettingLayers": "member",
    "listNotifications": "member",
    "getNotificationCounts": "member",
    "markNotificationsRead": "member",
    "listNotificationMutes": "member",
    "muteNotifications": "own-notification",
    "unmuteNotifications": "member",
    "createOrganisation": "platform",
    "registerModel": "platform",
    "promoteRegisteredModel": "platform",
    "startMaintenance": "platform",
    "endMaintenance": "platform",
    "raiseSyntheticError": "platform",
    "listOrganisations": "platform",
    "createTenant": "platform",
    "listTenants": "platform",
    "getTenant": "platform",
    "suspendTenant": "platform",
    "reactivateTenant": "platform",
    "addMember": "platform",
    "invitePlatformMember": "platform",
    "acceptInvitation": "signed-in",
    "listSessions": "signed-in",
    "recordActivity": "signed-in",
    "endSession": "signed-in",
    "endOtherSessions": "signed-in",
    "getSessionPolicy": "member",
    "listAnnouncements": "member",
    "listSiteValidations": "member",
    "listModelTiers": "member",
    "listModelVisibility": "member",
    "listRegisteredModels": "member",
    "getRegisteredModel": "member",
    "getMyHome": "member",
    "getMyChecklist": "member",
    "listMyJobs": "member",
    "listTeamWorkload": "member",
    "setMyResume": "own-assignment",
    "exportMyPersonalData": "signed-in",
    "getNotificationTarget": "own-notification",
    "getRoomAccess": "room-grant",
    "getMyEmailSchedule": "signed-in",
    "setMyEmailSchedule": "signed-in",
    "erasePerson": "platform",
    "listAccountDeletions": "platform",
    "retryAccountDeletion": "platform",
    "getMyAvailability": "member",
    "setMyAvailability": "member",
    "sendFeedback": "member",
    "recordTimingEvents": "member",
    "saveStudySession": "member",
    "saveStudyTracePart": "member",
    "listMembers": "platform",
}

HIDDEN_ROUTES = {
    "start_login": "public",
    "start_named_login": "public",
    "start_sso_login": "public",
    "complete_login": "public",
    "set_up_second_factor": "public",
    "logout": "public",
}


@dataclass(frozen=True)
class Seat:
    role: Role
    admin_rights: bool = False

    def __str__(self) -> str:
        return f"{self.role}-with-admin-rights" if self.admin_rights else str(self.role)


RESEARCHER = Seat(Role.RESEARCHER)
ADMIN = Seat(Role.RESEARCHER, admin_rights=True)
REVIEWER = Seat(Role.REVIEWER)
SEATS = (RESEARCHER, ADMIN, REVIEWER)


@dataclass(frozen=True)
class SeededUpload:
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    key: str = "t/placeholder"
    etag: str = "0"

    def path(self, suffix: str = "") -> str:
        return f"/api/uploads/s3/multipart/{self.id}{suffix}?key={self.key}"


UPLOAD_NAME = "Matrix slide.svs"
UPLOAD_BYTES = b"0123456789"


@dataclass(frozen=True)
class Workspace:
    tenant_id: uuid.UUID
    users: dict[Seat, uuid.UUID]
    colleague: uuid.UUID
    deputy: uuid.UUID
    lead: uuid.UUID
    slug: str
    account: uuid.UUID
    token: uuid.UUID
    spare_account: uuid.UUID
    invitations: list[uuid.UUID]
    case: uuid.UUID
    project: uuid.UUID
    spare_project: uuid.UUID
    sample_project: uuid.UUID
    outside_project: uuid.UUID
    project_class: uuid.UUID
    job: uuid.UUID
    slide: uuid.UUID
    annotation: uuid.UUID
    doomed_annotation: uuid.UUID
    deleted_annotation: uuid.UUID
    result_set: uuid.UUID
    doomed_result_set: uuid.UUID
    task: uuid.UUID
    submitted_task: uuid.UUID
    ready_task: uuid.UUID
    signed_task: uuid.UUID
    versioned_task: uuid.UUID
    queued_task: uuid.UUID
    hidden_task: uuid.UUID
    first_read_task: uuid.UUID
    nudge: uuid.UUID
    reassign_task: uuid.UUID
    undo_task: uuid.UUID
    reassignment: uuid.UUID
    add_task: uuid.UUID
    announcement: uuid.UUID
    legal_hold: uuid.UUID
    study_template: uuid.UUID
    spare_template: uuid.UUID
    queued_run: uuid.UUID
    paused_run: uuid.UUID
    failed_run: uuid.UUID
    thread: uuid.UUID
    doomed_thread: uuid.UUID
    open_upload: SeededUpload = field(default_factory=lambda: SeededUpload())
    finished_upload: SeededUpload = field(default_factory=lambda: SeededUpload())
    doomed_upload: SeededUpload = field(default_factory=lambda: SeededUpload())
    result_upload: SeededUpload = field(default_factory=lambda: SeededUpload())
    waiting_result: SeededUpload = field(default_factory=lambda: SeededUpload())
    leftover_result: SeededUpload = field(default_factory=lambda: SeededUpload())
    display_preset: uuid.UUID = field(default_factory=uuid.uuid4)
    doomed_preset: uuid.UUID = field(default_factory=uuid.uuid4)
    declinable: uuid.UUID = field(default_factory=uuid.uuid4)
    adjudicator: uuid.UUID = field(default_factory=uuid.uuid4)
    report_link: uuid.UUID = field(default_factory=uuid.uuid4)
    annotate_task: uuid.UUID = field(default_factory=uuid.uuid4)
    count_tasks: dict[str, uuid.UUID] = field(
        default_factory=lambda: {
            name: uuid.uuid4() for name in ("own", "submitted", "to_submit", "open")
        }
    )
    count_edits: list[uuid.UUID] = field(default_factory=lambda: [uuid.uuid4(), uuid.uuid4()])
    checked_annotate_task: uuid.UUID = field(default_factory=uuid.uuid4)
    ready_annotate_task: uuid.UUID = field(default_factory=uuid.uuid4)
    signed_annotate_task: uuid.UUID = field(default_factory=uuid.uuid4)
    patch_job: uuid.UUID = field(default_factory=uuid.uuid4)
    movable_run: uuid.UUID = field(default_factory=uuid.uuid4)
    layer_object: uuid.UUID = field(default_factory=uuid.uuid4)
    doomed_layer_object: uuid.UUID = field(default_factory=uuid.uuid4)
    slide_thread: uuid.UUID = field(default_factory=uuid.uuid4)
    doomed_slide_thread: uuid.UUID = field(default_factory=uuid.uuid4)
    accepted_offer: uuid.UUID = field(default_factory=uuid.uuid4)
    leaver: uuid.UUID = field(default_factory=uuid.uuid4)
    scheduled_leaver: uuid.UUID = field(default_factory=uuid.uuid4)
    declined_offer: uuid.UUID = field(default_factory=uuid.uuid4)
    painted_map: uuid.UUID = field(default_factory=uuid.uuid4)
    doomed_painted_map: uuid.UUID = field(default_factory=uuid.uuid4)
    doomed_task: uuid.UUID = field(default_factory=uuid.uuid4)
    remove_reviewer_task: uuid.UUID = field(default_factory=uuid.uuid4)
    add_slides_task: uuid.UUID = field(default_factory=uuid.uuid4)
    remove_slide_task: uuid.UUID = field(default_factory=uuid.uuid4)
    removable_slide: uuid.UUID = field(default_factory=uuid.uuid4)
    remove_task_first_slide: uuid.UUID = field(default_factory=uuid.uuid4)
    reorder_task: uuid.UUID = field(default_factory=uuid.uuid4)
    reorder_second_slide: uuid.UUID = field(default_factory=uuid.uuid4)
    added_slide: uuid.UUID = field(default_factory=uuid.uuid4)
    added_result_set: uuid.UUID = field(default_factory=uuid.uuid4)

    @property
    def slide_threads(self) -> str:
        return f"/api/projects/{self.project}/slides/{self.slide}/threads"

    @property
    def shared_layer(self) -> str:
        return f"/api/review-tasks/{self.annotate_task}/slides/{self.slide}/shared-layer"

    @property
    def annotations(self) -> str:
        return f"/api/slides/{self.slide}/annotations"

    @property
    def painted_maps(self) -> str:
        return f"/api/slides/{self.slide}/painted-maps"


@dataclass(frozen=True)
class Call:
    method: str
    path: str
    body: dict[str, Any] | None = None


def on_count(w: Workspace, method: str, tail: str = "", body: Any = None, of: str = "open") -> Call:
    path = f"/api/review-tasks/{w.count_tasks[of]}/slides/{w.slide}/count{tail}"
    return Call(method, path, body)


SAMPLE_NAME = "Matrix sample"
SQUARE = {"type": "Polygon", "coordinates": [[[0, 0], [9, 0], [9, 9], [0, 9], [0, 0]]]}
EMPTY_PAINTED_MAP = "UEZQTQEAEAAAAQAAABAAAAAIAAAAAAAA"
NEEDS_A_TASK = frozenset(
    {
        "createAnnotation",
        "createAnnotations",
        "changeStainCount",
        "changeStainMarks",
        "measureTaskCount",
        "changeTaskCount",
        "changeTaskCountMarks",
        "addCountEdit",
        "changeCountEdit",
        "removeCountEdit",
        "submitTaskCount",
        "createPaintedMap",
        "measureCellStain",
        "savePaintedMap",
        "deletePaintedMap",
        "changeAnnotation",
        "setLayerGroups",
        "deleteAnnotation",
        "restoreAnnotation",
        "saveReviewEdit",
        "clearReviewEdit",
        "splitReviewObject",
        "mergeReviewObjects",
        "addReviewObject",
        "submitSlideReview",
        "reopenSlideReview",
        "saveDecision",
        "clearDecision",
        "saveDecisionBatch",
        "clearDecisionBatch",
        "skipObject",
        "clearSkip",
        "getMyDisplay",
        "getTaskDisplay",
        "chooseMyDisplay",
        "saveOpinion",
        "submitFirstRead",
        "createThread",
        "replyToThread",
        "resolveThread",
        "reopenThread",
        "moveThread",
        "deleteThread",
        "createThreadOnSlide",
        "replyToThreadOnSlide",
        "resolveThreadOnSlide",
        "reopenThreadOnSlide",
        "moveThreadOnSlide",
        "deleteThreadOnSlide",
        "createSharedObject",
        "setSharedLayerGroups",
        "importSharedObjects",
        "changeAiObject",
        "changeAiObjects",
        "confirmAiObject",
        "undoAiConfirm",
        "addRunToTaskSlide",
        "changeSharedObject",
        "deleteSharedObject",
        "checkAnnotateSlide",
        "uncheckAnnotateSlide",
    }
)


def template_body() -> dict[str, Any]:
    return {
        "name": f"Matrix {uuid.uuid4().hex[:8]}",
        "study_kind": "regions",
        "blocks": [{"kind": "text", "title": "Methods"}],
        "presets": {"objects_to_check": {"kind": "all-regions"}},
    }


LINK_SITE = Site()
LINK_SITE.file("/scan.svs", b"slide-bytes")
LINK_SITE.index("/scans/", ["scan.svs"])
LINK_SITE.routes["/scans/scan.svs"] = Served(body=b"slide-bytes", ranged=True)
LINK_SITE.json(
    "/infer",
    {
        "model": "lab",
        "version": "1",
        "objects": [{"kind": "cell", "class": "a", "geometry": SQUARE}],
    },
)
LINK_OPERATIONS = frozenset(
    {
        "listSourceFiles",
        "importFromLink",
        "readInPlace",
        "testLabModel",
        "connectLabModel",
        "testConnectedLabModel",
        "saveImportSource",
        "changeImportSource",
        "saveEventTarget",
        "watchSource",
    }
)


@cache
def link_site_serving() -> threading.Thread:
    thread = threading.Thread(target=LINK_SITE.server.serve_forever, daemon=True)
    thread.start()
    return thread


NEEDS_A_SIGNED_VERSION = frozenset(
    {"getEvaluationVersion", "exportEvaluationVersion", "getRescore"}
)
NEEDS_A_RESULT_SET = frozenset({"rescoreAgainstFinalLayer"})
MOVED_TO_TASKS = frozenset({"changeStainCount", "changeStainMarks", "lockStainCount"})
INTERACTIVE_OPERATIONS = frozenset({"scoreViewMapTile", "typeOutlines", "embedSlideView"})
TOUR_OPERATIONS = frozenset({"switchToTourRole"})
STUDY_SEED_OPERATIONS = frozenset(
    {"prepareStudyParticipant", "removeStudyParticipant", "prepareStudyLink"}
)


OUTLINE_TYPED: dict[str, object] = {
    "outlines": [
        {
            "probabilities": {"tumor": 0.7, "stroma": 0.1, "immune": 0.1, "other": 0.1},
            "type": "tumor",
            "alternatives": [],
            "foreground": 0.9,
        }
    ]
}


class BlankViewMap:
    def spawn(self, function_name: str, call: dict[str, object]) -> None:
        return None

    def call(self, function_name: str, call: dict[str, object]) -> dict[str, object]:
        if call.get("kind") == OUTLINE_TYPES_KIND:
            return OUTLINE_TYPED
        if call.get("kind") == VIEW_EMBEDDING_KIND:
            return view_embedding_reply(bytes(EMBEDDING_BYTES))
        width, height = view_tile_size(4096, 2048, 0, 0)
        return view_tile_reply(bytes(width * height), width, height)


def answer_view_maps(api: ApiAs, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(api.app.state, "warm_gate", WarmGate(BlankViewMap()), raising=False)


def trust_link_site(api: ApiAs, monkeypatch: pytest.MonkeyPatch) -> None:
    link_site_serving()
    trusted = api.app.settings.model_copy(update={"link_trusted_origins": [LINK_SITE.origin]})
    monkeypatch.setattr(api.app, "settings", trusted)


class MatrixStudySeeder:
    async def seed(
        self, code: str, seat_email: str | None, moderator_email: str | None = None
    ) -> study_participants.SeededParticipant:
        return study_participants.SeededParticipant(code, uuid.uuid4(), uuid.uuid4())

    async def remove(self, code: str) -> int:
        return 0


def fake_study_seed(api: ApiAs, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(api.app.state, "study_seeder", MatrixStudySeeder(), raising=False)

    async def matrix_email(*_: object) -> str:
        return "seat@matrix.invalid"

    monkeypatch.setattr(study_participants, "seat_email_of", matrix_email)
    monkeypatch.setattr(study_links, "seat_email_of", matrix_email)

    async def matrix_link(*_: object) -> tuple[str, datetime]:
        return "matrix-token", datetime.now(UTC)

    async def no_retire(*_: object) -> None:
        return None

    monkeypatch.setattr(study_links, "issue_link", matrix_link)
    monkeypatch.setattr(study_participants, "retire_in_study_workspace", no_retire)


def allow_tour_switch(api: ApiAs, monkeypatch: pytest.MonkeyPatch) -> None:
    switch_on = api.app.settings.model_copy(update={"tour_role_switch": True})
    monkeypatch.setattr(api.app, "settings", switch_on)

    async def any_role_account(*_: object) -> tour_switch.Target:
        return tour_switch.Target("seed:role-reviewer-a", "Reviewer A", "role-reviewer-a@x")

    async def no_session(*_: object, **__: object) -> None:
        return None

    monkeypatch.setattr(tour_switch, "role_account_in", any_role_account)
    monkeypatch.setattr(tour_switch, "swap_session", no_session)
    monkeypatch.setattr(tour_switch, "record", no_session)


def seeded(w: Workspace, name: str) -> uuid.UUID:
    return uuid.uuid5(w.tenant_id, name)


async def seed_matrix_extras(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    lead: uuid.UUID,
    deputy: uuid.UUID,
) -> None:
    def named(name: str) -> uuid.UUID:
        return uuid.uuid5(tenant_id, name)

    await connection.execute(
        insert(project_members).values(
            tenant_id=tenant_id, project_id=project_id, user_id=deputy, role="reviewer"
        )
    )
    await connection.execute(
        insert(folders).values(
            id=named("report-fresh"),
            tenant_id=tenant_id,
            project_id=project_id,
            name="Matrix report fresh",
        )
    )
    await connection.execute(
        insert(folders).values(
            id=named("rename-folder"),
            tenant_id=tenant_id,
            project_id=project_id,
            name="Matrix rename folder",
        )
    )
    await connection.execute(
        insert(folders).values(
            id=named("doomed-folder"),
            tenant_id=tenant_id,
            project_id=project_id,
            name="Matrix doomed folder",
        )
    )
    await connection.execute(
        insert(slides).values(
            id=named("move-slide"),
            tenant_id=tenant_id,
            project_id=project_id,
            folder_id=folder_id,
            label="Matrix move slide",
        )
    )
    await connection.execute(
        insert(slides).values(
            id=named("painted-delete-slide"),
            tenant_id=tenant_id,
            project_id=project_id,
            folder_id=folder_id,
            label="Matrix painted delete slide",
            width=4096,
            height=2048,
        )
    )
    await connection.execute(
        insert(slides).values(
            id=named("delete-slide"),
            tenant_id=tenant_id,
            project_id=project_id,
            folder_id=folder_id,
            label="Matrix delete slide",
        )
    )
    copy_target = await seed_project(connection, tenant_id, named("copy-target"))
    await connection.execute(
        insert(project_members).values(
            tenant_id=tenant_id, project_id=copy_target, user_id=lead, role="owner"
        )
    )
    for name in ("project-move-slide", "project-move-check-slide"):
        await connection.execute(
            insert(slides).values(
                id=named(name),
                tenant_id=tenant_id,
                project_id=project_id,
                folder_id=folder_id,
                label=f"Matrix {name}",
            )
        )
    await connection.execute(
        insert(slides).values(
            id=named("copy-slide"),
            tenant_id=tenant_id,
            project_id=project_id,
            folder_id=folder_id,
            label="Matrix copy slide",
            original_key=f"t/{tenant_id}/s/{named('copy-slide')}/original.svs",
            file_bytes=10,
            published_at=func.now(),
        )
    )


GUARDED_CALLS: dict[str, Callable[[Workspace], Call]] = {
    "listStudyTemplates": lambda _: Call("GET", "/api/study-templates"),
    "listStudyTemplateReviewDefaults": lambda _: Call(
        "GET", "/api/study-templates/review-defaults"
    ),
    "getStudyTemplate": lambda w: Call("GET", f"/api/study-templates/{w.study_template}"),
    "listStudyTemplateVersions": lambda w: Call(
        "GET", f"/api/study-templates/{w.study_template}/versions"
    ),
    "getStudyTemplateVersion": lambda w: Call(
        "GET", f"/api/study-templates/{w.study_template}/versions/1"
    ),
    "createStudyTemplate": lambda _: Call("POST", "/api/study-templates", template_body()),
    "editStudyTemplate": lambda w: Call(
        "PUT", f"/api/study-templates/{w.study_template}", template_body()
    ),
    "offerStudyTemplate": lambda _: Call("POST", "/api/template-offers", template_body()),
    "listTemplateOffers": lambda _: Call("GET", "/api/template-offers"),
    "acceptTemplateOffer": lambda w: Call(
        "POST", f"/api/template-offers/{w.accepted_offer}/acceptance"
    ),
    "declineTemplateOffer": lambda w: Call(
        "POST", f"/api/template-offers/{w.declined_offer}/decline"
    ),
    "retireStudyTemplate": lambda w: Call(
        "POST", f"/api/study-templates/{w.spare_template}/retire"
    ),
    "restoreStudyTemplate": lambda w: Call(
        "POST", f"/api/study-templates/{w.spare_template}/restore"
    ),
    "createUpload": lambda w: Call(
        "POST",
        "/api/uploads/s3/multipart",
        {"filename": UPLOAD_NAME, "metadata": {"project_id": str(w.project), "size": 10}},
    ),
    "findOpenUpload": lambda w: Call(
        "GET",
        f"/api/uploads/open?project_id={w.project}&name={UPLOAD_NAME}&size=10&last_modified=1",
    ),
    "findSentUploads": lambda w: Call(
        "GET",
        f"/api/uploads/sent?project_id={w.project}&name={UPLOAD_NAME}&size=10&last_modified=1",
    ),
    "signUploadPart": lambda w: Call("GET", w.open_upload.path("/1")),
    "listUploadParts": lambda w: Call("GET", w.open_upload.path()),
    "getUploadStatus": lambda w: Call("GET", f"/api/uploads/{w.open_upload.id}/status"),
    "completeUpload": lambda w: Call(
        "POST",
        w.finished_upload.path("/complete"),
        {"parts": [{"PartNumber": 1, "ETag": w.finished_upload.etag}]},
    ),
    "abortUpload": lambda w: Call("DELETE", w.doomed_upload.path()),
    "pairResultFiles": lambda w: Call(
        "POST",
        "/api/uploads/pairings",
        {"project_id": str(w.project), "files": [{"path": "A1.svs"}, {"path": "A1.geojson"}]},
    ),
    "listSourceFiles": lambda w: Call(
        "GET",
        f"/api/projects/{w.project}/source-files?address={quote(LINK_SITE.url('/scan.svs'))}",
    ),
    "readInPlace": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/remote-slides",
        {"source_id": str(seeded(w, "import-source")), "names": ["scan.svs"]},
    ),
    "copyRemoteSlide": lambda w: Call("POST", f"/api/slides/{seeded(w, 'remote-slide')}/copy-in"),
    "importFromLink": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/link-imports",
        {"address": LINK_SITE.url("/scan.svs"), "names": ["scan.svs"]},
    ),
    "sortDroppedFiles": lambda w: Call(
        "POST",
        "/api/uploads/sorting",
        {"project_id": str(w.project), "files": [{"path": "S26-1/A1.svs"}]},
    ),
    "applyDroppedFiles": lambda w: Call(
        "POST",
        "/api/uploads/sorting/apply",
        {"project_id": str(w.project), "files": [{"path": "A1.svs"}, {"path": "A1.geojson"}]},
    ),
    "pairUploadWithSlide": lambda w: Call(
        "PUT", f"/api/uploads/{w.result_upload.id}/slide", {"slide_id": str(w.slide)}
    ),
    "getImportProblems": lambda w: Call("GET", f"/api/uploads/{w.result_upload.id}/problems"),
    "downloadImportProblems": lambda w: Call(
        "GET", f"/api/uploads/{w.result_upload.id}/problems/report"
    ),
    "chooseHowToImport": lambda w: Call(
        "PUT", f"/api/uploads/{w.waiting_result.id}/import-choices", {}
    ),
    "leaveResultOut": lambda w: Call("POST", f"/api/uploads/{w.leftover_result.id}/leave-out"),
    "createProject": lambda _: Call("POST", "/api/projects", {"name": "Matrix project"}),
    "listProjectClasses": lambda w: Call("GET", f"/api/projects/{w.project}/classes"),
    "getOpinionForm": lambda w: Call("GET", f"/api/projects/{w.project}/opinion-form"),
    "getProjectJob": lambda w: Call("GET", f"/api/projects/{w.project}/jobs/{w.job}"),
    "startModelRuns": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/model-runs",
        {
            "slide_ids": [str(w.slide)],
            "scope": {"kind": "slide"},
            "parameters": {"detector": {"name": "pathosam-hovernext", "version": "v1.2"}},
        },
    ),
    "listModelRuns": lambda w: Call("GET", f"/api/projects/{w.project}/model-runs"),
    "startTumorMap": lambda w: Call(
        "POST", f"/api/projects/{w.project}/slides/{w.slide}/tumor-maps"
    ),
    "listProjectModels": lambda w: Call("GET", f"/api/projects/{w.project}/models"),
    "estimateModelRun": lambda w: Call(
        "GET",
        f"/api/projects/{w.project}/models/pathosam-hovernext/estimates?slide_id={w.slide}",
    ),
    "getModelRunDefaults": lambda w: Call("GET", f"/api/projects/{w.project}/model-runs/defaults"),
    "getModelRun": lambda w: Call("GET", f"/api/projects/{w.project}/model-runs/{w.queued_run}"),
    "listModelRunAreas": lambda w: Call(
        "GET", f"/api/projects/{w.project}/model-runs/{w.queued_run}/areas"
    ),
    "getModelRunTile": lambda w: Call(
        "GET", f"/api/projects/{w.project}/model-runs/{w.queued_run}/tiles/0"
    ),
    "cancelModelRun": lambda w: Call(
        "POST", f"/api/projects/{w.project}/model-runs/{w.queued_run}/cancel"
    ),
    "resumeModelRun": lambda w: Call(
        "POST", f"/api/projects/{w.project}/model-runs/{w.paused_run}/resume"
    ),
    "moveModelRun": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/model-runs/{w.movable_run}/move",
        {"server": "Parfocal GPU"},
    ),
    "retryModelRun": lambda w: Call(
        "POST", f"/api/projects/{w.project}/model-runs/{w.failed_run}/retry"
    ),
    "listOpinionFormVersions": lambda w: Call(
        "GET", f"/api/projects/{w.project}/opinion-form/versions"
    ),
    "getOpinionFormVersion": lambda w: Call(
        "GET", f"/api/projects/{w.project}/opinion-form/versions/1"
    ),
    "publishOpinionForm": lambda w: Call(
        "PUT",
        f"/api/projects/{w.project}/opinion-form",
        {"questions": [{"kind": "yesno", "key": "fine", "label": "Is it fine?"}]},
    ),
    "setProjectClasses": lambda w: Call(
        "PUT",
        f"/api/projects/{w.project}/classes",
        {"classes": [{"id": str(w.project_class), "key": 1, "name": "Tumor", "colour": "#f87171"}]},
    ),
    "listClassMappings": lambda w: Call("GET", f"/api/projects/{w.project}/class-mappings"),
    "rememberClassMappings": lambda w: Call(
        "PUT",
        f"/api/projects/{w.project}/class-mappings",
        {"mappings": [{"source_name": "Neoplastic", "class_id": str(w.project_class)}]},
    ),
    "resolveClassNames": lambda w: Call(
        "GET", f"/api/projects/{w.project}/class-mappings/resolve?name=Neoplastic"
    ),
    "listProjects": lambda _: Call("GET", "/api/projects"),
    "listDeletedProjects": lambda _: Call("GET", "/api/projects/deleted"),
    "getProject": lambda w: Call("GET", f"/api/projects/{w.project}"),
    "updateProject": lambda w: Call("PATCH", f"/api/projects/{w.project}", {"colour": 3}),
    "setWorkspaceSettings": lambda _: Call(
        "PUT", "/api/tenant/settings", {"values": {"decision_cutoff": 60}}
    ),
    "getSecurityContact": lambda _: Call("GET", "/api/tenant/security-contact"),
    "getJoinSettings": lambda _: Call("GET", "/api/tenant/join-settings"),
    "setJoinSettings": lambda _: Call(
        "PUT", "/api/tenant/join-settings", {"email_domain": None, "join_policy": "ask"}
    ),
    "setSecurityContact": lambda _: Call(
        "PUT", "/api/tenant/security-contact", {"email": "security@example.test"}
    ),
    "setModelTier": lambda _: Call(
        "PUT", "/api/tenant/model-tiers/outline/fast", {"name": "hovernet"}
    ),
    "resetModelTier": lambda _: Call("DELETE", "/api/tenant/model-tiers/outline/fast"),
    "hideModel": lambda _: Call("PUT", "/api/tenant/hidden-models/hovernet"),
    "testLabModel": lambda _: Call(
        "POST", "/api/tenant/models/test", {"address": LINK_SITE.url("/infer"), "sign_in": "none"}
    ),
    "connectLabModel": lambda _: Call(
        "POST",
        "/api/tenant/models",
        {
            "address": LINK_SITE.url("/infer"),
            "sign_in": "none",
            "name": f"matrix-{uuid.uuid4().hex[:8]}",
            "version": "v1",
            "taxonomy": "sentinel-node",
            "class_map": [{"sent": "a", "becomes": "Tumor"}],
            "who_can_run": "admins",
            "project_ids": [],
        },
    ),
    "getLabModel": lambda w: Call("GET", f"/api/tenant/models/{seeded(w, 'lab-model')}"),
    "listAiModels": lambda _: Call("GET", "/api/tenant/models"),
    "getAdminOverview": lambda _: Call("GET", "/api/tenant/overview"),
    "getStorageUsage": lambda _: Call("GET", "/api/tenant/storage"),
    "getSecuritySettings": lambda _: Call("GET", "/api/tenant/security"),
    "listWebhooks": lambda _: Call("GET", "/api/tenant/webhooks"),
    "getLabModelConnection": lambda _: Call("GET", "/api/tenant/models/connection"),
    "testConnectedLabModel": lambda w: Call(
        "POST", f"/api/tenant/models/{seeded(w, 'lab-model')}/test"
    ),
    "showModel": lambda _: Call("DELETE", "/api/tenant/hidden-models/hovernet"),
    "listImportSources": lambda _: Call("GET", "/api/tenant/import-sources"),
    "saveImportSource": lambda _: Call(
        "POST",
        "/api/tenant/import-sources",
        {
            "name": f"matrix-{uuid.uuid4().hex[:8]}",
            "kind": "https",
            "address": LINK_SITE.url("/scans/"),
            "header_name": "X-Api-Key",
            "secret": "matrix-secret",
        },
    ),
    "changeImportSource": lambda w: Call(
        "PUT",
        f"/api/tenant/import-sources/{seeded(w, 'import-source')}",
        {
            "name": "seeded-import-source",
            "kind": "https",
            "address": LINK_SITE.url("/scans/"),
            "header_name": "X-Api-Key",
            "secret": "matrix-secret",
        },
    ),
    "deleteImportSource": lambda w: Call(
        "DELETE", f"/api/tenant/import-sources/{seeded(w, 'spare-import-source')}"
    ),
    "watchSource": lambda w: Call(
        "PUT", f"/api/projects/{w.project}/watch", {"source_id": str(seeded(w, "import-source"))}
    ),
    "stopWatchingSource": lambda w: Call("DELETE", f"/api/projects/{w.project}/watch"),
    "getProjectWebhook": lambda w: Call("GET", f"/api/projects/{w.project}/webhook"),
    "createWebhookSecret": lambda w: Call("POST", f"/api/projects/{w.project}/webhook/secret"),
    "retireWebhookSecret": lambda w: Call(
        "DELETE", f"/api/projects/{w.project}/webhook/old-secret"
    ),
    "listEventTargets": lambda w: Call("GET", f"/api/projects/{w.project}/event-targets"),
    "saveEventTarget": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/event-targets",
        {"address": LINK_SITE.url("/events"), "events": ["review-submitted"]},
    ),
    "deleteEventTarget": lambda w: Call(
        "DELETE", f"/api/projects/{w.project}/event-targets/{seeded(w, 'spare-event-target')}"
    ),
    "listEventDeliveries": lambda w: Call(
        "GET", f"/api/projects/{w.project}/event-targets/{seeded(w, 'event-target')}/events"
    ),
    "replayEvent": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/event-targets/{seeded(w, 'event-target')}"
        f"/events/{seeded(w, 'failed-event')}/replay",
    ),
    "setLabModelEstimate": lambda w: Call(
        "PUT", f"/api/tenant/models/{seeded(w, 'lab-model')}/estimate", {"usd_per_slide": 0.25}
    ),
    "addLabModelProject": lambda w: Call(
        "PUT", f"/api/tenant/models/{seeded(w, 'lab-model')}/projects/{w.spare_project}"
    ),
    "removeLabModelProject": lambda w: Call(
        "DELETE", f"/api/tenant/models/{seeded(w, 'lab-model')}/projects/{w.spare_project}"
    ),
    "listProjectLabModels": lambda w: Call("GET", f"/api/projects/{w.project}/lab-models"),
    "archiveProject": lambda w: Call("POST", f"/api/projects/{w.spare_project}/archive"),
    "restoreProject": lambda w: Call("POST", f"/api/projects/{w.spare_project}/restore"),
    "createSampleProject": lambda _: Call("POST", "/api/projects/sample"),
    "getSampleOutline": lambda _: Call("GET", "/api/sample-project"),
    "deleteProject": lambda w: Call(
        "DELETE", f"/api/projects/{w.sample_project}", {"name": SAMPLE_NAME}
    ),
    "undeleteProject": lambda w: Call("POST", f"/api/projects/{w.sample_project}/undelete"),
    "setProjectMember": lambda w: Call(
        "PUT", f"/api/projects/{w.project}/members/{w.colleague}", {"role": "viewer"}
    ),
    "removeProjectMember": lambda w: Call(
        "DELETE", f"/api/projects/{w.project}/members/{w.colleague}"
    ),
    "getFolder": lambda w: Call("GET", f"/api/projects/{w.project}/folders/{w.case}"),
    "getTileAccess": lambda w: Call("GET", f"/api/slides/{w.slide}/tile-access"),
    "getSlideCoverage": lambda w: Call("GET", f"/api/slides/{w.slide}/coverage"),
    "getSlideTissue": lambda w: Call("GET", f"/api/slides/{w.slide}/tissue"),
    "getStudySlideThumbnail": lambda w: Call(
        "GET", f"/api/tenant/study-slides/{w.slide}/thumbnail"
    ),
    "getSlideThumbnail": lambda w: Call("GET", f"/api/slides/{w.slide}/thumbnail"),
    "getCellCrop": lambda w: Call("GET", f"/api/slides/{w.slide}/cell-crops/1"),
    "getSlideEmbeddings": lambda w: Call("GET", f"/api/slides/{w.slide}/embeddings"),
    "getSlideEmbeddingTile": lambda w: Call("GET", f"/api/slides/{w.slide}/embeddings/0/0"),
    "warmSlideEmbedder": lambda w: Call(
        "POST", f"/api/slides/{w.slide}/embeddings/warm", {"device": "fast"}
    ),
    "scoreViewMapTile": lambda w: Call("POST", f"/api/slides/{w.slide}/view-map/0/0"),
    "cancelGpuCall": lambda w: Call("DELETE", "/api/gpu-calls/e30.c2lnbmF0dXJl"),
    "embedSlideView": lambda w: Call(
        "POST",
        f"/api/slides/{w.slide}/embeddings/view",
        {"x": 0, "y": 0, "width": 512, "height": 512},
    ),
    "typeOutlines": lambda w: Call(
        "POST",
        f"/api/slides/{w.slide}/outline-types",
        {"outlines": [{"points": [0, 0, 9, 0, 9, 9, 0, 9]}]},
    ),
    "recordSlideCoverage": lambda w: Call(
        "POST",
        f"/api/slides/{w.slide}/coverage",
        {"grid": {"cell": 64, "columns": 64, "rows": 32}, "cells": [0, 1]},
    ),
    "listFolders": lambda w: Call("GET", f"/api/projects/{w.project}/folders"),
    "listAnnotations": lambda w: Call("GET", w.annotations),
    "getAnnotation": lambda w: Call("GET", f"{w.annotations}/{w.annotation}"),
    "listAnnotationHistory": lambda w: Call("GET", f"{w.annotations}/{w.annotation}/history"),
    "createAnnotation": lambda w: Call("POST", w.annotations, {"kind": "roi", "geometry": SQUARE}),
    "createAnnotations": lambda w: Call(
        "POST", f"{w.annotations}/bulk", {"annotations": [{"kind": "roi", "geometry": SQUARE}]}
    ),
    "changeAnnotation": lambda w: Call(
        "PATCH", f"{w.annotations}/{w.annotation}", {"version": 1, "geometry": SQUARE}
    ),
    "deleteAnnotation": lambda w: Call(
        "DELETE", f"{w.annotations}/{w.doomed_annotation}?version=1"
    ),
    "restoreAnnotation": lambda w: Call(
        "POST", f"{w.annotations}/{w.deleted_annotation}/restore", {"version": 2}
    ),
    "getLayerGroups": lambda w: Call("GET", f"/api/slides/{w.slide}/layer-groups"),
    "setLayerGroups": lambda w: Call(
        "PUT", f"/api/slides/{w.slide}/layer-groups", {"groups": [], "members": []}
    ),
    "listPaintedMaps": lambda w: Call("GET", w.painted_maps),
    "listPaintedMapVersions": lambda w: Call("GET", f"{w.painted_maps}/{w.painted_map}/versions"),
    "getPaintedMapVersion": lambda w: Call("GET", f"{w.painted_maps}/{w.painted_map}/versions/1"),
    "exportPaintedMap": lambda w: Call("GET", f"{w.painted_maps}/{w.painted_map}/versions/1/file"),
    "createPaintedMap": lambda w: Call(
        "POST", w.painted_maps, {"name": "Matrix map", "content": EMPTY_PAINTED_MAP}
    ),
    "savePaintedMap": lambda w: Call(
        "PUT", f"{w.painted_maps}/{w.painted_map}", {"version": 1, "content": EMPTY_PAINTED_MAP}
    ),
    "deletePaintedMap": lambda w: Call(
        "DELETE",
        f"/api/slides/{seeded(w, 'painted-delete-slide')}/painted-maps/{w.doomed_painted_map}",
    ),
    "listSlideResultSets": lambda w: Call("GET", f"/api/slides/{w.slide}/result-sets"),
    "listSlideAreas": lambda w: Call("GET", f"/api/slides/{w.slide}/areas"),
    "listProjectResultSets": lambda w: Call("GET", f"/api/projects/{w.project}/result-sets"),
    "getResultSet": lambda w: Call("GET", f"/api/result-sets/{w.result_set}"),
    "getCellSummary": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/cell-summary"),
    "getCellChunk": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/cell-chunks/0"),
    "getTaskCount": lambda w: on_count(w, "GET"),
    "measureTaskCount": lambda w: on_count(w, "POST", "/measure"),
    "changeTaskCount": lambda w: on_count(w, "PUT", "/rules", {"revision": 0, "rules": {}}),
    "listTaskCountMarks": lambda w: on_count(w, "GET", "/marks"),
    "changeTaskCountMarks": lambda w: on_count(
        w, "PUT", "/marks", {"marks": [{"cell": 1, "mark": "positive"}]}
    ),
    "getCountedCell": lambda w: on_count(w, "GET", "/cells/1"),
    "listCellsInside": lambda w: on_count(w, "GET", "/inside"),
    "listCountEdits": lambda w: on_count(w, "GET", "/edits"),
    "addCountEdit": lambda w: on_count(
        w,
        "POST",
        "/edits",
        {"kind": "add", "outline": [1, 1, 5, 1, 5, 5], "state": "positive"},
    ),
    "changeCountEdit": lambda w: on_count(
        w, "PATCH", f"/edits/{w.count_edits[0]}", {"state": "negative"}
    ),
    "removeCountEdit": lambda w: on_count(w, "DELETE", f"/edits/{w.count_edits[1]}"),
    "submitTaskCount": lambda w: on_count(w, "POST", "/submit", {}, "to_submit"),
    "reopenTaskCount": lambda w: on_count(w, "POST", "/reopen", None, "submitted"),
    "getTaskCountTable": lambda w: on_count(w, "GET", "/table"),
    "downloadTaskCountTable": lambda w: on_count(w, "GET", "/table.csv"),
    "getCountAgreement": lambda w: on_count(w, "GET", "/agreement", None, "own"),
    "listFinishedCounts": lambda w: Call(
        "GET", f"/api/result-sets/{w.result_set}/stain/finished-counts"
    ),
    "getCellStain": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/stain"),
    "measureCellStain": lambda w: Call("POST", f"/api/result-sets/{w.result_set}/stain"),
    "getCellStainFile": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/stain/cells"),
    "getStainTable": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/stain/table"),
    "downloadStainTable": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/stain/table.csv"),
    "listStainMarks": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/stain/marks"),
    "changeStainMarks": lambda w: Call(
        "PUT",
        f"/api/result-sets/{w.result_set}/stain/marks",
        {"marks": [{"cell": 1, "mark": "positive"}]},
    ),
    "changeStainCount": lambda w: Call(
        "PUT", f"/api/result-sets/{w.result_set}/stain/count", {"revision": 0, "rules": {}}
    ),
    "lockStainCount": lambda w: Call(
        "PUT", f"/api/result-sets/{w.result_set}/stain/lock", {"locked": True}
    ),
    "listResultSetRegions": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/regions"),
    "getHeatmap": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/heatmap"),
    "getHeatmapGrid": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/heatmap/grid"),
    "downloadResultSet": lambda w: Call(
        "GET", f"/api/result-sets/{w.result_set}/download?format=csv"
    ),
    "getRegionMeasurements": lambda w: Call(
        "GET", f"/api/result-sets/{w.result_set}/region-measurements"
    ),
    "downloadRegionMeasurements": lambda w: Call(
        "GET", f"/api/result-sets/{w.result_set}/region-measurements.csv"
    ),
    "getTaskRegionMeasurements": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/region-measurements"
    ),
    "downloadTaskRegionMeasurements": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/region-measurements.csv"
    ),
    "exportSlideObjects": lambda w: Call(
        "GET", f"/api/slides/{w.slide}/export?format=flatgeobuf&result_set_id={w.result_set}"
    ),
    "createResultSet": lambda w: Call(
        "POST", f"/api/slides/{w.slide}/result-sets", {"name": "Matrix model"}
    ),
    "deleteResultSet": lambda w: Call("DELETE", f"/api/result-sets/{w.doomed_result_set}"),
    "updateResultSet": lambda w: Call(
        "PATCH", f"/api/result-sets/{w.result_set}", {"note": "Checked"}
    ),
    "renameProjectResultSets": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/result-sets/rename",
        {"from_name": "Matrix set", "name": "Matrix set", "note": "Checked"},
    ),
    "listReviewTasks": lambda w: Call("GET", f"/api/projects/{w.project}/review-tasks"),
    "listReviewTaskStates": lambda w: Call("GET", f"/api/projects/{w.project}/review-task-states"),
    "getReviewTask": lambda w: Call("GET", f"/api/review-tasks/{w.task}"),
    "createReviewTask": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/review-tasks",
        {
            "name": "Matrix task",
            "slide_ids": [str(w.slide)],
            "result_sets": [{"slide_id": str(w.slide), "result_set_id": str(w.result_set)}],
            "reviewer_ids": [str(w.lead)],
            "split": "everyone",
            "scope": {"kind": "all-regions"},
        },
    ),
    "getReviewedLayer": lambda w: Call("GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/layer"),
    "listReviewEditHistory": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/edits/T1/history"
    ),
    "getSharedLayer": lambda w: Call("GET", w.shared_layer),
    "listSharedObjectHistory": lambda w: Call(
        "GET", f"{w.shared_layer}/objects/{w.layer_object}/history"
    ),
    "listSharedAiObjects": lambda w: Call("GET", f"{w.shared_layer}/ai"),
    "getSharedLayerGroups": lambda w: Call("GET", f"{w.shared_layer}/groups"),
    "setSharedLayerGroups": lambda w: Call(
        "PUT", f"{w.shared_layer}/groups", {"groups": [], "members": []}
    ),
    "createSharedObject": lambda w: Call(
        "POST", f"{w.shared_layer}/objects", {"kind": "region", "geometry": SQUARE}
    ),
    "importSharedObjects": lambda w: Call(
        "POST",
        f"{w.shared_layer}/imports",
        {"file_name": "case.geojson", "content": {"type": "Feature", "geometry": SQUARE}},
    ),
    "changeAiObject": lambda w: Call("PUT", f"{w.shared_layer}/ai/T1", {"deleted": True}),
    "confirmAiObject": lambda w: Call("POST", f"{w.shared_layer}/ai/T2/confirm", {}),
    "changeAiObjects": lambda w: Call(
        "POST",
        f"{w.shared_layer}/ai-changes",
        {"changes": [{"object": "T1", "version": 1, "deleted": True}]},
    ),
    "undoAiConfirm": lambda w: Call("DELETE", f"{w.shared_layer}/ai/T3/confirm?version=1"),
    "addRunToTaskSlide": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.annotate_task}/slides/{w.slide}/runs",
        {"result_set_id": str(w.result_set)},
    ),
    "changeSharedObject": lambda w: Call(
        "PATCH", f"{w.shared_layer}/objects/{w.layer_object}", {"version": 1, "geometry": SQUARE}
    ),
    "deleteSharedObject": lambda w: Call(
        "DELETE", f"{w.shared_layer}/objects/{w.doomed_layer_object}?version=1"
    ),
    "getAnnotateSlideStatus": lambda w: Call(
        "GET", f"/api/review-tasks/{w.annotate_task}/slides/{w.slide}/check-status"
    ),
    "listAnnotateSlideStatuses": lambda w: Call(
        "GET", f"/api/review-tasks/{w.annotate_task}/check-statuses"
    ),
    "checkAnnotateSlide": lambda w: Call(
        "POST", f"/api/review-tasks/{w.annotate_task}/slides/{w.slide}/check"
    ),
    "uncheckAnnotateSlide": lambda w: Call(
        "POST", f"/api/review-tasks/{w.checked_annotate_task}/slides/{w.slide}/uncheck"
    ),
    "signOffAnnotateSlide": lambda w: Call(
        "POST", f"/api/review-tasks/{w.ready_annotate_task}/slides/{w.slide}/sign-off"
    ),
    "search": lambda _: Call("GET", "/api/search?q=A1"),
    "getSlideNeighbours": lambda w: Call(
        "GET", f"/api/slides/{w.slide}/neighbours?from=task&task_id={w.task}&skip_submitted=false"
    ),
    "exportReviewedLayer": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/export"
    ),
    "saveReviewEdit": lambda w: Call(
        "PUT", f"/api/review-tasks/{w.task}/slides/{w.slide}/edits/T1", {"deleted": True}
    ),
    "clearReviewEdit": lambda w: Call(
        "DELETE", f"/api/review-tasks/{w.task}/slides/{w.slide}/edits/T1"
    ),
    "splitReviewObject": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.task}/slides/{w.slide}/edits/T2/split",
        {"parts": [{"geometry": SQUARE}, {"geometry": SQUARE}]},
    ),
    "mergeReviewObjects": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.task}/slides/{w.slide}/merges",
        {"objects": ["T2", "T3"], "geometry": SQUARE},
    ),
    "resolveReviewObject": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/objects/T1"
    ),
    "addReviewObject": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.task}/slides/{w.slide}/added",
        {"kind": "region", "geometry": SQUARE},
    ),
    "createAnnouncement": lambda _: Call(
        "POST", "/api/announcements", {"kind": "change", "text": "Matrix announcement"}
    ),
    "endAnnouncement": lambda w: Call("POST", f"/api/announcements/{w.announcement}/end"),
    "recordSiteValidation": lambda _: Call(
        "POST",
        "/api/site-validations",
        {
            "model_name": "matrix-model",
            "model_version": "1",
            "specimen_type": "biopsy",
            "items": [{"positive": True, "score": 0.9}, {"positive": False, "score": 0.1}],
        },
    ),
    "getRetentionPolicy": lambda _: Call("GET", "/api/tenant/retention"),
    "getAiUsage": lambda _: Call("GET", "/api/tenant/ai-usage"),
    "listAiRuns": lambda _: Call("GET", "/api/ai-runs"),
    "exportAiRuns": lambda _: Call("GET", "/api/ai-runs/export"),
    "renameAiRun": lambda w: Call(
        "PUT",
        f"/api/ai-runs/{uuid.uuid5(w.tenant_id, 'movable-launch')}/name",
        {"name": "Matrix run"},
    ),
    "getAiCorrections": lambda _: Call("GET", "/api/tenant/ai-corrections"),
    "getTaskTiming": lambda _: Call("GET", "/api/tenant/task-timing"),
    "listStudySessions": lambda _: Call("GET", "/api/tenant/study-sessions"),
    "getStudyTrace": lambda _: Call("GET", "/api/tenant/study-sessions/matrix-session/trace"),
    "markStudyDryRun": lambda _: Call(
        "PUT", "/api/tenant/study-sessions/matrix-dry-run/dry-run", {"dry_run": True}
    ),
    "deleteStudyRecording": lambda _: Call(
        "DELETE", "/api/tenant/study-sessions/matrix-session/trace"
    ),
    "deleteStudySession": lambda _: Call("DELETE", "/api/tenant/study-sessions/matrix-session"),
    "prepareStudyParticipant": lambda _: Call("POST", "/api/tenant/study-participants/P-MX"),
    "removeStudyParticipant": lambda _: Call("DELETE", "/api/tenant/study-participants/P-MX"),
    "prepareStudyLink": lambda _: Call("POST", "/api/tenant/study-participants/P-MX/link"),
    "listStudyLinks": lambda _: Call("GET", "/api/tenant/study-links"),
    "setRetentionPolicy": lambda _: Call("PUT", "/api/tenant/retention", {}),
    "listLegalHolds": lambda _: Call("GET", "/api/tenant/legal-holds"),
    "placeLegalHold": lambda _: Call("POST", "/api/tenant/legal-holds", {"reason": "Matrix hold"}),
    "releaseLegalHold": lambda w: Call("POST", f"/api/tenant/legal-holds/{w.legal_hold}/release"),
    "getTaskEvaluation": lambda w: Call("GET", f"/api/review-tasks/{w.task}/evaluation"),
    "getEvaluationReport": lambda w: Call("GET", f"/api/review-tasks/{w.task}/evaluation-report"),
    "listEvaluationVersions": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/evaluation-versions"
    ),
    "getEvaluationVersion": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/evaluation-versions/1"
    ),
    "exportEvaluationVersion": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/evaluation-versions/1/exports/report.html"
    ),
    "getSignOffSummary": lambda w: Call("GET", f"/api/review-tasks/{w.task}/sign-off-summary"),
    "listEvaluationChanges": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/evaluation-changes"
    ),
    "previewTaskEvaluation": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/evaluation/preview"
    ),
    "getTaskReportLayout": lambda w: Call("GET", f"/api/review-tasks/{w.task}/report-layout"),
    "previewStudyTemplate": lambda _: Call(
        "POST", "/api/study-templates/preview", {"name": "Matrix", "blocks": []}
    ),
    "previewSavedStudyTemplate": lambda w: Call(
        "GET", f"/api/study-templates/{w.study_template}/preview"
    ),
    "downloadSavedStudyTemplatePreview": lambda w: Call(
        "GET", f"/api/study-templates/{w.study_template}/preview/pdf"
    ),
    "downloadStudyTemplatePreview": lambda _: Call(
        "POST", "/api/study-templates/preview/pdf", {"name": "Matrix", "blocks": []}
    ),
    "exportTaskEvaluation": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/evaluation/exports/objects.csv"
    ),
    "getTaskAiChanges": lambda w: Call(
        "GET", f"/api/review-tasks/{w.annotate_task}/evaluation/ai-changes"
    ),
    "exportTrainingDataset": lambda w: Call(
        "GET", f"/api/review-tasks/{w.signed_annotate_task}/training-dataset"
    ),
    "startPatchExport": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.signed_annotate_task}/patch-exports",
        {"level": 0, "tile_size": 512},
    ),
    "downloadPatchExport": lambda w: Call(
        "GET", f"/api/review-tasks/{w.signed_annotate_task}/patch-exports/{w.patch_job}"
    ),
    "getPatchExportStatus": lambda w: Call(
        "GET", f"/api/review-tasks/{w.signed_annotate_task}/patch-exports/{w.patch_job}/status"
    ),
    "listPatchExports": lambda w: Call(
        "GET", f"/api/review-tasks/{w.signed_annotate_task}/patch-exports"
    ),
    "getTaskDataset": lambda w: Call("GET", f"/api/review-tasks/{w.signed_annotate_task}/dataset"),
    "listDatasetVersions": lambda w: Call(
        "GET", f"/api/review-tasks/{w.signed_annotate_task}/dataset-versions"
    ),
    "freezeDatasetVersion": lambda w: Call(
        "POST", f"/api/review-tasks/{w.signed_annotate_task}/dataset-versions", {}
    ),
    "downloadDatasetVersion": lambda w: Call(
        "GET", f"/api/review-tasks/{w.signed_annotate_task}/dataset-versions/1"
    ),
    "createReportLink": lambda w: Call("POST", f"/api/review-tasks/{w.task}/evaluation/links"),
    "listReportLinks": lambda w: Call("GET", f"/api/review-tasks/{w.task}/evaluation/links"),
    "revokeReportLink": lambda w: Call(
        "DELETE", f"/api/review-tasks/{w.task}/evaluation/links/{w.report_link}"
    ),
    "getOpinion": lambda w: Call("GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/opinion"),
    "submitFirstRead": lambda w: Call(
        "POST", f"/api/review-tasks/{w.hidden_task}/slides/{w.slide}/first-read"
    ),
    "getFirstRead": lambda w: Call(
        "GET",
        f"/api/review-tasks/{w.first_read_task}/slides/{w.slide}/first-read?reviewer_id={w.lead}",
    ),
    "saveOpinion": lambda w: Call(
        "PUT",
        f"/api/review-tasks/{w.task}/slides/{w.slide}/opinion",
        {"answers": {"acceptable": 4}},
    ),
    "decideDisagreement": lambda w: Call(
        "PUT",
        f"/api/review-tasks/{w.queued_task}/disagreements/{w.slide}/T1",
        {"answer": "4"},
    ),
    "clearDisagreementDecision": lambda w: Call(
        "DELETE", f"/api/review-tasks/{w.queued_task}/disagreements/{w.slide}/T1"
    ),
    "leaveDisagreementOpen": lambda w: Call(
        "PUT", f"/api/review-tasks/{w.queued_task}/disagreements/{w.slide}/T1/left-open", {}
    ),
    "keepReviewerType": lambda w: Call(
        "PUT",
        f"/api/review-tasks/{w.queued_task}/disagreements/{w.slide}/T12/kept-type",
        {"class_id": str(w.project_class)},
    ),
    "askReviewersToLookAgain": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.queued_task}/disagreements/{w.slide}/T2/look-again",
        {"note": "Redrawn"},
    ),
    "keepReviewerDecisions": lambda w: Call(
        "POST", f"/api/review-tasks/{w.queued_task}/disagreements/{w.slide}/T3/keep-decisions"
    ),
    "listAdjudicatorCandidates": lambda w: Call(
        "GET", f"/api/review-tasks/{w.queued_task}/disagreements/adjudicators"
    ),
    "sendToAdjudicator": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.queued_task}/disagreements/adjudications",
        {
            "adjudicator_user_id": str(w.adjudicator),
            "objects": [{"slide_id": str(w.slide), "object": "T4"}],
        },
    ),
    "listTaskAdjudications": lambda w: Call(
        "GET", f"/api/review-tasks/{w.queued_task}/disagreements/adjudications"
    ),
    "listMyAdjudications": lambda _: Call("GET", "/api/adjudications"),
    "listAdjudicationObjects": lambda _: Call("GET", "/api/adjudications/objects"),
    "decideAsAdjudicator": lambda w: Call(
        "PUT", f"/api/adjudications/{w.queued_task}/{w.slide}/T10", {"answer": "4"}
    ),
    "declineAdjudication": lambda w: Call(
        "POST", f"/api/adjudications/{w.declinable}/decline", {"note": "Not mine"}
    ),
    "listMyReviewTasks": lambda _: Call("GET", "/api/me/review-tasks"),
    "getMyTrackRecord": lambda _: Call("GET", "/api/me/track-record"),
    "listTasksAssignedByMe": lambda _: Call("GET", "/api/me/assigned-tasks"),
    "listMySlides": lambda _: Call("GET", "/api/me/slides"),
    "listDisagreements": lambda w: Call("GET", f"/api/review-tasks/{w.task}/disagreements"),
    "listDecisions": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/decisions"
    ),
    "listDecisionNotes": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/decision-notes"
    ),
    "getReviewOrder": lambda w: Call("GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/order"),
    "listReviewObjects": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/objects"
    ),
    "getSlideAgreement": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/agreement"
    ),
    "getTaskDisplay": lambda w: Call("GET", f"/api/review-tasks/{w.task}/display"),
    "getDisagreementQueue": lambda w: Call("GET", f"/api/review-tasks/{w.task}/disagreement-queue"),
    "updateQueuedObject": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.queued_task}/disagreement-queue/{w.slide}/T1",
        {"action": "decide", "raw": "4"},
    ),
    "getMyAdjudication": lambda w: Call("GET", f"/api/review-tasks/{w.queued_task}/adjudication"),
    "decideAdjudication": lambda w: Call(
        "POST", f"/api/review-tasks/{w.queued_task}/adjudication/{w.slide}/T10", {"raw": "4"}
    ),
    "saveDecision": lambda w: Call(
        "PUT", f"/api/review-tasks/{w.task}/slides/{w.slide}/decisions/T1", {"answer": "4"}
    ),
    "clearDecision": lambda w: Call(
        "DELETE", f"/api/review-tasks/{w.task}/slides/{w.slide}/decisions/T1"
    ),
    "saveDecisionBatch": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.task}/slides/{w.slide}/decisions/batch",
        {"decisions": [{"object": "T2", "answer": "4"}]},
    ),
    "clearDecisionBatch": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.task}/slides/{w.slide}/decisions/batch-clear",
        {"objects": ["T2"]},
    ),
    "settleQueuedOutline": lambda w: Call(
        "PUT",
        f"/api/review-tasks/{w.queued_task}/disagreement-queue/{w.slide}/T1/outline",
        {"geometry": SQUARE},
    ),
    "clearQueuedOutline": lambda w: Call(
        "DELETE", f"/api/review-tasks/{w.queued_task}/disagreement-queue/{w.slide}/T1/outline"
    ),
    "settleAdjudicationOutline": lambda w: Call(
        "PUT",
        f"/api/review-tasks/{w.queued_task}/adjudication/{w.slide}/T10/outline",
        {"geometry": SQUARE},
    ),
    "clearAdjudicationOutline": lambda w: Call(
        "DELETE", f"/api/review-tasks/{w.queued_task}/adjudication/{w.slide}/T10/outline"
    ),
    "listSkips": lambda w: Call("GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/skips"),
    "skipObject": lambda w: Call(
        "PUT", f"/api/review-tasks/{w.task}/slides/{w.slide}/skips/T3", {}
    ),
    "clearSkip": lambda w: Call("DELETE", f"/api/review-tasks/{w.task}/slides/{w.slide}/skips/T3"),
    "getReviewTaskStates": lambda w: Call("GET", f"/api/review-tasks/{w.task}/states"),
    "getReviewTaskActivity": lambda w: Call("GET", f"/api/review-tasks/{w.task}/activity"),
    "getMyDisplay": lambda w: Call("GET", f"/api/review-tasks/{w.task}/my-display"),
    "chooseMyDisplay": lambda w: Call(
        "PUT", f"/api/review-tasks/{w.task}/my-display", {"settings": {"width": 3}}
    ),
    "listDisplayPresets": lambda _: Call("GET", "/api/display-presets"),
    "saveDisplayPreset": lambda _: Call(
        "POST", "/api/display-presets", {"name": f"Matrix {uuid.uuid4().hex[:8]}", "settings": {}}
    ),
    "changeDisplayPreset": lambda w: Call(
        "PATCH", f"/api/display-presets/{w.display_preset}", {"settings": {"width": 1}}
    ),
    "deleteDisplayPreset": lambda w: Call("DELETE", f"/api/display-presets/{w.doomed_preset}"),
    "listThreads": lambda w: Call("GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/threads"),
    "listMentionableMembers": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/threads/mentionable"
    ),
    "getThread": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/threads/{w.thread}"
    ),
    "createThread": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.task}/slides/{w.slide}/threads",
        {
            "title": "Matrix",
            "body": "Matrix",
            "anchor": {"kind": "point", "geometry": {"type": "Point", "coordinates": [1, 2]}},
        },
    ),
    "replyToThread": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.task}/slides/{w.slide}/threads/{w.thread}/messages",
        {"body": "Matrix reply"},
    ),
    "resolveThread": lambda w: Call(
        "POST", f"/api/review-tasks/{w.task}/slides/{w.slide}/threads/{w.thread}/resolve"
    ),
    "reopenThread": lambda w: Call(
        "POST", f"/api/review-tasks/{w.task}/slides/{w.slide}/threads/{w.thread}/reopen"
    ),
    "moveThread": lambda w: Call(
        "PATCH",
        f"/api/review-tasks/{w.task}/slides/{w.slide}/threads/{w.thread}/anchor",
        {"geometry": {"type": "Point", "coordinates": [3, 4]}},
    ),
    "deleteThread": lambda w: Call(
        "DELETE", f"/api/review-tasks/{w.task}/slides/{w.slide}/threads/{w.doomed_thread}"
    ),
    "listThreadsOnSlide": lambda w: Call("GET", w.slide_threads),
    "listMentionableMembersOnSlide": lambda w: Call("GET", f"{w.slide_threads}/mentionable"),
    "getThreadOnSlide": lambda w: Call("GET", f"{w.slide_threads}/{w.slide_thread}"),
    "listSlideThreads": lambda w: Call("GET", f"/api/slides/{w.slide}/threads"),
    "getProjectOverview": lambda w: Call("GET", f"/api/projects/{w.project}/overview"),
    "listProjectSlides": lambda w: Call("GET", f"/api/projects/{w.project}/slides"),
    "getProjectScopeOptions": lambda w: Call("GET", f"/api/projects/{w.project}/scope-options"),
    "getReviewTaskDefaults": lambda w: Call(
        "GET", f"/api/projects/{w.project}/review-tasks/defaults"
    ),
    "requestProjectAccess": lambda w: Call(
        "POST", f"/api/projects/{w.outside_project}/access-requests"
    ),
    "getProjectAccess": lambda w: Call(
        "GET", f"/api/projects/{w.outside_project}/access-requests/mine"
    ),
    "getProjectImports": lambda w: Call("GET", f"/api/projects/{w.project}/imports"),
    "getUploadBatch": lambda w: Call("GET", f"/api/projects/{w.project}/upload-batch"),
    "listThreadComments": lambda w: Call("GET", f"/api/threads/{w.thread}/comments"),
    "getSlideAiProgress": lambda w: Call("GET", f"/api/slides/{w.slide}/ai-progress"),
    "reportHighPowerFailure": lambda w: Call("POST", f"/api/slides/{w.slide}/high-power-failure"),
    "listAnnotationLayers": lambda w: Call("GET", f"/api/slides/{w.slide}/annotation-layers"),
    "getResultSetTyper": lambda w: Call("GET", f"/api/result-sets/{w.result_set}/typer"),
    "getSlideResultStats": lambda w: Call(
        "GET", f"/api/review-tasks/{w.task}/slides/{w.slide}/result-stats"
    ),
    "createThreadOnSlide": lambda w: Call(
        "POST",
        w.slide_threads,
        {
            "title": "Matrix",
            "body": "Matrix",
            "anchor": {"kind": "point", "geometry": {"type": "Point", "coordinates": [1, 2]}},
        },
    ),
    "replyToThreadOnSlide": lambda w: Call(
        "POST", f"{w.slide_threads}/{w.slide_thread}/messages", {"body": "Matrix reply"}
    ),
    "resolveThreadOnSlide": lambda w: Call("POST", f"{w.slide_threads}/{w.slide_thread}/resolve"),
    "reopenThreadOnSlide": lambda w: Call("POST", f"{w.slide_threads}/{w.slide_thread}/reopen"),
    "moveThreadOnSlide": lambda w: Call(
        "PATCH",
        f"{w.slide_threads}/{w.slide_thread}/anchor",
        {"geometry": {"type": "Point", "coordinates": [3, 4]}},
    ),
    "deleteThreadOnSlide": lambda w: Call("DELETE", f"{w.slide_threads}/{w.doomed_slide_thread}"),
    "submitSlideReview": lambda w: Call(
        "POST", f"/api/review-tasks/{w.task}/slides/{w.slide}/submit"
    ),
    "reopenSlideReview": lambda w: Call(
        "POST", f"/api/review-tasks/{w.submitted_task}/slides/{w.slide}/reopen"
    ),
    "signOffReviewTask": lambda w: Call("POST", f"/api/review-tasks/{w.ready_task}/sign-off"),
    "reopenReviewTask": lambda w: Call(
        "POST", f"/api/review-tasks/{w.signed_task}/reopen", {"reason": "Measured again on A1"}
    ),
    "buildFinalLayer": lambda w: Call("POST", f"/api/review-tasks/{w.signed_task}/final-layer"),
    "rescoreAgainstFinalLayer": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.signed_task}/rescores",
        {"result_set_ids": ["00000000-0000-4000-8000-000000000001"]},
    ),
    "listRescores": lambda w: Call("GET", f"/api/review-tasks/{w.signed_task}/rescores"),
    "getRescore": lambda w: Call("GET", f"/api/review-tasks/{w.signed_task}/rescores/1"),
    "startEvaluationVersion": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.versioned_task}/evaluation-versions",
        {"reason": "Measured again on A1"},
    ),
    "changeReviewTask": lambda w: Call("PATCH", f"/api/review-tasks/{w.task}", {"name": "Renamed"}),
    "withdrawReviewTask": lambda w: Call("POST", f"/api/review-tasks/{w.signed_task}/withdraw"),
    "restoreReviewTask": lambda w: Call("POST", f"/api/review-tasks/{w.signed_task}/restore"),
    "setTaskReportLayout": lambda w: Call(
        "PUT", f"/api/review-tasks/{w.task}/report-layout", {"blocks": []}
    ),
    "addTaskReviewer": lambda w: Call(
        "POST", f"/api/review-tasks/{w.add_task}/reviewers", {"user_id": str(w.lead)}
    ),
    "getReviewTaskDeletion": lambda w: Call("GET", f"/api/review-tasks/{w.task}/deletion"),
    "deleteReviewTask": lambda w: Call("DELETE", f"/api/review-tasks/{w.doomed_task}"),
    "removeTaskReviewer": lambda w: Call(
        "DELETE", f"/api/review-tasks/{w.remove_reviewer_task}/reviewers/{w.deputy}"
    ),
    "addTaskSlides": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.add_slides_task}/slides",
        {
            "slide_ids": [str(w.added_slide)],
            "result_sets": [
                {"slide_id": str(w.added_slide), "result_set_id": str(w.added_result_set)}
            ],
        },
    ),
    "removeTaskSlide": lambda w: Call(
        "DELETE", f"/api/review-tasks/{w.remove_slide_task}/slides/{w.removable_slide}"
    ),
    "reorderTaskSlides": lambda w: Call(
        "PUT",
        f"/api/review-tasks/{w.reorder_task}/slide-order",
        {"slide_ids": [str(w.reorder_second_slide), str(w.remove_task_first_slide)]},
    ),
    "listMyFinishedTasks": lambda w: Call("GET", "/api/me/finished-tasks"),
    "inviteTaskReviewer": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.add_task}/invitations",
        {"email": f"{uuid.uuid4().hex[:8]}@example.test"},
    ),
    "nudgeReviewer": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.task}/nudges",
        {"user_id": str(w.lead), "message": "Could you fit this in?"},
    ),
    "cancelNudge": lambda w: Call("DELETE", f"/api/review-tasks/{w.task}/nudges/{w.nudge}"),
    "reassignSlides": lambda w: Call(
        "POST",
        f"/api/review-tasks/{w.reassign_task}/reassignments",
        {"from_user_id": str(w.colleague), "to_user_id": str(w.lead)},
    ),
    "undoReassignment": lambda w: Call(
        "DELETE", f"/api/review-tasks/{w.undo_task}/reassignments/{w.reassignment}"
    ),
    "createFolder": lambda w: Call(
        "POST", f"/api/projects/{w.project}/folders", {"name": f"PM-{uuid.uuid4().hex[:8]}"}
    ),
    "renameFolder": lambda w: Call(
        "PATCH",
        f"/api/projects/{w.project}/folders/{seeded(w, 'rename-folder')}",
        {"name": f"RN-{uuid.uuid4().hex[:8]}"},
    ),
    "deleteFolder": lambda w: Call(
        "DELETE", f"/api/projects/{w.project}/folders/{seeded(w, 'doomed-folder')}"
    ),
    "orderFolders": lambda w: Call(
        "PUT", f"/api/projects/{w.project}/folders/order", {"folder_ids": []}
    ),
    "setFolderStart": lambda w: Call(
        "PUT",
        f"/api/projects/{w.project}/folders/{w.case}/start",
        {"starts_collapsed": True},
    ),
    "changeSlideDetails": lambda w: Call("PATCH", f"/api/slides/{w.slide}", {"stain": "PAS"}),
    "previewSlideDeletion": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/slides/deletion-check",
        {"slide_ids": [str(seeded(w, "move-slide"))]},
    ),
    "deleteSlides": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/slides/delete",
        {"slide_ids": [str(seeded(w, "delete-slide"))]},
    ),
    "previewSlideMove": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/slides/move-check",
        {
            "slide_ids": [str(seeded(w, "project-move-check-slide"))],
            "target_project_id": str(seeded(w, "copy-target")),
        },
    ),
    "moveSlides": lambda w: Call(
        "POST",
        f"/api/projects/{w.project}/slides/move",
        {
            "slide_ids": [str(seeded(w, "project-move-slide"))],
            "target_project_id": str(seeded(w, "copy-target")),
        },
    ),
    "restoreSlides": lambda w: Call(
        "POST", f"/api/projects/{w.project}/slides/restore", {"slide_ids": [str(w.slide)]}
    ),
    "listDeletedSlides": lambda w: Call("GET", f"/api/projects/{w.project}/slides/deleted"),
    "moveSlide": lambda w: Call(
        "POST",
        f"/api/slides/{seeded(w, 'move-slide')}/move",
        {
            "folder_id": str(seeded(w, "report-fresh")),
            "reason": "Barcode read against the wrong folder",
        },
    ),
    "copySlides": lambda w: Call(
        "POST",
        f"/api/projects/{seeded(w, 'copy-target')}/slide-copies",
        {"slide_ids": [str(seeded(w, "copy-slide"))]},
    ),
    "reorderFolderSlides": lambda w: Call(
        "PUT", f"/api/projects/{w.project}/folders/{w.case}/slide-order", {"slide_ids": []}
    ),
    "listAvailability": lambda _: Call("GET", "/api/tenant/availability"),
    "listReviewerWorkload": lambda _: Call("GET", "/api/tenant/workload"),
    "updateSessionPolicy": lambda _: Call(
        "PUT", "/api/tenant/session-policy", {"idle_lock_minutes": 15, "session_hours": 12}
    ),
    "listInvitations": lambda _: Call("GET", "/api/tenant/invitations"),
    "createInvitation": lambda _: Call(
        "POST",
        "/api/tenant/invitations",
        {"email": f"{uuid.uuid4().hex[:8]}@example.test", "role": "researcher"},
    ),
    "revokeInvitation": lambda w: Call("DELETE", f"/api/tenant/invitations/{w.invitations.pop()}"),
    "resendInvitation": lambda w: Call(
        "POST", f"/api/tenant/invitations/{w.invitations.pop()}/resend"
    ),
    "listServiceAccounts": lambda _: Call("GET", "/api/tenant/service-accounts"),
    "createServiceAccount": lambda _: Call(
        "POST",
        "/api/tenant/service-accounts",
        {"name": f"LIS {uuid.uuid4().hex[:8]}", "scopes": ["edit-projects"]},
    ),
    "issueApiToken": lambda w: Call("POST", f"/api/tenant/service-accounts/{w.account}/tokens", {}),
    "revokeApiToken": lambda w: Call(
        "DELETE", f"/api/tenant/service-accounts/{w.account}/tokens/{w.token}"
    ),
    "disableServiceAccount": lambda w: Call(
        "POST", f"/api/tenant/service-accounts/{w.spare_account}/disable"
    ),
    "listAuditEvents": lambda _: Call("GET", "/api/tenant/audit-events"),
    "exportAuditEvents": lambda _: Call("GET", "/api/tenant/audit-events/export"),
    "listAuditSigningKeys": lambda _: Call("GET", "/api/tenant/audit-events/signing-keys"),
    "listTenantMembers": lambda _: Call("GET", "/api/tenant/members"),
    "listMemberActivity": lambda _: Call("GET", "/api/tenant/members/activity"),
    "changeMemberRole": lambda w: Call(
        "PUT", f"/api/tenant/members/{w.colleague}/role", {"role": "reviewer"}
    ),
    "switchToTourRole": lambda _: Call("POST", "/api/tour/role-switch", {"account": "reviewer-a"}),
    "setMemberAdminRights": lambda w: Call(
        "PUT", f"/api/tenant/members/{w.deputy}/admin-rights", {"admin_rights": True}
    ),
    "getMemberOpenWork": lambda w: Call("GET", f"/api/tenant/members/{w.leaver}/open-work"),
    "deactivateMember": lambda w: Call("POST", f"/api/tenant/members/{w.leaver}/deactivation", {}),
    "cancelMemberDeactivation": lambda w: Call(
        "DELETE", f"/api/tenant/members/{w.scheduled_leaver}/deactivation"
    ),
    "listWorkspaceAccessRequests": lambda _: Call("GET", "/api/tenant/access-requests"),
    "approveWorkspaceAccessRequest": lambda w: Call(
        "POST", f"/api/tenant/access-requests/{seeded(w, 'access-request')}/approval"
    ),
    "declineWorkspaceAccessRequest": lambda w: Call(
        "DELETE", f"/api/tenant/access-requests/{seeded(w, 'declined-access-request')}"
    ),
}
PLACEHOLDER = Workspace(
    uuid.uuid4(),
    {},
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    "",
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    [uuid.uuid4()],
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
    uuid.uuid4(),
)
STUDY_ANSWERS_GZ = base64.b64encode(gzip.compress(b'{"participant": "P-MTRX"}')).decode()
STUDY_EVENTS_GZ = base64.b64encode(gzip.compress(b"[]")).decode()
MEMBER_CALLS: dict[str, Callable[[Workspace], Call]] = {
    "listAnnouncements": lambda _: Call("GET", "/api/announcements"),
    "listSiteValidations": lambda _: Call("GET", "/api/site-validations"),
    "listModelTiers": lambda _: Call("GET", "/api/tenant/model-tiers"),
    "listModelVisibility": lambda _: Call("GET", "/api/tenant/hidden-models"),
    "listRegisteredModels": lambda _: Call("GET", "/api/model-registry"),
    "getRegisteredModel": lambda _: Call("GET", "/api/model-registry/hovernet/v0.9"),
    "getMyHome": lambda _: Call("GET", "/api/me/home"),
    "listMyJobs": lambda _: Call("GET", "/api/me/jobs"),
    "listTeamWorkload": lambda _: Call("GET", "/api/me/team"),
    "getMyChecklist": lambda _: Call("GET", "/api/me/checklist"),
    "getCurrentTenant": lambda _: Call("GET", "/api/tenant"),
    "listTaxonomyTemplates": lambda _: Call("GET", "/api/taxonomy-templates"),
    "getOpinionFormTemplate": lambda _: Call("GET", "/api/opinion-form-template"),
    "getResultsSchema": lambda _: Call("GET", "/api/result-formats/parfocal-json/schema"),
    "getResultsTemplate": lambda _: Call("GET", "/api/result-formats/parfocal-json/template"),
    "validateResultsFile": lambda _: Call(
        "POST", "/api/result-formats/parfocal-json/validate", {"content": "{}"}
    ),
    "listNotificationPreferences": lambda _: Call("GET", "/api/me/notification-preferences"),
    "getMySettingLayers": lambda _: Call("GET", "/api/me/setting-layers"),
    "setMySettingLayers": lambda _: Call(
        "PUT", "/api/me/setting-layers", {"values": {"density": "compact"}}
    ),
    "setNotificationPreferences": lambda _: Call(
        "PUT",
        "/api/me/notification-preferences",
        {"preferences": [{"kind": "reply", "in_app": True, "email": False, "realtime": True}]},
    ),
    "listNotifications": lambda _: Call("GET", "/api/me/notifications?read=false"),
    "getNotificationCounts": lambda _: Call("GET", "/api/me/notifications/counts"),
    "markNotificationsRead": lambda _: Call(
        "POST", "/api/me/notifications/read", {"ids": [str(uuid.uuid4())]}
    ),
    "listNotificationMutes": lambda _: Call("GET", "/api/me/notification-mutes"),
    "unmuteNotifications": lambda w: Call(
        "DELETE", f"/api/me/notification-mutes/project/{w.project}"
    ),
    "getSessionPolicy": lambda _: Call("GET", "/api/tenant/session-policy"),
    "getMyAvailability": lambda _: Call("GET", "/api/me/availability"),
    "setMyAvailability": lambda _: Call("PUT", "/api/me/availability", {"status": "available"}),
    "sendFeedback": lambda _: Call(
        "POST", "/api/feedback", {"text": "Matrix feedback", "route": "/my-work"}
    ),
    "recordTimingEvents": lambda _: Call(
        "POST",
        "/api/me/timing-events",
        {"events": [{"name": "cell_review_timed", "duration_ms": 10}]},
    ),
    "saveStudySession": lambda _: Call(
        "PUT",
        f"/api/me/study-sessions/matrix-{uuid.uuid4().hex}",
        {"participant": "P-MTRX", "round": 1, "answers_gz": STUDY_ANSWERS_GZ},
    ),
    "saveStudyTracePart": lambda _: Call(
        "PUT",
        f"/api/me/study-sessions/matrix-{uuid.uuid4().hex}/trace/1",
        {"events_gz": STUDY_EVENTS_GZ},
    ),
}


@cache
def operations() -> dict[str, dict[str, Any]]:
    schema = openapi_schema()
    return {
        operation["operationId"]: operation
        for path in schema["paths"].values()
        for operation in path.values()
    }


@cache
def guarded_operations() -> dict[str, Permission]:
    return {
        name: Permission(operation["x-permission"])
        for name, operation in operations().items()
        if "x-permission" in operation
    }


WRITES = {
    name
    for name, call in GUARDED_CALLS.items()
    if call(replace(PLACEHOLDER, invitations=[uuid.uuid4()])).method != "GET"
} - {"offerStudyTemplate", "requestProjectAccess"} | {"listTemplateOffers"}


def writes() -> set[str]:
    return {name for name, operation in operations().items() if operation.get("x-permission-write")}


ADMIN_READS = {
    "getAdminOverview",
    "getStorageUsage",
    "getSecuritySettings",
    "listWebhooks",
    "listAiModels",
    "getLabModelConnection",
    "getLabModel",
    "getProjectWebhook",
    "listEventTargets",
    "listEventDeliveries",
    "getRetentionPolicy",
    "listLegalHolds",
    "getAiUsage",
    "getJoinSettings",
    "listServiceAccounts",
    "getSecurityContact",
}

VIEW_ONLY_READS = {"listImportSources", "getAiCorrections", "getTaskTiming"}


def admin_reads() -> set[str]:
    return {name for name, operation in operations().items() if operation.get("x-permission-admin")}


def test_admin_rights_gate_every_admin_read() -> None:
    assert admin_reads() == ADMIN_READS
    assert not ADMIN_READS & WRITES
    setup = {Permission.WORKSPACE_SETTINGS.value, Permission.INTEGRATIONS.value}
    guarded = guarded_operations()
    setup_reads = {name for name, permission in guarded.items() if permission in setup} - WRITES
    assert setup_reads == ADMIN_READS | VIEW_ONLY_READS


def test_the_matrix_covers_every_permission_for_every_role() -> None:
    assert set(COLUMNS) == set(Role) == {Role.RESEARCHER, Role.REVIEWER, Role.STUDY_PARTICIPANT}
    assert set(MATRIX) == set(Permission)
    for grants in MATRIX.values():
        assert set(grants) == set(Role)
    assert set(Grant) == {Grant.ALL, Grant.ASSIGNED, Grant.VIEW_ONLY, Grant.NONE}


STUDY_PARTICIPANT_CLOSED = {
    "setProjectMember",
    "removeProjectMember",
    "createProject",
    "createSampleProject",
    "requestProjectAccess",
    "offerStudyTemplate",
    "deleteProject",
    "inviteTaskReviewer",
    "listAiRuns",
    "exportAiRuns",
    "renameAiRun",
    "acceptInvitation",
    "joinWorkspace",
    "askToJoinWorkspace",
    "createMyWorkspace",
    "startPasskeyRegistration",
    "savePasskey",
}


def test_a_study_participant_never_holds_more_than_a_researcher() -> None:
    for permission in Permission:
        participant = grant_for(Role.STUDY_PARTICIPANT, permission)
        assert grant_for(Role.STUDY_PARTICIPANT, permission, admin_rights=True) is participant
        researcher = grant_for(Role.RESEARCHER, permission)
        if researcher in NARROWING:
            assert NARROWING.index(participant) <= NARROWING.index(researcher), permission
        else:
            assert participant is Grant.NONE, permission
    refused = {p for p in Permission if grant_for(Role.STUDY_PARTICIPANT, p) is Grant.NONE}
    assert refused == {
        Permission.MANAGE_PEOPLE,
        Permission.AUDIT_LOG,
        Permission.DEVELOPER_MODE,
        Permission.RUN_MODELS,
        Permission.WORKSPACE_SETTINGS,
        Permission.INTEGRATIONS,
    }


def test_the_routes_closed_to_study_participants_are_marked() -> None:
    marked = {
        name
        for name, operation in operations().items()
        if operation.get(NOT_FOR_STUDY_PARTICIPANTS_MARK)
    }
    assert marked == STUDY_PARTICIPANT_CLOSED


def test_no_draft_assigns_the_study_participant_role() -> None:
    with pytest.raises(ValueError, match="study join link"):
        RoleChange(role=Role.STUDY_PARTICIPANT)
    with pytest.raises(ValueError, match="study join link"):
        InvitationDraft(email="someone@example.org", role=Role.STUDY_PARTICIPANT)


def test_retention_and_legal_holds_check_one_permission() -> None:
    guarded = guarded_operations()
    retention = (
        "getRetentionPolicy",
        "setRetentionPolicy",
        "listLegalHolds",
        "placeLegalHold",
        "releaseLegalHold",
    )
    assert {guarded[name] for name in retention} == {Permission.WORKSPACE_SETTINGS.value}
    assert {"setRetentionPolicy", "placeLegalHold", "releaseLegalHold"} <= WRITES


def test_admin_rights_add_only_the_setup_permissions() -> None:
    assert {
        Permission.MANAGE_PEOPLE,
        Permission.WORKSPACE_SETTINGS,
        Permission.INTEGRATIONS,
        Permission.REPORT_TEMPLATES,
        Permission.AUDIT_LOG,
    } == ADMIN_RIGHTS
    for permission in Permission:
        plain = grant_for(Role.RESEARCHER, permission)
        held = grant_for(Role.RESEARCHER, permission, admin_rights=True)
        assert held is (Grant.ALL if permission in ADMIN_RIGHTS else plain)
        assert grant_for(Role.REVIEWER, permission, admin_rights=True) is grant_for(
            Role.REVIEWER, permission
        )


def test_admin_rights_add_no_access_to_project_data() -> None:
    for permission in (
        Permission.SEE_SLIDES,
        Permission.EDIT_PROJECTS,
        Permission.UPLOAD_SLIDES,
        Permission.MOVE_SLIDES,
        Permission.REVIEW,
    ):
        assert permission not in ADMIN_RIGHTS


def test_the_permission_page_is_current() -> None:
    assert Path(DOC_PATH).read_text() == render()


def test_the_web_permission_matrix_is_current() -> None:
    assert Path(WEB_MATRIX_PATH).read_text() == render_web_matrix()


def test_every_operation_declares_a_permission_or_why_it_is_open() -> None:
    every = operations()
    guarded = guarded_operations()
    assert set(every) == set(guarded) | set(OPEN_OPERATIONS)
    assert not set(guarded) & set(OPEN_OPERATIONS)
    assert set(guarded) == set(GUARDED_CALLS)
    assert writes() == WRITES
    served = {route.operation for route in route_access(create_app(PLACEHOLDER_SETTINGS))}
    assert served == set(every) | set(HIDDEN_ROUTES)
    member_open = {name for name, reason in OPEN_OPERATIONS.items() if reason == "member"}
    assert member_open == set(MEMBER_CALLS)


async def add_person(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    subject: str,
    role: Role,
    *,
    admin_rights: bool = False,
) -> uuid.UUID:
    user_id = await connection.scalar(
        insert(users)
        .values(subject=subject, display_name=subject, initials="PP", avatar_colour=1)
        .returning(users.c.id)
    )
    assert isinstance(user_id, uuid.UUID)
    await connection.execute(
        insert(memberships).values(
            tenant_id=tenant_id, user_id=user_id, role=role, admin_rights=admin_rights
        )
    )
    return user_id


async def seed_annotation(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
    number: int,
) -> uuid.UUID:
    annotation_id = await connection.scalar(
        insert(annotations)
        .values(
            tenant_id=tenant_id,
            project_id=project_id,
            slide_id=slide_id,
            kind="roi",
            number=number,
            geometry=func.ST_GeomFromText("POLYGON((0 0,9 0,9 9,0 9,0 0))", 0),
        )
        .returning(annotations.c.id)
    )
    assert isinstance(annotation_id, uuid.UUID)
    return annotation_id


async def seed_count_task(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
    result_set_id: uuid.UUID,
    user_id: uuid.UUID,
    number: int,
    way: str,
    submitted: bool,
) -> tuple[uuid.UUID, list[uuid.UUID]]:
    task_id = await connection.scalar(
        insert(review_tasks)
        .values(
            tenant_id=tenant_id,
            project_id=project_id,
            number=number,
            name="Seeded counting task",
            kind="count",
            count_settings={"way": way, "cutoff": 0.2, "undefined": 0.03},
            split="everyone",
            scope="whole-slide",
            opinion_form_version=1,
            start_mode="viewer",
        )
        .returning(review_tasks.c.id)
    )
    assert isinstance(task_id, uuid.UUID)
    on_slide = {"tenant_id": tenant_id, "task_id": task_id, "slide_id": slide_id}
    now = func.now() if submitted else None
    await connection.execute(
        insert(review_task_slides).values(
            **on_slide,
            project_id=project_id,
            position=0,
            kind="count",
            result_set_id=result_set_id,
        )
    )
    await connection.execute(
        insert(review_assignments).values(**on_slide, user_id=user_id, submitted_at=now)
    )
    count_rules = {"cutoffs": [0.2], "undefined": 0.03}
    first: dict[str, Any] = {
        "revision": 0,
        "rules": count_rules,
        "marks": {},
        "edits": [],
        "not_countable": None,
    }
    count_id = await connection.scalar(
        insert(stain_counts)
        .values(
            **on_slide,
            result_set_id=result_set_id,
            owner_user_id=user_id if way == "own" else None,
            revision=0,
            rules=count_rules,
            locked_at=now,
            first_submitted=first if submitted else None,
        )
        .returning(stain_counts.c.id)
    )
    edits = await connection.scalars(
        insert(stain_edits).returning(stain_edits.c.id),
        [
            {
                "tenant_id": tenant_id,
                "count_id": count_id,
                "kind": "add",
                "outline": [1.0, 1.0, 5.0, 1.0, 5.0, 5.0],
                "hides": [],
                "state": "positive",
            }
            for _ in range(2)
        ],
    )
    return task_id, list(edits)


async def seed_annotate_task(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
    result_set_id: uuid.UUID,
    user_id: uuid.UUID,
    number: int = 90,
) -> tuple[uuid.UUID, uuid.UUID, uuid.UUID]:
    task_id = await connection.scalar(
        insert(review_tasks)
        .values(
            tenant_id=tenant_id,
            project_id=project_id,
            number=number,
            name="Seeded annotate task",
            kind="annotate",
            class_snapshot=[],
            split="everyone",
            scope="whole-slide",
            opinion_form_version=1,
            start_mode="guided",
        )
        .returning(review_tasks.c.id)
    )
    assert isinstance(task_id, uuid.UUID)
    await connection.execute(
        insert(review_task_slides).values(
            tenant_id=tenant_id,
            project_id=project_id,
            task_id=task_id,
            slide_id=slide_id,
            position=0,
            kind="annotate",
            result_set_id=result_set_id,
        )
    )
    await connection.execute(
        insert(review_assignments).values(
            tenant_id=tenant_id,
            task_id=task_id,
            slide_id=slide_id,
            user_id=user_id,
            submitted_at=None if number == 90 else func.now(),
        )
    )
    kept, doomed = [
        await connection.scalar(
            insert(annotations)
            .values(
                tenant_id=tenant_id,
                project_id=project_id,
                slide_id=slide_id,
                task_id=task_id,
                kind="region",
                number=object_number,
                geometry=func.ST_GeomFromText("POLYGON((0 0,9 0,9 9,0 9,0 0))", 0),
                created_by_user_id=user_id,
            )
            .returning(annotations.c.id)
        )
        for object_number in (number * 2 - 90, number * 2 - 89)
    ]
    assert isinstance(kept, uuid.UUID)
    assert isinstance(doomed, uuid.UUID)
    await connection.execute(
        insert(annotations).values(
            tenant_id=tenant_id,
            project_id=project_id,
            slide_id=slide_id,
            task_id=task_id,
            kind="region",
            number=5000 + number,
            geometry=func.ST_GeomFromText("POLYGON((0 0,9 0,9 9,0 9,0 0))", 0),
            origin="ai-confirmed",
            source_number=3,
            created_by_user_id=user_id,
        )
    )
    return task_id, kept, doomed


async def seed_thread(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    task_id: uuid.UUID | None,
    slide_id: uuid.UUID,
    user_id: uuid.UUID,
) -> uuid.UUID:
    thread_id = await connection.scalar(
        insert(threads)
        .values(
            tenant_id=tenant_id,
            project_id=project_id,
            task_id=task_id,
            slide_id=slide_id,
            title="Matrix thread",
            anchor_kind="point",
            geometry={"type": "Point", "coordinates": [1, 2]},
            created_by_user_id=user_id,
        )
        .returning(threads.c.id)
    )
    assert isinstance(thread_id, uuid.UUID)
    await connection.execute(
        insert(thread_messages).values(
            tenant_id=tenant_id, thread_id=thread_id, user_id=user_id, body="Matrix message"
        )
    )
    return thread_id


async def seed_task(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
    result_set_id: uuid.UUID,
    user_id: uuid.UUID,
    number: int,
    *,
    signed: bool,
    hidden: bool = False,
    submitted: bool = True,
    first_read: bool = False,
) -> uuid.UUID:
    task_id = await connection.scalar(
        insert(review_tasks)
        .values(
            tenant_id=tenant_id,
            project_id=project_id,
            number=number,
            name=f"Seeded task {number}",
            split="everyone",
            scope="all-regions",
            opinion_form_version=1,
            start_mode="guided",
            ai_hidden_first_read=hidden,
            signed_off_at=func.now() if signed else None,
        )
        .returning(review_tasks.c.id)
    )
    assert isinstance(task_id, uuid.UUID)
    await connection.execute(
        insert(review_task_slides).values(
            tenant_id=tenant_id,
            project_id=project_id,
            task_id=task_id,
            slide_id=slide_id,
            position=0,
            result_set_id=result_set_id,
        )
    )
    await connection.execute(
        insert(review_assignments).values(
            tenant_id=tenant_id,
            task_id=task_id,
            slide_id=slide_id,
            user_id=user_id,
            submitted_at=func.now() if submitted else None,
            first_read_at=func.now() if first_read else None,
            first_read={"form_version": 1, "answers": {}, "added": []} if first_read else None,
        )
    )
    return task_id


async def seed_offers(
    connection: AsyncConnection, tenant_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[uuid.UUID, uuid.UUID]:
    made = [
        await connection.scalar(
            insert(template_offers)
            .values(
                tenant_id=tenant_id,
                offered_by_user_id=user_id,
                name=f"Matrix offer {number}",
                study_kind="regions",
                blocks=[{"kind": "text", "title": "Methods"}],
                format={},
                presets={"objects_to_check": {"kind": "all-regions"}},
            )
            .returning(template_offers.c.id)
        )
        for number in (1, 2)
    ]
    accepted, declined = [uuid.UUID(str(made_id)) for made_id in made]
    return accepted, declined


async def seed_presets(
    connection: AsyncConnection, tenant_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[uuid.UUID, uuid.UUID]:
    made = [
        await connection.scalar(
            insert(display_presets)
            .values(tenant_id=tenant_id, user_id=user_id, name=name, settings={})
            .returning(display_presets.c.id)
        )
        for name in ("Matrix kept", "Matrix doomed")
    ]
    kept, doomed = [uuid.UUID(str(made_id)) for made_id in made]
    return kept, doomed


async def seed(database: str, lead: Seat = RESEARCHER, presets_for: Seat = RESEARCHER) -> Workspace:
    engine = create_async_engine(async_database_url(with_database(OWNER_URL, database)))
    slug = f"perm-{uuid.uuid4().hex[:10]}"
    try:
        async with engine.begin() as connection:
            organisation_id = await connection.scalar(
                insert(organisations).values(slug=slug, name=slug).returning(organisations.c.id)
            )
            tenant_id = await connection.scalar(
                insert(tenants)
                .values(
                    organisation_id=organisation_id,
                    slug=slug,
                    name=slug,
                    kind="diagnostic",
                    region="eu",
                    plan="pilot",
                )
                .returning(tenants.c.id)
            )
            assert isinstance(tenant_id, uuid.UUID)
            people = {
                seat: await add_person(
                    connection,
                    tenant_id,
                    f"{slug}-{seat}",
                    seat.role,
                    admin_rights=seat.admin_rights,
                )
                for seat in SEATS
            }
            colleague = await add_person(connection, tenant_id, f"{slug}-colleague", Role.REVIEWER)
            deputy = await add_person(connection, tenant_id, f"{slug}-deputy", Role.RESEARCHER)
            leaver = await add_person(connection, tenant_id, f"{slug}-leaver", Role.REVIEWER)
            scheduled_leaver = await add_person(
                connection, tenant_id, f"{slug}-scheduled-leaver", Role.REVIEWER
            )
            await connection.execute(
                update(memberships)
                .where(memberships.c.user_id == scheduled_leaver)
                .values(deactivates_on=date(2099, 1, 1))
            )
            adjudicator = await add_person(
                connection, tenant_id, f"{slug}-adjudicator", Role.REVIEWER
            )
            await connection.execute(
                insert(study_sessions),
                [
                    {
                        "tenant_id": tenant_id,
                        "session_key": key,
                        "participant": participant,
                        "round": 1,
                        "answers": {},
                    }
                    for key, participant in (
                        ("matrix-session", "P-MTRX"),
                        ("matrix-dry-run", "P-DRY"),
                    )
                ],
            )
            account, spare_account = [
                await connection.scalar(
                    insert(service_accounts)
                    .values(tenant_id=tenant_id, name=name, scopes=["edit-projects"])
                    .returning(service_accounts.c.id)
                )
                for name in ("Permission check", "Spare")
            ]
            token = await connection.scalar(
                insert(api_tokens)
                .values(
                    tenant_id=tenant_id,
                    service_account_id=account,
                    token_hash=uuid.uuid4().bytes,
                    expires_at=func.now(),
                )
                .returning(api_tokens.c.id)
            )
            pending = [
                await connection.scalar(
                    insert(invitations)
                    .values(
                        tenant_id=tenant_id,
                        email=f"pending-{index}@example.test",
                        role="researcher",
                        token_hash=uuid.uuid4().bytes,
                        expires_at=func.now(),
                    )
                    .returning(invitations.c.id)
                )
                for index in range(2 * len(SEATS))
            ]
            case = await seed_folder(connection, tenant_id)
            spare_project = await seed_project(connection, tenant_id)
            await connection.execute(
                insert(workspace_settings).values(
                    tenant_id=tenant_id, security_contact="security@example.test"
                )
            )
            sample_project = await seed_project(connection, tenant_id)
            await connection.execute(
                update(projects)
                .where(projects.c.id == sample_project)
                .values(sample=True, name=SAMPLE_NAME)
            )
            outside_project = await seed_project(connection, tenant_id)
            project_class = await connection.scalar(
                insert(project_classes)
                .values(
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    key=1,
                    name="Tumor",
                    colour="#f87171",
                )
                .returning(project_classes.c.id)
            )
            assert isinstance(project_class, uuid.UUID)
            job = await enqueue(connection, INGEST, tenant_id, case.project_id)
            annotation, doomed_annotation, deleted_annotation = [
                await seed_annotation(
                    connection, tenant_id, case.project_id, case.loose_slide_id, n
                )
                for n in (1, 2, 3)
            ]
            result_set, doomed_result_set = [
                await connection.scalar(
                    insert(result_sets)
                    .values(
                        tenant_id=tenant_id,
                        project_id=case.project_id,
                        slide_id=case.loose_slide_id,
                        name=name,
                        source="import",
                    )
                    .returning(result_sets.c.id)
                )
                for name in ("Matrix set", "Doomed set")
            ]
            assert result_set is not None
            await connection.execute(
                insert(result_objects),
                [
                    {
                        "tenant_id": tenant_id,
                        "result_set_id": result_set,
                        "kind": "region",
                        "number": number,
                        "geometry": "SRID=0;POLYGON((0 0,9 0,9 9,0 9,0 0))",
                    }
                    for number in (1, 2, 3)
                ],
            )
            matrix_cells = build_cells(
                tenant_id,
                case.loose_slide_id,
                result_set,
                [Cell(1, [0, 0, 9, 0, 9, 9, 0, 9], 0, 100)],
                1,
            )
            await connection.execute(
                insert(stain_measurements).values(
                    tenant_id=tenant_id, result_set_id=result_set, status="ready", measured=1
                )
            )
            await connection.execute(
                insert(result_chunks),
                [
                    {
                        "tenant_id": tenant_id,
                        "result_set_id": result_set,
                        "chunk": entry.chunk,
                        "x": entry.x,
                        "y": entry.y,
                        "width": entry.width,
                        "height": entry.height,
                        "cell_count": entry.cell_count,
                        "vertex_count": entry.vertex_count,
                        "object_key": entry.object_key,
                    }
                    for entry in matrix_cells.entries
                ],
            )
            await connection.execute(
                update(result_sets).where(result_sets.c.id == result_set).values(cell_count=1)
            )
            await connection.execute(
                update(result_sets)
                .where(result_sets.c.id.in_([result_set, doomed_result_set]))
                .values(status="ready", region_count=1)
            )
            task = await connection.scalar(
                insert(review_tasks)
                .values(
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    number=1,
                    name="Seeded task",
                    split="everyone",
                    scope="all-regions",
                    opinion_form_version=1,
                    start_mode="guided",
                )
                .returning(review_tasks.c.id)
            )
            await connection.execute(
                insert(review_task_slides).values(
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    task_id=task,
                    slide_id=case.loose_slide_id,
                    position=0,
                    result_set_id=result_set,
                )
            )
            await connection.execute(
                insert(review_assignments).values(
                    tenant_id=tenant_id,
                    task_id=task,
                    slide_id=case.loose_slide_id,
                    user_id=people[lead],
                )
            )
            await connection.execute(
                insert(opinions).values(
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    task_id=task,
                    slide_id=case.loose_slide_id,
                    user_id=people[lead],
                    form_version=1,
                    answers={"acceptable": 4},
                )
            )
            assert isinstance(result_set, uuid.UUID)
            annotate_task, layer_object, doomed_layer_object = await seed_annotate_task(
                connection,
                tenant_id,
                case.project_id,
                case.loose_slide_id,
                result_set,
                people[lead],
            )
            count_tasks: dict[str, uuid.UUID] = {}
            count_edits: list[uuid.UUID] = []
            for number, (name, way) in enumerate(
                {
                    "own": "own",
                    "submitted": "together",
                    "to_submit": "together",
                    "open": "together",
                }.items(),
                start=801,
            ):
                count_tasks[name], count_edits = await seed_count_task(
                    connection,
                    tenant_id,
                    case.project_id,
                    case.loose_slide_id,
                    result_set,
                    people[lead],
                    number,
                    way,
                    name in {"own", "submitted"},
                )
            checked_annotate_task, ready_annotate_task = [
                (
                    await seed_annotate_task(
                        connection,
                        tenant_id,
                        case.project_id,
                        case.loose_slide_id,
                        result_set,
                        people[lead],
                        number,
                    )
                )[0]
                for number in (91, 92)
            ]
            signed_annotate_task, _, _ = await seed_annotate_task(
                connection,
                tenant_id,
                case.project_id,
                case.loose_slide_id,
                result_set,
                people[lead],
                93,
            )
            await connection.execute(
                update(review_task_slides)
                .where(review_task_slides.c.task_id == signed_annotate_task)
                .values(signed_off_at=func.now())
            )
            submitted_task, ready_task, signed_task, versioned_task = [
                await seed_task(
                    connection,
                    tenant_id,
                    case.project_id,
                    case.loose_slide_id,
                    result_set,
                    people[lead],
                    number,
                    signed=number in (4, 11),
                )
                for number in (2, 3, 4, 11)
            ]
            queued_task = await seed_task(
                connection,
                tenant_id,
                case.project_id,
                case.loose_slide_id,
                result_set,
                people[lead],
                5,
                signed=False,
            )
            hidden_task, first_read_task = [
                await seed_task(
                    connection,
                    tenant_id,
                    case.project_id,
                    case.loose_slide_id,
                    result_set,
                    people[lead],
                    number,
                    signed=False,
                    hidden=True,
                    submitted=False,
                    first_read=number == 7,
                )
                for number in (6, 7)
            ]
            reassign_task, undo_task, add_task = [
                await seed_task(
                    connection,
                    tenant_id,
                    case.project_id,
                    case.loose_slide_id,
                    result_set,
                    people[lead] if number == 9 else colleague,
                    number,
                    signed=False,
                    submitted=False,
                )
                for number in (8, 9, 10)
            ]
            reassignment = await connection.scalar(
                insert(task_reassignments)
                .values(
                    tenant_id=tenant_id,
                    task_id=undo_task,
                    from_user_id=colleague,
                    to_user_id=people[lead],
                    what="not-started",
                    slide_ids=[case.loose_slide_id],
                    kept_slide_ids=[],
                )
                .returning(task_reassignments.c.id)
            )
            doomed_task, remove_reviewer_task, add_slides_task = [
                await seed_task(
                    connection,
                    tenant_id,
                    case.project_id,
                    case.loose_slide_id,
                    result_set,
                    people[lead],
                    number,
                    signed=False,
                    submitted=False,
                )
                for number in (12, 13, 14)
            ]
            await connection.execute(
                insert(review_assignments).values(
                    tenant_id=tenant_id,
                    task_id=remove_reviewer_task,
                    slide_id=case.loose_slide_id,
                    user_id=deputy,
                )
            )
            remove_slide_task = await seed_task(
                connection,
                tenant_id,
                case.project_id,
                case.loose_slide_id,
                result_set,
                people[lead],
                15,
                signed=False,
                submitted=False,
            )
            removable_slide = uuid.uuid5(tenant_id, "removable-slide")
            await connection.execute(
                insert(slides).values(
                    id=removable_slide,
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    label="Matrix removable slide",
                )
            )
            await connection.execute(
                insert(review_task_slides).values(
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    task_id=remove_slide_task,
                    slide_id=removable_slide,
                    position=1,
                    result_set_id=result_set,
                )
            )
            await connection.execute(
                insert(review_assignments).values(
                    tenant_id=tenant_id,
                    task_id=remove_slide_task,
                    slide_id=removable_slide,
                    user_id=people[lead],
                )
            )
            reorder_task = await seed_task(
                connection,
                tenant_id,
                case.project_id,
                case.loose_slide_id,
                result_set,
                people[lead],
                16,
                signed=False,
                submitted=False,
            )
            reorder_second_slide = uuid.uuid5(tenant_id, "reorder-second-slide")
            await connection.execute(
                insert(slides).values(
                    id=reorder_second_slide,
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    label="Matrix reorder slide",
                )
            )
            await connection.execute(
                insert(review_task_slides).values(
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    task_id=reorder_task,
                    slide_id=reorder_second_slide,
                    position=1,
                    result_set_id=result_set,
                )
            )
            added_slide = case.slide_ids[0]
            added_result_set = await connection.scalar(
                insert(result_sets)
                .values(
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    slide_id=added_slide,
                    name="Added set",
                    source="import",
                    status="ready",
                )
                .returning(result_sets.c.id)
            )
            assert isinstance(added_result_set, uuid.UUID)
            nudge = await connection.scalar(
                insert(task_nudges)
                .values(tenant_id=tenant_id, task_id=task, user_id=people[lead])
                .returning(task_nudges.c.id)
            )
            thread, doomed_thread = [
                await seed_thread(
                    connection,
                    tenant_id,
                    case.project_id,
                    uuid.UUID(str(task)),
                    case.loose_slide_id,
                    people[lead],
                )
                for _ in range(2)
            ]
            slide_thread, doomed_slide_thread = [
                await seed_thread(
                    connection,
                    tenant_id,
                    case.project_id,
                    None,
                    case.loose_slide_id,
                    people[lead],
                )
                for _ in range(2)
            ]
            kept_preset, doomed_preset = await seed_presets(
                connection, tenant_id, people[presets_for]
            )
            accepted_offer, declined_offer = await seed_offers(connection, tenant_id, people[lead])
            report_link = await connection.scalar(
                insert(report_links)
                .values(
                    tenant_id=tenant_id,
                    task_id=task,
                    token_hash=uuid.uuid4().bytes,
                    expires_at=func.now(),
                )
                .returning(report_links.c.id)
            )
            assert isinstance(report_link, uuid.UUID)
            assert isinstance(reassignment, uuid.UUID)
            assert isinstance(nudge, uuid.UUID)
            await connection.execute(
                insert(review_decisions),
                [
                    {
                        "tenant_id": tenant_id,
                        "project_id": case.project_id,
                        "task_id": queued_task,
                        "slide_id": case.loose_slide_id,
                        "user_id": people[lead],
                        "kind": "region",
                        "number": number,
                        "value": "disagree",
                        "style": "certainty",
                        "answer": "1",
                        "reasons": ["not_class"],
                    }
                    for number in (1, 2, 3, 4, 10, 11, 12)
                ],
            )
            sends = [
                await connection.scalar(
                    insert(adjudications)
                    .values(
                        tenant_id=tenant_id,
                        task_id=queued_task,
                        adjudicator_user_id=people[presets_for],
                    )
                    .returning(adjudications.c.id)
                )
                for _ in (10, 11)
            ]
            await connection.execute(
                insert(adjudication_objects),
                [
                    {
                        "adjudication_id": send,
                        "tenant_id": tenant_id,
                        "task_id": queued_task,
                        "slide_id": case.loose_slide_id,
                        "kind": "region",
                        "number": number,
                    }
                    for send, number in zip(sends, (10, 11), strict=True)
                ],
            )
            declinable = sends[1]
            assert isinstance(declinable, uuid.UUID)
            await connection.execute(
                insert(review_edits),
                [
                    {
                        "tenant_id": tenant_id,
                        "project_id": case.project_id,
                        "task_id": queued_task,
                        "slide_id": case.loose_slide_id,
                        "user_id": people[lead],
                        "kind": "region",
                        "number": number,
                        "geometry": "SRID=0;POLYGON((0 0,8 0,8 8,0 8,0 0))",
                        "updated_at": datetime(2999, 1, 1, tzinfo=UTC),
                    }
                    for number in (2, 3)
                ],
            )
            await connection.execute(
                insert(review_edits).values(
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    task_id=queued_task,
                    slide_id=case.loose_slide_id,
                    user_id=people[lead],
                    kind="region",
                    number=12,
                    class_id=project_class,
                )
            )
            await connection.execute(
                insert(slide_counters).values(
                    tenant_id=tenant_id, slide_id=case.loose_slide_id, letter="R", last=3
                )
            )
            announcement = await connection.scalar(
                insert(announcements)
                .values(tenant_id=tenant_id, kind="change", text="Matrix announcement")
                .returning(announcements.c.id)
            )
            templates = await seed_built_ins(connection, tenant_id)
            legal_hold = await connection.scalar(
                insert(legal_holds)
                .values(tenant_id=tenant_id, project_id=spare_project, reason="Matrix hold")
                .returning(legal_holds.c.id)
            )
            await connection.execute(
                update(annotations)
                .where(annotations.c.id == deleted_annotation)
                .values(version=2, deleted_at=func.now())
            )
            await connection.execute(
                insert(project_members),
                [
                    {
                        "tenant_id": tenant_id,
                        "project_id": project,
                        "user_id": people[lead],
                        "role": "owner",
                    }
                    for project in (case.project_id, spare_project, sample_project)
                ]
                + [
                    {
                        "tenant_id": tenant_id,
                        "project_id": outside_project,
                        "user_id": deputy,
                        "role": "owner",
                    }
                ]
                + [
                    {
                        "tenant_id": tenant_id,
                        "project_id": case.project_id,
                        "user_id": user,
                        "role": role,
                    }
                    for user, role in (
                        (people[REVIEWER], "viewer"),
                        (colleague, "viewer"),
                        (adjudicator, "viewer"),
                    )
                ],
            )
            await seed_matrix_extras(
                connection, tenant_id, case.project_id, case.folder_id, people[lead], deputy
            )
            await connection.execute(
                insert(workspace_access_requests).values(
                    id=uuid.uuid5(tenant_id, "access-request"),
                    tenant_id=tenant_id,
                    user_id=colleague,
                )
            )
            await connection.execute(
                insert(workspace_access_requests).values(
                    id=uuid.uuid5(tenant_id, "declined-access-request"),
                    tenant_id=tenant_id,
                    user_id=adjudicator,
                )
            )
            await connection.execute(
                insert(lab_models).values(
                    id=uuid.uuid5(tenant_id, "lab-model"),
                    tenant_id=tenant_id,
                    name="seeded-lab-model",
                    version="v1",
                    address=LINK_SITE.url("/infer"),
                    sign_in="none",
                    tile_size=512,
                    magnification=40,
                    taxonomy="sentinel-node",
                    class_map=[{"sent": "a", "becomes": None}],
                    who_can_run="researchers",
                )
            )
            for source in ("import-source", "spare-import-source"):
                await connection.execute(
                    insert(import_sources).values(
                        id=uuid.uuid5(tenant_id, source),
                        tenant_id=tenant_id,
                        name=f"seeded-{source}",
                        kind="https",
                        address=LINK_SITE.url("/scans/"),
                        created_by_user_id=colleague,
                    )
                )
            await connection.execute(
                insert(source_watches).values(
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    source_id=uuid.uuid5(tenant_id, "import-source"),
                )
            )
            await connection.execute(
                insert(slides).values(
                    id=uuid.uuid5(tenant_id, "remote-slide"),
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    label="Matrix remote slide",
                    storage="remote",
                    source_id=uuid.uuid5(tenant_id, "import-source"),
                    remote_path="scan.svs",
                    file_bytes=11,
                    published_at=func.now(),
                )
            )
            hook_id = uuid.uuid5(tenant_id, "webhook")
            hook_keys = await ensure_keys(connection, TEST_KEYRING, tenant_id)
            await connection.execute(
                insert(project_webhooks).values(
                    id=hook_id,
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    hook_key=hook_id.hex,
                    secret_ciphertext=seal_field(
                        hook_keys, "project_webhooks", hook_id, "secret", "seeded-secret"
                    ),
                    old_secret_ciphertext=seal_field(
                        hook_keys, "project_webhooks", hook_id, "old_secret", "older-secret"
                    ),
                    created_by_user_id=colleague,
                )
            )
            for target in ("event-target", "spare-event-target"):
                target_id = uuid.uuid5(tenant_id, target)
                await connection.execute(
                    insert(event_targets).values(
                        id=target_id,
                        tenant_id=tenant_id,
                        project_id=case.project_id,
                        address=LINK_SITE.url("/events"),
                        events=["review-submitted"],
                        secret_ciphertext=seal_field(
                            hook_keys, "event_targets", target_id, "secret", "seeded"
                        ),
                    )
                )
            await connection.execute(
                insert(event_outbox).values(
                    id=uuid.uuid5(tenant_id, "failed-event"),
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    target_id=uuid.uuid5(tenant_id, "event-target"),
                    kind="review-submitted",
                    body={},
                    status="failed",
                )
            )
            await connection.execute(
                insert(lab_model_projects).values(
                    lab_model_id=uuid.uuid5(tenant_id, "lab-model"),
                    project_id=case.project_id,
                    tenant_id=tenant_id,
                )
            )
            queued_run, paused_run, failed_run, movable_run = await seed_runs(
                connection, tenant_id, case.project_id, case.loose_slide_id
            )
            await connection.execute(
                update(slides)
                .where(slides.c.id == case.loose_slide_id)
                .values(width=4096, height=2048)
            )
            painted_map = uuid.uuid5(tenant_id, "painted-map")
            await connection.execute(
                insert(painted_maps).values(
                    id=painted_map,
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    slide_id=case.loose_slide_id,
                    name="Matrix map",
                    cell=256,
                    tile_cells=16,
                    painted_cells=0,
                )
            )
            await connection.execute(
                insert(painted_map_versions).values(
                    tenant_id=tenant_id,
                    painted_map_id=painted_map,
                    version=1,
                    content=base64.b64decode(EMPTY_PAINTED_MAP),
                    painted_cells=0,
                )
            )
            doomed_painted_map = uuid.uuid5(tenant_id, "doomed-painted-map")
            await connection.execute(
                insert(painted_maps).values(
                    id=doomed_painted_map,
                    tenant_id=tenant_id,
                    project_id=case.project_id,
                    slide_id=uuid.uuid5(tenant_id, "painted-delete-slide"),
                    name="Matrix doomed map",
                    cell=256,
                    tile_cells=16,
                    painted_cells=0,
                )
            )
            async with httpx2.AsyncClient(timeout=30) as http:
                store = ObjectStore(TEST_STORAGE, http)
                await write_cells(ObjectResultStore(store), matrix_cells)
                stain_columns = [array("H", [9000])] * 3
                await ObjectResultStore(store).put(
                    stain_key(matrix_cells.prefix),
                    packed_stain(
                        1,
                        StainFacts((240, 240, 240), 0.5, 1, None),
                        stain_columns,
                    ),
                )
                heat_prefix = result_set_prefix(tenant_id, case.loose_slide_id, result_set)
                await ObjectResultStore(store).put(
                    f"{heat_prefix}heatmap.bin", gzip.compress(bytes(4))
                )
                await store.put_object(
                    f"{heat_prefix}heatmap.json",
                    json.dumps(
                        {
                            "width": 2,
                            "height": 2,
                            "level": 0,
                            "downsample": 1.0,
                            "mpp": None,
                            "tissue_share": None,
                        }
                    ).encode(),
                    "application/json",
                )
                await store.put_object(
                    f"{slide_prefix(tenant_id, case.loose_slide_id)}{THUMBNAIL_FILE}",
                    b"thumbnail",
                    "image/jpeg",
                )
                await store.put_object(
                    crop_key(tenant_id, case.loose_slide_id, 1), b"crop", "image/jpeg"
                )
                await store.put_object(
                    f"{slide_prefix(tenant_id, case.loose_slide_id)}{TISSUE_FILE}",
                    TissueMask(64, 20, np.ones((16, 32), dtype=bool), None).png(),
                    "image/png",
                )
                await store.put_object(
                    manifest_key(tenant_id, case.loose_slide_id),
                    EmbeddingManifest(
                        SERVER_ENCODER, 0, 1.0, 512, 4096, 2048, 8, 4, bitset(8, 4, {(0, 0)})
                    ).render(),
                    "application/json",
                )
                await store.put_object(
                    embedding_tile_key(tenant_id, case.loose_slide_id, 0, 0),
                    bytes(EMBEDDING_BYTES),
                    "application/octet-stream",
                )
                patch_job = await seed_patch_job(
                    connection, store, tenant_id, case.project_id, signed_annotate_task
                )
                uploads_made = [
                    await seed_upload(
                        connection,
                        store,
                        tenant_id,
                        case.project_id,
                        people[lead],
                        with_part=with_part,
                        kind=kind,
                    )
                    for with_part, kind in (
                        (False, "slide"),
                        (True, "slide"),
                        (False, "slide"),
                        (False, "result"),
                        (False, "result"),
                        (False, "result"),
                    )
                ]
                waiting: dict[str, list[object]] = {"problems": []}
                for finished, problems in ((uploads_made[4], waiting), (uploads_made[5], None)):
                    await connection.execute(
                        update(uploads)
                        .where(uploads.c.id == finished.id)
                        .values(status="completed", closed_at=func.now(), import_problems=problems)
                    )
        assert isinstance(tenant_id, uuid.UUID)
        assert isinstance(account, uuid.UUID)
        assert isinstance(token, uuid.UUID)
        assert isinstance(spare_account, uuid.UUID)
        assert isinstance(result_set, uuid.UUID)
        assert isinstance(doomed_result_set, uuid.UUID)
        assert isinstance(task, uuid.UUID)
        assert isinstance(announcement, uuid.UUID)
        assert isinstance(legal_hold, uuid.UUID)
        ids = [invitation for invitation in pending if isinstance(invitation, uuid.UUID)]
        return Workspace(
            tenant_id,
            people,
            colleague,
            deputy,
            people[lead],
            slug,
            account,
            token,
            spare_account,
            ids,
            case.folder_id,
            case.project_id,
            spare_project,
            sample_project,
            outside_project,
            project_class,
            job,
            case.loose_slide_id,
            annotation,
            doomed_annotation,
            deleted_annotation,
            result_set,
            doomed_result_set,
            task,
            submitted_task,
            ready_task,
            signed_task,
            versioned_task,
            queued_task,
            hidden_task,
            first_read_task,
            nudge,
            reassign_task,
            undo_task,
            reassignment,
            add_task,
            announcement,
            legal_hold,
            templates[BuiltInTemplate.DETECTION],
            templates[BuiltInTemplate.SEGMENTATION],
            queued_run,
            paused_run,
            failed_run,
            thread,
            doomed_thread,
            *uploads_made,
            display_preset=kept_preset,
            painted_map=painted_map,
            doomed_painted_map=doomed_painted_map,
            accepted_offer=accepted_offer,
            declined_offer=declined_offer,
            doomed_preset=doomed_preset,
            declinable=declinable,
            movable_run=movable_run,
            adjudicator=adjudicator,
            leaver=leaver,
            scheduled_leaver=scheduled_leaver,
            report_link=report_link,
            annotate_task=annotate_task,
            count_tasks=count_tasks,
            count_edits=count_edits,
            slide_thread=slide_thread,
            doomed_slide_thread=doomed_slide_thread,
            checked_annotate_task=checked_annotate_task,
            ready_annotate_task=ready_annotate_task,
            signed_annotate_task=signed_annotate_task,
            patch_job=patch_job,
            layer_object=layer_object,
            doomed_layer_object=doomed_layer_object,
            doomed_task=doomed_task,
            remove_reviewer_task=remove_reviewer_task,
            add_slides_task=add_slides_task,
            remove_slide_task=remove_slide_task,
            remove_task_first_slide=case.loose_slide_id,
            removable_slide=removable_slide,
            reorder_task=reorder_task,
            reorder_second_slide=reorder_second_slide,
            added_slide=added_slide,
            added_result_set=added_result_set,
        )
    finally:
        await engine.dispose()


async def seed_patch_job(
    connection: AsyncConnection,
    store: ObjectStore,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
) -> uuid.UUID:
    patch_job = await connection.scalar(
        insert(jobs)
        .values(
            tenant_id=tenant_id,
            project_id=project_id,
            kind=PATCH_KIND,
            status="done",
            input={"task_id": str(task_id), "level": 0, "tile_size": 512},
        )
        .returning(jobs.c.id)
    )
    assert isinstance(patch_job, uuid.UUID)
    patches = io.BytesIO()
    with zipfile.ZipFile(patches, "w") as archive:
        archive.writestr("index.csv", "tile,slide_id\n")
    await store.put_object(
        patch_export_key(tenant_id, patch_job), patches.getvalue(), "application/zip"
    )
    await seed_dataset_version(connection, store, tenant_id, project_id, task_id)
    return patch_job


async def seed_dataset_version(
    connection: AsyncConnection,
    store: ObjectStore,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
) -> None:
    version_id = uuid.uuid4()
    frozen = io.BytesIO()
    with zipfile.ZipFile(frozen, "w") as archive:
        archive.writestr("manifest.json", "{}")
    content = frozen.getvalue()
    key = dataset_version_key(tenant_id, task_id, version_id)
    await store.put_object(key, content, "application/zip")
    await connection.execute(
        insert(dataset_versions).values(
            id=version_id,
            tenant_id=tenant_id,
            project_id=project_id,
            task_id=task_id,
            number=1,
            filters=SEEDED_FILTERS,
            counts=seeded_counts(),
            object_key=key,
            sha256=hashlib.sha256(content).hexdigest(),
            bytes=len(content),
        )
    )


async def seed_runs(
    connection: AsyncConnection, tenant_id: uuid.UUID, project_id: uuid.UUID, slide_id: uuid.UUID
) -> list[uuid.UUID]:
    settings = RunSettings(RunScopeKind.SLIDE, None, "hovernet", "v0.9")
    runs = [
        await enqueue_model_run(
            connection, tenant_id, project_id, slide_id, settings, batch_id=uuid.uuid4()
        )
        for _ in range(3)
    ]
    await connection.execute(
        insert(job_units).values(
            tenant_id=tenant_id,
            job_id=runs[0],
            ordinal=STAGES.index(MODEL_STAGE),
            unit=0,
            worker="matrix",
            result={"x": 0, "y": 0, "width": 512, "height": 512, "objects": 1},
        )
    )
    async with httpx2.AsyncClient(timeout=30) as http:
        await ObjectResultStore(ObjectStore(TEST_STORAGE, http)).put(
            tile_key(run_prefix(tenant_id, slide_id, runs[0]), 0), packed(b"matrix tile")
        )
    await connection.execute(
        update(jobs).where(jobs.c.id == runs[1]).values(status="paused", pause_reason="matrix")
    )
    await connection.execute(
        update(jobs).where(jobs.c.id == runs[2]).values(status="failed", error_code="matrix")
    )
    movable = await enqueue_model_run(
        connection,
        tenant_id,
        project_id,
        slide_id,
        settings,
        batch_id=uuid.uuid5(tenant_id, "movable-launch"),
    )
    await connection.execute(
        update(jobs).where(jobs.c.id == movable).values(status="paused", pause_reason="matrix")
    )
    return [*runs, movable]


async def seed_upload(
    connection: AsyncConnection,
    store: ObjectStore,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    *,
    with_part: bool,
    kind: str,
) -> SeededUpload:
    upload_id = uuid.uuid4()
    key = f"t/{tenant_id}/quarantine/{upload_id}/Matrix_slide.svs"
    storage_upload_id = await store.create_multipart_upload(key)
    etag = "0"
    if with_part:
        stored = await store.http.put(
            store.presign_part(key, storage_upload_id, 1, 60), content=UPLOAD_BYTES
        )
        etag = stored.headers["etag"].strip('"')
    await connection.execute(
        insert(uploads).values(
            id=upload_id,
            tenant_id=tenant_id,
            project_id=project_id,
            created_by_user_id=user_id,
            file_name=UPLOAD_NAME,
            size_bytes=len(UPLOAD_BYTES),
            last_modified_ms=1,
            object_key=key,
            storage_upload_id=storage_upload_id,
            part_bytes=TEST_PART_BYTES,
            part_count=1,
            kind=kind,
            result_format="geojson" if kind == "result" else None,
        )
    )
    return SeededUpload(upload_id, key, etag)


@pytest.fixture(scope="module")
def workspaces(database: str, storage: StorageLocation) -> dict[Seat, Workspace]:
    assert storage.bucket
    return {
        seat: asyncio.run(
            seed(database, seat if seat.role is Role.RESEARCHER else RESEARCHER, seat)
        )
        for seat in SEATS
    }


@pytest.fixture(scope="module")
def workspace(workspaces: dict[Seat, Workspace]) -> Workspace:
    return workspaces[RESEARCHER]


def principal_for(workspace: Workspace, seat: Seat) -> Principal:
    subject = f"{workspace.slug}-{seat}"
    return MemberPrincipal(
        subject, workspace.tenant_id, workspace.users[seat], seat.role, seat.admin_rights
    )


def with_live_folders(api: ApiAs, principal: Principal, call: Call) -> Call:
    listed = api(principal).get(call.path.removesuffix("/order"))
    folder_ids = [folder["id"] for folder in listed.json()] if listed.status_code == 200 else []
    return Call(call.method, call.path, {"folder_ids": folder_ids})


def send(api: ApiAs, principal: Principal, call: Call) -> int:
    response = api(principal).request(call.method, call.path, json=call.body)
    return response.status_code


def with_saved_version(api: ApiAs, principal: Principal, call: Call) -> Call:
    layer = api(principal).get(call.path.replace("/edits/T2/split", "/layer")).json()
    return replace(
        call, body=(call.body or {}) | {"version": layer.get("versions", {}).get("T2", 0)}
    )


GUARDED_CASES = [(operation, seat) for operation in sorted(GUARDED_CALLS) for seat in SEATS]


@pytest.mark.db
@pytest.mark.parametrize(("operation", "seat"), GUARDED_CASES, ids=str)
def test_every_guarded_endpoint_follows_the_matrix_for_every_role(
    api: ApiAs,
    workspaces: dict[Seat, Workspace],
    operation: str,
    seat: Seat,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    if operation in LINK_OPERATIONS:
        trust_link_site(api, monkeypatch)
    if operation in INTERACTIVE_OPERATIONS:
        answer_view_maps(api, monkeypatch)
    if operation in TOUR_OPERATIONS:
        allow_tour_switch(api, monkeypatch)
    if operation in STUDY_SEED_OPERATIONS:
        fake_study_seed(api, monkeypatch)
    permission = guarded_operations()[operation]
    workspace = workspaces[seat]
    principal = principal_for(workspace, seat)
    call = GUARDED_CALLS[operation](workspace)
    if operation == "orderFolders":
        call = with_live_folders(api, principal, call)
    if operation == "splitReviewObject":
        call = with_saved_version(api, principal, call)
    status = send(api, principal, call)
    grant = grant_for(seat.role, permission, admin_rights=seat.admin_rights)
    if (
        (grant is Grant.ASSIGNED and operation in NEEDS_A_TASK)
        or grant is Grant.NONE
        or (operation in WRITES | ADMIN_READS and grant is Grant.VIEW_ONLY)
    ):
        assert status == 403
    elif operation in NEEDS_A_SIGNED_VERSION:
        assert status == 404
    elif operation in NEEDS_A_RESULT_SET | MOVED_TO_TASKS:
        assert status == 409
    else:
        assert 200 <= status < 300


@pytest.mark.db
@pytest.mark.parametrize(
    ("operation", "seat"),
    [(name, seat) for name in sorted(MEMBER_CALLS) for seat in SEATS],
    ids=str,
)
def test_every_member_endpoint_is_open_to_every_member_role(
    api: ApiAs, workspace: Workspace, operation: str, seat: Seat
) -> None:
    assert send(api, principal_for(workspace, seat), MEMBER_CALLS[operation](workspace)) == 200


def closed_to_study_participants(operation: str) -> bool:
    grant = grant_for(Role.STUDY_PARTICIPANT, guarded_operations()[operation])
    return (
        grant is Grant.NONE
        or (operation in WRITES | ADMIN_READS and grant is Grant.VIEW_ONLY)
        or operation in STUDY_PARTICIPANT_CLOSED
    )


@pytest.mark.db
@pytest.mark.parametrize("operation", sorted(GUARDED_CALLS), ids=str)
def test_every_guarded_endpoint_refuses_a_study_participant_where_its_column_says_so(
    api: ApiAs, workspace: Workspace, operation: str
) -> None:
    if not closed_to_study_participants(operation):
        pytest.skip("open to a study participant in their own project")
    participant = MemberPrincipal(
        f"{workspace.slug}-study-participant",
        workspace.tenant_id,
        workspace.users[RESEARCHER],
        Role.STUDY_PARTICIPANT,
    )
    assert send(api, participant, GUARDED_CALLS[operation](workspace)) == 403


@pytest.mark.db
def test_nobody_changes_their_own_role(api: ApiAs, workspace: Workspace) -> None:
    admin = principal_for(workspace, ADMIN)
    response = api(admin).put(
        f"/api/tenant/members/{workspace.users[ADMIN]}/role", json={"role": "reviewer"}
    )
    assert (response.status_code, response.json()["code"]) == (409, "own-role")


@pytest.mark.db
def test_a_role_change_takes_effect_and_rejects_unknown_roles(
    api: ApiAs, workspace: Workspace
) -> None:
    admin = principal_for(workspace, ADMIN)
    path = f"/api/tenant/members/{workspace.colleague}/role"
    changed = api(admin).put(path, json={"role": "researcher"})
    assert (changed.status_code, changed.json()["role"]) == (200, "researcher")
    assert api(admin).put(path, json={"role": "outside-consultant"}).status_code == 422
    unknown = api(admin).put(
        f"/api/tenant/members/{uuid.uuid4()}/role", json={"role": "researcher"}
    )
    assert unknown.status_code == 404
    api(admin).put(path, json={"role": "reviewer"})


WORKSPACE_CALLS = GUARDED_CALLS | MEMBER_CALLS


@pytest.mark.db
@pytest.mark.parametrize("operation", sorted(WORKSPACE_CALLS))
def test_workspace_routes_refuse_people_without_a_membership(api: ApiAs, operation: str) -> None:
    outsider = SignedInUser("outsider", uuid.uuid4())
    placeholder = replace(PLACEHOLDER, invitations=[uuid.uuid4()])
    assert send(api, outsider, WORKSPACE_CALLS[operation](placeholder)) == 403


def tenant_fingerprint(database: str, tenant_id: uuid.UUID) -> dict[str, str]:
    tables = [table.name for table in metadata.sorted_tables if "tenant_id" in table.c]
    return {
        name: str(
            query(
                with_database(OWNER_URL, database),
                f"SELECT md5(coalesce(string_agg(t::text, ',' ORDER BY t::text), '')) "
                f"FROM {name} t WHERE tenant_id = '{tenant_id}'",
            )[0][0]
        )
        for name in tables
    }


@pytest.mark.db
@pytest.mark.usefixtures("storage")
def test_no_call_from_another_workspace_changes_this_one(api: ApiAs, database: str) -> None:
    mine = asyncio.run(seed(database))
    theirs = asyncio.run(seed(database))
    before = tenant_fingerprint(database, mine.tenant_id)
    for operation in sorted(WORKSPACE_CALLS):
        for seat in SEATS:
            call = WORKSPACE_CALLS[operation](replace(mine, invitations=list(mine.invitations)))
            status = send(api, principal_for(theirs, seat), call)
            assert status < 500, (operation, seat, status)
    changed = {
        name
        for name, value in tenant_fingerprint(database, mine.tenant_id).items()
        if value != before[name]
    }
    assert changed == set()
