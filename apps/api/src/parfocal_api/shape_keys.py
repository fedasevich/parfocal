import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.principals import MemberPrincipal, Principal, ServicePrincipal

SHAPES = uuid.UUID("c0a3f0de-6b0f-4d55-9a0e-4e6f0a6f2b71")


def owner_of_keys(principal: Principal) -> str:
    match principal:
        case MemberPrincipal(tenant_id=tenant_id, user_id=user_id):
            return f"{tenant_id}:user:{user_id}"
        case ServicePrincipal(tenant_id=tenant_id, account_id=account_id):
            return f"{tenant_id}:account:{account_id}"
        case _:
            raise TypeError("Only a workspace member or account draws shapes")


def shape_id_for(
    principal: Principal, slide_id: uuid.UUID, task_id: uuid.UUID | None, client_id: uuid.UUID
) -> uuid.UUID:
    return uuid.uuid5(SHAPES, f"{owner_of_keys(principal)}:{slide_id}:{task_id}:{client_id}")


async def hold_keys(connection: AsyncConnection, principal: Principal, slide_id: uuid.UUID) -> None:
    held = f"{SHAPES}:{owner_of_keys(principal)}:{slide_id}"
    await connection.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(held, 0))))
