import asyncio
import uuid
from collections.abc import Awaitable, Callable, Iterator, Mapping, Sequence
from pathlib import Path
from typing import Any

import httpx2
import pytest
from db_support import ApiAs
from fixture_support import fixture_path
from link_support import Site, serving
from storage_support import TEST_STORAGE, with_store
from test_job_restarts import (
    LeaseClock,
    WorkerDiedError,
    clock,
    dying_store,
    execute,
    ingest_with,
    job_row,
    make_job,
    run,
    slides_of,
    take,
    take_and_run,
    uploaded,
)
from test_link_imports import linked, listing, start
from test_uploads import complete, listed, send_part, team
from test_uploads import create as create_upload
from upload_support import Lab, exists, run_worker, send_file, start_upload, status_of
from workspace_support import owner

from parfocal_api.stale_uploads import abort_stale_uploads, drop_abandoned_files
from parfocal_common import jobs as engine_jobs
from parfocal_common.jobs import (
    Step,
    StepRun,
    Workflow,
    work,
    worker_name,
)
from parfocal_common.link_imports import source_key
from parfocal_common.object_store import (
    CompletedObject,
    ObjectStore,
    StorageError,
    StoredPart,
)
from parfocal_ingest.link_fetch import link_fetch_workflow
from parfocal_ingest.result_import import result_import_workflow
from parfocal_ingest.workflow import Resources

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]
__all__ = ["clock", "linked", "team"]


@pytest.fixture
def site() -> Iterator[Site]:
    with serving() as served:
        yield served


def quick(kind: str, body: Callable[[StepRun], Awaitable[Mapping[str, Any]]]) -> Workflow:
    return Workflow(kind=kind, steps=[Step("only", body)], lease_seconds=60.0)


async def nothing(step: StepRun) -> Mapping[str, Any]:
    return {"by": step.worker}


def test_two_workers_in_containers_with_one_host_name_and_pid_have_two_names() -> None:
    names = {worker_name() for _ in range(3)}
    assert len(names) == 3
    assert all(len(name) <= 80 for name in names)


def test_the_heartbeat_outlives_a_database_error(
    database: str, clock: LeaseClock, monkeypatch: pytest.MonkeyPatch
) -> None:
    renewed: list[bool] = []
    real = engine_jobs.renew_once

    async def flaky(*arguments: Any) -> None:
        renewed.append(len(renewed) > 0)
        if len(renewed) == 1:
            raise ConnectionError("the database restarted")
        await real(*arguments)

    monkeypatch.setattr(engine_jobs, "renew_once", flaky)

    async def slow(step: StepRun) -> Mapping[str, Any]:
        for _ in range(100):
            if len(renewed) >= 2:
                break
            await asyncio.sleep(0.05)
        return {}

    plan = Workflow(kind="test-heartbeat", steps=[Step("only", slow)], lease_seconds=0.9)
    tenant, job = make_job(database, plan)
    take_and_run(database, plan, "worker-a", tenant)
    assert renewed[:2] == [False, True]
    assert job_row(database, job)[0] == "done"


def test_a_restarted_worker_waits_for_the_lease_its_stopped_self_left(database: str) -> None:
    plan = quick("test-linger", nothing)
    tenant, job = make_job(database, plan)
    assert take(database, plan, "stopped", tenant) is not None
    owner(
        database,
        f"UPDATE jobs SET lease_until = clock_timestamp() + interval '1.5 s' WHERE id = '{job}'",
    )

    async def go(engine: Any) -> int:
        return await work(engine, [plan], "restarted", 0.2, 0.1, tenant)

    assert run(database, go) == 1
    assert job_row(database, job) == ("done", 2, "restarted", None)


