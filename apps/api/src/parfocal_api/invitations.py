import secrets
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Annotated, Any, cast

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, StringConstraints
from sqlalchemy import Row, exists, func, insert, literal_column, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.auth import AUTH_SCOPE, SESSION_COOKIE, auth_state, digest
from parfocal_api.context import CurrentPrincipal, PlatformConnection, TenantConnection
from parfocal_api.email_templates import TASK_INVITATION_TEMPLATE, render
from parfocal_api.permissions import Permission, not_for_study_participants, require
from parfocal_api.principals import MemberPrincipal, Principal, database_scope
from parfocal_api.problems import (
    ConflictError,
    NotFoundError,
    ProblemError,
    TenantSuspendedError,
)
from parfocal_api.review_tasks import audit, task_row
from parfocal_api.tables import (
    ProjectRole,
    Role,
    TenantStatus,
    invitations,
    memberships,
    project_members,
    projects,
    review_task_slides,
    review_tasks,
    sessions,
    tenants,
    users,
)
from parfocal_api.task_changes import changeable_task, person_of, place
from parfocal_api.users import (
    AlreadyAMemberError,
    RoleDraft,
    Workspace,
    own_workspaces,
    signed_in,
)
from parfocal_common.clients import Clients, EmailMessage
from parfocal_common.db import CURRENT_TENANT, DatabaseScope, scoped_transaction

INVITATION_LIFETIME = timedelta(days=7)
INVITATION_TEMPLATE = "invitation"

type Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, max_length=320, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
    ),
]


class InvitationDraft(RoleDraft):
    email: Email


class Invitation(BaseModel):
    id: uuid.UUID
    tenant_id: uuid.UUID
    email: str
    role: Role
    admin_rights: bool
    expires_at: datetime
    created_at: datetime
    expired: bool
    task_id: uuid.UUID | None = None


class TaskInvitationDraft(BaseModel):
    email: Email


class TaskLanding(BaseModel):
    project_id: uuid.UUID
    task_id: uuid.UUID
    slide_id: uuid.UUID


class AcceptedInvitation(Workspace):
    landing: TaskLanding | None = None


@dataclass(frozen=True)
class TaskEmail:
    task_id: uuid.UUID
    inviter_name: str
    project_name: str
    task_name: str
    slide_count: int
    due_on: date | None

    def values(self) -> dict[str, str]:
        return {
            "inviter_name": self.inviter_name,
            "project_name": self.project_name,
            "task_name": self.task_name,
            "slide_count": f"{self.slide_count} slide{'' if self.slide_count == 1 else 's'}",
            "due_on": "none set yet"
            if self.due_on is None
            else f"{self.due_on.day} {self.due_on:%B %Y}",
        }


class InvitationToken(BaseModel):
    token: Annotated[str, StringConstraints(min_length=1, max_length=200)]


class InvitationNotFoundError(NotFoundError):
    code = "invitation-not-found"
    title = "This invitation does not exist or was withdrawn"


class InvitationUsedError(ConflictError):
    code = "invitation-used"
    title = "This invitation has already been accepted"


class InvitationForSomeoneElseError(ProblemError):
    status = 403
    code = "invitation-for-someone-else"
    title = "This invitation was sent to a different email address"


class InvitationExpiredError(ProblemError):
    status = 410
    code = "invitation-expired"
    title = "This invitation has expired. Ask for a new one"


tenant_router = APIRouter(prefix="/api/tenant/invitations", tags=["invitations"])
platform_router = APIRouter(prefix="/api/platform", tags=["platform"])
public_router = APIRouter(prefix="/api/invitations", tags=["invitations"])
task_router = APIRouter(prefix="/api/review-tasks", tags=["review-tasks"])


def invitation_of(row: Row[Any]) -> Invitation:
    return Invitation.model_validate(row, from_attributes=True)


EXPIRED = (invitations.c.expires_at <= func.now()).label("expired")
PENDING = (invitations.c.accepted_at.is_(None), invitations.c.revoked_at.is_(None))


def clients_of(request: Request) -> Clients:
    return cast("Clients", request.app.clients)


