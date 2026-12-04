import uuid
from typing import Annotated

from fastapi import APIRouter
from pydantic import AfterValidator, BaseModel, StringConstraints
from sqlalchemy import exists, insert, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.folders import CaseDetail, case_detail
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.problems import ConflictError, ForbiddenError
from parfocal_api.projects import require_open_project, require_owner
from parfocal_api.tables import folders
from parfocal_common.object_ids import LOOSE_FOLDER


def not_the_loose_case(label: str) -> str:
    if label == LOOSE_FOLDER:
        raise ValueError("~ stands for slides without a case and cannot be a case label")
    return label


class CaseDraft(BaseModel):
    project_id: uuid.UUID
    label: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=100),
        AfterValidator(not_the_loose_case),
    ]


class CaseLabelTakenError(ConflictError):
    code = "case-label-taken"
    title = "This case ID is already used in this project"


class OnlyMembersCreateError(ForbiddenError):
    code = "members-only"
    title = "Only members of this workspace create cases"


def creator_of(principal: Principal) -> MemberPrincipal:
    if not isinstance(principal, MemberPrincipal):
        raise OnlyMembersCreateError
    return principal


async def label_for(connection: AsyncConnection, draft: CaseDraft) -> str:
    taken = await connection.scalar(
        select(
            exists().where(folders.c.project_id == draft.project_id, folders.c.name == draft.label)
        )
    )
    if taken:
        raise CaseLabelTakenError
    return draft.label


router = APIRouter(prefix="/api/cases", tags=["cases"])


@router.post(
    "",
    operation_id="createCase",
    status_code=201,
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def create_case(
    draft: CaseDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> CaseDetail:
    creator = creator_of(principal)
    tenant_id = creator.tenant_id
    await require_open_project(connection, draft.project_id)
    await require_owner(connection, principal, draft.project_id)
    case_id = uuid.uuid4()
    await connection.execute(
        insert(folders).values(
            id=case_id,
            tenant_id=tenant_id,
            project_id=draft.project_id,
            name=await label_for(connection, draft),
            created_by_user_id=creator.user_id,
        )
    )
    await record(
        connection,
        actor_of(principal),
        AuditAction.CASE_CREATED,
        AuditTarget.CASE,
        case_id,
        tenant_id=tenant_id,
    )
    return await case_detail(connection, principal, case_id)