def test_an_idle_worker_leaves_a_job_whose_worker_is_alive(database: str) -> None:
    plan = quick("test-alive", nothing)
    tenant, job = make_job(database, plan)
    assert take(database, plan, "alive", tenant) is not None

    async def go(engine: Any) -> int:
        async def beat() -> None:
            while True:
                await asyncio.sleep(0.2)
                async with engine.begin():
                    pass
                await asyncio.to_thread(
                    owner,
                    database,
                    "UPDATE jobs SET lease_until = clock_timestamp() + interval '60 s' "
                    f"WHERE id = '{job}'",
                )

        beating = asyncio.create_task(beat())
        try:
            return await asyncio.wait_for(work(engine, [plan], "idle", 0.2, 0.1, tenant), 10)
        finally:
            beating.cancel()

    assert run(database, go) == 0
    assert job_row(database, job)[2] == "alive"


def test_a_worker_out_of_time_hands_the_waiting_jobs_on(database: str) -> None:
    plan = quick("test-shift", nothing)
    tenant, job = make_job(database, plan)
    called: list[str] = []

    async def go(engine: Any) -> int:
        return await work(
            engine,
            [plan],
            "tired",
            0.2,
            0.1,
            tenant,
            stop_after_seconds=0.0,
            on_left_waiting=lambda: called.append("again"),
        )

    assert run(database, go) == 0
    assert called == ["again"]
    take_and_run(database, plan, "next", tenant)
    assert run(database, go) == 0
    assert called == ["again"]
    assert job_row(database, job)[0] == "done"


