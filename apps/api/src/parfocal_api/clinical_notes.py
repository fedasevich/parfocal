import uuid
from typing import Annotated

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import select, update

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.cases import CaseDetail, case_detail
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import database_scope
from parfocal_api.problems import NotFoundError
from parfocal_api.projects import require_owner
from parfocal_api.tables import cases

RequesterText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]

router = APIRouter(tags=["cases"])


class RequestedByChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    requested_by: RequesterText | None


@router.put(
    "/api/cases/{case_id}/requested-by",
    operation_id="setCaseRequestedBy",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def set_case_requested_by(
    case_id: uuid.UUID,
    change: RequestedByChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> CaseDetail:
    requested_by = change.requested_by or None
    row = (
        await connection.execute(
            select(cases.c.project_id, cases.c.requested_by).where(
                cases.c.id == case_id, cases.c.deleted_at.is_(None)
            )
        )
    ).one_or_none()
    if row is None:
        raise NotFoundError("Case not found")
    await require_owner(connection, principal, row.project_id)
    if requested_by != row.requested_by:
        await connection.execute(
            update(cases).where(cases.c.id == case_id).values(requested_by=requested_by)
        )
        await record(
            connection,
            actor_of(principal),
            AuditAction.CASE_REQUESTED_BY_CHANGED,
            AuditTarget.CASE,
            case_id,
            tenant_id=database_scope(principal).tenant_id,
            details={"cleared": requested_by is None},
        )
    return await case_detail(connection, principal, case_id)
