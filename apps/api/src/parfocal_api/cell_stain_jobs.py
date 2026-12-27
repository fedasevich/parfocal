import uuid

from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.cell_crop_jobs import runs_in_a_worker
from parfocal_common.jobs import Step, Workflow, enqueue

STAIN_JOB = "cell-stain"
STAIN_STEP = "measure"
STAIN_LEASE_SECONDS = 600.0

STAIN_PLAN = Workflow(
    kind=STAIN_JOB, steps=[Step(STAIN_STEP, runs_in_a_worker)], lease_seconds=STAIN_LEASE_SECONDS
)


async def queue_stain(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID | None,
    result_set_id: uuid.UUID,
) -> uuid.UUID:
    return await enqueue(
        connection, STAIN_PLAN, tenant_id, project_id, {"result_set_id": str(result_set_id)}
    )


async def queue_edit_stain(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID | None,
    count_id: uuid.UUID,
) -> uuid.UUID:
    return await enqueue(connection, STAIN_PLAN, tenant_id, project_id, {"count_id": str(count_id)})
