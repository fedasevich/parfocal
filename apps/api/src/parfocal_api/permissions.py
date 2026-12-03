from enum import StrEnum
from typing import Any

from fastapi import Depends

from parfocal_api.context import CurrentPrincipal
from parfocal_api.principals import MemberPrincipal, ServicePrincipal, SignedInUser
from parfocal_api.problems import ForbiddenError
from parfocal_api.study_seats import is_study_seat
from parfocal_api.tables import PrivacyMode, ProjectRole, Role, SignOutRight

ROLE_NAMES = {
    Role.RESEARCHER: "Researcher",
    Role.REVIEWER: "Reviewer",
    Role.STUDY_PARTICIPANT: "Study participant",
}

ROLE_DUTIES = {
    Role.RESEARCHER: (
        "Runs studies. Creates projects and owns them, uploads slides and AI result files, "
        "runs models, sets a project's classes, opinion form and study template, creates "
        "review tasks and invites reviewers, resolves disagreements, signs off and exports "
        "the evaluation report. Reviews when a task names them. Opens a clinical project "
        "without a project role only through emergency access"
    ),
    Role.REVIEWER: (
        "Reviews and annotates the slides of their tasks. Gives decisions with reasons and "
        "notes, fixes outlines and types, adds missed objects, fills the opinion form and "
        "submits each slide. Decides queued objects when a researcher makes them adjudicator. "
        "Never uploads, runs models, creates projects or tasks, signs off or holds admin rights"
    ),
    Role.STUDY_PARTICIPANT: (
        "Does the study tasks in the one project prepared for them, as its owner. Seated only "
        "by a study join link, never invited or given admin rights. Never creates or deletes a "
        "project, runs models, invites anyone, opens or asks for another project, offers a "
        "template, reads workspace settings, integrations, the study console, the study results "
        "or the admin pages, asks for emergency access, makes API tokens, adds a passkey, or "
        "makes or joins another workspace"
    ),
}

ADMIN_RIGHTS_NAME = "Added by admin rights"

ADMIN_RIGHTS_DUTIES = (
    "A holder sets up the workspace: invites people and sets their role and admin rights, "
    "changes workspace and session settings, connects storage, sources, API tokens and "
    "webhooks, keeps the report template library, reads and exports the audit log, and "
    "changes the privacy mode of a project they own, with a reason. "
    "Admin rights add no access to project data, and a workspace always keeps at least one "
    "holder"
)

PROJECT_ROLE_NAMES = {
    ProjectRole.OWNER: "Owner, manages the project, its people and its tasks",
    ProjectRole.REVIEWER: "Reviewer, sees only the slides of their tasks",
    ProjectRole.VIEWER: "Viewer, reads the project",
}


class Grant(StrEnum):
    ALL = "y"
    ASSIGNED = "o"
    VIEW_ONLY = "r"
    EMERGENCY = "b"
    NONE = "n"


GRANT_NAMES = {
    Grant.ALL: "Yes",
    Grant.ASSIGNED: "In their tasks",
    Grant.VIEW_ONLY: "View only",
    Grant.EMERGENCY: "Emergency, with reason",
    Grant.NONE: "No",
}


class Permission(StrEnum):
    SEE_SLIDES = "see-slides"
    SEE_LABELS = "see-labels"
    EMERGENCY_ACCESS = "emergency-access"
    EDIT_PROJECTS = "edit-projects"
    PRIVACY_MODE = "privacy-mode"
    UPLOAD_SLIDES = "upload-slides"
    MOVE_SLIDES = "move-slides"
    RUN_MODELS = "run-models"
    REVIEW = "review"
    SET_OWN_STATUS = "set-own-status"
    SEE_PEOPLE = "see-people"
    MANAGE_PEOPLE = "manage-people"
    WORKSPACE_SETTINGS = "workspace-settings"
    INTEGRATIONS = "integrations"
    REPORT_TEMPLATES = "report-templates"
    AUDIT_LOG = "audit-log"
    DEVELOPER_MODE = "developer-mode"


