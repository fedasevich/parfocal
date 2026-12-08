from typing import Any

import pytest
from db_support import ApiAs
from test_review_tasks import Study, study
from test_task_changes import give_decision, made

pytestmark = pytest.mark.db


def as_owner(api: ApiAs, s: Study) -> Any:
    return api(s.people["owner"])


def test_a_task_lists_its_dates_reviewers_and_events_newest_first(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    task = made(api, s, split="even")
    url = f"/api/review-tasks/{task['id']}"
    nudge = {"user_id": s.user("first"), "message": "Could you fit it in this week?"}
    assert as_owner(api, s).post(f"{url}/nudges", json=nudge).status_code == 201
    give_decision(database, s, task["id"], s.slides[0], "first")
    assert as_owner(api, s).patch(url, json={"name": "Renamed round"}).status_code == 200

    response = as_owner(api, s).get(f"{url}/activity")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["created_by_user_id"] == task["created_by_user_id"]
    assert body["signed_off_at"] is None
    assert body["open_disagreements"] == 0
    times = [event["at"] for event in body["events"]]
    assert times == sorted(times, reverse=True)
    kinds = {event["kind"] for event in body["events"]}
    assert {"created", "assigned", "nudged", "decided", "edited"} <= kinds
    assert body["last_changed_at"] >= max(times)
    last = {item["user_id"]: item["last_decision_at"] for item in body["reviewers"]}
    assert last[s.user("first")] is not None
    assert last[s.user("second")] is None
    edited = next(event for event in body["events"] if event["kind"] == "edited")
    assert edited["detail"] == "name"


def test_the_task_and_its_list_row_carry_the_last_change(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    give_decision(database, s, task["id"], s.slides[0], "first")
    listed = as_owner(api, s).get(f"/api/projects/{s.project}/review-tasks").json()
    row = next(item for item in listed if item["id"] == task["id"])
    assert row["last_changed_at"] >= task["created_at"]
    one = as_owner(api, s).get(f"/api/review-tasks/{task['id']}").json()
    assert one["last_changed_at"] == row["last_changed_at"]


def test_a_reviewer_does_not_read_the_task_activity(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    refused = api(s.people["first"]).get(f"/api/review-tasks/{task['id']}/activity")
    assert refused.status_code == 403


def test_a_task_description_is_changed_and_cleared(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    url = f"/api/review-tasks/{task['id']}"
    changed = as_owner(api, s).patch(url, json={"description": "  Check the margins.  "})
    assert changed.json()["description"] == "Check the margins."
    cleared = as_owner(api, s).patch(url, json={"description": None})
    assert cleared.json()["description"] is None
    too_long = as_owner(api, s).patch(url, json={"description": "x" * 2001})
    assert too_long.status_code == 422


def test_comments_on_the_task_show_in_its_activity(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    url = f"/api/review-tasks/{task['id']}"
    point = {"kind": "point", "geometry": {"type": "Point", "coordinates": [40, 20]}}
    started = api(s.people["first"]).post(
        f"{url}/slides/{s.slides[0]}/threads",
        json={"title": "Margin", "body": "Is this clear?", "anchor": point},
    )
    assert started.status_code == 201, started.text
    reply = as_owner(api, s).post(
        f"{url}/slides/{s.slides[0]}/threads/{started.json()['id']}/messages",
        json={"body": "Yes."},
    )
    assert reply.status_code == 201, reply.text
    events = as_owner(api, s).get(f"{url}/activity").json()["events"]
    commented = [event["user_id"] for event in events if event["kind"] == "commented"]
    assert sorted(commented) == sorted([s.user("first"), s.user("owner")])
