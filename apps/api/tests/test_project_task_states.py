import uuid
from typing import Any

import pytest
from db_support import ApiAs
from test_adjudications import queued, send
from test_home import judge
from test_my_work import submit, task
from test_review_tasks import Study, study
from test_reviewed_layer import Review

pytestmark = pytest.mark.db


def listed(api: ApiAs, s: Study | Review, who: str) -> dict[str, dict[str, Any]]:
    route = f"/api/projects/{s.project}/review-task-states"
    response = api(s.people[who]).get(route)
    assert response.status_code == 200, response.text
    return {item["task_id"]: item for item in response.json()}


def one_by_one(api: ApiAs, s: Study | Review, who: str) -> dict[str, dict[str, Any]]:
    caller = api(s.people[who])
    found: dict[str, dict[str, Any]] = {}
    for item in caller.get(f"/api/projects/{s.project}/review-tasks").json():
        base = f"/api/review-tasks/{item['id']}"
        states, detail = caller.get(f"{base}/states").json(), caller.get(base).json()
        slides: list[dict[str, Any]] = detail["slides"]
        first = slides[0] if slides else {"slide_id": None, "result_set_id": None}
        found[item["id"]] = states | {
            "first_slide_id": first["slide_id"],
            "first_result_set_id": first["result_set_id"],
        }
    return found


def test_the_list_says_what_each_task_says_to_every_person(api: ApiAs, database: str) -> None:
    s = study(database)
    both = [s.user("first"), s.user("second")]
    for blinded in (True, False):
        for name, done in (("New", 0), ("Half", 1), ("Done", 2)):
            made = task(
                api,
                s,
                name=f"{name} {blinded}",
                folder_ids=[],
                reviewer_ids=both,
                blinded=blinded,
            )
            for who, answer in (("first", "agree"), ("second", "disagree"))[:done]:
                judge(database, s, made["id"], who, s.slides[0], 1, answer)
                submit(api, s, who, made["id"], s.slides[0])
    alone = task(api, s, name="Alone", folder_ids=[], reviewer_ids=[s.user("second")])
    for who in s.people:
        if api(s.people[who]).get(f"/api/projects/{s.project}/review-tasks").status_code == 200:
            assert listed(api, s, who) == one_by_one(api, s, who), who
    assert len(listed(api, s, "owner")) == 7
    assert listed(api, s, "third") == {}
    assert set(listed(api, s, "first")) == set(listed(api, s, "owner")) - {alone["id"]}
    hiding = [
        len(slide["reviewers"])
        for item in listed(api, s, "first").values()
        for slide in item["slides"]
    ]
    assert {1, 2} <= set(hiding)


def test_an_adjudicator_gets_the_first_slide_and_no_reviewer(api: ApiAs, database: str) -> None:
    r, route = queued(api, database)
    assert send(api, r, route, "third", ["T1"]).status_code == 201
    [mine] = listed(api, r, "third").values()
    assert mine == one_by_one(api, r, "third")[str(r.task)]
    assert (mine["slides"], mine["first_slide_id"]) == ([], str(r.slide))


def test_a_project_that_cannot_be_read_answers_like_its_task_list(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    elsewhere = study(database)
    for project in (elsewhere.project, uuid.uuid4()):
        answers = [
            api(s.people["owner"]).get(f"/api/projects/{project}/{name}")
            for name in ("review-tasks", "review-task-states")
        ]
        assert {answer.status_code for answer in answers} == {404}
