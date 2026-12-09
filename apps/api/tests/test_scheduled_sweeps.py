import asyncio
from datetime import UTC, date, datetime
from typing import Any

import pytest
from db_support import APP_URL, ApiAs, with_database
from test_deactivation import deactivate, made, staffed
from test_review_tasks import Study
from workspace_support import owner

from parfocal_api import deactivation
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
            return await run_sweeps(engine, sender, "https://parfocal.test", now)
        finally:
            await engine.dispose()

    return asyncio.run(go())


def reminders_for(sender: MemoryEmailSender) -> list[Any]:
    return [m for m in sender.sent if m.template == "notification.task-due-soon"]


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
            f"UPDATE users SET email = '{who}@example.test', time_zone = 'UTC' "
            f"WHERE id = '{s.user(who)}'",
        )
    owner(
        database,
        "UPDATE users SET quiet_from = '10:00', quiet_until = '14:00' "
        f"WHERE id = '{s.user('first')}'",
    )
    sender = MemoryEmailSender()

    assert sweep(database, sender, at(26, 12))["reminded"] == 0
    assert stored_reminders(database, s) == 0

    assert sweep(database, sender, at(27, 12))["reminded"] == 3
    assert sorted(m.to for m in reminders_for(sender)) == [
        "second@example.test",
        "third@example.test",
    ]

    assert sweep(database, sender, at(27, 13))["reminded"] == 0
    assert len(reminders_for(sender)) == 2

    sweep(database, sender, at(27, 15))
    assert sorted(m.to for m in reminders_for(sender)) == [
        "first@example.test",
        "second@example.test",
        "third@example.test",
    ]
    assert stored_reminders(database, s) == 3

    assert sweep(database, sender, at(28, 15))["reminded"] == 0
    assert sweep(database, sender, at(29, 15))["reminded"] == 3
    assert sweep(database, sender, at(30, 15))["reminded"] == 0
    assert stored_reminders(database, s) == 6
    assert len(reminders_for(sender)) == 6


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
    assert sweep(database, MemoryEmailSender(), at(27, 12))["reminded"] == 1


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
    assert sweep(database, sender, at(30, 12))["deactivated"] == 0
    assert sweep(database, sender, datetime(2026, 12, 1, 6, tzinfo=UTC))["deactivated"] == 1
    rows = owner(
        database,
        f"SELECT deactivated_at IS NOT NULL FROM memberships WHERE user_id = '{s.user('third')}'",
    )
    assert rows == [(True,)]