def test_a_finished_file_whose_answer_was_lost_is_completed_on_the_next_try(
    api: ApiAs, database: str, team: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    upload = create_upload(api, team.lead, team.project, 10)
    send_part(api, team.lead, upload, 1, b"0123456789")
    parts = listed(api, team.lead, upload)
    storage = api.app.state.storage
    real = storage.complete_multipart_upload

    async def stopped(*arguments: Any) -> None:
        await real(*arguments)
        raise StorageError(500, "stopped")

    monkeypatch.setattr(storage, "complete_multipart_upload", stopped)
    with pytest.raises(StorageError):
        complete(api, team.lead, upload, parts)
    monkeypatch.undo()
    resumed = listed(api, team.lead, upload)
    assert [(part["PartNumber"], part["Size"]) for part in resumed] == [(1, 10)]
    done = complete(api, team.lead, upload, resumed)
    assert done.status_code == 200, done.text
    again = complete(api, team.lead, upload, parts)
    assert again.json()["job_id"] == done.json()["job_id"]
    queued = owner(
        database, f"SELECT count(*) FROM jobs WHERE input->>'upload_id' = '{upload['uploadId']}'"
    )
    assert queued == [(1,)]


def test_a_cancelled_or_forgotten_upload_leaves_no_file_storage_already_joined(
    api: ApiAs, database: str, team: Any
) -> None:
    def joined() -> Any:
        upload = create_upload(api, team.lead, team.project, 10)
        send_part(api, team.lead, upload, 1, b"0123456789")
        [(storage_id,)] = owner(
            database, f"SELECT storage_upload_id FROM uploads WHERE id = '{upload['uploadId']}'"
        )

        async def go(store: ObjectStore) -> None:
            stored = await store.list_parts(upload["key"], str(storage_id))
            await store.complete_multipart_upload(upload["key"], str(storage_id), stored)

        with_store(go)
        assert exists(upload["key"])
        return upload

    cancelled = joined()
    response = api(team.lead).delete(
        f"/api/uploads/s3/multipart/{cancelled['uploadId']}", params={"key": cancelled["key"]}
    )
    assert response.status_code == 200, response.text
    assert not exists(cancelled["key"])
    forgotten = joined()
    owner(
        database,
        "UPDATE uploads SET last_activity_at = now() - interval '25 hours' "
        f"WHERE id = '{forgotten['uploadId']}'",
    )

    async def sweep(engine: Any) -> list[uuid.UUID]:
        async with httpx2.AsyncClient() as http:
            return await abort_stale_uploads(engine, ObjectStore(TEST_STORAGE, http))

    assert uuid.UUID(forgotten["uploadId"]) in run(database, sweep)
    assert not exists(forgotten["key"])


def test_the_status_of_a_deleted_slide_ends_instead_of_processing_for_ever(
    api: ApiAs, database: str, lab: Lab, tmp_path: Path
) -> None:
    upload, _ = uploaded(api, lab, "deleted-later.tiff")
    run_worker(database, lab.tenant_id, tmp_path)
    ready = status_of(api, lab.lead, upload)
    assert ready["status"] == "ready"
    owner(database, f"UPDATE slides SET deleted_at = now() WHERE id = '{ready['slide_id']}'")
    state = status_of(api, lab.lead, upload)
    assert (state["status"], state["reason"]) == ("failed", "slide-deleted")
    assert "restore" in state["message"]


def test_a_check_stopped_three_times_says_what_to_do_and_leaves_no_file(
    api: ApiAs, database: str, lab: Lab, clock: LeaseClock, tmp_path: Path
) -> None:
    upload, job = uploaded(api, lab, "stops-thrice.tiff")
    dying = ingest_with(tmp_path / "a", dying_store("tissue.png"))
    for worker in ("a", "b", "c"):
        claimed = take(database, dying, worker, lab.tenant_id)
        assert claimed is not None
        with pytest.raises(WorkerDiedError):
            execute(database, claimed, worker)
        clock.pass_lease()
    assert take(database, dying, "d", lab.tenant_id) is None
    state = status_of(api, lab.lead, upload)
    assert (state["reason"], state["failure_class"]) == ("too-many-claims", "transient")
    assert "Upload it again" in state["message"]
    assert exists(upload["key"])
    owner(database, f"UPDATE jobs SET finished_at = now() - interval '25 hours' WHERE id = '{job}'")

    async def sweep(engine: Any) -> list[uuid.UUID]:
        async with httpx2.AsyncClient() as http:
            return await drop_abandoned_files(engine, ObjectStore(TEST_STORAGE, http))

    assert uuid.UUID(upload["uploadId"]) in run(database, sweep)
    assert not exists(upload["key"])
    assert uuid.UUID(upload["uploadId"]) not in run(database, sweep)


def test_the_clean_up_keeps_a_file_that_belongs_to_a_slide(
    api: ApiAs, database: str, lab: Lab, tmp_path: Path
) -> None:
    upload, job = uploaded(api, lab, "kept.tiff")
    run_worker(database, lab.tenant_id, tmp_path)
    assert status_of(api, lab.lead, upload)["status"] == "ready"
    with_store(lambda store: store.put_object(upload["key"], b"the slide", "image/tiff"))
    owner(
        database,
        "UPDATE jobs SET status = 'failed', error_code = 'too-many-claims', "
        f"finished_at = now() - interval '25 hours' WHERE id = '{job}'",
    )

    async def sweep(engine: Any) -> list[uuid.UUID]:
        async with httpx2.AsyncClient() as http:
            return await drop_abandoned_files(engine, ObjectStore(TEST_STORAGE, http))

    assert uuid.UUID(upload["uploadId"]) not in run(database, sweep)
    assert exists(upload["key"])


def test_an_idle_worker_leaves_when_a_running_job_has_no_lease(database: str) -> None:
    plan = quick("test-no-lease", nothing)
    tenant, job = make_job(database, plan)
    owner(database, f"UPDATE jobs SET status = 'running', lease_until = NULL WHERE id = '{job}'")

    async def idle(engine: Any) -> int:
        return await asyncio.wait_for(work(engine, [plan], "idle", 0.05, 0.02, tenant), timeout=10)

    assert run(database, idle) == 0


def test_a_worker_that_lost_its_job_does_not_refuse_the_upload_of_its_successor(
    api: ApiAs, database: str, lab: Lab, clock: LeaseClock, tmp_path: Path
) -> None:
    upload, _ = uploaded(api, lab, "two-at-once.tiff")
    healthy = ingest_with(tmp_path / "b")
    lost: list[bool] = []

    class LateStore(ObjectStore):
        async def head_object(self, key: str) -> int | None:
            if not lost and key == upload["key"]:
                lost.append(True)
                await asyncio.to_thread(clock.pass_lease)
                await asyncio.to_thread(take_and_run, database, healthy, "successor", lab.tenant_id)
            return await super().head_object(key)

    late = ingest_with(tmp_path / "a", LateStore)
    claimed = take(database, late, "late", lab.tenant_id)
    assert claimed is not None
    execute(database, claimed, "late")
    assert status_of(api, lab.lead, upload)["status"] == "ready"
    assert slides_of(database, lab) == 1
    told = owner(
        database,
        "SELECT kind FROM notifications WHERE payload->>'upload_id' = "
        f"'{upload['uploadId']}' ORDER BY kind",
    )
    assert told == [("upload-done",)]


def link_plan(tmp_path: Path, site: Site, store_class: type[ObjectStore] = ObjectStore) -> Workflow:
    def resources() -> Resources:
        return Resources(
            TEST_STORAGE,
            tmp_path,
            store_class=store_class,
            link_trusted_origins=(site.origin,),
        )

    return link_fetch_workflow(resources)


def one_link(linked: ApiAs, lab: Lab, site: Site) -> dict[str, Any]:
    site.index("/scans/", ["synthetic-jpeg.tiff"])
    site.file("/scans/synthetic-jpeg.tiff", fixture_path("synthetic-jpeg.tiff").read_bytes())
    assert listing(linked, lab, site.url("/scans/")).status_code == 200
    answer = start(linked, lab, site.url("/scans/"), ["synthetic-jpeg.tiff"])
    assert answer.status_code == 202, answer.text
    [file] = answer.json()["started"]
    return {"uploadId": file["upload_id"], "job": uuid.UUID(file["job_id"])}


def ingest_jobs(database: str, upload: dict[str, Any]) -> int:
    [(count,)] = owner(
        database,
        "SELECT count(*) FROM jobs WHERE kind = 'ingest' "
        f"AND input->>'upload_id' = '{upload['uploadId']}'",
    )
    return int(str(count))


def test_a_link_import_stopped_after_its_file_arrived_ends_done_on_the_rerun(
    linked: ApiAs, database: str, lab: Lab, site: Site, clock: LeaseClock, tmp_path: Path
) -> None:
    upload = one_link(linked, lab, site)
    note = source_key(lab.tenant_id, uuid.UUID(upload["uploadId"]))
    dying = link_plan(tmp_path, site, dying_store(note, "delete_object"))
    claimed = take(database, dying, "a", lab.tenant_id)
    assert claimed is not None
    with pytest.raises(WorkerDiedError):
        execute(database, claimed, "a")
    clock.pass_lease()
    take_and_run(database, link_plan(tmp_path, site), "b", lab.tenant_id)
    assert job_row(database, upload["job"]) == ("done", 2, "b", None)
    assert ingest_jobs(database, upload) == 1
    assert not exists(note)


def test_two_workers_on_one_link_import_queue_one_check(
    linked: ApiAs, database: str, lab: Lab, site: Site, clock: LeaseClock, tmp_path: Path
) -> None:
    upload = one_link(linked, lab, site)
    lost: list[bool] = []

    class LateStore(ObjectStore):
        async def complete_multipart_upload(
            self, key: str, upload_id: str, parts: Sequence[StoredPart]
        ) -> CompletedObject:
            completed = await super().complete_multipart_upload(key, upload_id, parts)
            if not lost:
                lost.append(True)
                await asyncio.to_thread(clock.pass_lease)
                await asyncio.to_thread(
                    take_and_run, database, link_plan(tmp_path, site), "b", lab.tenant_id
                )
            return completed

    claimed = take(database, link_plan(tmp_path, site, LateStore), "a", lab.tenant_id)
    assert claimed is not None
    execute(database, claimed, "a")
    assert ingest_jobs(database, upload) == 1


def test_an_upload_cancelled_while_its_link_is_fetched_stays_cancelled(
    linked: ApiAs, database: str, lab: Lab, site: Site, tmp_path: Path
) -> None:
    upload = one_link(linked, lab, site)
    [(key,)] = owner(database, f"SELECT object_key FROM uploads WHERE id = '{upload['uploadId']}'")

    class CancelledStore(ObjectStore):
        async def complete_multipart_upload(
            self, key: str, upload_id: str, parts: Sequence[StoredPart]
        ) -> CompletedObject:
            completed = await super().complete_multipart_upload(key, upload_id, parts)
            await asyncio.to_thread(
                owner,
                database,
                "UPDATE uploads SET status = 'aborted', closed_at = now() "
                f"WHERE id = '{upload['uploadId']}'",
            )
            return completed

    take_and_run(database, link_plan(tmp_path, site, CancelledStore), "a", lab.tenant_id)
    assert ingest_jobs(database, upload) == 0
    assert not exists(str(key))
    assert status_of(linked, lab.lead, upload)["reason"] == "upload-aborted"


def test_a_link_import_whose_worker_stopped_three_times_is_failed_not_uploading(
    linked: ApiAs, database: str, lab: Lab, site: Site
) -> None:
    upload = one_link(linked, lab, site)
    owner(
        database,
        "UPDATE jobs SET status = 'failed', error_code = 'too-many-claims' "
        f"WHERE id = '{upload['job']}'",
    )
    state = status_of(linked, lab.lead, upload)
    assert (state["status"], state["reason"]) == ("failed", "too-many-claims")


REGION = (
    b'{"type":"FeatureCollection","features":[{"type":"Feature","geometry":{"type":"Polygon",'
    b'"coordinates":[[[10,10],[60,10],[60,60],[10,60],[10,10]]]},'
    b'"properties":{"classification":{"name":"Tumor"}}}]}'
)


def import_plan(work_dir: Path, store_class: type[ObjectStore] = ObjectStore) -> Workflow:
    def resources() -> Resources:
        return Resources(TEST_STORAGE, work_dir, store_class=store_class)

    return result_import_workflow(resources)


def result_file(api: ApiAs, database: str, lab: Lab, tmp_path: Path) -> dict[str, Any]:
    slide, _ = uploaded(api, lab, "with-result.tiff")
    run_worker(database, lab.tenant_id, tmp_path)
    slide_id = status_of(api, lab.lead, slide)["slide_id"]
    upload = start_upload(
        api, lab.lead, lab.project, "r.geojson", len(REGION), kind="result", slide_id=slide_id
    )
    send_file(api, lab.lead, upload, REGION)
    owner(
        database,
        f"UPDATE uploads SET import_choices = '{{}}'::jsonb WHERE id = '{upload['uploadId']}'",
    )
    return upload


def test_two_workers_on_one_result_file_make_one_result_set(
    api: ApiAs, database: str, lab: Lab, clock: LeaseClock, tmp_path: Path
) -> None:
    upload = result_file(api, database, lab, tmp_path)
    lost: list[bool] = []

    class LateStore(ObjectStore):
        async def download(self, key: str, target: Path) -> Any:
            found = await super().download(key, target)
            if not lost:
                lost.append(True)
                await asyncio.to_thread(clock.pass_lease)
                await asyncio.to_thread(
                    take_and_run, database, import_plan(tmp_path / "b"), "b", lab.tenant_id
                )
            return found

    claimed = take(database, import_plan(tmp_path / "a", LateStore), "a", lab.tenant_id)
    assert claimed is not None
    execute(database, claimed, "a")
    state = status_of(api, lab.lead, upload)
    assert state["status"] == "ready", state
    assert owner(
        database,
        f"SELECT count(*) FROM result_sets WHERE slide_id = '{state['slide_id']}'",
    ) == [(1,)]


def test_a_result_import_stopped_after_its_set_was_stored_drops_the_sent_file(
    api: ApiAs, database: str, lab: Lab, clock: LeaseClock, tmp_path: Path
) -> None:
    upload = result_file(api, database, lab, tmp_path)
    dying = import_plan(tmp_path / "a", dying_store(upload["key"], "delete_object"))
    claimed = take(database, dying, "a", lab.tenant_id)
    assert claimed is not None
    with pytest.raises(WorkerDiedError):
        execute(database, claimed, "a")
    assert exists(upload["key"])
    clock.pass_lease()
    take_and_run(database, import_plan(tmp_path / "b"), "b", lab.tenant_id)
    assert status_of(api, lab.lead, upload)["status"] == "ready"
    assert not exists(upload["key"])
