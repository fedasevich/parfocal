import asyncio
import uuid
from collections.abc import Awaitable, Callable, Generator

import pytest
from db_support import APP_URL, ApiAs, with_database
from sqlalchemy import insert
from sqlalchemy.ext.asyncio import AsyncConnection
from test_gpu_warm import FakeModal
from test_model_runs import control, make_lab, one_run, start
from workspace_support import make_project, make_workspace, owner

from parfocal_api.event_emit import emit, no_wake, set_waker
from parfocal_api.review_order_job import REVIEW_ORDER
from parfocal_api.tables import EventKind, Role, event_targets
from parfocal_common.db import create_engine, tenant_transaction
from parfocal_common.jobs import enqueue, no_job_wake, set_job_waker

pytestmark = pytest.mark.db


class RolledBackError(Exception):
    pass


@pytest.fixture
def quiet_wakers() -> Generator[None]:
    yield
    set_job_waker(no_job_wake)
    set_waker(no_wake)


def in_transaction(
    database: str,
    tenant_id: uuid.UUID,
    work: Callable[[AsyncConnection], Awaitable[None]],
) -> None:
    async def go() -> None:
        engine = create_engine(with_database(APP_URL, database))
        try:
            async with tenant_transaction(engine, tenant_id) as connection:
                await work(connection)
        finally:
            await engine.dispose()

    asyncio.run(go())


def counted(database: str, table: str, tenant_id: uuid.UUID) -> int:
    [(found,)] = owner(database, f"SELECT count(*) FROM {table} WHERE tenant_id = '{tenant_id}'")
    return int(str(found))


@pytest.mark.usefixtures("quiet_wakers")
@pytest.mark.parametrize("rolled_back", [False, True])
def test_a_worker_wakes_only_when_it_can_see_the_job(database: str, rolled_back: bool) -> None:
    tenant_id = make_workspace(database, {"lead": Role.RESEARCHER}).tenant_id
    seen: list[tuple[str, int]] = []

    async def waker(kind: str) -> None:
        seen.append((kind, await asyncio.to_thread(counted, database, "jobs", tenant_id)))

    async def work(connection: AsyncConnection) -> None:
        for _ in range(2):
            await enqueue(connection, REVIEW_ORDER, tenant_id)
        assert seen == []
        if rolled_back:
            raise RolledBackError

    set_job_waker(waker)
    if rolled_back:
        with pytest.raises(RolledBackError):
            in_transaction(database, tenant_id, work)
        assert (seen, counted(database, "jobs", tenant_id)) == ([], 0)
        return
    in_transaction(database, tenant_id, work)
    assert seen == [(REVIEW_ORDER.kind, 2)]


@pytest.mark.usefixtures("quiet_wakers")
@pytest.mark.parametrize("rolled_back", [False, True])
def test_the_event_sweep_wakes_only_when_it_can_see_the_event(
    database: str, rolled_back: bool
) -> None:
    tenant_id = make_workspace(database, {"lead": Role.RESEARCHER}).tenant_id
    project = make_project(database, tenant_id)
    seen: list[int] = []

    async def waker() -> None:
        seen.append(await asyncio.to_thread(counted, database, "event_outbox", tenant_id))

    async def work(connection: AsyncConnection) -> None:
        await connection.execute(
            insert(event_targets).values(
                tenant_id=tenant_id,
                project_id=project,
                address="https://events.invalid/in",
                events=[EventKind.REVIEW_SUBMITTED.value],
                secret_ciphertext=b"sealed",
            )
        )
        assert await emit(connection, tenant_id, project, EventKind.REVIEW_SUBMITTED, {}) == 1
        assert seen == []
        if rolled_back:
            raise RolledBackError

    set_waker(waker)
    if rolled_back:
        with pytest.raises(RolledBackError):
            in_transaction(database, tenant_id, work)
        assert seen == []
        return
    in_transaction(database, tenant_id, work)
    assert seen == [1]


@pytest.mark.usefixtures("quiet_wakers")
def test_a_failed_wake_leaves_the_job_saved(database: str) -> None:
    tenant_id = make_workspace(database, {"lead": Role.RESEARCHER}).tenant_id

    async def broken(kind: str) -> None:
        raise RuntimeError("modal is down")

    async def work(connection: AsyncConnection) -> None:
        await enqueue(connection, REVIEW_ORDER, tenant_id)

    set_job_waker(broken)
    in_transaction(database, tenant_id, work)
    assert counted(database, "jobs", tenant_id) == 1


class WatchingModal(FakeModal):
    def __init__(self, database: str, tenant_id: uuid.UUID) -> None:
        super().__init__()
        self.database = database
        self.tenant_id = tenant_id
        self.queued: list[int] = []

    def spawn(self, function_name: str, call: dict[str, object]) -> None:
        super().spawn(function_name, call)
        [(found,)] = owner(
            self.database,
            "SELECT count(*) FROM jobs WHERE kind = 'model-run' AND status = 'queued' "
            f"AND tenant_id = '{self.tenant_id}'",
        )
        self.queued.append(int(str(found)))


@pytest.mark.usefixtures("storage")
def test_a_gpu_pool_wakes_when_it_can_see_the_started_and_the_resumed_run(
    api: ApiAs, database: str
) -> None:
    lab = make_lab(api, database)
    modal = WatchingModal(database, lab.tenant)
    api.app.state.gpu_pools = modal
    try:
        run = one_run(api, lab)
        assert modal.queued == [1]
        assert control(api, lab, run, "cancel").status_code == 200
        assert control(api, lab, run, "resume").status_code == 200
        assert modal.queued == [1, 1]
        assert start(api, lab, [uuid.uuid4()]).status_code >= 400
        assert modal.queued == [1, 1]
    finally:
        del api.app.state.gpu_pools
