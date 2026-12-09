from typing import Any

import pytest
from db_support import ApiAs
from test_review_tasks import Study, create, study
from test_task_changes import give_decision
from workspace_support import owner

pytestmark = pytest.mark.db


def pairs_of(task: dict[str, Any]) -> set[tuple[str, str]]:
    return {(slide["slide_id"], user) for slide in task["slides"] for user in slide["reviewer_ids"]}


def duplicate_body(task: dict[str, Any], **changes: Any) -> dict[str, Any]:
    reviewers = list(
        dict.fromkeys(user for slide in task["slides"] for user in slide["reviewer_ids"])
    )
    body: dict[str, Any] = {
        "name": f"{task['name']} copy",
        "kind": task["kind"],
        "slide_ids": [slide["slide_id"] for slide in task["slides"]],
        "result_sets": [
            {"slide_id": slide["slide_id"], "result_set_id": slide["result_set_id"]}
            for slide in task["slides"]
        ],
        "reviewer_ids": reviewers,
        "split": "chosen",
        "pairs": [{"slide_id": slide, "user_id": user} for slide, user in sorted(pairs_of(task))],
        "scope": task["scope"],
        "blinded": task["blinded"],
        "due_on": task["due_on"],
        "reminder_days": task["reminder_days"],
    }
    return body | changes


def original(api: ApiAs, s: Study) -> dict[str, Any]:
    pairs = [
        {"slide_id": str(slide), "user_id": s.user("second" if index % 2 else "first")}
        for index, slide in enumerate(s.slides)
    ]
    chosen = [{"slide_id": str(slide), "result_set_id": str(s.sets[slide])} for slide in s.slides]
    made = create(
        api,
        s,
        folder_ids=[],
        model_name=None,
        slide_ids=[str(slide) for slide in s.slides],
        result_sets=chosen,
        reviewer_ids=[s.user("first"), s.user("second")],
        split="chosen",
        pairs=pairs,
    )
    assert made.status_code == 201, made.text
    return made.json()


def test_a_duplicate_keeps_slides_reviewers_and_pairs_and_copies_no_work(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    task = original(api, s)
    give_decision(database, s, task["id"], s.slides[0], "first")
    seen = api(s.people["owner"]).get(f"/api/review-tasks/{task['id']}").json()
    copied = api(s.people["owner"]).post(s.tasks, json=duplicate_body(seen))
    assert copied.status_code == 201, copied.text
    copy = copied.json()
    assert copy["id"] != task["id"]
    assert [slide["slide_id"] for slide in copy["slides"]] == [
        slide["slide_id"] for slide in seen["slides"]
    ]
    assert [slide["result_set_id"] for slide in copy["slides"]] == [
        slide["result_set_id"] for slide in seen["slides"]
    ]
    assert pairs_of(copy) == pairs_of(seen)
    assert copy["reviewer_count"] == seen["reviewer_count"]
    assert all(slide["decision_count"] == 0 for slide in copy["slides"])
    assert any(slide["decision_count"] > 0 for slide in seen["slides"])
    rows = owner(
        database,
        f"SELECT count(*) FROM review_decisions WHERE task_id = '{copy['id']}'",
    )
    assert rows[0][0] == 0


def test_a_duplicate_can_swap_the_result_set_and_keeps_the_pairs(api: ApiAs, database: str) -> None:
    s = study(database)
    task = original(api, s)
    seen = api(s.people["owner"]).get(f"/api/review-tasks/{task['id']}").json()
    swapped = [
        {"slide_id": slide["slide_id"], "result_set_id": str(s.other_set)}
        for slide in seen["slides"][:1]
    ] + [
        {"slide_id": slide["slide_id"], "result_set_id": slide["result_set_id"]}
        for slide in seen["slides"][1:]
    ]
    copied = api(s.people["owner"]).post(s.tasks, json=duplicate_body(seen, result_sets=swapped))
    assert copied.status_code == 201, copied.text
    copy = copied.json()
    assert copy["slides"][0]["result_set_id"] == str(s.other_set)
    assert pairs_of(copy) == pairs_of(seen)