async def invite(
    connection: AsyncConnection,
    request: Request,
    principal: CurrentPrincipal,
    tenant_id: uuid.UUID,
    draft: InvitationDraft,
    task: TaskEmail | None = None,
) -> Invitation:
    already = await connection.scalar(
        select(
            exists()
            .where(memberships.c.tenant_id == tenant_id)
            .where(memberships.c.user_id == users.c.id)
            .where(func.lower(users.c.email) == draft.email)
        )
    )
    if already:
        raise AlreadyAMemberError
    replaced = await connection.scalars(
        update(invitations)
        .where(invitations.c.tenant_id == tenant_id, invitations.c.email == draft.email, *PENDING)
        .values(revoked_at=func.now())
        .returning(invitations.c.id)
    )
    actor = actor_of(principal)
    for invitation_id in replaced.all():
        await record(
            connection,
            actor,
            AuditAction.INVITATION_REVOKED,
            AuditTarget.INVITATION,
            invitation_id,
            tenant_id=tenant_id,
            details={"reason": "replaced"},
        )
    token = secrets.token_urlsafe(32)
    row = (
        await connection.execute(
            insert(invitations)
            .values(
                tenant_id=tenant_id,
                email=draft.email,
                role=draft.role,
                admin_rights=draft.admin_rights,
                token_hash=digest(token),
                task_id=None if task is None else task.task_id,
                expires_at=func.now() + INVITATION_LIFETIME,
            )
            .returning(*invitations.c, EXPIRED)
        )
    ).one()
    await record(
        connection,
        actor,
        AuditAction.INVITATION_CREATED,
        AuditTarget.INVITATION,
        row.id,
        tenant_id=tenant_id,
        details=draft.model_dump(include={"role", "admin_rights"})
        | ({} if task is None else {"task_id": str(task.task_id)}),
    )
    link = f"{auth_state(request).public_origin}/invitations/{token}"
    workspace = await connection.scalar(select(tenants.c.name).where(tenants.c.id == tenant_id))
    template = INVITATION_TEMPLATE if task is None else TASK_INVITATION_TEMPLATE
    values = {"workspace_name": str(workspace), "link": link}
    rendered = render(template, values if task is None else values | task.values())
    clients_of(request).email.send(
        EmailMessage(
            to=draft.email,
            template=template,
            link=link,
            subject=rendered.subject,
            text=rendered.text,
            html=rendered.html,
        )
    )
    return invitation_of(row)


@tenant_router.get("", operation_id="listInvitations", **require(Permission.MANAGE_PEOPLE))
async def list_invitations(connection: TenantConnection) -> list[Invitation]:
    rows = await connection.execute(
        select(*invitations.c, EXPIRED)
        .where(invitations.c.tenant_id == literal_column(CURRENT_TENANT), *PENDING)
        .order_by(invitations.c.created_at)
    )
    return [invitation_of(row) for row in rows]


