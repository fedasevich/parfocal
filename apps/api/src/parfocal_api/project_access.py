import uuid
from collections.abc import Sequence

from sqlalchemy import ColumnElement, Select, and_, exists, false, or_, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.permissions import (
    PROJECT_MATRIX,
    Grant,
    Permission,
    grant_of,
    in_project,
)
from parfocal_api.principals import MemberPrincipal, Principal, ServicePrincipal
from parfocal_api.problems import NotFoundError
from parfocal_api.shared_reads import shared_reads
from parfocal_api.tables import (
    ProjectRole,
    Role,
    adjudication_objects,
    adjudications,
    memberships,
    project_members,
    projects,
    review_assignments,
    review_tasks,
)

READERS = tuple(
    role
    for role, grant in PROJECT_MATRIX[Permission.SEE_SLIDES].items()
    if grant in {Grant.ALL, Grant.VIEW_ONLY}
)

LIVE_PROJECTS = select(projects.c.id).where(projects.c.deleted_at.is_(None))


async def role_in(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    *,
    deleted_too: bool = False,
) -> ProjectRole | None:
    if not isinstance(principal, MemberPrincipal):
        return None
    statement = select(project_members.c.role).where(
        project_members.c.project_id == project_id,
        project_members.c.user_id == principal.user_id,
    )
    if not deleted_too:
        statement = statement.where(project_members.c.project_id.in_(LIVE_PROJECTS))
    role = await connection.scalar(statement)
    return ProjectRole(role) if role else None


async def is_live(connection: AsyncConnection, project_id: uuid.UUID) -> bool:
    return bool(
        await connection.scalar(
            select(exists().where(projects.c.id == project_id, projects.c.deleted_at.is_(None)))
        )
    )


async def live_role(
    connection: AsyncConnection, principal: MemberPrincipal, project_id: uuid.UUID
) -> tuple[bool, ProjectRole | None]:
    live = exists().where(projects.c.id == project_id, projects.c.deleted_at.is_(None))
    role = (
        select(project_members.c.role)
        .where(
            project_members.c.project_id == project_id,
            project_members.c.user_id == principal.user_id,
        )
        .scalar_subquery()
    )
    found = (await connection.execute(select(live.label("live"), role.label("role")))).one()
    return bool(found.live), ProjectRole(found.role) if found.live and found.role else None


async def project_grant(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    permission: Permission,
) -> Grant:
    if isinstance(principal, MemberPrincipal):
        live, role = await live_role(connection, principal, project_id)
    else:
        live, role = await is_live(connection, project_id), None
    if not live:
        return Grant.NONE
    workspace = grant_of(principal, permission)
    if isinstance(principal, ServicePrincipal):
        return workspace
    return in_project(workspace, permission, role)


def reads_whole(grant: Grant) -> bool:
    return grant in {Grant.ALL, Grant.VIEW_ONLY}


async def require_reading(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    missing: str,
) -> None:
    if reads_whole(await project_grant(connection, principal, project_id, Permission.SEE_SLIDES)):
        return
    raise NotFoundError(missing)


def read_whole_by(user_id: uuid.UUID) -> Select[tuple[uuid.UUID]]:
    return select(project_members.c.project_id).where(
        project_members.c.user_id == user_id,
        project_members.c.role.in_(READERS),
    )


def readable(principal: Principal, project_column: ColumnElement[uuid.UUID]) -> ColumnElement[bool]:
    live = project_column.in_(LIVE_PROJECTS)
    if isinstance(principal, ServicePrincipal):
        return live
    assert isinstance(principal, MemberPrincipal)
    return and_(
        live,
        project_column.in_(read_whole_by(principal.user_id)),
    )


def assigned_slides(principal: Principal) -> Select[tuple[uuid.UUID]]:
    user_id = principal.user_id if isinstance(principal, MemberPrincipal) else None
    return (
        select(review_assignments.c.slide_id)
        .join(review_tasks, review_tasks.c.id == review_assignments.c.task_id)
        .where(
            review_assignments.c.user_id == user_id,
            review_assignments.c.released_at.is_(None),
            review_tasks.c.archived_at.is_(None),
        )
    )


