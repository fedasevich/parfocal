import asyncio
from datetime import UTC, date, datetime
from typing import Any

import pytest
from db_support import APP_URL, ApiAs, with_database
from test_deactivation import deactivate, made, staffed, state_of
from test_review_tasks import Study
from workspace_support import owner

from parfocal_api import deactivation
from parfocal_api.realtime import NoRealtime
from parfocal_api.scheduled_sweeps import reminder_due, run_sweeps
from parfocal_common.clients import MemoryEmailSender
from parfocal_common.db import create_engine

DUE = date(2026, 11, 30)


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(deactivation, "utc_today", lambda: date(2026, 11, 20))


def at(day: int, hour: int) -> datetime:
    return datetime(2026, 11, day, hour, tzinfo=UTC)


def sweep(database: str, sender: MemoryEmailSender, now: datetime) -> dict[str, int]:
    async def go() -> dict[str, int]:
        engine = create_engine(with_database(APP_URL, database))
        try:
            return await run_sweeps(engine, sender, "https://parfocal.test", now, NoRealtime())
        finally:
            await engine.dispose()

    return asyncio.run(go())


def address(s: Study, who: str) -> str:
    return f"{who}.{s.tenant_id.hex[:12]}@example.test"


def reminders_for(sender: MemoryEmailSender, s: Study) -> list[Any]:
    mine = {address(s, who) for who in ("first", "second", "third")}
    return [m for m in sender.sent if m.template == "notification.task-due-soon" and m.to in mine]


def swept(database: str, sender: MemoryEmailSender, now: datetime, s: Study) -> int:
    before = stored_reminders(database, s)
    sweep(database, sender, now)
    return stored_reminders(database, s) - before


def stored_reminders(database: str, s: Study) -> int:
    rows = owner(
        database,
        "SELECT count(*) FROM notifications WHERE kind = 'task-due-soon' "
        f"AND tenant_id = '{s.tenant_id}'",
    )
    return int(str(rows[0][0]))


@pytest.mark.parametrize(
    ("today", "expected"),
    [
        (date(2026, 11, 26), None),
        (date(2026, 11, 27), 3),
        (date(2026, 11, 28), 3),
        (date(2026, 11, 29), 1),
        (DUE, 1),
        (date(2026, 12, 1), None),
    ],
)
def test_a_reminder_is_due_from_the_nearest_reached_day_until_the_due_date(
    today: date, expected: int | None
) -> None:
    assert reminder_due(DUE, [3, 1], today) == expected


@pytest.mark.db
def test_each_sweep_runs_on_a_fake_clock_and_a_reminder_goes_out_once_per_due_date(
    api: ApiAs, database: str
) -> None:
    s = staffed(database)
    made(api, s)
    for who in ("first", "second", "third"):
        owner(
            database,
            f"UPDATE users SET email = '{address(s, who)}', time_zone = 'UTC' "
            f"WHERE id = '{s.user(who)}'",
        )
    owner(
        database,
        "UPDATE users SET quiet_from = '10:00', quiet_until = '14:00' "
        f"WHERE id = '{s.user('first')}'",
    )
    sender = MemoryEmailSender()

    assert swept(database, sender, at(26, 12), s) == 0
    assert stored_reminders(database, s) == 0

    assert swept(database, sender, at(27, 12), s) == 3
    assert sorted(m.to for m in reminders_for(sender, s)) == [
        address(s, "second"),
        address(s, "third"),
    ]

    assert swept(database, sender, at(27, 13), s) == 0
    assert len(reminders_for(sender, s)) == 2

    sweep(database, sender, at(27, 15))
    assert sorted(m.to for m in reminders_for(sender, s)) == [
        address(s, "first"),
        address(s, "second"),
        address(s, "third"),
    ]
    assert stored_reminders(database, s) == 3

    assert swept(database, sender, at(28, 15), s) == 0
    assert swept(database, sender, at(29, 15), s) == 3
    assert swept(database, sender, at(30, 15), s) == 0
    assert stored_reminders(database, s) == 6
    assert len(reminders_for(sender, s)) == 6


@pytest.mark.db
def test_a_finished_or_released_reviewer_gets_no_reminder(api: ApiAs, database: str) -> None:
    s = staffed(database)
    made(api, s)
    owner(
        database,
        f"UPDATE review_assignments SET submitted_at = now() WHERE user_id = '{s.user('first')}'",
    )
    owner(
        database,
        f"UPDATE review_assignments SET released_at = now() WHERE user_id = '{s.user('second')}'",
    )
    assert swept(database, MemoryEmailSender(), at(27, 12), s) == 1


@pytest.mark.db
def test_the_sweep_ends_a_scheduled_deactivation_when_its_day_comes(
    api: ApiAs, database: str
) -> None:
    s = staffed(database)
    task = made(api, s)
    handover = [
        {
            "kind": "review-slides",
            "id": task["id"],
            "action": "reassign",
            "to_user_id": s.user("spare"),
        }
    ]
    scheduled = deactivate(api, s, "third", ends_on="2026-12-01", handovers=handover)
    assert scheduled.status_code == 200, scheduled.text
    sender = MemoryEmailSender()
    sweep(database, sender, at(30, 12))
    assert state_of(database, s, "third")[1] is False
    sweep(database, sender, datetime(2026, 12, 1, 6, tzinfo=UTC))
    assert state_of(database, s, "third")[1] is True
    rows = owner(
        database,
        f"SELECT deactivated_at IS NOT NULL FROM memberships WHERE user_id = '{s.user('third')}'",
    )
    assert rows == [(True,)]
