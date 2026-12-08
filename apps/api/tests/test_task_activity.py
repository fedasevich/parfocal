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


def test_a_reviewer_reads_only_their_own_work_in_the_task_activity(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    task = made(api, s)
    url = f"/api/review-tasks/{task['id']}"
    nudge = {"user_id": s.user("second"), "message": "Could you fit it in this week?"}
    assert as_owner(api, s).post(f"{url}/nudges", json=nudge).status_code == 201
    give_decision(database, s, task["id"], s.slides[0], "first")
    give_decision(database, s, task["id"], s.slides[1], "second")
    assert as_owner(api, s).patch(url, json={"name": "Renamed round"}).status_code == 200

    seen = api(s.people["first"]).get(f"{url}/activity")
    assert seen.status_code == 200, seen.text
    body = seen.json()
    mine = s.user("first")
    assert body["open_disagreements"] == 0
    assert [item["user_id"] for item in body["reviewers"]] == [mine]
    kinds = {event["kind"] for event in body["events"]}
    assert {"created", "assigned", "decided", "edited"} <= kinds
    assert "nudged" not in kinds
    for event in body["events"]:
        if event["kind"] not in {"created", "edited", "signed-off"}:
            assert event["user_id"] == mine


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


def test_the_activity_is_read_in_pages_with_a_cursor(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s, split="even")
    url = f"/api/review-tasks/{task['id']}"
    for name in ["One", "Two", "Three", "Four"]:
        assert as_owner(api, s).patch(url, json={"name": name}).status_code == 200
    everything = as_owner(api, s).get(f"{url}/activity?limit=50").json()
    assert everything["next_before"] is None
    first = as_owner(api, s).get(f"{url}/activity?limit=3").json()
    assert len(first["events"]) >= 3
    assert first["next_before"] == first["events"][-1]["at"]
    seen = list(first["events"])
    cursor = first["next_before"]
    while cursor is not None:
        page = as_owner(api, s).get(f"{url}/activity", params={"limit": 3, "before": cursor}).json()
        assert all(event["at"] < cursor for event in page["events"])
        seen += page["events"]
        cursor = page["next_before"]
    assert seen == everything["events"]
    edits = [event for event in seen if event["kind"] == "edited"]
    assert len(edits) == 4
    assert {event["user_id"] for event in edits} == {s.user("owner")}
    assert as_owner(api, s).get(f"{url}/activity?limit=0").status_code == 422