def adjudicated_where(principal: MemberPrincipal) -> list[ColumnElement[bool]]:
    return [
        adjudications.c.adjudicator_user_id == principal.user_id,
        adjudications.c.declined_at.is_(None),
        review_tasks.c.archived_at.is_(None),
        review_tasks.c.project_id.in_(LIVE_PROJECTS),
        review_tasks.c.project_id.in_(
            select(project_members.c.project_id).where(
                project_members.c.user_id == principal.user_id
            )
        ),
    ]


def adjudicated_slides(principal: MemberPrincipal) -> Select[tuple[uuid.UUID]]:
    return (
        select(adjudication_objects.c.slide_id)
        .join(adjudications, adjudications.c.id == adjudication_objects.c.adjudication_id)
        .join(review_tasks, review_tasks.c.id == adjudications.c.task_id)
        .where(*adjudicated_where(principal))
    )


def adjudicated_tasks(principal: MemberPrincipal) -> Select[tuple[uuid.UUID]]:
    return (
        select(adjudications.c.task_id)
        .join(review_tasks, review_tasks.c.id == adjudications.c.task_id)
        .where(*adjudicated_where(principal))
    )


async def slides_read(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    slide_ids: Sequence[uuid.UUID],
) -> set[uuid.UUID]:
    if not isinstance(principal, MemberPrincipal):
        grant = await project_grant(connection, principal, project_id, Permission.SEE_SLIDES)
        return set(slide_ids) if reads_whole(grant) else set()
    mine = assigned_slides(principal).where(review_assignments.c.slide_id.in_(slide_ids))
    judged = adjudicated_slides(principal).where(adjudication_objects.c.slide_id.in_(slide_ids))
    async with shared_reads(connection) as reads:
        granted = reads.start(
            project_grant(reads.connection, principal, project_id, Permission.SEE_SLIDES)
        )
        named = reads.start(
            reads.connection.scalars(select(mine.union(judged).subquery().c.slide_id))
        )
    grant = granted.result()
    if reads_whole(grant):
        return set(slide_ids)
    return set(named.result()) if grant is Grant.ASSIGNED else set()


async def reads_slide(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
) -> bool:
    return slide_id in await slides_read(connection, principal, project_id, [slide_id])


async def require_slide_reading(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
    missing: str,
) -> None:
    if await reads_slide(connection, principal, project_id, slide_id):
        return
    await require_reading(connection, principal, project_id, missing)


async def reviews_slide(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
) -> Grant:
    grant = await project_grant(connection, principal, project_id, Permission.REVIEW)
    if grant is Grant.ASSIGNED and not await reads_slide(
        connection, principal, project_id, slide_id
    ):
        return Grant.NONE
    return grant


def readable_slide(
    principal: Principal,
    project_column: ColumnElement[uuid.UUID],
    slide_column: ColumnElement[uuid.UUID],
) -> ColumnElement[bool]:
    if isinstance(principal, ServicePrincipal):
        return readable(principal, project_column)
    judged = (
        slide_column.in_(adjudicated_slides(principal))
        if isinstance(principal, MemberPrincipal)
        else false()
    )
    return and_(
        project_column.in_(LIVE_PROJECTS),
        or_(
            readable(principal, project_column),
            slide_column.in_(assigned_slides(principal)),
            judged,
        ),
    )


async def principal_of(
    connection: AsyncConnection, tenant_id: uuid.UUID, user_id: uuid.UUID
) -> MemberPrincipal | None:
    row = (
        await connection.execute(
            select(memberships.c.role, memberships.c.admin_rights).where(
                memberships.c.tenant_id == tenant_id,
                memberships.c.user_id == user_id,
                memberships.c.deactivated_at.is_(None),
            )
        )
    ).one_or_none()
    if row is None:
        return None
    return MemberPrincipal("", tenant_id, user_id, Role(row.role), row.admin_rights)
