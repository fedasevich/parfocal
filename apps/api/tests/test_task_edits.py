import uuid
from typing import Any

import pytest
from db_support import ApiAs
from test_review_tasks import MODEL, Study, add_set, insert_id, study
from test_task_changes import audited, give_decision, made, reviewers_of
from workspace_support import owner

pytestmark = pytest.mark.db


def as_owner(api: ApiAs, s: Study) -> Any:
    return api(s.people["owner"])


def extra_slide(database: str, s: Study, *, with_set: bool = True) -> uuid.UUID:
    slide = insert_id(
        database,
        "INSERT INTO slides (tenant_id, project_id, label) "
        f"VALUES ('{s.tenant_id}', '{s.project}', 'late-{uuid.uuid4().hex[:6]}') RETURNING id",
    )
    if with_set:
        add_set(database, s.tenant_id, s.project, slide, MODEL, "ready")
    return slide


def test_a_task_changes_its_title_and_due_date(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    url = f"/api/review-tasks/{task['id']}"
    changed = as_owner(api, s).patch(url, json={"name": "Renamed round", "due_on": "2026-12-20"})
    assert changed.status_code == 200, changed.text
    assert (changed.json()["name"], changed.json()["due_on"]) == ("Renamed round", "2026-12-20")
    cleared = as_owner(api, s).patch(url, json={"due_on": None})
    assert cleared.json()["due_on"] is None
    assert len(audited(database, task["id"], "task.changed")) == 2


def test_adding_slides_hands_them_to_every_reviewer_and_audits(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    slide = extra_slide(database, s)
    url = f"/api/review-tasks/{task['id']}/slides"
    added = as_owner(api, s).post(url, json={"slide_ids": [str(slide)], "model_name": MODEL})
    assert added.status_code == 201, added.text
    body = added.json()
    assert body["slide_count"] == 5
    assert body["slides"][-1]["slide_id"] == str(slide)
    assert sorted(body["slides"][-1]["reviewer_ids"]) == sorted(
        [s.user("first"), s.user("second"), s.user("third")]
    )
    assert audited(database, task["id"], "task.slides-added") == [{"slides": 1, "reviewers": 3}]


def test_reordering_slides_follows_position_and_audits(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    url = f"/api/review-tasks/{task['id']}"
    current = [row["slide_id"] for row in task["slides"]]
    wanted = [current[2], current[0], current[3], current[1]]
    moved = as_owner(api, s).put(f"{url}/slide-order", json={"slide_ids": wanted})
    assert moved.status_code == 200, moved.text
    assert [row["slide_id"] for row in moved.json()["slides"]] == wanted
    again = as_owner(api, s).get(url)
    assert [row["slide_id"] for row in again.json()["slides"]] == wanted
    assert audited(database, task["id"], "task.slides-reordered") == [{"slides": 4}]
    same = as_owner(api, s).put(f"{url}/slide-order", json={"slide_ids": wanted})
    assert same.status_code == 200
    assert len(audited(database, task["id"], "task.slides-reordered")) == 1


def test_reordering_needs_every_slide_once_and_works_after_decisions(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    task = made(api, s)
    url = f"/api/review-tasks/{task['id']}/slide-order"
    current = [row["slide_id"] for row in task["slides"]]
    short = as_owner(api, s).put(url, json={"slide_ids": current[:3]})
    assert short.status_code == 400
    doubled = as_owner(api, s).put(url, json={"slide_ids": [current[0]] * 4})
    assert doubled.status_code == 400
    foreign = as_owner(api, s).put(url, json={"slide_ids": [*current[:3], str(uuid.uuid4())]})
    assert foreign.status_code == 400
    give_decision(database, s, task["id"], uuid.UUID(current[0]), "first")
    flipped = as_owner(api, s).put(url, json={"slide_ids": list(reversed(current))})
    assert flipped.status_code == 200, flipped.text
    assert [row["slide_id"] for row in flipped.json()["slides"]] == list(reversed(current))


def test_adding_a_slide_twice_or_without_a_result_set_is_refused(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    url = f"/api/review-tasks/{task['id']}/slides"
    twice = as_owner(api, s).post(url, json={"slide_ids": [str(s.slides[0])], "model_name": MODEL})
    assert (twice.status_code, twice.json()["code"]) == (409, "slide-already-on-task")
    bare = extra_slide(database, s, with_set=False)
    none = as_owner(api, s).post(url, json={"slide_ids": [str(bare)], "model_name": MODEL})
    assert none.status_code >= 400
    foreign = as_owner(api, s).post(
        url, json={"slide_ids": [str(uuid.uuid4())], "model_name": MODEL}
    )
    assert foreign.json()["code"] == "unknown-slide"


def test_a_reviewer_who_has_not_started_is_removed_and_one_who_has_stays(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    task = made(api, s)
    url = f"/api/review-tasks/{task['id']}/reviewers"
    removed = as_owner(api, s).delete(f"{url}/{s.user('third')}")
    assert removed.status_code == 200, removed.text
    assert all(s.user("third") not in ids for ids in reviewers_of(removed.json()))
    (details,) = audited(database, task["id"], "task.reviewer-removed")
    assert details["slides"] == 4
    give_decision(database, s, task["id"], s.slides[0], "first")
    started = as_owner(api, s).delete(f"{url}/{s.user('first')}")
    assert (started.status_code, started.json()["code"]) == (409, "reviewer-started")
    gone = as_owner(api, s).delete(f"{url}/{s.user('third')}")
    assert gone.status_code == 404


def test_a_slide_without_decisions_is_removed_and_one_with_decisions_stays(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    task = made(api, s)
    url = f"/api/review-tasks/{task['id']}/slides"
    give_decision(database, s, task["id"], s.slides[0], "first")
    kept = as_owner(api, s).delete(f"{url}/{s.slides[0]}")
    assert (kept.status_code, kept.json()["code"]) == (409, "slide-has-decisions")
    removed = as_owner(api, s).delete(f"{url}/{s.slides[1]}")
    assert removed.status_code == 200, removed.text
    assert removed.json()["slide_count"] == 3
    assert audited(database, task["id"], "task.slide-removed") == [{"slides": 1}]
    again = as_owner(api, s).delete(f"{url}/{s.slides[1]}")
    assert again.status_code == 400


def test_removing_the_only_holder_of_a_slide_is_refused(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s, split="even")
    url = f"/api/review-tasks/{task['id']}/reviewers/{s.user('first')}"
    refused = as_owner(api, s).delete(url)
    assert (refused.status_code, refused.json()["code"]) == (409, "slides-need-reviewer")
    solo = made(api, s, reviewer_ids=[s.user("first")], name="Solo")
    last = as_owner(api, s).delete(f"/api/review-tasks/{solo['id']}/reviewers/{s.user('first')}")
    assert (last.status_code, last.json()["code"]) == (409, "last-reviewer")


def test_deleting_a_task_counts_its_decisions_audits_and_hides_it(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    task = made(api, s)
    give_decision(database, s, task["id"], s.slides[0], "first")
    url = f"/api/review-tasks/{task['id']}"
    preview = as_owner(api, s).get(f"{url}/deletion")
    assert preview.json() == {"decisions": 1, "reviewers": 3, "slides": 4}
    gone = as_owner(api, s).delete(url)
    assert gone.status_code == 204, gone.text
    assert as_owner(api, s).get(url).status_code == 404
    assert as_owner(api, s).get(s.tasks).json() == []
    (details,) = audited(database, task["id"], "task.deleted")
    assert (details["decisions"], details["reviewers"], details["slides"]) == (1, 3, 4)
    assert as_owner(api, s).delete(url).status_code == 404


def test_a_workspace_admin_may_delete_and_a_reviewer_may_not(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    other = made(api, s, name="Second")
    url = f"/api/review-tasks/{task['id']}"
    assert api(s.people["first"]).delete(url).status_code == 403
    assert api(s.people["viewer"]).delete(url).status_code == 403
    assert api(s.people["first"]).get(url).status_code == 200
    by_admin = api(s.people["admin"]).delete(f"/api/review-tasks/{other['id']}")
    assert by_admin.status_code == 204, by_admin.text
    kept = owner(database, f"SELECT count(*) FROM review_tasks WHERE id = '{task['id']}'")
    assert kept[0][0] == 1


def test_saving_an_unchanged_field_is_not_recorded_as_an_edit(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    url = f"/api/review-tasks/{task['id']}"
    dated = as_owner(api, s).patch(url, json={"due_on": "2026-12-20"})
    assert dated.status_code == 200, dated.text
    again = as_owner(api, s).patch(url, json={"name": "Only the name", "due_on": "2026-12-20"})
    assert again.status_code == 200, again.text
    assert again.json()["due_on"] == "2026-12-20"
    entries = audited(database, task["id"], "task.changed")
    assert entries[-1]["fields"] == ["name"]
