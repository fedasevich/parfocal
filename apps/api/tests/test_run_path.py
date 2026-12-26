from collections.abc import Mapping
from typing import Any

import pytest
from db_support import ApiAs
from test_gpu_warm import FakeModal
from test_job_restarts import LeaseClock, clock
from test_model_runs import Lab, body, control, make_lab, ok, run_async, started
from test_nuclei_run_stage import NUCLEI, BlankMaps, FakeSlides, MemoryStore
from workspace_support import owner

from parfocal_api.waiting_runs import wake_pools_with_work
from parfocal_common.model_runs import (
    NUCLEI_POOL_FUNCTION,
    Detectors,
    claim_model_run,
    run_model_run,
)
from parfocal_common.tumor_maps import POOL_FUNCTION
from parfocal_ml import tumor_map_worker
from parfocal_ml.nuclei_run_worker import nuclei_run_workflow
from parfocal_ml.tumor_map_worker import Drain, drain_model_runs

pytestmark = pytest.mark.db
__all__ = ["clock"]


@pytest.fixture
def lab(api: ApiAs, database: str) -> Lab:
    return make_lab(api, database)


def row(database: str, run: Mapping[str, Any]) -> tuple[object, ...]:
    [found] = owner(database, f"SELECT status, claims FROM jobs WHERE id = '{run['id']}'")
    return found


def test_a_crashed_gpu_run_is_tried_again_by_the_same_container(
    api: ApiAs, lab: Lab, database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    [run] = started(api, lab, parameters=NUCLEI)
    crashes: list[bool] = []

    async def flaky(*arguments: Any) -> None:
        if not crashes:
            crashes.append(True)
            raise RuntimeError("CUDA out of memory")
        await run_model_run(*arguments)

    monkeypatch.setattr(tumor_map_worker, "run_model_run", flaky)
    monkeypatch.setattr("parfocal_common.jobs.CRASH_BACKOFF_SECONDS", 1.0)

    async def go(engine: Any) -> int:
        plan = nuclei_run_workflow(FakeSlides(tissue_right=20), BlankMaps(), MemoryStore(), "L4")
        drain = Drain(0.2, 0.1, lab.tenant)
        return await drain_model_runs(engine, plan, "gpu", drain, Detectors.PARFOCAL)

    assert run_async(database, go) == 2
    assert row(database, run) == ("done", 2)


def test_a_gpu_container_out_of_time_asks_for_the_next_one(
    api: ApiAs, lab: Lab, database: str
) -> None:
    [run] = started(api, lab, parameters=NUCLEI)
    asked: list[str] = []

    async def go(engine: Any) -> int:
        plan = nuclei_run_workflow(FakeSlides(tissue_right=20), BlankMaps(), MemoryStore(), "L4")
        drain = Drain(0.2, 0.1, lab.tenant, claim_for_seconds=0.0)
        return await drain_model_runs(
            engine,
            plan,
            "gpu",
            drain,
            Detectors.PARFOCAL,
            on_left_waiting=lambda: asked.append("again"),
        )

    assert run_async(database, go) == 0
    assert asked == ["again"]
    assert row(database, run) == ("queued", 0)


def test_the_schedule_wakes_only_the_pools_with_waiting_or_abandoned_runs(
    api: ApiAs, lab: Lab, database: str, clock: LeaseClock
) -> None:
    owner(database, "UPDATE jobs SET status = 'cancelled' WHERE status IN ('queued', 'running')")

    def woken() -> list[str]:
        modal = FakeModal()

        async def go(engine: Any) -> list[str]:
            return await wake_pools_with_work(engine, modal)

        run_async(database, go)
        return [name for name, _ in modal.spawned]

    assert woken() == []
    started(api, lab, parameters=NUCLEI)
    assert woken() == [NUCLEI_POOL_FUNCTION]

    async def hold(engine: Any) -> None:
        plan = nuclei_run_workflow(FakeSlides(tissue_right=20), BlankMaps(), MemoryStore(), "L4")
        assert await claim_model_run(engine, "stopped", plan, lab.tenant) is not None

    run_async(database, hold)
    assert woken() == []
    clock.pass_lease()
    assert woken() == [NUCLEI_POOL_FUNCTION]
    started(api, lab, parameters={"detector": {"name": "camelyon-tumor"}})
    assert sorted(woken()) == sorted([NUCLEI_POOL_FUNCTION, POOL_FUNCTION])


def test_deleting_a_slide_stops_its_paid_runs(api: ApiAs, lab: Lab, database: str) -> None:
    asked = body([lab.slides[1]], parameters=NUCLEI)
    [run] = ok(api(lab.people["owner"]).post(lab.runs, json=asked))
    slide = str(lab.slides[1])
    deleted = api(lab.people["owner"]).post(
        f"/api/projects/{lab.project}/slides/delete", json={"slide_ids": [slide]}
    )
    assert deleted.status_code == 200, deleted.text
    assert row(database, run)[0] == "cancelled"
    logged = owner(
        database,
        "SELECT details::jsonb->>'because' FROM audit_events "
        f"WHERE action = 'model-run.cancelled' AND target_id = '{run['id']}'",
    )
    assert logged == [("slide-deleted",)]
    back = api(lab.people["owner"]).post(
        f"/api/projects/{lab.project}/slides/restore", json={"slide_ids": [slide]}
    )
    assert back.status_code == 200, back.text
    assert control(api, lab, run, "resume").status_code == 200
    assert row(database, run)[0] == "queued"
