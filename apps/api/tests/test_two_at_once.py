import asyncio
import threading
import time
import uuid
from collections.abc import Callable, Generator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from typing import Any

import pytest
from db_support import OWNER_URL, ApiAs, with_database
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from test_adjudications import queued, send
from test_review_tasks import create, study
from workspace_support import owner

from parfocal_common.db import async_database_url

pytestmark = pytest.mark.db

WAITING = (
    "SELECT count(DISTINCT pid) FROM pg_stat_activity "
    "WHERE datname = current_database() AND wait_event_type = 'Lock'"
)
PATIENCE_SECONDS = 20


@contextmanager
def audit_log_held(database: str, tenant_id: uuid.UUID) -> Generator[None]:
    held, release = threading.Event(), threading.Event()

    async def hold() -> None:
        engine = create_async_engine(async_database_url(with_database(OWNER_URL, database)))
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text("SELECT pg_advisory_xact_lock(hashtextextended(:chain, 0))"),
                    {"chain": f"audit:{tenant_id}"},
                )
                held.set()
                await asyncio.to_thread(release.wait, 2 * PATIENCE_SECONDS)
        finally:
            await engine.dispose()

    holder = threading.Thread(target=lambda: asyncio.run(hold()))
    holder.start()
    try:
        assert held.wait(PATIENCE_SECONDS)
        yield
    finally:
        release.set()
        holder.join(PATIENCE_SECONDS)


def both_waiting(database: str) -> bool:
    deadline = time.monotonic() + PATIENCE_SECONDS
    while time.monotonic() < deadline:
        if int(str(owner(database, WAITING)[0][0])) >= 2:
            return True
        time.sleep(0.05)
    return False


def at_once(database: str, tenant_id: uuid.UUID, call: Callable[[], Any]) -> list[Any]:
    with ThreadPoolExecutor(2) as pool:
        with audit_log_held(database, tenant_id):
            calls = [pool.submit(call) for _ in range(2)]
            met = both_waiting(database)
        answers = [each.result(PATIENCE_SECONDS) for each in calls]
    assert met
    return answers


def codes(answers: list[Any]) -> list[int]:
    return sorted(answer.status_code for answer in answers)


def refusal(answers: list[Any]) -> str:
    return next(answer.json()["code"] for answer in answers if answer.status_code == 409)


def test_an_object_sent_to_an_adjudicator_twice_at_once_goes_once(
    api: ApiAs, database: str
) -> None:
    r, task = queued(api, database)
    answers = at_once(
        database, r.people["owner"].tenant_id, lambda: send(api, r, task, "third", ["T1"])
    )
    assert codes(answers) == [201, 409]
    assert refusal(answers) == "already-with-adjudicator"
    [(sent,)] = owner(
        database, f"SELECT count(*) FROM adjudication_objects WHERE task_id = '{r.task}'"
    )
    assert sent == 1


def test_an_adjudication_declined_twice_at_once_is_declined_once(api: ApiAs, database: str) -> None:
    r, task = queued(api, database)
    sent = send(api, r, task, "third", ["T1"]).json()[0]["adjudication"]["id"]
    client = api(r.people["third"])
    answers = at_once(
        database,
        r.people["third"].tenant_id,
        lambda: client.post(f"/api/adjudications/{sent}/decline", json={}),
    )
    assert codes(answers) == [204, 409]
    assert refusal(answers) == "adjudication-declined"
    [(told,)] = owner(
        database,
        "SELECT count(*) FROM audit_events WHERE action = 'review.adjudication-declined' "
        f"AND target_id = '{r.task}'",
    )
    assert told == 1


def test_two_tasks_made_at_once_get_their_own_numbers(api: ApiAs, database: str) -> None:
    s = study(database)
    answers = at_once(database, s.people["owner"].tenant_id, lambda: create(api, s))
    assert codes(answers) == [201, 201]
    numbers = owner(
        database, f"SELECT number FROM review_tasks WHERE project_id = '{s.project}' ORDER BY 1"
    )
    assert numbers == [(1,), (2,)]
