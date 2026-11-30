import json
import uuid
from typing import Any

import pytest
from db_support import ApiAs
from test_annotations import line, square, studio
from workspace_support import owner

pytestmark = pytest.mark.db


def audit_rows(database: str, annotation_ids: list[str]) -> list[tuple[str, str, Any]]:
    listed = ", ".join(f"'{uuid.UUID(each)}'" for each in annotation_ids)
    rows = owner(
        database,
        "SELECT action, target_id, details FROM audit_events "
        f"WHERE target_type = 'annotation' AND target_id IN ({listed}) ORDER BY seq",
    )
    return [
        (str(action), str(target), json.loads(str(details))) for action, target, details in rows
    ]


def test_a_drawing_outside_a_task_is_audited_when_created_changed_and_deleted(
    api: ApiAs, database: str
) -> None:
    s = studio(database)
    client = api(s.people["owner"])
    created = client.post(s.path, json={"kind": "roi", "geometry": square(10, 20)})
    assert created.status_code == 201, created.text
    annotation_id = created.json()["id"]
    assert created.json()["task_id"] is None
    one = f"{s.path}/{annotation_id}"
    moved = client.patch(one, json={"version": 1, "geometry": square(50, 60)})
    assert moved.status_code == 200, moved.text
    assert client.delete(one, params={"version": 2}).status_code == 204
    slide = {"slide_id": str(s.slide), "project_id": str(s.project)}
    assert audit_rows(database, [annotation_id]) == [
        ("annotation.created", annotation_id, {**slide}),
        ("annotation.changed", annotation_id, {**slide, "version": 2}),
        ("annotation.deleted", annotation_id, {**slide, "version": 3}),
    ]


def test_a_ruler_restore_and_a_bulk_save_are_audited_once_each(api: ApiAs, database: str) -> None:
    s = studio(database)
    client = api(s.people["owner"])
    ruler = client.post(s.path, json={"kind": "measurement", "geometry": line(0, 0, 40, 0)}).json()
    one = f"{s.path}/{ruler['id']}"
    assert client.delete(one, params={"version": 1}).status_code == 204
    assert client.post(f"{one}/restore", json={"version": 2}).status_code == 200
    bulk = client.post(
        f"{s.path}/bulk",
        json={"annotations": [{"kind": "roi", "geometry": square(x, 0)} for x in (0, 200)]},
    )
    assert bulk.status_code == 201, bulk.text
    made = [item["id"] for item in bulk.json()]
    actions = [(action, target) for action, target, _ in audit_rows(database, [ruler["id"], *made])]
    assert actions == [
        ("annotation.created", ruler["id"]),
        ("annotation.deleted", ruler["id"]),
        ("annotation.restored", ruler["id"]),
        *(("annotation.created", each) for each in made),
    ]
