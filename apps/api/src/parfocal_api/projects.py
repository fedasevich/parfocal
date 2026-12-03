import uuid
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Response
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import delete, func, insert, literal_column, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.analysis_templates import ViewerPart, viewer_parts
from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.class_templates import TaxonomyTemplate, insert_template
from parfocal_api.context import CurrentPrincipal, Store, TenantConnection
from parfocal_api.deidentified import neutral_labels, strip_restricted_images
from parfocal_api.opinion_questions import DEFAULT_QUESTIONS, publish
from parfocal_api.permissions import Grant, Permission, require, sign_out_right
from parfocal_api.principals import MemberPrincipal, Principal, database_scope
from parfocal_api.problems import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from parfocal_api.project_access import emergency_open, project_grant, require_reading, role_in
from parfocal_api.realtime import RealtimeClient
from parfocal_api.security_contact import require_security_contact
from parfocal_api.tables import (
    AnalysisTemplate,
    ClinicalTemplate,
    PrivacyMode,
    ProjectRole,
    Role,
    SignOutRight,
    cases,
    memberships,
    project_members,
    projects,
    study_templates,
    users,
)
from parfocal_common.db import CURRENT_TENANT

type ProjectName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
type Colour = Annotated[int, Field(ge=0, le=11)]
type MatchIou = Annotated[float, Field(gt=0, le=1)]
type MatchDistance = Annotated[float, Field(gt=0, le=50)]


class ProjectDraft(BaseModel):
    name: ProjectName
    colour: Colour = 0
    privacy_mode: PrivacyMode = PrivacyMode.DE_IDENTIFIED
    template: AnalysisTemplate = AnalysisTemplate.NONE
    taxonomy: TaxonomyTemplate | None = None


class ProjectChange(BaseModel):
    name: ProjectName | None = None
    colour: Colour | None = None
    template: AnalysisTemplate | None = None
    blinded: bool | None = None
    ai_hidden_first_read: bool | None = None
    study_template_id: uuid.UUID | None = None
    clinical_template: ClinicalTemplate | None = None
    match_iou: MatchIou | None = None
    match_distance_um: MatchDistance | None = None


class ProjectMember(BaseModel):
    user_id: uuid.UUID
    role: ProjectRole
    sign_out: SignOutRight | None


class MemberChange(BaseModel):
    role: ProjectRole


class DeletedProject(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    colour: int
    deleted_at: datetime


class Project(BaseModel):
    id: uuid.UUID
    code: str
    number: int
    name: str
    colour: int
    privacy_mode: PrivacyMode
    template: AnalysisTemplate
    viewer_parts: list[ViewerPart]
    blinded: bool
    ai_hidden_first_read: bool
    study_template_id: uuid.UUID | None
    clinical_template: ClinicalTemplate | None
    match_iou: float
    match_distance_um: float
    archived_at: datetime | None
    created_at: datetime
    sample: bool
    my_role: ProjectRole | None
    members: list[ProjectMember]


class OnlyMembersCreateProjectsError(ForbiddenError):
    code = "members-only"
    title = "Only members of this workspace create projects"


class OwnersOnlyError(ForbiddenError):
    code = "project-owners-only"
    title = "Only an owner of this project changes it"


class ProjectArchivedError(ConflictError):
    code = "project-archived"
    title = "This project is archived. Restore it first"


async def require_owner(
    connection: AsyncConnection, principal: Principal, project_id: uuid.UUID
) -> None:
    if (
        await project_grant(connection, principal, project_id, Permission.EDIT_PROJECTS)
        is Grant.ALL
    ):
        return
    if (
        isinstance(principal, MemberPrincipal)
        and await role_in(connection, principal, project_id) is None
    ):
        raise NotFoundError("Project not found")
    raise OwnersOnlyError


async def privacy_of(connection: AsyncConnection, project_id: uuid.UUID) -> PrivacyMode:
    row = (
        await connection.execute(
            select(projects.c.privacy_mode, projects.c.archived_at).where(
                projects.c.id == project_id, projects.c.deleted_at.is_(None)
            )
        )
    ).one_or_none()
    if row is None:
        raise NotFoundError("Project not found")
    if row.archived_at is not None:
        raise ProjectArchivedError
    return PrivacyMode(row.privacy_mode)


class PrivacyChange(BaseModel):
    privacy_mode: PrivacyMode
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=500)]


class ClinicalTemplateOnlyError(ConflictError):
    code = "clinical-template-only"
    title = "Only a clinical project has a clinical report template"


