import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from typing import Any

import pytest
from db_support import ApiAs
from fastapi.testclient import TestClient
from test_annotate_layer import Layer, change, draw, shared_layer, task_body
from test_annotate_layer import read as read_layer
from test_annotations import make_slide, square, studio
from test_reviewed_layer import Review, review
from workspace_support import owner

pytestmark = pytest.mark.db


def region(key: uuid.UUID | None = None, side: float = 100) -> dict[str, Any]:
    draft: dict[str, Any] = {"kind": "region", "geometry": square(0, 0, side)}
    return draft if key is None else draft | {"client_id": str(key)}


def stored(database: str, slide: uuid.UUID) -> int:
    return int(
        str(
            owner(database, f"SELECT count(*) FROM annotations WHERE slide_id = '{slide}'")[0][0],
        )
    )


def versions_and_events(database: str, annotation_id: str) -> tuple[int, int]:
    versions = owner(
        database,
        f"SELECT count(*) FROM annotation_versions WHERE annotation_id = '{annotation_id}'",
    )
    events = owner(
        database,
        "SELECT count(*) FROM audit_events WHERE action = 'annotation.created' "
        f"AND target_id = '{annotation_id}'",
    )
    return int(str(versions[0][0])), int(str(events[0][0]))


def add_missed(client: TestClient, r: Review, body: dict[str, Any]) -> Any:
    return client.post(f"{r.base}/added", json=body)


def test_a_repeated_create_answers_the_shape_the_slide_has(api: ApiAs, database: str) -> None:
    s = studio(database)
    client = api(s.people["owner"])
    draft = region(uuid.uuid4())
    first = client.post(s.path, json=draft)
    again = client.post(s.path, json=draft)
    assert (first.status_code, again.status_code) == (201, 201), again.text
    assert again.json() == first.json()
    assert stored(database, s.slide) == 1
    assert versions_and_events(database, first.json()["id"]) == (1, 1)
    assert client.post(s.path, json=region()).json()["code"] == "T2+"


def test_a_repeated_create_answers_the_shape_the_review_has(api: ApiAs, database: str) -> None:
    r = review(api, database)
    client = api(r.people["first"])
    draft = region(uuid.uuid4())
    first = add_missed(client, r, draft)
    again = add_missed(client, r, draft)
    assert (first.status_code, again.status_code) == (201, 201), again.text
    assert again.json() == first.json()
    assert stored(database, r.slide) == 1


def test_a_repeated_create_answers_the_shape_the_layer_has(api: ApiAs, database: str) -> None:
    layer = shared_layer(api, database)
    draft = region(uuid.uuid4())
    first = draw(api, layer, "first", draft)
    told = len(layer.live.published)
    again = draw(api, layer, "first", draft)
    assert (first.status_code, again.status_code) == (201, 201), again.text
    assert again.json() == first.json()
    assert len(read_layer(api, layer)["objects"]) == 1
    assert len(layer.live.published) == told


def test_a_save_without_an_id_still_makes_a_shape_each_time(api: ApiAs, database: str) -> None:
    s = studio(database)
    client = api(s.people["owner"])
    ids = {client.post(s.path, json=region()).json()["id"] for _ in range(2)}
    assert len(ids) == 2
    assert stored(database, s.slide) == 2


def test_a_repeat_after_an_edit_answers_the_edited_shape(api: ApiAs, database: str) -> None:
    layer = shared_layer(api, database)
    draft = region(uuid.uuid4())
    made = draw(api, layer, "first", draft).json()
    edit = {"version": 1, "geometry": square(0, 0, 40)}
    assert change(api, layer, "second", made["id"], edit).status_code == 200
    again = draw(api, layer, "first", draft)
    assert again.status_code == 201, again.text
    body = again.json()
    assert (body["id"], body["version"]) == (made["id"], 2)
    assert body["geometry"] == square(0, 0, 40)


def test_a_repeat_after_a_delete_does_not_bring_the_shape_back(api: ApiAs, database: str) -> None:
    s = studio(database)
    client = api(s.people["owner"])
    draft = region(uuid.uuid4())
    made = client.post(s.path, json=draft).json()
    assert client.delete(f"{s.path}/{made['id']}", params={"version": 1}).status_code == 204
    again = client.post(s.path, json=draft)
    assert again.status_code == 201, again.text
    assert (again.json()["id"], again.json()["version"]) == (made["id"], 2)
    assert again.json()["deleted_at"] is not None
    assert client.get(s.path).json() == []


