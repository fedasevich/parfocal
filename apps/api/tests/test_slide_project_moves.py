import uuid
from typing import Any

import pytest
from db_support import ApiAs
from test_review_tasks import Study, add_set, insert_id, study
from test_slide_deletion import logged
from test_task_changes import audited, give_decision, made
from workspace_support import join_project, make_project, owner

pytestmark = pytest.mark.db


def as_owner(api: ApiAs, s: Study) -> Any:
    return api(s.people["owner"])


def url(s: Study, tail: str) -> str:
    return f"/api/projects/{s.project}/slides/{tail}"


def second_project(database: str, s: Study, who: str = "owner") -> uuid.UUID:
    project = make_project(database, s.tenant_id)
    join_project(database, project, s.people[who], "owner")
    return project


def add_class(database: str, s: Study, project: uuid.UUID, key: int, name: str) -> uuid.UUID:
    return insert_id(
        database,
        "INSERT INTO project_classes (tenant_id, project_id, key, name, colour) "
        f"VALUES ('{s.tenant_id}', '{project}', {key}, '{name}', '#aa0000') RETURNING id",
    )


def body(slides: list[uuid.UUID], target: uuid.UUID) -> dict[str, Any]:
    return {"slide_ids": [str(slide) for slide in slides], "target_project_id": str(target)}


def project_of(database: str, slide: uuid.UUID) -> str:
    return str(owner(database, f"SELECT project_id FROM slides WHERE id = '{slide}'")[0][0])


