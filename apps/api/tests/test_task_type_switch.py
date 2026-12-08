import json
from typing import Any

import pytest
from db_support import ApiAs
from test_annotate_tasks import annotate, new_slide, set_classes
from test_review_tasks import Study, create, study
from test_task_changes import give_decision
from workspace_support import owner

pytestmark = pytest.mark.db


def switch(api: ApiAs, s: Study, task_id: str, **body: Any) -> Any:
    return api(s.people["owner"]).patch(f"/api/review-tasks/{task_id}", json=body)


def code_of(response: Any) -> str:
    return str(response.json()["code"])


def test_an_untouched_review_task_becomes_an_annotate_task_with_a_preset(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    classes = set_classes(api, s)
    task = create(api, s).json()
    response = switch(
        api,
        s,
        task["id"],
        kind="annotate",
        preset="check-sample",
        blind_first=True,
        decision={"style": "agree"},
    )
    assert response.status_code == 200, response.text
    changed = response.json()
    assert changed["kind"] == "annotate"
    assert changed["scope"]["kind"] == "whole-slide"
    assert changed["classes"] == classes
    assert changed["check"]["preset"] == "check-sample"
    assert changed["blind_first"] is True
    assert changed["decision"]["style"] == "agree"
    assert {slide["slide_id"] for slide in changed["slides"]} == {
        slide["slide_id"] for slide in task["slides"]
    }
    audited = owner(
        database,
        f"SELECT details FROM audit_events WHERE target_id = '{task['id']}' "
        "AND action = 'task.kind-changed'",
    )
    assert len(audited) == 1
    details = json.loads(str(audited[0][0]))
    assert (details["from"], details["to"]) == ("review", "annotate")
    kinds = owner(
        database, f"SELECT DISTINCT kind FROM review_task_slides WHERE task_id = '{task['id']}'"
    )
    assert [row[0] for row in kinds] == ["annotate"]


def test_an_annotate_task_becomes_a_review_task_when_every_slide_has_a_result(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    set_classes(api, s)
    pinned = [{"slide_id": str(s.slides[0]), "result_set_id": str(s.sets[s.slides[0]])}]
    task = annotate(api, s, slide_ids=[str(s.slides[0])], folder_ids=[], result_sets=pinned).json()
    response = switch(api, s, task["id"], kind="review", scope={"kind": "all-regions"})
    assert response.status_code == 200, response.text
    changed = response.json()
    assert (changed["kind"], changed["classes"], changed["check"]) == ("review", None, None)
    assert changed["scope"]["kind"] == "all-regions"
    assert changed["blind_first"] is False


def test_review_is_refused_while_a_slide_has_no_result_set(api: ApiAs, database: str) -> None:
    s = study(database)
    set_classes(api, s)
    bare = new_slide(database, s, "bare")
    task = annotate(api, s, slide_ids=[str(bare)], folder_ids=[]).json()
    response = switch(api, s, task["id"], kind="review", scope={"kind": "all-regions"})
    assert response.status_code == 409, response.text
    assert code_of(response).endswith("task-type-needs-results")
    assert api(s.people["owner"]).get(f"/api/review-tasks/{task['id']}").json()["kind"] == (
        "annotate"
    )


def test_the_type_is_refused_once_a_decision_exists(api: ApiAs, database: str) -> None:
    s = study(database)
    set_classes(api, s)
    task = create(api, s).json()
    give_decision(database, s, task["id"], s.slides[0], "first")
    response = switch(api, s, task["id"], kind="annotate")
    assert response.status_code == 409, response.text
    assert code_of(response).endswith("task-type-locked")


def test_the_type_is_refused_after_a_submission_or_a_sign_off(api: ApiAs, database: str) -> None:
    s = study(database)
    set_classes(api, s)
    submitted = create(api, s).json()
    owner(
        database,
        "UPDATE review_assignments SET submitted_at = now() "
        f"WHERE task_id = '{submitted['id']}' AND slide_id = '{s.slides[0]}'",
    )
    response = switch(api, s, submitted["id"], kind="annotate")
    assert response.status_code == 409, response.text
    assert code_of(response).endswith("task-type-locked")
    signed = create(api, s).json()
    owner(database, f"UPDATE review_tasks SET signed_off_at = now() WHERE id = '{signed['id']}'")
    response = switch(api, s, signed["id"], kind="annotate")
    assert response.status_code == 409, response.text
    assert code_of(response).endswith("task-type-locked")


def test_a_preset_needs_the_switch_to_annotate(api: ApiAs, database: str) -> None:
    s = study(database)
    task = create(api, s).json()
    response = switch(api, s, task["id"], preset="check-sample")
    assert response.status_code == 422, response.text
