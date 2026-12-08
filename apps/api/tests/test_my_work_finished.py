from typing import Any

import pytest
from db_support import ApiAs
from test_my_work import seed_decision, submit, task
from test_review_tasks import Study, study

pytestmark = pytest.mark.db


def one_slide_task(api: ApiAs, s: Study, name: str, slide: int, reviewers: list[Any]) -> Any:
    return task(
        api,
        s,
        name=name,
        slide_ids=[str(s.slides[slide])],
        folder_ids=[],
        reviewer_ids=reviewers,
    )


def finished_names(client: Any, **params: Any) -> list[str]:
    response = client.get("/api/me/finished-tasks", params=params)
    return [t["name"] for t in response.json()["tasks"]]


def test_finished_tasks_come_newest_first_with_my_decision_counts(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    pair = [s.user("first"), s.user("second")]
    older = one_slide_task(api, s, "Older", 0, pair)
    newer = one_slide_task(api, s, "Newer", 1, pair)
    one_slide_task(api, s, "Open", 2, pair)
    submit(api, s, "first", older["id"], s.slides[0])
    submit(api, s, "first", newer["id"], s.slides[1])
    seed_decision(database, s, older["id"], "first", "agree")
    seed_decision(database, s, older["id"], "second", "disagree")
    mine = api(s.people["first"]).get("/api/me/finished-tasks").json()
    assert [t["name"] for t in mine["tasks"]] == ["Newer", "Older"]
    assert (mine["total"], mine["next_cursor"]) == (2, None)
    row = mine["tasks"][1]
    assert (row["slides"], row["signed_off"], row["code"]) == (1, False, older["code"])
    assert row["decisions"] == {"agree": 1, "disagree": 0, "unsure": 0}
    assert row["project"]["code"] == "P01"
    assert finished_names(api(s.people["second"])) == []
    assert finished_names(api(s.people["third"])) == []


def test_finished_tasks_include_signed_off_ones_and_page_with_a_cursor(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    pair = [s.user("first"), s.user("second")]
    for index, name in enumerate(["One", "Two", "Three", "Signed"]):
        made = one_slide_task(api, s, name, index, pair)
        for who in ("first", "second"):
            submit(api, s, who, made["id"], s.slides[index])
    signed = api(s.people["owner"]).get("/api/projects/" + str(s.project) + "/review-tasks").json()
    signed_id = next(t["id"] for t in signed if t["name"] == "Signed")
    assert api(s.people["owner"]).post(f"/api/review-tasks/{signed_id}/sign-off").status_code == 200
    client = api(s.people["first"])
    first = client.get("/api/me/finished-tasks", params={"limit": 2}).json()
    assert [t["name"] for t in first["tasks"]] == ["Signed", "Three"]
    assert first["tasks"][0]["signed_off"] is True
    assert (first["total"], bool(first["next_cursor"])) == (4, True)
    rest = client.get(
        "/api/me/finished-tasks", params={"limit": 2, "cursor": first["next_cursor"]}
    ).json()
    assert [t["name"] for t in rest["tasks"]] == ["Two", "One"]
    assert rest["next_cursor"] is None
    bad = client.get("/api/me/finished-tasks", params={"cursor": "not-a-cursor"})
    assert (bad.status_code, bad.json()["code"]) == (400, "bad-cursor")


def test_finished_tasks_stay_in_their_workspace(api: ApiAs, database: str) -> None:
    s = study(database)
    made = one_slide_task(api, s, "Mine", 0, [s.user("first")])
    submit(api, s, "first", made["id"], s.slides[0])
    assert finished_names(api(s.people["first"])) == ["Mine"]
    other = study(database)
    assert finished_names(api(other.people["owner"])) == []
