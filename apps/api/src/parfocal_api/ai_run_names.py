import uuid
from collections.abc import Sequence
from typing import Annotated, Any

from pydantic import AfterValidator, StringConstraints
from sqlalchemy import ColumnElement, Uuid, any_, cast, delete, select
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.blinding import user_of
from parfocal_api.principals import Principal
from parfocal_api.problems import ForbiddenError
from parfocal_api.tables import ai_run_names


def name_or_none(name: str) -> str | None:
    return name or None


type RunName = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=120), AfterValidator(name_or_none)
]


class RenamingRunNotAllowedError(ForbiddenError):
    code = "renaming-run-not-allowed"
    title = "Only the person who started a run and the project's owners rename it"


def among(column: Any, ids: Sequence[uuid.UUID]) -> ColumnElement[bool]:
    return column == any_(cast(list(ids), ARRAY(Uuid[uuid.UUID]())))


async def names_of(
    connection: AsyncConnection, launch_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, str]:
    if not launch_ids:
        return {}
    rows = await connection.execute(
        select(ai_run_names.c.launch_id, ai_run_names.c.name).where(
            among(ai_run_names.c.launch_id, launch_ids)
        )
    )
    return {row.launch_id: row.name for row in rows}


async def save_name(
    connection: AsyncConnection,
    principal: Principal,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    launch_id: uuid.UUID,
    name: str | None,
) -> None:
    before = (await names_of(connection, [launch_id])).get(launch_id)
    if name == before:
        return
    if name is None:
        await connection.execute(delete(ai_run_names).where(ai_run_names.c.launch_id == launch_id))
    else:
        values = {"name": name, "named_by_user_id": user_of(principal)}
        await connection.execute(
            upsert(ai_run_names)
            .values(tenant_id=tenant_id, project_id=project_id, launch_id=launch_id, **values)
            .on_conflict_do_update(
                index_elements=[ai_run_names.c.tenant_id, ai_run_names.c.launch_id],
                set_=values,
            )
        )
    await record(
        connection,
        actor_of(principal),
        AuditAction.AI_RUN_RENAMED,
        AuditTarget.AI_RUN,
        launch_id,
        tenant_id=tenant_id,
        details={"project_id": str(project_id), "old_name": before, "new_name": name},
    )
