import uuid

from fastapi import APIRouter
from sqlalchemy import insert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.folders import (
    FolderDetail,
    FolderDraft,
    FolderNameTakenError,
    folder_detail,
    next_folder_position,
    not_the_loose_marker,
    require_free_folder_name,
)
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.problems import ForbiddenError
from parfocal_api.projects import require_open_project, require_owner
from parfocal_api.tables import folders

__all__ = [
    "FolderDraft",
    "FolderNameTakenError",
    "OnlyMembersCreateError",
    "create_folder",
    "creator_of",
    "name_for",
    "not_the_loose_marker",
    "router",
]


class OnlyMembersCreateError(ForbiddenError):
    code = "members-only"
    title = "Only members of this workspace create folders"


def creator_of(principal: Principal) -> MemberPrincipal:
    if not isinstance(principal, MemberPrincipal):
        raise OnlyMembersCreateError
    return principal


async def name_for(connection: AsyncConnection, project_id: uuid.UUID, draft: FolderDraft) -> str:
    return await require_free_folder_name(connection, project_id, draft.name)


router = APIRouter(prefix="/api/projects/{project_id}/folders", tags=["folders"])


@router.post(
    "",
    operation_id="createFolder",
    status_code=201,
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def create_folder(
    project_id: uuid.UUID,
    draft: FolderDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> FolderDetail:
    creator = creator_of(principal)
    tenant_id = creator.tenant_id
    await require_open_project(connection, project_id)
    await require_owner(connection, principal, project_id)
    folder_id = uuid.uuid4()
    await connection.execute(
        insert(folders).values(
            id=folder_id,
            tenant_id=tenant_id,
            project_id=project_id,
            name=await name_for(connection, project_id, draft),
            position=next_folder_position(project_id),
            created_by_user_id=creator.user_id,
        )
    )
    await record(
        connection,
        actor_of(principal),
        AuditAction.FOLDER_CREATED,
        AuditTarget.FOLDER,
        folder_id,
        tenant_id=tenant_id,
    )
    return await folder_detail(connection, principal, project_id, folder_id)
