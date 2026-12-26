import logging

from sqlalchemy.ext.asyncio import AsyncEngine

from parfocal_api.settings import ApiSettings
from parfocal_common.db import create_engine, require_row_security
from parfocal_common.jobs import any_waiting, jobs_for
from parfocal_common.model_runs import (
    PLAN,
    Detectors,
    detectors_of,
    wake_lab_model_pool,
    wake_nuclei_pool,
)
from parfocal_common.tumor_maps import PLAN as TUMOR_PLAN
from parfocal_common.tumor_maps import wake_tumor_map_pool
from parfocal_common.warm_gate import Pools

logger = logging.getLogger("parfocal.api.waiting_runs")

QUEUES = (
    (
        "nuclei",
        jobs_for({PLAN.kind: PLAN}, only=detectors_of(Detectors.PARFOCAL)),
        wake_nuclei_pool,
    ),
    ("lab", jobs_for({PLAN.kind: PLAN}, only=detectors_of(Detectors.LAB)), wake_lab_model_pool),
    ("tumor-map", jobs_for({TUMOR_PLAN.kind: TUMOR_PLAN}), wake_tumor_map_pool),
)


async def wake_pools_with_work(engine: AsyncEngine, pools: Pools) -> list[str]:
    woken = [name for name, mine, wake in QUEUES if await any_waiting(engine, mine) and wake(pools)]
    if woken:
        logger.info("pools woken for waiting runs", extra={"count": len(woken)})
    return woken


async def run_once(settings: ApiSettings, pools: Pools) -> list[str]:
    engine = create_engine(str(settings.database_url))
    try:
        await require_row_security(engine)
        return await wake_pools_with_work(engine, pools)
    finally:
        await engine.dispose()