PERMISSION_NAMES = {
    Permission.SEE_SLIDES: "See projects, cases and slides",
    Permission.SEE_LABELS: "See slide label and macro images, only in clinical projects",
    Permission.EMERGENCY_ACCESS: "Open a clinical project they are not in",
    Permission.EDIT_PROJECTS: "Create projects and cases, edit their details",
    Permission.PRIVACY_MODE: "Change the privacy mode of a project they own, with a reason",
    Permission.UPLOAD_SLIDES: "Upload slides and AI results, fix unmatched files",
    Permission.MOVE_SLIDES: "Move a slide between cases",
    Permission.RUN_MODELS: "Run AI models on slides, cancel, resume and retry the runs",
    Permission.REVIEW: "Give decisions, annotate, fix results, comment",
    Permission.SET_OWN_STATUS: "Set their own status",
    Permission.SEE_PEOPLE: "See the workspace's people and their status",
    Permission.MANAGE_PEOPLE: "Invite people, change roles and admin rights",
    Permission.WORKSPACE_SETTINGS: "Workspace settings and session security",
    Permission.INTEGRATIONS: "Storage, sources, API and webhooks",
    Permission.REPORT_TEMPLATES: "Use report templates, edit the library",
    Permission.AUDIT_LOG: "Audit log",
    Permission.DEVELOPER_MODE: "Developer mode and API tokens",
}

COLUMNS = (Role.RESEARCHER, Role.REVIEWER, Role.STUDY_PARTICIPANT)

ROWS = {
    Permission.SEE_SLIDES: "yoy",
    Permission.SEE_LABELS: "yry",
    Permission.EMERGENCY_ACCESS: "bnn",
    Permission.EDIT_PROJECTS: "yny",
    Permission.PRIVACY_MODE: "nnn",
    Permission.UPLOAD_SLIDES: "yny",
    Permission.MOVE_SLIDES: "yny",
    Permission.RUN_MODELS: "ynn",
    Permission.REVIEW: "yoy",
    Permission.SET_OWN_STATUS: "yyy",
    Permission.SEE_PEOPLE: "yrr",
    Permission.MANAGE_PEOPLE: "nnn",
    Permission.WORKSPACE_SETTINGS: "rnn",
    Permission.INTEGRATIONS: "rnn",
    Permission.REPORT_TEMPLATES: "rnr",
    Permission.AUDIT_LOG: "nnn",
    Permission.DEVELOPER_MODE: "ynn",
}

ADMIN_RIGHTS = frozenset(
    {
        Permission.PRIVACY_MODE,
        Permission.MANAGE_PEOPLE,
        Permission.WORKSPACE_SETTINGS,
        Permission.INTEGRATIONS,
        Permission.REPORT_TEMPLATES,
        Permission.AUDIT_LOG,
    }
)

PROJECT_COLUMNS = (ProjectRole.OWNER, ProjectRole.REVIEWER, ProjectRole.VIEWER)

PROJECT_ROWS = {
    Permission.SEE_SLIDES: "yoy",
    Permission.SEE_LABELS: "yoy",
    Permission.EDIT_PROJECTS: "ynn",
    Permission.UPLOAD_SLIDES: "ynn",
    Permission.MOVE_SLIDES: "ynn",
    Permission.RUN_MODELS: "ynn",
    Permission.REVIEW: "yon",
}

PROJECT_MATRIX: dict[Permission, dict[ProjectRole, Grant]] = {
    permission: {role: Grant(code) for role, code in zip(PROJECT_COLUMNS, codes, strict=True)}
    for permission, codes in PROJECT_ROWS.items()
}

SIGN_OUT_NAME = "Can sign out"

SIGN_OUT_DUTIES = (
    "Signs out the clinical report of a case. Exists only in a project in Clinical privacy "
    "mode. Only the project owner changes it, and every change is audited. A member without "
    "it sends the report for co-sign to a member whose right covers the case"
)

SIGN_OUT_NAMES = {
    SignOutRight.OWN_CASES: "Own cases",
    SignOutRight.ANY_CASE: "Any case",
    SignOutRight.NEVER: "Never",
}

SIGN_OUT_MEANINGS = {
    SignOutRight.OWN_CASES: "A case with an assignment of theirs on one of its slides",
    SignOutRight.ANY_CASE: "Every case of the project",
    SignOutRight.NEVER: "No case, their reports go for co-sign",
}

SIGN_OUT_DEFAULTS = {
    ProjectRole.OWNER: SignOutRight.OWN_CASES,
    ProjectRole.REVIEWER: SignOutRight.OWN_CASES,
    ProjectRole.VIEWER: SignOutRight.NEVER,
}

SIGN_OUT_FIXED = frozenset({ProjectRole.VIEWER})


def sign_out_right(
    privacy_mode: PrivacyMode, role: ProjectRole | None, stored: str | None
) -> SignOutRight | None:
    if privacy_mode is not PrivacyMode.CLINICAL or role is None:
        return None
    if role in SIGN_OUT_FIXED or stored is None:
        return SIGN_OUT_DEFAULTS[role]
    return SignOutRight(stored)


