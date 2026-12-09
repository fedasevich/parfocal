import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.blinding import user_of
from parfocal_api.principals import Principal
from parfocal_api.problems import BadRequestError
from parfocal_api.tables import model_runs

MAX_KEY = 200
KEYS = uuid.UUID("5d3d1a52-8b0e-4b6f-9a35-2f2d9a0c7a11")


class RunKeyInvalidError(BadRequestError):
    code = "idempotency-key-invalid"
    title = "The Idempotency-Key must be 1 to 200 characters"


def batch_for(principal: Principal, project_id: uuid.UUID, key: str | None) -> uuid.UUID:
    if key is None:
        return uuid.uuid4()
    if not 0 < len(key) <= MAX_KEY:
        raise RunKeyInvalidError
    return uuid.uuid5(KEYS, f"{project_id}:{user_of(principal)}:{key}")


async def started_before(
    connection: AsyncConnection, batch_id: uuid.UUID, key: str | None
) -> list[uuid.UUID]:
    if key is None:
        return []
    await connection.execute(
        select(func.pg_advisory_xact_lock(func.hashtextextended(str(batch_id), 0)))
    )
    rows = await connection.execute(
        select(model_runs.c.job_id)
        .where(model_runs.c.batch_id == batch_id)
        .order_by(model_runs.c.created_at, model_runs.c.job_id)
    )
    return [row.job_id for row in rows]
