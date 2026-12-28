import asyncio
import json
import uuid
from collections.abc import AsyncGenerator, Coroutine
from contextlib import asynccontextmanager
from typing import Any

import pytest
from db_support import APP_URL, ApiAs, with_database
from random_tasks import MemoryStore, make_bench, random_task, store_tasks
from sqlalchemy import Integer, String, Text, column, event, func, select, text, values
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncConnection
from storage_support import ensure_bucket
from test_review_tasks import study
from test_second_count import Compared as Numbers
from test_second_count import Desk, sign_and_start_again

from parfocal_api import shared_reads as module
from parfocal_api.problems import NotFoundError
from parfocal_api.review_order import result_store
from parfocal_api.shared_reads import SharedConnection, shared_reads
from parfocal_api.tables import project_classes, projects
from parfocal_common.db import DatabaseScope, create_engine, scoped_transaction

pytestmark = pytest.mark.db

ROUTES = ("evaluation", "evaluation-report", "disagreement-queue")
PROJECT_ROUTES = ("overview", "models", "review-tasks")
SLIDE_ROUTES = ("objects", "result-stats", "edits/T1/history")
TASKS = 48


@asynccontextmanager
async def opened(
    database: str, tenant_id: uuid.UUID | None = None
) -> AsyncGenerator[tuple[AsyncConnection, list[str]]]:
    engine = create_engine(with_database(APP_URL, database))
    sent: list[str] = []

    def keep(_: Any, __: Any, statement: str, *___: Any) -> None:
        sent.append(statement)

    event.listen(engine.sync_engine, "before_cursor_execute", keep)
    try:
        async with scoped_transaction(engine, DatabaseScope(tenant_id=tenant_id)) as connection:
            yield connection, sent
    finally:
        await engine.dispose()


def numbered(*rows: tuple[int, str]) -> Any:
    return values(column("number", Integer), column("name", String), name="numbered").data(
        list(rows)
    )


async def test_reads_that_start_together_are_one_statement_with_their_own_rows(
    database: str,
) -> None:
    listed = numbered((1, "a"), (3, "c"), (2, "b"))
    ordered = select(listed.c.number, listed.c.name).order_by(listed.c.number.desc())
    shapes = text(
        "SELECT 'one' AS name, sum(given.n) AS total FROM unnest(CAST(:n AS integer[])) AS given(n)"
    ).columns(name=Text, total=Integer)
    async with opened(database) as (connection, sent):
        apart = [
            (await connection.execute(ordered)).all(),
            (await connection.execute(shapes, {"n": [1, 2]})).all(),
            (await connection.execute(shapes, {"n": [5]})).all(),
        ]
        assert len(sent) == 3
        async with shared_reads(connection) as reads:
            first = reads.start(reads.connection.execute(ordered))
            second = reads.start(reads.connection.execute(shapes, {"n": [1, 2]}))
            third = reads.start(reads.connection.execute(shapes, {"n": [5]}))
            total = reads.start(reads.connection.scalar(select(func.count()).select_from(listed)))
        assert [found.result().all() for found in (first, second, third)] == apart
        assert total.result() == 3
        assert len(sent) == 4


async def test_reads_inside_other_reads_share_their_statement(database: str) -> None:
    async def one(connection: AsyncConnection, number: int) -> int:
        async with shared_reads(connection) as reads:
            left = reads.start(reads.connection.scalar(select(func.abs(-number, type_=Integer))))
            right = reads.start(reads.connection.scalar(select(func.abs(number, type_=Integer))))
        return int(left.result() or 0) + int(right.result() or 0)

    async with opened(database) as (connection, sent):
        async with shared_reads(connection) as reads:
            found = [reads.start(one(reads.connection, number)) for number in range(4)]
        assert [task.result() for task in found] == [0, 2, 4, 6]
        assert len(sent) == 1


@pytest.fixture
def tenant(database: str) -> uuid.UUID:
    return uuid.UUID(str(study(database).tenant_id))


async def test_a_statement_with_a_column_of_unknown_type_goes_alone(database: str) -> None:
    async with opened(database) as (connection, sent):
        async with shared_reads(connection) as reads:
            found = [
                reads.start(reads.connection.scalar(select(func.abs(number))))
                for number in (-1, -2)
            ]
        assert [task.result() for task in found] == [1, 2]
        assert len(sent) == 2