def covers_case(right: SignOutRight | None, assigned: bool) -> bool:
    return right is SignOutRight.ANY_CASE or (right is SignOutRight.OWN_CASES and assigned)


NARROWING = (Grant.NONE, Grant.ASSIGNED, Grant.VIEW_ONLY, Grant.ALL)

MATRIX: dict[Permission, dict[Role, Grant]] = {
    permission: {role: Grant(code) for role, code in zip(COLUMNS, codes, strict=True)}
    for permission, codes in ROWS.items()
}


def grant_for(role: Role, permission: Permission, *, admin_rights: bool = False) -> Grant:
    if admin_rights and role is Role.RESEARCHER and permission in ADMIN_RIGHTS:
        return Grant.ALL
    return MATRIX[permission][role]


class StudyParticipantRefusedError(ForbiddenError):
    code = "study-participant-refused"
    title = "A study participant works only in the project prepared for them"


def is_study_participant(principal: object) -> bool:
    if isinstance(principal, MemberPrincipal):
        return principal.role is Role.STUDY_PARTICIPANT or is_study_seat(principal.subject)
    if isinstance(principal, SignedInUser):
        return is_study_seat(principal.subject)
    return False


def refuse_study_participants(principal: object) -> None:
    if is_study_participant(principal):
        raise StudyParticipantRefusedError


async def not_a_study_participant(principal: CurrentPrincipal) -> None:
    refuse_study_participants(principal)


NOT_FOR_STUDY_PARTICIPANTS = Depends(not_a_study_participant)
NOT_FOR_STUDY_PARTICIPANTS_MARK = "x-not-for-study-participants"


def not_for_study_participants() -> dict[str, Any]:
    return {
        "dependencies": [NOT_FOR_STUDY_PARTICIPANTS],
        "openapi_extra": {NOT_FOR_STUDY_PARTICIPANTS_MARK: True},
    }


def member_of(principal: object) -> MemberPrincipal:
    if isinstance(principal, MemberPrincipal):
        return principal
    raise ForbiddenError


class ServiceScope(StrEnum):
    SEE_SLIDES = Permission.SEE_SLIDES.value
    EDIT_PROJECTS = Permission.EDIT_PROJECTS.value
    UPLOAD_SLIDES = Permission.UPLOAD_SLIDES.value
    SEE_PEOPLE = Permission.SEE_PEOPLE.value


def grant_of(principal: object, permission: Permission) -> Grant:
    if isinstance(principal, ServicePrincipal):
        return Grant.ALL if permission.value in principal.scopes else Grant.NONE
    member = member_of(principal)
    if is_study_participant(member):
        return grant_for(Role.STUDY_PARTICIPANT, permission)
    return grant_for(member.role, permission, admin_rights=member.admin_rights)


def narrower(first: Grant, second: Grant) -> Grant:
    return min(first, second, key=NARROWING.index)


def in_project(workspace: Grant, permission: Permission, role: ProjectRole | None) -> Grant:
    if role is None or workspace not in NARROWING:
        return Grant.NONE
    project = PROJECT_MATRIX[permission][role]
    if workspace is Grant.ASSIGNED and project is Grant.ALL:
        return Grant.VIEW_ONLY
    return narrower(workspace, project)


def may_ask_for_emergency_access(principal: object) -> bool:
    return grant_of(principal, Permission.EMERGENCY_ACCESS) is Grant.EMERGENCY


def require(
    permission: Permission,
    *,
    write: bool = False,
    emergency: bool = False,
    admin: bool = False,
    study_participants: bool = True,
) -> dict[str, Any]:
    async def check(principal: CurrentPrincipal) -> Grant:
        grant = grant_of(principal, permission)
        if grant is Grant.NONE and emergency and may_ask_for_emergency_access(principal):
            return grant
        if grant is Grant.NONE or ((write or admin) and grant is Grant.VIEW_ONLY):
            raise ForbiddenError
        return grant

    extra: dict[str, Any] = {"x-permission": permission.value}
    if write:
        extra["x-permission-write"] = True
    if admin:
        extra["x-permission-admin"] = True
    if emergency:
        extra["x-permission-emergency"] = True
    dependencies = [Depends(check)]
    if not study_participants:
        extra[NOT_FOR_STUDY_PARTICIPANTS_MARK] = True
        dependencies.append(NOT_FOR_STUDY_PARTICIPANTS)
    return {"dependencies": dependencies, "openapi_extra": extra}
