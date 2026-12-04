import uuid
from typing import Annotated

from fastapi import APIRouter
from pydantic import AfterValidator, BaseModel, StringConstraints
from sqlalchemy import exists, insert, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.folders import FolderDetail, folder_detail
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.problems import ConflictError, ForbiddenError
from parfocal_api.projects import require_open_project, require_owner
from parfocal_api.tables import folders
from parfocal_common.object_ids import LOOSE_FOLDER


def not_the_loose_marker(name: str) -> str:
    if name == LOOSE_FOLDER:
        raise ValueError("~ stands for slides outside a folder and cannot be a folder name")
    return name


class FolderDraft(BaseModel):
    name: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=100),
        AfterValidator(not_the_loose_marker),
    ]


class FolderNameTakenError(ConflictError):
    code = "folder-name-taken"
    title = "This folder name is already used in this project"


class OnlyMembersCreateError(ForbiddenError):
    code = "members-only"
    title = "Only members of this workspace create folders"


def creator_of(principal: Principal) -> MemberPrincipal:
    if not isinstance(principal, MemberPrincipal):
        raise OnlyMembersCreateError
    return principal


async def name_for(connection: AsyncConnection, project_id: uuid.UUID, draft: FolderDraft) -> str:
    taken = await connection.scalar(
        select(exists().where(folders.c.project_id == project_id, folders.c.name == draft.name))
    )
    if taken:
        raise FolderNameTakenError
    return draft.name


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
