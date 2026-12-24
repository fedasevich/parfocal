import uuid
from typing import Annotated, Any

from fastapi import APIRouter
from pydantic import BaseModel, StringConstraints
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction
from parfocal_api.blinding import require_ai_shown
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal
from parfocal_api.problems import NotFoundError
from parfocal_api.projects import visible
from parfocal_api.result_sets import (
    Name,
    ResultSet,
    audit,
    require_uploading,
    result_set_of,
    set_row,
)
from parfocal_api.tables import ResultSource, result_sets

type Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]


class ResultSetChange(BaseModel):
    name: Name | None = None
    note: Note | None = None


class ProjectRename(BaseModel):
    from_name: Name
    name: Name
    note: Note | None = None


class ProjectRenamed(BaseModel):
    renamed: int


router = APIRouter(prefix="/api/result-sets", tags=["result-sets"])
project_router = APIRouter(prefix="/api/projects/{project_id}/result-sets", tags=["result-sets"])


def values_of(row: Any, change: ResultSetChange | ProjectRename) -> dict[str, Any]:
    wanted: dict[str, Any] = {}
    if change.name is not None:
        wanted["name"] = change.name
    if change.note is not None:
        wanted["note"] = change.note or None
    return {field: value for field, value in wanted.items() if getattr(row, field) != value}


async def apply(
    connection: AsyncConnection,
    principal: Principal,
    row: Any,
    values: dict[str, Any],
    scope: str,
) -> None:
    if not values:
        return
    kept = {"original_name": row.original_name or row.name} if "name" in values else {}
    await connection.execute(
        update(result_sets).where(result_sets.c.id == row.id).values(**values, **kept)
    )
    details: dict[str, Any] = {
        "slide_id": str(row.slide_id),
        "fields": sorted(values),
        "scope": scope,
    }
    if "name" in values:
        details["from_name"] = row.name
        details["name"] = values["name"]
    await audit(
        connection, principal, AuditAction.RESULT_SET_CHANGED, row.tenant_id, row.id, details
    )


@router.patch(
    "/{result_set_id}",
    operation_id="updateResultSet",
    **require(Permission.UPLOAD_SLIDES, write=True),
)
async def update_result_set(
    result_set_id: uuid.UUID,
    change: ResultSetChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> ResultSet:
    row = await set_row(connection, principal, result_set_id)
    if row.source == ResultSource.DRAWN:
        raise NotFoundError("Result set not found")
    await require_ai_shown(connection, principal, row.project_id, row.slide_id)
    await require_uploading(connection, principal, row.project_id, row.archived_at is not None)
    await apply(connection, principal, row, values_of(row, change), "set")
    return result_set_of(await set_row(connection, principal, result_set_id))


@project_router.post(
    "/rename",
    operation_id="renameProjectResultSets",
    **require(Permission.UPLOAD_SLIDES, write=True),
)
async def rename_project_result_sets(
    project_id: uuid.UUID,
    change: ProjectRename,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> ProjectRenamed:
    project = await visible(connection, principal, project_id)
    await require_uploading(connection, principal, project_id, project.archived_at is not None)
    rows = (
        await connection.execute(
            select(result_sets)
            .where(
                result_sets.c.project_id == project_id,
                result_sets.c.deleted_at.is_(None),
                result_sets.c.source != ResultSource.DRAWN,
                func.lower(result_sets.c.name) == change.from_name.lower(),
            )
            .order_by(result_sets.c.created_at)
        )
    ).all()
    if not rows:
        raise NotFoundError("No result set has that name")
    for row in rows:
        await apply(connection, principal, row, values_of(row, change), "project")
    return ProjectRenamed(renamed=len(rows))