class StudyTemplateUnknownError(BadRequestError):
    code = "study-template-unknown"
    title = "Pick a study template of this workspace that is not retired"


class ProjectHoldsPatientsError(ConflictError):
    code = "project-holds-patients"
    title = "A project with patient data cannot become de-identified"


class ProjectDeletion(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]


class ProjectNameMismatchError(BadRequestError):
    code = "project-name-mismatch"
    title = "Type the project name exactly to delete it"


class LastOwnerError(ConflictError):
    code = "last-owner"
    title = "A project keeps at least one owner"


class NotAWorkspaceMemberError(BadRequestError):
    code = "not-a-member"
    title = "Only members of this workspace join its projects"


class ReviewersCannotOwnError(BadRequestError):
    code = "reviewers-cannot-own"
    title = "A workspace reviewer joins a project as a reviewer or a viewer"


IN_THIS_TENANT = projects.c.tenant_id == literal_column(CURRENT_TENANT)
LIVE = projects.c.deleted_at.is_(None)
NOT_SAMPLE = projects.c.sample.is_(False)

router = APIRouter(prefix="/api/projects", tags=["projects"])


def code_of(number: int) -> str:
    return f"P{number:02d}"


async def row_of(connection: AsyncConnection, project_id: uuid.UUID) -> Any:
    row = (
        await connection.execute(
            select(projects).where(projects.c.id == project_id, IN_THIS_TENANT, LIVE)
        )
    ).one_or_none()
    if row is None:
        raise NotFoundError("Project not found")
    return row


async def visible(connection: AsyncConnection, principal: Principal, project_id: uuid.UUID) -> Any:
    row = await row_of(connection, project_id)
    if not isinstance(principal, MemberPrincipal):
        return row
    if await role_in(connection, principal, project_id) is not None:
        return row
    await require_reading(
        connection, principal, project_id, PrivacyMode(row.privacy_mode), "Project not found"
    )
    return row


async def owned(connection: AsyncConnection, principal: Principal, project_id: uuid.UUID) -> Any:
    row = await row_of(connection, project_id)
    role = await role_in(connection, principal, project_id)
    if role is ProjectRole.OWNER:
        return row
    if role is None and not await emergency_open(connection, principal, project_id):
        raise NotFoundError("Project not found")
    raise OwnersOnlyError


def project_from(principal: Principal, row: Any, member_rows: list[Any]) -> Project:
    privacy_mode = PrivacyMode(row.privacy_mode)
    template = AnalysisTemplate(row.template)
    my_role = None
    if isinstance(principal, MemberPrincipal):
        mine = [m.role for m in member_rows if m.user_id == principal.user_id]
        my_role = ProjectRole(mine[0]) if mine else None
    return Project(
        id=row.id,
        code=code_of(row.number),
        number=row.number,
        name=row.name,
        colour=row.colour,
        privacy_mode=privacy_mode,
        template=template,
        viewer_parts=viewer_parts(template),
        blinded=row.blinded,
        ai_hidden_first_read=row.ai_hidden_first_read,
        study_template_id=row.study_template_id,
        clinical_template=(
            ClinicalTemplate(row.clinical_template)
            if privacy_mode is PrivacyMode.CLINICAL
            else None
        ),
        match_iou=row.match_iou,
        match_distance_um=row.match_distance_um,
        archived_at=row.archived_at,
        created_at=row.created_at,
        sample=row.sample,
        my_role=my_role,
        members=[
            ProjectMember(
                user_id=m.user_id,
                role=ProjectRole(m.role),
                sign_out=sign_out_right(privacy_mode, ProjectRole(m.role), m.sign_out),
            )
            for m in member_rows
        ],
    )


async def members_of(
    connection: AsyncConnection, project_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[Any]]:
    grouped: dict[uuid.UUID, list[Any]] = {project_id: [] for project_id in project_ids}
    rows = await connection.execute(
        select(
            project_members.c.project_id,
            project_members.c.user_id,
            project_members.c.role,
            project_members.c.sign_out,
        )
        .where(project_members.c.project_id.in_(project_ids))
        .order_by(project_members.c.role, project_members.c.user_id)
    )
    for member in rows:
        grouped[member.project_id].append(member)
    return grouped


async def project_of(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    row: Any | None = None,
) -> Project:
    found = row if row is not None else await row_of(connection, project_id)
    members = await members_of(connection, [project_id])
    return project_from(principal, found, members[project_id])