async def test_a_row_of_every_column_keeps_its_types(database: str, tenant: uuid.UUID) -> None:
    asked = [select(projects), select(project_classes), select(func.sum(projects.c.number))]
    async with opened(database, tenant) as (connection, _):
        apart = [(await connection.execute(statement)).all() for statement in asked]
        async with shared_reads(connection) as reads:
            found = [reads.start(reads.connection.execute(statement)) for statement in asked]
    together = [task.result().all() for task in found]
    assert [[tuple(row) for row in rows] for rows in together] == [
        [tuple(row) for row in rows] for rows in apart
    ]
    assert [[list(map(type, row)) for row in rows] for rows in together] == [
        [list(map(type, row)) for row in rows] for rows in apart
    ]
    assert together[0][0].name == apart[0][0].name


async def test_the_first_read_that_fails_is_the_error_and_the_connection_stays_usable(
    database: str,
) -> None:
    async def missing(connection: AsyncConnection) -> None:
        await connection.scalar(select(func.abs(1)))
        raise NotFoundError("Not here")

    async with opened(database) as (connection, _):

        async def one_missing() -> None:
            async with shared_reads(connection) as reads:
                reads.start(missing(reads.connection))
                reads.start(reads.connection.execute(select(func.pg_sleep(0.05))))

        with pytest.raises(NotFoundError, match="Not here"):
            await one_missing()
        assert await connection.scalar(select(func.abs(-7))) == 7


async def test_a_statement_that_fails_reaches_everyone_who_waits(database: str) -> None:
    async with opened(database) as (connection, _):

        async def one_broken() -> None:
            async with shared_reads(connection) as reads:
                reads.start(reads.connection.execute(select(func.abs(1))))
                reads.start(reads.connection.execute(text("SELECT 1 / 0 AS n").columns(n=Integer)))

        with pytest.raises(DBAPIError):
            await one_broken()


class OneByOne(SharedConnection):
    async def answers_to(self, asked: Any) -> Any:
        return [await self.connection.execute(ask.statement, ask.parameters) for ask in asked]


def test_a_joined_statement_gives_the_same_answers_as_its_reads_one_by_one(
    database: str, api: ApiAs, monkeypatch: pytest.MonkeyPatch
) -> None:
    def no_intervals(*_: Any, **__: Any) -> None:
        return None

    monkeypatch.setattr("parfocal_common.agreement.bootstrap", no_intervals)
    monkeypatch.setattr("parfocal_common.evaluation.bootstrap", no_intervals)
    ensure_bucket()
    store = MemoryStore()
    api.app.dependency_overrides[result_store] = lambda: store
    desk = Desk(api, make_bench(database), store)
    made = [random_task(seed) for seed in range(TASKS)]
    store_tasks(database, desk.bench, made, store)
    for one in made:
        if one.changes == "version":
            sign_and_start_again(desk, one, Numbers())
    paths = [f"/api/review-tasks/{one.task}/{route}" for one in made for route in ROUTES]
    busy = [f"/api/projects/{desk.bench.project}/{route}" for route in PROJECT_ROUTES]
    for one in made:
        busy += [f"/api/review-tasks/{one.task}{route}" for route in ("", "/states")]
        slide = f"/api/review-tasks/{one.task}/slides/{one.slides[0]}"
        busy += [f"{slide}/{route}" for route in SLIDE_ROUTES]

    def answers() -> dict[tuple[str, str], tuple[int, bytes]]:
        found: dict[tuple[str, str], tuple[int, bytes]] = {}
        for who, asked in (("owner", [*paths, *busy]), ("ada", busy), ("dan", busy)):
            for path in asked:
                got = api(desk.bench.people[who]).get(path)
                found[(who, path)] = (got.status_code, got.content)
        return found

    joined = answers()
    monkeypatch.setattr(module, "SharedConnection", OneByOne)
    apart = answers()
    assert [asked for asked in joined if joined[asked] != apart[asked]] == []
    assert all(joined[("owner", path)][0] == 200 for path in paths)
    assert any(json.loads(joined[("owner", path)][1]).get("rows") for path in paths)
    assert {status for status, _ in joined.values()} >= {200, 404}


async def test_reads_that_never_ran_are_stopped(database: str) -> None:
    done: list[str] = []

    async def late(work: Coroutine[Any, Any, Any]) -> None:
        await work
        done.append("late")

    async with opened(database) as (connection, _):

        async def stopped() -> None:
            async with shared_reads(connection) as reads:
                reads.start(late(asyncio.sleep(5)))
                raise NotFoundError("Stop")

        with pytest.raises(NotFoundError):
            await stopped()
    assert done == []
