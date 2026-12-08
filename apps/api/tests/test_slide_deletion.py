import json
import uuid
from typing import Any

import pytest
from db_support import ApiAs
from test_review_tasks import Study, study
from test_task_changes import audited, give_decision, made
from workspace_support import owner

pytestmark = pytest.mark.db


def as_owner(api: ApiAs, s: Study) -> Any:
    return api(s.people["owner"])


def slides_url(s: Study, tail: str) -> str:
    return f"/api/projects/{s.project}/slides/{tail}"


def listed(api: ApiAs, s: Study) -> list[str]:
    response = as_owner(api, s).get(f"/api/projects/{s.project}/slides")
    assert response.status_code == 200, response.text
    return [row["id"] for row in response.json()]


def kept(api: ApiAs, s: Study) -> list[str]:
    response = as_owner(api, s).get(slides_url(s, "deleted"))
    assert response.status_code == 200, response.text
    return [row["id"] for row in response.json()]


def logged(database: str, slide: object, action: str) -> list[dict[str, Any]]:
    rows = owner(
        database,
        f"SELECT details FROM audit_events WHERE target_id = '{slide}' AND action = '{action}'",
    )
    return [json.loads(str(row[0])) for row in rows]


def test_deleting_a_slide_takes_it_off_the_lists_and_restoring_brings_it_back(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    task = made(api, s)
    task_url = f"/api/review-tasks/{task['id']}"
    target = s.slides[1]
    check = as_owner(api, s).post(
        slides_url(s, "deletion-check"), json={"slide_ids": [str(target)]}
    )
    assert check.status_code == 200, check.text
    assert check.json()["slides"] == 1
    assert [item["id"] for item in check.json()["tasks"]] == [task["id"]]

    gone = as_owner(api, s).post(slides_url(s, "delete"), json={"slide_ids": [str(target)]})
    assert gone.status_code == 200, gone.text
    assert gone.json()["slide_ids"] == [str(target)]
    assert [item["id"] for item in gone.json()["removed_from_tasks"]] == [task["id"]]
    assert str(target) not in listed(api, s)
    assert kept(api, s) == [str(target)]
    detail = as_owner(api, s).get(task_url).json()
    assert str(target) not in [slide["slide_id"] for slide in detail["slides"]]
    assert logged(database, target, "slide.deleted") == [{"tasks": 1}]
    assert audited(database, task["id"], "task.slide-removed") == [
        {"slides": 1, "because": "slide-deleted"}
    ]

    back = as_owner(api, s).post(slides_url(s, "restore"), json={"slide_ids": [str(target)]})
    assert back.status_code == 200, back.text
    assert str(target) in listed(api, s)
    assert kept(api, s) == []
    assert logged(database, target, "slide.restored") == [{"left_folder": False}]
    again = as_owner(api, s).post(slides_url(s, "restore"), json={"slide_ids": [str(target)]})
    assert again.status_code == 200


def test_a_selection_is_deleted_and_restored_together(api: ApiAs, database: str) -> None:
    s = study(database)
    chosen = [str(slide) for slide in s.slides[:2]]
    gone = as_owner(api, s).post(slides_url(s, "delete"), json={"slide_ids": chosen})
    assert gone.status_code == 200, gone.text
    assert sorted(gone.json()["slide_ids"]) == sorted(chosen)
    assert gone.json()["removed_from_tasks"] == []
    assert set(chosen).isdisjoint(listed(api, s))
    assert set(kept(api, s)) == set(chosen)
    back = as_owner(api, s).post(slides_url(s, "restore"), json={"slide_ids": chosen})
    assert back.status_code == 200, back.text
    assert set(chosen) <= set(listed(api, s))


def test_a_slide_in_a_task_with_decisions_is_refused_with_a_plain_reason(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    task = made(api, s)
    give_decision(database, s, task["id"], s.slides[0], "first")
    body = {"slide_ids": [str(s.slides[0]), str(s.slides[1])]}
    for tail in ("deletion-check", "delete"):
        refused = as_owner(api, s).post(slides_url(s, tail), json=body)
        assert (refused.status_code, refused.json()["code"]) == (
            409,
            "slide-in-task-with-decisions",
        )
        assert "delete the task first if the slide must go" in refused.json()["detail"]
    assert str(s.slides[1]) in listed(api, s)
    assert kept(api, s) == []
    assert logged(database, s.slides[0], "slide.deleted") == []


def test_restoring_refuses_a_slide_deleted_more_than_thirty_days_ago(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    target = s.slides[2]
    as_owner(api, s).post(slides_url(s, "delete"), json={"slide_ids": [str(target)]})
    owner(
        database,
        f"UPDATE slides SET deleted_at = now() - interval '31 days' WHERE id = '{target}'",
    )
    assert kept(api, s) == []
    late = as_owner(api, s).post(slides_url(s, "restore"), json={"slide_ids": [str(target)]})
    assert (late.status_code, late.json()["code"]) == (409, "slide-no-longer-kept")


def test_a_restored_slide_whose_label_was_reused_is_refused(api: ApiAs, database: str) -> None:
    s = study(database)
    target = s.slides[3]
    label, folder = owner(
        database, f"SELECT label, coalesce(folder_id::text, '') FROM slides WHERE id = '{target}'"
    )[0]
    place = f"'{folder}'" if folder else "NULL"
    as_owner(api, s).post(slides_url(s, "delete"), json={"slide_ids": [str(target)]})
    owner(
        database,
        "INSERT INTO slides (tenant_id, project_id, folder_id, label) "
        f"VALUES ('{s.tenant_id}', '{s.project}', {place}, '{label}')",
    )
    refused = as_owner(api, s).post(slides_url(s, "restore"), json={"slide_ids": [str(target)]})
    assert (refused.status_code, refused.json()["code"]) == (409, "slide-label-taken")


def test_only_a_project_owner_deletes_and_an_unknown_slide_is_not_found(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    target = str(s.slides[1])
    for who in ("first", "viewer"):
        refused = api(s.people[who]).post(slides_url(s, "delete"), json={"slide_ids": [target]})
        assert refused.status_code in (403, 404)
        assert api(s.people[who]).get(slides_url(s, "deleted")).status_code in (403, 404)
    assert target in listed(api, s)
    missing = as_owner(api, s).post(
        slides_url(s, "delete"), json={"slide_ids": [str(uuid.uuid4())]}
    )
    assert missing.status_code == 404
