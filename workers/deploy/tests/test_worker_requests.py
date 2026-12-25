import json
import urllib.request
from datetime import UTC, date, datetime
from typing import Any

import pytest

from parfocal_deploy import worker_requests
from parfocal_deploy.costs import Status
from parfocal_deploy.worker_requests import render, requests_by_day, status_of

TODAY = date(2026, 12, 25)
ENVIRON = {"R2_ACCOUNT_ID": "account", "CLOUDFLARE_API_TOKEN": "token"}


def group(day: str, script: str, requests: int) -> dict[str, dict[str, object]]:
    return {"dimensions": {"date": day, "scriptName": script}, "sum": {"requests": requests}}


class Answer:
    def __init__(self, body: dict[str, Any]) -> None:
        self.body = json.dumps(body).encode()

    def read(self) -> bytes:
        return self.body

    def __enter__(self) -> Answer:
        return self

    def __exit__(self, *_: object) -> None:
        return None


def test_requests_add_up_per_day_and_worker():
    groups = [
        group("2026-12-25", "edge", 5),
        group("2026-12-25", "edge", 7),
        group("2026-12-25", "staging", 1),
        group("2026-12-24", "edge", 2),
    ]
    assert requests_by_day(groups) == {
        "2026-12-25": {"edge": 12, "staging": 1},
        "2026-12-24": {"edge": 2},
    }


@pytest.mark.parametrize(
    ("total", "status"),
    [(79_999, Status.OK), (80_000, Status.WARN), (99_999, Status.WARN), (100_000, Status.OVER)],
)
def test_a_day_warns_from_eighty_percent(total: int, status: Status):
    assert status_of(total) is status


def test_the_table_lists_a_week_and_names_the_largest_worker_first():
    text = render({"2026-12-24": {"small": 3, "edge": 80_000}}, TODAY)
    rows = [line for line in text.splitlines() if line.startswith("| 2026")]
    assert len(rows) == worker_requests.DAYS
    assert rows[0] == "| 2026-12-25 | 0 | 0% | ok | none |"
    assert rows[1] == "| 2026-12-24 | 80,003 | 80% | warn | edge 80,000, small 3 |"


@pytest.mark.parametrize(("used", "code"), [(100, 0), (90_000, 1)])
def test_the_command_fails_when_today_is_close_to_the_limit(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], used: int, code: int
):
    today = datetime.now(UTC).date().isoformat()
    account = {"workersInvocationsAdaptive": [group(today, "edge", used)]}
    asked: list[dict[str, Any]] = []

    def urlopen(request: urllib.request.Request, timeout: int) -> Answer:
        assert timeout > 0
        assert isinstance(request.data, bytes)
        asked.append(json.loads(request.data)["variables"])
        return Answer({"data": {"viewer": {"accounts": [account]}}})

    monkeypatch.setattr(urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(worker_requests.os, "environ", ENVIRON)
    assert worker_requests.main([]) == code
    assert asked[0]["account"] == "account"
    assert asked[0]["end"] == today
    assert f"{used:,}" in capsys.readouterr().out