async def projects_of(
    connection: AsyncConnection, principal: Principal, project_ids: list[uuid.UUID]
) -> list[Project]:
    if not project_ids:
        return []
    rows = {
        row.id: row
        for row in await connection.execute(
            select(projects).where(projects.c.id.in_(project_ids), IN_THIS_TENANT, LIVE)
        )
    }
    members = await members_of(connection, list(rows))
    return [
        project_from(principal, rows[project_id], members[project_id])
        for project_id in project_ids
        if project_id in rows
    ]


async def audit(
    connection: AsyncConnection,
    principal: Principal,
    action: AuditAction,
    project_id: uuid.UUID,
    details: dict[str, Any],
) -> None:
    await record(
        connection,
        actor_of(principal),
        action,
        AuditTarget.PROJECT,
        project_id,
        tenant_id=database_scope(principal).tenant_id,
        details=details,
    )


async def owners_left(connection: AsyncConnection, project_id: uuid.UUID) -> int:
    count = await connection.scalar(
        select(func.count()).where(
            project_members.c.project_id == project_id,
            project_members.c.role == ProjectRole.OWNER,
        )
    )
    return int(count or 0)


@router.post(
    "",
    operation_id="createProject",
    status_code=201,
    **require(Permission.EDIT_PROJECTS, write=True, study_participants=False),
)
async def create_project(
    draft: ProjectDraft, principal: CurrentPrincipal, connection: TenantConnection
) -> Project:
    if not isinstance(principal, MemberPrincipal):
        raise OnlyMembersCreateProjectsError
    if draft.privacy_mode is PrivacyMode.CLINICAL:
        await require_security_contact(connection)
    await connection.execute(
        select(
            func.pg_advisory_xact_lock(
                func.hashtextextended(f"project-number:{principal.tenant_id}", 0)
            )
        )
    )
    number = select(func.coalesce(func.max(projects.c.number), 0) + 1).where(IN_THIS_TENANT)
    row = (
        await connection.execute(
            insert(projects)
            .values(
                tenant_id=principal.tenant_id,
                number=number.scalar_subquery(),
                created_by_user_id=principal.user_id,
                **draft.model_dump(exclude={"taxonomy"}),
            )
            .returning(projects.c.id, projects.c.number)
        )
    ).one()
    await connection.execute(
        insert(project_members).values(
            tenant_id=principal.tenant_id,
            project_id=row.id,
            user_id=principal.user_id,
            role=ProjectRole.OWNER,
        )
    )
    if draft.taxonomy is not None:
        await insert_template(connection, principal.tenant_id, row.id, draft.taxonomy)
    await publish(connection, principal.tenant_id, row.id, principal.user_id, DEFAULT_QUESTIONS)
    await audit(
        connection,
        principal,
        AuditAction.PROJECT_CREATED,
        row.id,
        {
            "number": row.number,
            "privacy_mode": draft.privacy_mode,
            "template": draft.template,
            "taxonomy": draft.taxonomy,
        },
    )
    return await project_of(connection, principal, row.id)


@router.get("", operation_id="listProjects", **require(Permission.SEE_SLIDES))
async def list_projects(
    principal: CurrentPrincipal, connection: TenantConnection, archived: bool = False
) -> list[Project]:
    statement = select(projects.c.id).where(
        IN_THIS_TENANT,
        LIVE,
        projects.c.archived_at.is_not(None) if archived else projects.c.archived_at.is_(None),
    )
    if isinstance(principal, MemberPrincipal):
        statement = statement.join(
            project_members,
            (project_members.c.project_id == projects.c.id)
            & (project_members.c.user_id == principal.user_id),
        )
    ids = await connection.scalars(statement.order_by(projects.c.number))
    return await projects_of(connection, principal, list(ids))


@router.get("/deleted", operation_id="listDeletedProjects", **require(Permission.EDIT_PROJECTS))
async def list_deleted_projects(
    principal: CurrentPrincipal, connection: TenantConnection
) -> list[DeletedProject]:
    if not isinstance(principal, MemberPrincipal):
        return []
    rows = await connection.execute(
        select(
            projects.c.id,
            projects.c.number,
            projects.c.name,
            projects.c.colour,
            projects.c.deleted_at,
        )
        .join(project_members, project_members.c.project_id == projects.c.id)
        .where(
            IN_THIS_TENANT,
            projects.c.deleted_at.is_not(None),
            project_members.c.user_id == principal.user_id,
            project_members.c.role == ProjectRole.OWNER.value,
        )
        .order_by(projects.c.deleted_at.desc(), projects.c.number)
    )
    return [
        DeletedProject(
            id=row.id,
            code=code_of(row.number),
            name=row.name,
            colour=row.colour,
            deleted_at=row.deleted_at,
        )
        for row in rows
    ]


