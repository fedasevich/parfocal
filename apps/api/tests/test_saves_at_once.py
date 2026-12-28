import asyncio
import threading
import time
from collections.abc import Callable, Generator
from contextlib import contextmanager
from typing import Any

import pytest
from db_support import OWNER_URL, ApiAs, with_database
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from test_annotate_layer import shared_layer
from test_saves_record import unguarded
from test_saves_statements import filled_folder
from workspace_support import owner

from parfocal_common.db import async_database_url

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

OBJECTS = 40
WAITING = (
    "SELECT count(*) FROM pg_stat_activity "
    "WHERE datname = current_database() AND wait_event_type = 'Lock'"
)


@contextmanager
def gate(database: str, statement: str) -> Generator[None]:
    taken, release = threading.Event(), threading.Event()

    async def hold() -> None:
        engine = create_async_engine(async_database_url(with_database(OWNER_URL, database)))
        try:
            async with engine.begin() as connection:
                await connection.execute(text(statement))
                taken.set()
                await asyncio.to_thread(release.wait, 20)
        finally:
            await engine.dispose()

    holder = threading.Thread(target=asyncio.run, args=(hold(),))
    holder.start()
    assert taken.wait(10)
    try:
        yield
    finally:
        release.set()
        holder.join(timeout=20)


def at_once(database: str, held: str, first: Callable[[], Any], second: Callable[[], Any]) -> Any:
    answers: list[Any] = [None, None]

    def run(position: int, send: Callable[[], Any]) -> None:
        answers[position] = send()

    threads = [
        threading.Thread(target=run, args=(position, send))
        for position, send in enumerate((first, second))
    ]
    with gate(database, held):
        for waiting, thread in enumerate(threads, start=1):
            thread.start()
            deadline = time.monotonic() + 10
            while (
                int(str(owner(database, WAITING)[0][0])) < waiting and time.monotonic() < deadline
            ):
                time.sleep(0.05)
    for thread in threads:
        thread.join(timeout=30)
    return answers


@pytest.mark.parametrize("copies", ["new", "stored"])
def test_two_batches_on_the_shared_layer_in_opposite_order_end_without_a_deadlock(
    api: ApiAs, database: str, copies: str
) -> None:
    layer = shared_layer(api, database)
    unguarded(
        database,
        "INSERT INTO result_objects (tenant_id, result_set_id, kind, number, geometry, score) "
        f"SELECT '{layer.tenant}', '{layer.result_set}', 'region', number, "
        "ST_GeomFromText('POLYGON((0 0,9 0,9 9,0 0))', 0), 200 "
        f"FROM generate_series(3, {OBJECTS}) AS number",
    )
    changes: list[dict[str, Any]] = [
        {"object": f"T{number}", "class_id": str(layer.tumor)} for number in range(1, OBJECTS + 1)
    ]
    send = api(layer.people["first"]).post
    path = f"{layer.base}/ai-changes"
    held = f"SELECT 1 FROM slide_counters WHERE slide_id = '{layer.slide}' FOR UPDATE"
    if copies == "stored":
        assert send(path, json={"changes": changes}).status_code == 200
        changes = [change | {"version": 1} for change in changes]
        held = (
            f"SELECT 1 FROM annotations WHERE task_id = '{layer.task}' "
            f"AND source_number = {OBJECTS // 2} FOR UPDATE"
        )
    answers = at_once(
        database,
        held,
        lambda: send(path, json={"changes": changes}),
        lambda: send(path, json={"changes": changes[::-1]}),
    )
    assert sorted(answer.status_code for answer in answers) == [200, 409], [
        answer.text for answer in answers
    ]
    stored = owner(
        database,
        "SELECT count(*), min(version), max(version) FROM annotations "
        f"WHERE task_id = '{layer.task}'",
    )
    version = 2 if copies == "stored" else 1
    assert stored == [(OBJECTS, version, version)]
    versions = owner(
        database,
        "SELECT count(*) FROM annotation_versions v JOIN annotations a ON a.id = v.annotation_id "
        f"WHERE a.task_id = '{layer.task}'",
    )
    assert versions == [(OBJECTS * version,)]


def test_two_slide_orders_in_opposite_order_end_without_a_deadlock(
    api: ApiAs, database: str
) -> None:
    workspace, project, folder, slides = filled_folder(database, OBJECTS)
    send = api(workspace.people["owner"]).put
    path = f"/api/projects/{project}/folders/{folder}/slide-order"
    answers = at_once(
        database,
        f"SELECT 1 FROM slides WHERE id = '{slides[OBJECTS // 2]}' FOR UPDATE",
        lambda: send(path, json={"slide_ids": slides}),
        lambda: send(path, json={"slide_ids": slides[::-1]}),
    )
    assert [answer.status_code for answer in answers] == [200, 200], [
        answer.text for answer in answers
    ]
    stored = [
        str(row[0])
        for row in owner(
            database, f"SELECT id FROM slides WHERE folder_id = '{folder}' ORDER BY position"
        )
    ]
    assert stored in (slides, slides[::-1])