def test_an_id_means_nothing_to_another_person(api: ApiAs, database: str) -> None:
    layer: Layer = shared_layer(api, database)
    key = uuid.uuid4()
    mine = draw(api, layer, "first", region(key)).json()
    theirs = draw(api, layer, "second", region(key, 40))
    assert theirs.status_code == 201, theirs.text
    assert theirs.json()["id"] != mine["id"]
    assert theirs.json()["geometry"] == square(0, 0, 40)
    assert theirs.json()["created_by_user_id"] == layer.user("second")


def test_an_id_means_nothing_in_another_workspace(api: ApiAs, database: str) -> None:
    here, there = studio(database), studio(database)
    key = uuid.uuid4()
    mine = api(here.people["owner"]).post(here.path, json=region(key)).json()
    theirs = api(there.people["owner"]).post(there.path, json=region(key, 40))
    assert theirs.status_code == 201, theirs.text
    assert theirs.json()["id"] != mine["id"]
    assert theirs.json()["geometry"] == square(0, 0, 40)
    blocked = api(there.people["owner"]).post(here.path, json=region(key))
    assert blocked.status_code == 404


def test_an_id_means_nothing_on_another_slide_or_task(api: ApiAs, database: str) -> None:
    s = studio(database)
    slide = make_slide(database, s.people["owner"].tenant_id, s.project)
    client = api(s.people["owner"])
    key = uuid.uuid4()
    one = client.post(s.path, json=region(key)).json()
    other = client.post(f"/api/slides/{slide}/annotations", json=region(key)).json()
    assert (one["id"], one["slide_id"]) != (other["id"], other["slide_id"])

    layer = shared_layer(api, database)
    in_first = draw(api, layer, "first", region(key)).json()
    second_task = api(layer.people["owner"]).post(
        f"/api/projects/{layer.project}/review-tasks",
        json=task_body(layer.slide, layer.result_set, layer.people, "annotate"),
    )
    assert second_task.status_code == 201, second_task.text
    in_second = draw(
        api, replace(layer, task=uuid.UUID(second_task.json()["id"])), "first", region(key)
    )
    assert in_second.status_code == 201, in_second.text
    assert in_second.json()["id"] != in_first["id"]


def test_the_same_create_sent_twice_at_once_makes_one_shape(api: ApiAs, database: str) -> None:
    s = studio(database)
    client = api(s.people["owner"])
    draft = region(uuid.uuid4())
    with ThreadPoolExecutor(6) as pool:
        sends = [pool.submit(client.post, s.path, json=draft) for _ in range(6)]
        answers = [send.result() for send in sends]
    assert [answer.status_code for answer in answers] == [201] * 6
    assert len({answer.json()["id"] for answer in answers}) == 1
    assert stored(database, s.slide) == 1


def test_a_repeated_batch_adds_only_what_is_new(api: ApiAs, database: str) -> None:
    s = studio(database)
    client = api(s.people["owner"])
    first, second = region(uuid.uuid4()), region(uuid.uuid4())
    made = client.post(f"{s.path}/bulk", json={"annotations": [first, second]}).json()
    third = region(uuid.uuid4())
    again = client.post(
        f"{s.path}/bulk", json={"annotations": [second, third, first, third, region()]}
    )
    assert again.status_code == 201, again.text
    ids = [item["id"] for item in again.json()]
    assert (ids[0], ids[2]) == (made[1]["id"], made[0]["id"])
    assert ids[1] == ids[3]
    assert len(set(ids)) == 4
    assert stored(database, s.slide) == 4


def test_parts_added_with_ai_changes_keep_their_id(api: ApiAs, database: str) -> None:
    layer = shared_layer(api, database)
    draft = region(uuid.uuid4())
    client = api(layer.people["first"])

    def send(change: dict[str, Any]) -> Any:
        return client.post(f"{layer.base}/ai-changes", json={"changes": [change], "added": [draft]})

    made = send({"object": "T1", "deleted": True})
    assert made.status_code == 200, made.text
    again = send({"object": "T2", "deleted": True})
    assert again.status_code == 200, again.text
    assert again.json()["added"] == made.json()["added"]