@router.get(
    "/{project_id}", operation_id="getProject", **require(Permission.SEE_SLIDES, emergency=True)
)
async def get_project(
    project_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> Project:
    row = await visible(connection, principal, project_id)
    return await project_of(connection, principal, project_id, row)


async def require_live_template(connection: AsyncConnection, template_id: uuid.UUID) -> None:
    found = await connection.scalar(
        select(study_templates.c.id).where(
            study_templates.c.id == template_id, study_templates.c.retired_at.is_(None)
        )
    )
    if found is None:
        raise StudyTemplateUnknownError


@router.patch(
    "/{project_id}",
    operation_id="updateProject",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def update_project(
    project_id: uuid.UUID,
    change: ProjectChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> Project:
    row = await owned(connection, principal, project_id)
    if row.archived_at is not None:
        raise ProjectArchivedError
    if change.clinical_template is not None and row.privacy_mode != PrivacyMode.CLINICAL:
        raise ClinicalTemplateOnlyError
    if change.study_template_id is not None:
        await require_live_template(connection, change.study_template_id)
    values = {
        field: value
        for field, value in change.model_dump(exclude_none=True).items()
        if getattr(row, field) != value
    }
    if values:
        await connection.execute(
            update(projects).where(projects.c.id == project_id).values(**values)
        )
        await audit(
            connection,
            principal,
            AuditAction.PROJECT_CHANGED,
            project_id,
            {"fields": sorted(values)},
        )
    return await project_of(connection, principal, project_id)


@router.post(
    "/{project_id}/privacy-mode",
    operation_id="changeProjectPrivacy",
    **require(Permission.PRIVACY_MODE, write=True),
)
async def change_project_privacy(
    project_id: uuid.UUID,
    change: PrivacyChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    store: Store,
) -> Project:
    row = await owned(connection, principal, project_id)
    before = PrivacyMode(row.privacy_mode)
    if before is change.privacy_mode:
        return await project_of(connection, principal, project_id)
    if row.archived_at is not None:
        raise ProjectArchivedError
    if change.privacy_mode is PrivacyMode.CLINICAL:
        await require_security_contact(connection)
    if change.privacy_mode is PrivacyMode.DE_IDENTIFIED:
        holds = select(cases.c.id).where(
            cases.c.project_id == project_id, cases.c.patient_id.is_not(None)
        )
        if await connection.scalar(select(holds.exists())):
            raise ProjectHoldsPatientsError
    await connection.execute(
        update(projects).where(projects.c.id == project_id).values(privacy_mode=change.privacy_mode)
    )
    details: dict[str, Any] = {
        "from": before.value,
        "to": change.privacy_mode.value,
        "reason": change.reason,
    }
    if change.privacy_mode is PrivacyMode.DE_IDENTIFIED:
        details["restricted_images_deleted"] = await strip_restricted_images(
            connection, store, row.tenant_id, project_id
        )
        details["slide_labels_replaced"] = await neutral_labels(connection, project_id)
    await audit(connection, principal, AuditAction.PROJECT_PRIVACY_CHANGED, project_id, details)
    return await project_of(connection, principal, project_id)


async def set_archived(
    connection: AsyncConnection, principal: Principal, project_id: uuid.UUID, archive: bool
) -> Project:
    row = await owned(connection, principal, project_id)
    if (row.archived_at is not None) != archive:
        await connection.execute(
            update(projects)
            .where(projects.c.id == project_id)
            .values(archived_at=func.now() if archive else None)
        )
        action = AuditAction.PROJECT_ARCHIVED if archive else AuditAction.PROJECT_RESTORED
        await audit(connection, principal, action, project_id, {})
    return await project_of(connection, principal, project_id)


@router.post(
    "/{project_id}/archive",
    operation_id="archiveProject",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def archive_project(
    project_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> Project:
    return await set_archived(connection, principal, project_id, archive=True)


@router.post(
    "/{project_id}/restore",
    operation_id="restoreProject",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def restore_project(
    project_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> Project:
    return await set_archived(connection, principal, project_id, archive=False)


async def kept_row_of(
    connection: AsyncConnection, principal: Principal, project_id: uuid.UUID
) -> Any:
    row = (
        await connection.execute(
            select(projects).where(projects.c.id == project_id, IN_THIS_TENANT)
        )
    ).one_or_none()
    role = await role_in(connection, principal, project_id, deleted_too=True)
    if row is None or role is None:
        raise NotFoundError("Project not found")
    if role is not ProjectRole.OWNER:
        raise OwnersOnlyError
    return row


@router.delete(
    "/{project_id}",
    operation_id="deleteProject",
    status_code=204,
    response_class=Response,
    **require(Permission.EDIT_PROJECTS, write=True, study_participants=False),
)
async def delete_project(
    project_id: uuid.UUID,
    deletion: ProjectDeletion,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> None:
    row = await owned(connection, principal, project_id)
    if deletion.name != row.name.strip():
        raise ProjectNameMismatchError
    await connection.execute(
        update(projects).where(projects.c.id == project_id).values(deleted_at=func.now())
    )
    await audit(connection, principal, AuditAction.PROJECT_DELETED, project_id, {})


@router.post(
    "/{project_id}/undelete",
    operation_id="undeleteProject",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def undelete_project(
    project_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> Project:
    row = await kept_row_of(connection, principal, project_id)
    if row.deleted_at is not None:
        await connection.execute(
            update(projects).where(projects.c.id == project_id).values(deleted_at=None)
        )
        await audit(connection, principal, AuditAction.PROJECT_UNDELETED, project_id, {})
    return await project_of(connection, principal, project_id)


async def workspace_member(connection: AsyncConnection, user_id: uuid.UUID) -> Any:
    member = (
        await connection.execute(
            select(memberships.c.role, users.c.subject)
            .join(users, users.c.id == memberships.c.user_id)
            .where(
                memberships.c.user_id == user_id,
                memberships.c.tenant_id == literal_column(CURRENT_TENANT),
            )
        )
    ).one_or_none()
    if member is None:
        raise NotAWorkspaceMemberError
    return member


async def current_role(
    connection: AsyncConnection, project_id: uuid.UUID, user_id: uuid.UUID
) -> ProjectRole | None:
    role = await connection.scalar(
        select(project_members.c.role)
        .where(project_members.c.project_id == project_id, project_members.c.user_id == user_id)
        .with_for_update()
    )
    return ProjectRole(role) if role else None


@router.put(
    "/{project_id}/members/{user_id}",
    operation_id="setProjectMember",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def set_project_member(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    change: MemberChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> Project:
    row = await owned(connection, principal, project_id)
    if row.archived_at is not None:
        raise ProjectArchivedError
    member = await workspace_member(connection, user_id)
    if change.role is ProjectRole.OWNER and member.role == Role.REVIEWER:
        raise ReviewersCannotOwnError
    before = await current_role(connection, project_id, user_id)
    demoted = before is ProjectRole.OWNER and change.role is not ProjectRole.OWNER
    if demoted and await owners_left(connection, project_id) == 1:
        raise LastOwnerError
    if before is not change.role:
        await connection.execute(
            upsert(project_members)
            .values(
                tenant_id=row.tenant_id, project_id=project_id, user_id=user_id, role=change.role
            )
            .on_conflict_do_update(
                index_elements=[project_members.c.project_id, project_members.c.user_id],
                set_={"role": change.role}
                | ({"sign_out": None} if change.role is ProjectRole.VIEWER else {}),
            )
        )
        await record(
            connection,
            actor_of(principal),
            AuditAction.PROJECT_MEMBER_SET,
            AuditTarget.PERSON,
            person=member.subject,
            tenant_id=row.tenant_id,
            details={"project_id": str(project_id), "from": before, "to": change.role},
        )
    return await project_of(connection, principal, project_id)


@router.delete(
    "/{project_id}/members/{user_id}",
    operation_id="removeProjectMember",
    status_code=204,
    response_class=Response,
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def remove_project_member(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
) -> None:
    row = await owned(connection, principal, project_id)
    if row.archived_at is not None:
        raise ProjectArchivedError
    before = await current_role(connection, project_id, user_id)
    if before is None:
        raise NotFoundError("Project member not found")
    if before is ProjectRole.OWNER and await owners_left(connection, project_id) == 1:
        raise LastOwnerError
    member = await workspace_member(connection, user_id)
    await connection.execute(
        delete(project_members).where(
            project_members.c.project_id == project_id, project_members.c.user_id == user_id
        )
    )
    await record(
        connection,
        actor_of(principal),
        AuditAction.PROJECT_MEMBER_REMOVED,
        AuditTarget.PERSON,
        person=member.subject,
        tenant_id=row.tenant_id,
        details={"project_id": str(project_id), "from": before},
    )
    background.add_task(live.revoke, row.tenant_id, user_id, project_id)