def test_a_slide_moves_with_its_results_objects_and_comments(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    target = second_project(database, s)
    source_class = add_class(database, s, s.project, 1, "Tumour")
    target_class = add_class(database, s, target, 1, "tumour")
    add_class(database, s, s.project, 2, "Stroma")
    moving = s.slides[2]
    result_set = s.sets[moving]
    importing = add_set(database, s.tenant_id, s.project, moving, "Importing model", "importing")
    owner(
        database,
        "INSERT INTO result_set_classes (tenant_id, project_id, result_set_id, position, "
        f"source_name, class_id) VALUES ('{s.tenant_id}', '{s.project}', '{importing}', 0, "
        f"'tumour', '{source_class}')",
    )
    annotation = insert_id(
        database,
        "INSERT INTO annotations (tenant_id, project_id, slide_id, kind, number, geometry, "
        "class_id) "
        f"VALUES ('{s.tenant_id}', '{s.project}', '{moving}', 'region', 1, "
        f"ST_GeomFromText('POLYGON((0 0, 9 0, 9 9, 0 9, 0 0))'), '{source_class}') RETURNING id",
    )
    thread = insert_id(
        database,
        "INSERT INTO threads (tenant_id, project_id, task_id, slide_id, title, anchor_kind, "
        "geometry, created_by_user_id) VALUES "
        f"('{s.tenant_id}', '{s.project}', '{task['id']}', '{moving}', 'Look here', 'point', "
        f"'{{\"x\": 1, \"y\": 2}}', '{s.user('owner')}') RETURNING id",
    )

    check = as_owner(api, s).post(url(s, "move-check"), json=body([moving], target))
    assert check.status_code == 200, check.text
    assert check.json()["slides"] == 1
    assert [item["id"] for item in check.json()["tasks"]] == [task["id"]]
    assert (
        check.json()["result_sets"],
        check.json()["drawn_objects"],
        check.json()["comments"],
        check.json()["classes_without_match"],
    ) == (2, 1, 1, [])

    moved = as_owner(api, s).post(url(s, "move"), json=body([moving], target))
    assert moved.status_code == 200, moved.text
    assert moved.json()["slide_ids"] == [str(moving)]
    assert [item["id"] for item in moved.json()["removed_from_tasks"]] == [task["id"]]

    assert project_of(database, moving) == str(target)
    assert owner(database, f"SELECT folder_id FROM slides WHERE id = '{moving}'")[0][0] is None
    assert (
        owner(database, f"SELECT project_id FROM result_sets WHERE id = '{result_set}'")[0][0]
        == target
    )
    row = owner(
        database,
        f"SELECT project_id, class_id FROM annotations WHERE id = '{annotation}'",
    )[0]
    assert (row[0], row[1]) == (target, target_class)
    row = owner(
        database,
        f"SELECT project_id, class_id FROM result_set_classes WHERE result_set_id = '{importing}'",
    )[0]
    assert (row[0], row[1]) == (target, target_class)
    row = owner(database, f"SELECT project_id, task_id FROM threads WHERE id = '{thread}'")[0]
    assert (row[0], row[1]) == (target, None)

    listed = as_owner(api, s).get(f"/api/projects/{s.project}/slides").json()
    assert str(moving) not in [item["id"] for item in listed]
    there = as_owner(api, s).get(f"/api/projects/{target}/slides").json()
    assert str(moving) in [item["id"] for item in there]
    detail = as_owner(api, s).get(f"/api/review-tasks/{task['id']}").json()
    assert str(moving) not in [slide["slide_id"] for slide in detail["slides"]]

    assert logged(database, moving, "slide.moved") == [
        {"from_project_id": str(s.project), "to_project_id": str(target), "tasks": 1}
    ]
    assert audited(database, str(s.project), "project.slides-moved-out") == [
        {"slides": 1, "other_project_id": str(target)}
    ]
    assert audited(database, str(target), "project.slides-moved-in") == [
        {"slides": 1, "other_project_id": str(s.project)}
    ]
    assert audited(database, task["id"], "task.slide-removed") == [
        {"slides": 1, "because": "slide-moved"}
    ]


def test_a_selection_moves_together_and_lists_classes_without_a_match(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    target = second_project(database, s)
    stroma = add_class(database, s, s.project, 2, "Stroma")
    chosen = [s.slides[2], s.slides[3]]
    owner(
        database,
        "INSERT INTO annotations (tenant_id, project_id, slide_id, kind, number, geometry, "
        f"class_id) VALUES ('{s.tenant_id}', '{s.project}', '{chosen[0]}', 'region', 1, "
        f"ST_GeomFromText('POLYGON((0 0, 9 0, 9 9, 0 9, 0 0))'), '{stroma}')",
    )
    check = as_owner(api, s).post(url(s, "move-check"), json=body(chosen, target))
    assert check.json()["classes_without_match"] == ["Stroma"]
    moved = as_owner(api, s).post(url(s, "move"), json=body(chosen, target))
    assert moved.status_code == 200, moved.text
    assert {project_of(database, slide) for slide in chosen} == {str(target)}
    assert (
        owner(database, f"SELECT class_id FROM annotations WHERE slide_id = '{chosen[0]}'")[0][0]
        is None
    )


def test_a_slide_with_decisions_is_refused_with_the_task_named(api: ApiAs, database: str) -> None:
    s = study(database)
    task = made(api, s)
    target = second_project(database, s)
    give_decision(database, s, task["id"], s.slides[0], "first")
    for tail in ("move-check", "move"):
        refused = as_owner(api, s).post(url(s, tail), json=body([s.slides[0], s.slides[1]], target))
        assert (refused.status_code, refused.json()["code"]) == (
            409,
            "slide-in-task-with-decisions",
        )
        assert "RT-1" in refused.json()["detail"]
        assert "must move" in refused.json()["detail"]
    assert project_of(database, s.slides[1]) == str(s.project)


def test_a_signed_off_task_and_an_emptied_task_refuse_the_move(api: ApiAs, database: str) -> None:
    s = study(database)
    target = second_project(database, s)
    task = made(api, s)
    emptied = as_owner(api, s).post(url(s, "move"), json=body(s.slides, target))
    assert (emptied.status_code, emptied.json()["code"]) == (409, "task-would-be-empty")
    owner(
        database,
        f"UPDATE review_tasks SET signed_off_at = now() WHERE id = '{task['id']}'",
    )
    signed = as_owner(api, s).post(url(s, "move"), json=body([s.slides[1]], target))
    assert (signed.status_code, signed.json()["code"]) == (409, "task-signed-off")
    assert project_of(database, s.slides[1]) == str(s.project)


def test_a_label_clash_and_the_same_project_are_refused(api: ApiAs, database: str) -> None:
    s = study(database)
    target = second_project(database, s)
    label = owner(database, f"SELECT label FROM slides WHERE id = '{s.slides[0]}'")[0][0]
    owner(
        database,
        "INSERT INTO slides (tenant_id, project_id, label) "
        f"VALUES ('{s.tenant_id}', '{target}', '{label}')",
    )
    clash = as_owner(api, s).post(url(s, "move"), json=body([s.slides[0]], target))
    assert (clash.status_code, clash.json()["code"]) == (409, "slide-label-taken")
    same = as_owner(api, s).post(url(s, "move"), json=body([s.slides[0]], s.project))
    assert (same.status_code, same.json()["code"]) == (400, "move-within-project")
    assert project_of(database, s.slides[0]) == str(s.project)


def test_the_person_must_manage_both_projects(api: ApiAs, database: str) -> None:
    s = study(database)
    elsewhere = make_project(database, s.tenant_id)
    refused = as_owner(api, s).post(url(s, "move"), json=body([s.slides[0]], elsewhere))
    assert refused.status_code in (403, 404)
    mine = second_project(database, s, "viewer")
    other = api(s.people["viewer"]).post(url(s, "move"), json=body([s.slides[0]], mine))
    assert other.status_code in (403, 404)
    missing = as_owner(api, s).post(url(s, "move"), json=body([uuid.uuid4()], mine))
    assert missing.status_code in (403, 404)
    assert project_of(database, s.slides[0]) == str(s.project)
