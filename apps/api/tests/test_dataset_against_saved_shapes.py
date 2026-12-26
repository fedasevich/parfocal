import uuid
from collections.abc import Callable
from typing import Any

import pytest
import shapely
from db_support import ApiAs
from independent_export_reader import (
    Read,
    read_dataset,
    read_features,
    read_flatgeobuf,
    read_own_json,
)
from order_support import run_orders
from shapely.geometry.base import BaseGeometry
from test_check_options import made
from test_review_order import Ordered, ordered
from test_training_exports import classed, ok, sign_off
from workspace_support import owner

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

type Ring = list[list[float]]


def box(x: float, y: float, side: float) -> Ring:
    return [[x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y]]


HOLED = {"type": "Polygon", "coordinates": [box(100, 100, 40), box(110, 110, 10)]}
PARTS = {
    "type": "MultiPolygon",
    "coordinates": [[box(200, 200, 50), box(210, 210, 5)], [box(300, 200, 7)]],
}
EDGE = {"type": "Polygon", "coordinates": [box(0, 0, 30)]}
TINY = {"type": "Polygon", "coordinates": [box(500.125, 500.25, 0.5)]}
FAR = {"type": "Polygon", "coordinates": [box(180000.015625, 90000.0078125, 12.5)]}
PLAIN = {"type": "Polygon", "coordinates": [box(600, 600, 20)]}
AI_HOLED = "POLYGON((0 0,100 0,100 90,0 90,0 0),(10 10,10 20,20 20,20 10,10 10))"


def saved(database: str, task: str) -> dict[str, tuple[BaseGeometry, str | None]]:
    rows = owner(
        database,
        "SELECT CASE kind WHEN 'region' THEN 'T' WHEN 'cell' THEN 'C' ELSE 'R' END || number || "
        "CASE kind WHEN 'roi' THEN '' ELSE '+' END, "
        "encode(ST_AsBinary(a.geometry), 'hex'), c.name FROM annotations a "
        "LEFT JOIN project_classes c ON c.id = a.class_id "
        f"WHERE a.task_id = '{task}' AND a.deleted_at IS NULL "
        "AND a.kind IN ('region', 'cell', 'roi')",
    )
    return {
        str(name): (shapely.from_wkb(str(shape)), None if named is None else str(named))
        for name, shape, named in rows
    }


def holes(geometry: BaseGeometry) -> list[int]:
    parts = shapely.get_parts(geometry).tolist()
    return [len(part.interiors) if isinstance(part, shapely.Polygon) else 0 for part in parts]


def compare(found: dict[str, Read], stored: dict[str, tuple[BaseGeometry, str | None]]) -> None:
    assert found.keys() == stored.keys()
    for name, (geometry, _) in stored.items():
        shown = found[name].geometry
        assert shown.geom_type == geometry.geom_type, name
        assert shown.symmetric_difference(geometry).area < 1e-6, name
        assert shown.area == pytest.approx(geometry.area, abs=1e-6), name
        assert holes(shown) == holes(geometry), name


def drawn_slide(api: ApiAs, database: str) -> tuple[Ordered, str, str, uuid.UUID]:
    o, class_id = classed(database, ordered(database, api))
    owner(
        database,
        f"UPDATE result_objects SET geometry = ST_GeomFromText('{AI_HOLED}', 0) "
        f"WHERE result_set_id = '{o.sets[1]}' AND number IN (1, 2) RETURNING 1",
    )
    task = made(api, o, slide=1, preset="mixed")
    run_orders(database, o.tenant)
    slide = f"/api/review-tasks/{task}/slides/{o.slides[1]}"
    layer = f"{slide}/shared-layer"
    first = api(o.people["first"])

    def draw(geometry: dict[str, Any], kind: str = "region", classed: bool = True) -> Any:
        body = {"kind": kind, "geometry": geometry}
        return ok(
            first.post(
                f"{layer}/objects", json=body | ({"class_id": str(class_id)} if classed else {})
            ),
            201,
        )

    for geometry in (HOLED, PARTS, EDGE, TINY, FAR):
        draw(geometry)
    draw(PLAIN, classed=False)
    draw(PLAIN, kind="roi", classed=False)
    draw(PLAIN, kind="cell")
    gone = draw(PLAIN)
    ok(first.delete(f"{layer}/objects/{gone['id']}", params={"version": 1}), 204)
    moved = draw(PLAIN)
    ok(
        first.patch(f"{layer}/objects/{moved['id']}", json={"version": 1, "geometry": HOLED}),
    )
    ok(first.post(f"{layer}/ai/T1/confirm", json={}), 201)
    ok(first.put(f"{layer}/ai/T2", json={"class_id": str(class_id)}), 201)
    halves = [{"type": "Polygon", "coordinates": [box(x, 0, 9)]} for x in (0, 10)]
    split = {
        "changes": [{"object": "T3", "geometry": halves[0]}],
        "added": [{"kind": "region", "geometry": halves[1], "class_id": str(class_id)}],
    }
    ok(first.post(f"{layer}/ai-changes", json=split))
    ok(first.put(f"{layer}/ai/T4", json={"deleted": True}), 201)
    sign_off(api, o, slide)
    return o, task, slide, class_id


def test_every_export_holds_the_saved_shapes_and_nothing_else(api: ApiAs, database: str) -> None:
    o, task, _, _ = drawn_slide(api, database)
    people = api(o.people["owner"])
    stored = saved(database, task)
    assert len(stored) == 13
    dataset = read_dataset(
        people.get(f"/api/review-tasks/{task}/training-dataset").content, str(o.slides[1])
    )
    compare(dataset, stored)
    path = f"/api/slides/{o.slides[1]}/export"
    whole = {"task_id": task}
    formats: dict[str, Callable[[Any], dict[str, Read]]] = {
        "geojson": lambda answer: read_features(answer.json()),
        "parfocal": lambda answer: read_own_json(answer.json()),
        "flatgeobuf": lambda answer: read_flatgeobuf(answer.content),
    }
    for name, reader in formats.items():
        answer = people.get(path, params=whole | {"format": name})
        assert answer.status_code == 200, answer.text
        found = reader(answer)
        compare(found, stored)
        assert {k: v.class_name for k, v in found.items()} == {
            k: v.class_name for k, v in dataset.items()
        }, name


def test_a_signed_off_shape_cannot_change_around_its_task(api: ApiAs, database: str) -> None:
    o, task, _, _ = drawn_slide(api, database)
    before = saved(database, task)
    found = owner(
        database,
        f"SELECT id, version FROM annotations WHERE task_id = '{task}' "
        "AND origin = 'human' AND deleted_at IS NULL ORDER BY number LIMIT 1",
    )
    shape, version = found[0]
    one = f"/api/slides/{o.slides[1]}/annotations/{shape}"
    for who in ("first", "owner"):
        person = api(o.people[who])
        changed = person.patch(one, json={"version": version, "geometry": TINY})
        removed = person.delete(one, params={"version": str(version)})
        for answer in (changed, removed):
            assert (answer.status_code, answer.json()["code"]) == (403, "annotating-not-allowed")
    assert saved(database, task) == before
