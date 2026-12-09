from typing import Any

import pytest
from db_support import ApiAs
from submit_support import submitted
from test_deactivation import deactivate, made, staffed
from test_review_tasks import Study
from workspace_support import owner

pytestmark = pytest.mark.db


def slides_of(task: dict[str, Any], s: Study, who: str) -> list[str]:
    return [item["slide_id"] for item in task["slides"] if s.user(who) in item["reviewer_ids"]]


def submit_slides(api: ApiAs, s: Study, who: str, task: dict[str, Any], slides: list[str]) -> None:
    for slide in slides:
        response = submitted(api(s.people[who]), f"/api/review-tasks/{task['id']}/slides/{slide}")
        assert response.status_code == 200, response.text


def submit_everyone_but(api: ApiAs, s: Study, task: dict[str, Any], leaver: str) -> None:
    for who in ("first", "second", "third", "spare"):
        if who != leaver and slides_of(task, s, who):
            submit_slides(api, s, who, task, slides_of(task, s, who))


def detail(api: ApiAs, s: Study, task: dict[str, Any]) -> dict[str, Any]:
    response = api(s.people["owner"]).get(f"/api/review-tasks/{task['id']}")
    assert response.status_code == 200, response.text
    return response.json()


def sign_off(api: ApiAs, s: Study, task: dict[str, Any]) -> Any:
    return api(s.people["owner"]).post(
        f"/api/review-tasks/{task['id']}/sign-off", json={"confirmed_with": "password"}
    )


def hand_over_to_spare(api: ApiAs, s: Study, task: dict[str, Any], slides: list[str]) -> None:
    response = api(s.people["owner"]).post(
        f"/api/review-tasks/{task['id']}/reviewers",
        json={"user_id": s.user("spare"), "slide_ids": slides},
    )
    assert response.status_code == 201, response.text


def test_a_removed_reviewer_hands_on_the_slides_and_sign_off_goes_through_after_reassignment(
    api: ApiAs, database: str
) -> None:
    s = staffed(database)
    task = made(api, s)
    mine = slides_of(task, s, "first")
    assert mine
    submit_everyone_but(api, s, task, "first")
    assert sign_off(api, s, task).json()["code"] == "slides-unsubmitted"

    removed = api(s.people["owner"]).delete(f"/api/projects/{s.project}/members/{s.user('first')}")
    assert removed.status_code == 204, removed.text

    open_slides = detail(api, s, task)["slides_to_reassign"]
    assert sorted(open_slides) == sorted(mine)
    hand_over_to_spare(api, s, task, mine)
    assert detail(api, s, task)["slides_to_reassign"] == []
    assert sign_off(api, s, task).json()["code"] == "slides-unsubmitted"
    submit_slides(api, s, "spare", task, mine)
    signed = sign_off(api, s, task)
    assert signed.status_code == 200, signed.text


def test_a_demoted_reviewer_stops_blocking_and_keeps_the_decisions_made(
    api: ApiAs, database: str
) -> None:
    s = staffed(database)
    task = made(api, s)
    mine = slides_of(task, s, "first")
    owner(
        database,
        "INSERT INTO review_decisions (tenant_id, project_id, task_id, slide_id, user_id, kind, "
        f"number, value, style, answer) VALUES ('{s.tenant_id}', '{s.project}', '{task['id']}', "
        f"'{mine[0]}', '{s.user('first')}', 'region', 1, 'agree', 'agree', 'agree')",
    )
    submit_everyone_but(api, s, task, "first")
    demoted = api(s.people["owner"]).put(
        f"/api/projects/{s.project}/members/{s.user('first')}", json={"role": "viewer"}
    )
    assert demoted.status_code == 200, demoted.text
    assert sorted(detail(api, s, task)["slides_to_reassign"]) == sorted(mine)
    assert sign_off(api, s, task).status_code == 200
    assert owner(
        database, f"SELECT count(*) FROM review_decisions WHERE user_id = '{s.user('first')}'"
    ) == [(1,)]


def test_a_deactivation_to_a_successor_who_already_reviews_a_slide_loses_no_work(
    api: ApiAs, database: str
) -> None:
    s = staffed(database)
    task = made(api, s)
    mine = slides_of(task, s, "first")
    assert len(mine) >= 2
    shared = api(s.people["owner"]).post(
        f"/api/review-tasks/{task['id']}/reviewers",
        json={"user_id": s.user("second"), "slide_ids": [mine[0]]},
    )
    assert shared.status_code == 201, shared.text

    done = deactivate(
        api,
        s,
        "first",
        handovers=[
            {
                "kind": "review-slides",
                "id": task["id"],
                "action": "reassign",
                "to_user_id": s.user("second"),
            }
        ],
    )
    assert done.status_code == 200, done.text
    held = {
        str(row[0])
        for row in owner(
            database,
            "SELECT slide_id::text FROM review_assignments "
            f"WHERE task_id = '{task['id']}' AND user_id = '{s.user('second')}' "
            "AND released_at IS NULL",
        )
    }
    assert set(mine) <= held
    left = owner(
        database,
        "SELECT 1 FROM review_assignments "
        f"WHERE task_id = '{task['id']}' AND user_id = '{s.user('first')}' "
        "AND released_at IS NULL",
    )
    assert left == []
    told = owner(
        database,
        "SELECT payload->>'slides' FROM notifications WHERE kind = 'task-reassigned' "
        f"AND user_id = '{s.user('second')}' AND target_id = '{task['id']}'",
    )
    assert told == [(str(len(mine) - 1),)]
    assert detail(api, s, task)["slides_to_reassign"] == []
