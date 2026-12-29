import time
import uuid
from collections.abc import Callable
from typing import Any

import pytest
from db_support import ApiAs
from saves_support import queries
from test_annotate_layer import Layer, shared_layer
from test_model_runs import body, make_lab
from test_my_work import task
from test_review_tasks import study
from test_reviewed_layer import Review, review
from test_saves_record import unguarded
from workspace_support import join_project, make_folder, make_project, make_workspace, owner
from workspace_support import make_slide as make_named_slide

from parfocal_api.final_layers import LAYERS_PER_INSERT
from parfocal_api.tables import Role

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

SIZES = (1, 10, 100)
SPARE = 2
MORE_PARTS = {"final layer (slides)": (SIZES[-1] - 1) // LAYERS_PER_INSERT}


def bulk(database: str, statement: str) -> list[str]:
    return [str(row[0]) for row in owner(database, statement)]


def timed(send: Callable[[], Any]) -> tuple[int, float]:
    started = time.perf_counter()
    response = send()
    took = time.perf_counter() - started
    return queries(response), took


def shared_batch(api: ApiAs, database: str, count: int, again: bool) -> tuple[int, float]:
    layer: Layer = shared_layer(api, database)
    unguarded(
        database,
        "INSERT INTO result_objects (tenant_id, result_set_id, kind, number, geometry, score) "
        f"SELECT '{layer.tenant}', '{layer.result_set}', 'region', number, "
        "ST_GeomFromText('POLYGON((0 0,9 0,9 9,0 0))', 0), 200 "
        "FROM generate_series(3, 102) AS number",
    )
    changes = [
        {"object": f"T{number}", "class_id": str(layer.tumor)} for number in range(3, 3 + count)
    ]
    send = api(layer.people["first"]).post
    if again:
        assert send(f"{layer.base}/ai-changes", json={"changes": changes}).status_code == 200
        changes = [change | {"version": 1} for change in changes]
    return timed(lambda: send(f"{layer.base}/ai-changes", json={"changes": changes}))


def recount(api: ApiAs, database: str, count: int) -> tuple[int, float]:
    r = review(api, database)
    created = api(r.people["owner"]).post(
        f"/api/projects/{r.project}/review-tasks",
        json={
            "name": "Certainty",
            "slide_ids": [str(r.slide)],
            "result_sets": [{"slide_id": str(r.slide), "result_set_id": str(r.result_set)}],
            "reviewer_ids": [str(r.people["first"].user_id)],
            "split": "everyone",
            "scope": {"kind": "all-regions"},
            "decision": {"style": "certainty"},
        },
    )
    task_id = str(created.json()["id"])
    seeded = (
        f"SELECT tenant_id, id, '{task_id}', '{r.slide}', '{r.people['first'].user_id}', 'cell', "
        "item"
    )
    owner(
        database,
        "INSERT INTO review_decisions (tenant_id, project_id, task_id, slide_id, user_id, kind, "
        "number, value, style, answer, reasons, reason_class_id) "
        f"{seeded}, 'disagree', 'certainty', '2', '{{wrong_class}}', '{r.tumor}' "
        f"FROM projects, generate_series(1, {count}) AS item WHERE id = '{r.project}'",
    )
    owner(
        database,
        "INSERT INTO review_edits (tenant_id, project_id, task_id, slide_id, user_id, kind, "
        f"number, class_id) {seeded}, '{r.tumor}' "
        f"FROM projects, generate_series(1, {count}) AS item WHERE id = '{r.project}'",
    )
    send = api(r.people["owner"]).patch
    mapping = ["disagree", "unsure", "agree", "agree", "agree"]
    return timed(
        lambda: send(
            f"/api/review-tasks/{task_id}",
            json={"decision": {"style": "certainty", "counts_as": mapping}},
        )
    )


def clear_batch(api: ApiAs, database: str, count: int) -> tuple[int, float]:
    r: Review = review(api, database, cell_count=100)
    cells = [f"C{number}" for number in range(1, count + 1)]
    send = api(r.people["first"]).post
    owner(
        database,
        "INSERT INTO review_decisions (tenant_id, project_id, task_id, slide_id, user_id, kind, "
        "number, value, style, answer, reasons, reason_class_id) "
        f"SELECT tenant_id, id, '{r.task}', '{r.slide}', '{r.people['first'].user_id}', 'cell', "
        f"item, 'disagree', 'agree', 'disagree', '{{wrong_class}}', '{r.tumor}' "
        f"FROM projects, generate_series(1, {count}) AS item WHERE id = '{r.project}'",
    )
    return timed(lambda: send(f"{r.base}/decisions/batch-clear", json={"objects": cells}))


def save_batch(api: ApiAs, database: str, count: int) -> tuple[int, float]:
    r = review(api, database, cell_count=100)
    decisions = [{"object": f"C{number}", "value": "agree"} for number in range(1, count + 1)]
    send = api(r.people["first"]).post
    return timed(lambda: send(f"{r.base}/decisions/batch", json={"decisions": decisions}))


def final_layer(api: ApiAs, database: str, count: int) -> tuple[int, float]:
    s = study(database)
    slides = bulk(
        database,
        "INSERT INTO slides (tenant_id, project_id, label) "
        f"SELECT '{s.tenant_id}', '{s.project}', 'many-' || number "
        f"FROM generate_series(1, {count}) AS number RETURNING id",
    )
    owner(
        database,
        "INSERT INTO result_sets (tenant_id, project_id, slide_id, name, source, status) "
        "SELECT tenant_id, project_id, id, 'HoVer-NeXt', 'import', 'ready' FROM slides "
        f"WHERE project_id = '{s.project}' AND label LIKE 'many-%'",
    )
    created = task(
        api, s, slide_ids=slides, folder_ids=[], reviewer_ids=[s.user("first"), s.user("second")]
    )
    owner(database, f"UPDATE review_tasks SET signed_off_at = now() WHERE id = '{created['id']}'")
    send = api(s.people["owner"]).post
    return timed(lambda: send(f"/api/review-tasks/{created['id']}/final-layer"))


def filled_folder(database: str, count: int) -> tuple[Any, uuid.UUID, uuid.UUID, list[str]]:
    workspace = make_workspace(database, {"owner": Role.RESEARCHER})
    project = make_project(database, workspace.tenant_id)
    join_project(database, project, workspace.people["owner"], "owner")
    folder = make_folder(database, workspace.tenant_id, project, "Case")
    slides = bulk(
        database,
        "INSERT INTO slides (tenant_id, project_id, folder_id, label) "
        f"SELECT '{workspace.tenant_id}', '{project}', '{folder}', 'many-' || number "
        f"FROM generate_series(1, {count}) AS number RETURNING id",
    )
    make_named_slide(database, workspace.tenant_id, project, "many-1")
    return workspace, project, folder, slides


def slide_order(api: ApiAs, database: str, count: int) -> tuple[int, float]:
    workspace, project, folder, slides = filled_folder(database, count)
    send = api(workspace.people["owner"]).put
    path = f"/api/projects/{project}/folders/{folder}/slide-order"
    return timed(lambda: send(path, json={"slide_ids": slides[::-1]}))


def folder_deletion(api: ApiAs, database: str, count: int) -> tuple[int, float]:
    workspace, project, folder, _ = filled_folder(database, count)
    send = api(workspace.people["owner"]).delete
    return timed(lambda: send(f"/api/projects/{project}/folders/{folder}"))


def folder_order(api: ApiAs, database: str, count: int) -> tuple[int, float]:
    workspace = make_workspace(database, {"owner": Role.RESEARCHER})
    project = make_project(database, workspace.tenant_id)
    join_project(database, project, workspace.people["owner"], "owner")
    folders = bulk(
        database,
        "INSERT INTO folders (tenant_id, project_id, name) "
        f"SELECT '{workspace.tenant_id}', '{project}', 'many-' || number "
        f"FROM generate_series(1, {count}) AS number RETURNING id",
    )
    send = api(workspace.people["owner"]).put
    path = f"/api/projects/{project}/folders/order"
    return timed(lambda: send(path, json={"folder_ids": folders[::-1]}))


def model_runs(api: ApiAs, database: str, count: int) -> tuple[int, float]:
    lab = make_lab(api, database)
    slides = bulk(
        database,
        "INSERT INTO slides (tenant_id, project_id, label) "
        f"SELECT '{lab.tenant}', '{lab.project}', 'many-' || number "
        f"FROM generate_series(1, {count}) AS number RETURNING id",
    )
    send = api(lab.people["owner"]).post
    return timed(lambda: send(lab.runs, json=body([uuid.UUID(slide) for slide in slides])))


SAVES: dict[str, Callable[[ApiAs, str, int], tuple[int, float]]] = {
    "shared layer, new copies": lambda api, database, count: shared_batch(
        api, database, count, False
    ),
    "shared layer, changed copies": lambda api, database, count: shared_batch(
        api, database, count, True
    ),
    "recount": recount,
    "decision batch": save_batch,
    "decision batch clear": clear_batch,
    "final layer (slides)": final_layer,
    "slide order": slide_order,
    "folder deletion (slides)": folder_deletion,
    "folder order": folder_order,
    "model runs (slides)": model_runs,
}


@pytest.mark.parametrize("name", list(SAVES))
def test_a_save_sends_no_more_statements_for_a_hundred_objects_than_for_ten(
    api: ApiAs, database: str, name: str
) -> None:
    measured = {count: SAVES[name](api, database, count) for count in SIZES}
    print(
        f"SAVE | {name} | "
        + " | ".join(f"{found} in {took * 1000:.0f} ms" for found, took in measured.values())
    )
    allowed = measured[10][0] + SPARE + MORE_PARTS.get(name, 0)
    assert measured[100][0] <= allowed, measured


def test_the_largest_batch_on_the_shared_layer_is_saved_and_changed_in_the_same_statements(
    api: ApiAs, database: str
) -> None:
    layer = shared_layer(api, database)
    unguarded(
        database,
        "INSERT INTO result_objects (tenant_id, result_set_id, kind, number, geometry, score) "
        f"SELECT '{layer.tenant}', '{layer.result_set}', 'region', number, "
        "ST_GeomFromText('POLYGON((0 0,9 0,9 9,0 0))', 0), 200 "
        "FROM generate_series(3, 5000) AS number",
    )
    changes = [{"object": f"T{number}", "class_id": str(layer.tumor)} for number in range(1, 5001)]
    send = api(layer.people["first"]).post
    path = f"{layer.base}/ai-changes"
    made = send(path, json={"changes": changes})
    changed = send(path, json={"changes": [change | {"version": 1} for change in changes]})
    assert (queries(made), queries(changed)) <= (30, 30)
    assert [item["number"] for item in made.json()["objects"]] == list(range(3, 5003))
    assert {item["version"] for item in changed.json()["objects"]} == {2}