@tenant_router.post(
    "",
    operation_id="createInvitation",
    status_code=201,
    **require(Permission.MANAGE_PEOPLE, write=True),
)
async def create_invitation(
    draft: InvitationDraft,
    request: Request,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> Invitation:
    tenant_id = database_scope(principal).tenant_id
    assert tenant_id is not None
    return await invite(connection, request, principal, tenant_id, draft)


@tenant_router.delete(
    "/{invitation_id}",
    operation_id="revokeInvitation",
    status_code=204,
    response_class=Response,
    **require(Permission.MANAGE_PEOPLE, write=True),
)
async def revoke_invitation(
    invitation_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> None:
    revoked = await connection.scalar(
        update(invitations)
        .where(
            invitations.c.id == invitation_id,
            invitations.c.tenant_id == literal_column(CURRENT_TENANT),
            *PENDING,
        )
        .values(revoked_at=func.now())
        .returning(invitations.c.id)
    )
    if revoked is None:
        raise InvitationNotFoundError
    await record(
        connection,
        actor_of(principal),
        AuditAction.INVITATION_REVOKED,
        AuditTarget.INVITATION,
        invitation_id,
        tenant_id=database_scope(principal).tenant_id,
    )


@tenant_router.post(
    "/{invitation_id}/resend",
    operation_id="resendInvitation",
    status_code=201,
    **require(Permission.MANAGE_PEOPLE, write=True),
)
async def resend_invitation(
    invitation_id: uuid.UUID,
    request: Request,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> Invitation:
    earlier = (
        await connection.execute(
            select(
                invitations.c.email,
                invitations.c.role,
                invitations.c.admin_rights,
                invitations.c.task_id,
            )
            .where(
                invitations.c.id == invitation_id,
                invitations.c.tenant_id == literal_column(CURRENT_TENANT),
                *PENDING,
            )
            .with_for_update()
        )
    ).one_or_none()
    if earlier is None:
        raise InvitationNotFoundError
    tenant_id = database_scope(principal).tenant_id
    assert tenant_id is not None
    draft = InvitationDraft(
        email=earlier.email, role=earlier.role, admin_rights=earlier.admin_rights
    )
    task = (
        None
        if earlier.task_id is None
        else await task_email_of(connection, principal, await task_row(connection, earlier.task_id))
    )
    resent = await invite(connection, request, principal, tenant_id, draft, task)
    await record(
        connection,
        actor_of(principal),
        AuditAction.INVITATION_RESENT,
        AuditTarget.INVITATION,
        resent.id,
        tenant_id=tenant_id,
        details={"replaces": str(invitation_id)},
    )
    return resent


@platform_router.post(
    "/tenants/{tenant_id}/invitations", operation_id="invitePlatformMember", status_code=201
)
async def invite_platform_member(
    tenant_id: uuid.UUID,
    draft: InvitationDraft,
    request: Request,
    principal: CurrentPrincipal,
    connection: PlatformConnection,
) -> Invitation:
    if not await connection.scalar(select(exists().where(tenants.c.id == tenant_id))):
        raise NotFoundError("Tenant not found")
    return await invite(connection, request, principal, tenant_id, draft)


async def task_email_of(
    connection: AsyncConnection, principal: CurrentPrincipal, row: Any
) -> TaskEmail:
    project_name = await connection.scalar(
        select(projects.c.name).where(projects.c.id == row.project_id)
    )
    slide_count = await connection.scalar(
        select(func.count())
        .select_from(review_task_slides)
        .where(review_task_slides.c.task_id == row.id)
    )
    inviter = (
        await connection.scalar(select(users.c.display_name).where(users.c.id == principal.user_id))
        if isinstance(principal, MemberPrincipal)
        else None
    )
    return TaskEmail(
        task_id=row.id,
        inviter_name=str(inviter or "A colleague"),
        project_name=str(project_name),
        task_name=row.name,
        slide_count=int(slide_count or 0),
        due_on=row.due_on,
    )


@task_router.post(
    "/{task_id}/invitations",
    operation_id="inviteTaskReviewer",
    status_code=201,
    **require(Permission.EDIT_PROJECTS, write=True, study_participants=False),
)
async def invite_task_reviewer(
    task_id: uuid.UUID,
    draft: TaskInvitationDraft,
    request: Request,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> Invitation:
    row = await changeable_task(connection, principal, task_id)
    task = await task_email_of(connection, principal, row)
    return await invite(
        connection,
        request,
        principal,
        row.tenant_id,
        InvitationDraft(email=draft.email, role=Role.REVIEWER),
        task,
    )


async def join_task(
    connection: AsyncConnection,
    principal: Principal,
    task_id: uuid.UUID,
    user_id: uuid.UUID,
    subject: str,
) -> TaskLanding | None:
    row = (
        await connection.execute(
            select(review_tasks)
            .join(projects, projects.c.id == review_tasks.c.project_id)
            .where(
                review_tasks.c.id == task_id,
                review_tasks.c.archived_at.is_(None),
                review_tasks.c.signed_off_at.is_(None),
                projects.c.archived_at.is_(None),
                projects.c.deleted_at.is_(None),
            )
        )
    ).one_or_none()
    if row is None:
        return None
    slide_ids = list(
        await connection.scalars(
            select(review_task_slides.c.slide_id)
            .where(review_task_slides.c.task_id == task_id)
            .order_by(review_task_slides.c.position)
        )
    )
    if not slide_ids:
        return None
    joined = await connection.scalar(
        upsert(project_members)
        .values(
            tenant_id=row.tenant_id,
            project_id=row.project_id,
            user_id=user_id,
            role=ProjectRole.REVIEWER,
        )
        .on_conflict_do_nothing()
        .returning(project_members.c.user_id)
    )
    if joined is not None:
        await record(
            connection,
            actor_of(principal),
            AuditAction.PROJECT_MEMBER_SET,
            AuditTarget.PERSON,
            person=subject,
            tenant_id=row.tenant_id,
            details={"project_id": str(row.project_id), "from": None, "to": ProjectRole.REVIEWER},
        )
    await place(connection, row, user_id, slide_ids)
    await audit(
        connection,
        principal,
        AuditAction.TASK_REVIEWER_ADDED,
        row.tenant_id,
        task_id,
        {"reviewer": await person_of(connection, user_id), "slides": len(slide_ids)},
    )
    return TaskLanding(project_id=row.project_id, task_id=task_id, slide_id=slide_ids[0])


@public_router.post("/accept", operation_id="acceptInvitation", **not_for_study_participants())
async def accept_invitation(
    body: InvitationToken, request: Request, principal: CurrentPrincipal
) -> AcceptedInvitation:
    person = signed_in(principal)
    state = auth_state(request)
    async with scoped_transaction(state.engine, AUTH_SCOPE) as connection:
        tenant_id = await connection.scalar(
            select(invitations.c.tenant_id).where(invitations.c.token_hash == digest(body.token))
        )
    if tenant_id is None:
        raise InvitationNotFoundError
    scope = DatabaseScope(tenant_id=tenant_id, user_id=person.user_id, auth=True)
    async with scoped_transaction(state.engine, scope) as connection:
        invitation = (
            await connection.execute(
                select(*invitations.c, EXPIRED)
                .where(invitations.c.token_hash == digest(body.token))
                .with_for_update(of=invitations)
            )
        ).one()
        if invitation.revoked_at is not None:
            raise InvitationNotFoundError
        if invitation.accepted_at is not None:
            raise InvitationUsedError
        status = await connection.scalar(select(tenants.c.status).where(tenants.c.id == tenant_id))
        if status == TenantStatus.SUSPENDED:
            raise TenantSuspendedError
        actor = actor_of(principal)
        if invitation.expired:
            await record(
                connection,
                actor,
                AuditAction.INVITATION_EXPIRED,
                AuditTarget.INVITATION,
                invitation.id,
                tenant_id=tenant_id,
            )
        else:
            email = await connection.scalar(
                select(users.c.email).where(users.c.id == person.user_id)
            )
            if email is None or email.lower() != invitation.email:
                raise InvitationForSomeoneElseError
            member = await connection.scalar(
                select(
                    exists().where(
                        memberships.c.tenant_id == tenant_id,
                        memberships.c.user_id == person.user_id,
                    )
                )
            )
            if member:
                raise AlreadyAMemberError
            await connection.execute(
                insert(memberships).values(
                    tenant_id=tenant_id,
                    user_id=person.user_id,
                    role=invitation.role,
                    admin_rights=invitation.admin_rights,
                )
            )
            await connection.execute(
                update(invitations)
                .where(invitations.c.id == invitation.id)
                .values(accepted_at=func.now())
            )
            await connection.execute(
                update(sessions)
                .where(sessions.c.id_hash == digest(request.cookies.get(SESSION_COOKIE, "")))
                .values(active_tenant_id=tenant_id)
            )
            await connection.execute(
                update(users).where(users.c.id == person.user_id).values(last_tenant_id=tenant_id)
            )
            await record(
                connection,
                actor,
                AuditAction.INVITATION_ACCEPTED,
                AuditTarget.INVITATION,
                invitation.id,
                tenant_id=tenant_id,
            )
            await record(
                connection,
                actor,
                AuditAction.MEMBER_ADDED,
                AuditTarget.PERSON,
                person=person.subject,
                tenant_id=tenant_id,
                details={
                    "role": invitation.role,
                    "admin_rights": invitation.admin_rights,
                    "invitation_id": str(invitation.id),
                },
            )
            landing = (
                None
                if invitation.task_id is None
                else await join_task(
                    connection, principal, invitation.task_id, person.user_id, person.subject
                )
            )
            workspace = next(
                workspace
                for workspace in await own_workspaces(connection, person.user_id)
                if workspace.tenant_id == tenant_id
            )
            return AcceptedInvitation(**workspace.model_dump(), landing=landing)
    raise InvitationExpiredError
