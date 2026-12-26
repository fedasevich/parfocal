import json
import uuid
from typing import Any

import pytest
from chunk_support import STAND_IN, put_chunk
from db_support import ApiAs
from order_support import run_orders
from test_check_options import made
from test_review_order import ordered
from test_reviewed_layer import review
from test_training_exports import classed, exported, ok, sign_off
from workspace_support import owner

from parfocal_common.chunk_store import Cell, build_cells, chunk_key
from parfocal_common.result_imports import result_set_prefix
from parfocal_ingest.patch_export import labelled_of

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]


def point_cells(tenant: uuid.UUID, slide: uuid.UUID, set_id: uuid.UUID) -> dict[int, list[float]]:
    places = {number: [2100.0 + 10 * number, 50.0] for number in range(1, 5)}
    cells = [Cell(number, place, 0, 200) for number, place in places.items()]
    (only,) = build_cells(STAND_IN, STAND_IN, STAND_IN, cells, 2).chunks
    prefix = result_set_prefix(tenant, slide, set_id)
    put_chunk(chunk_key(prefix, 0), only.data)
    return places


def test_point_cells_are_listed_checked_and_exported_as_points(api: ApiAs, database: str) -> None:
    o, class_id = classed(database, ordered(database, api))
    places = point_cells(o.tenant, o.slides[0], o.sets[0])
    owner(
        database,
        f"DELETE FROM result_chunks WHERE result_set_id = '{o.sets[0]}' AND chunk = 1 RETURNING 1",
    )
    owner(
        database,
        f"UPDATE result_chunks SET cell_count = {len(places)} "
        f"WHERE result_set_id = '{o.sets[0]}' RETURNING 1",
    )
    task = made(api, o, slide=0, preset="mixed", check={"unchecked_export": "include"})
    run_orders(database, o.tenant)
    slide = f"/api/review-tasks/{task}/slides/{o.slides[0]}"
    layer = f"{slide}/shared-layer"
    first = api(o.people["first"])
    listed = {
        item["object"]: item["geometry"]
        for item in ok(first.get(f"{layer}/ai"))["objects"]
        if item["kind"] == "cell"
    }
    points: dict[str, Any] = {
        f"C{number}": {"type": "Point", "coordinates": place} for number, place in places.items()
    }
    assert listed == points
    ok(first.post(f"{layer}/ai/C1/confirm", json={"geometry": points["C1"]}), 201)
    ok(
        first.put(f"{layer}/ai/C2", json={"class_id": str(class_id), "geometry": points["C2"]}),
        201,
    )
    ok(first.put(f"{layer}/ai/C3", json={"deleted": True, "geometry": points["C3"]}), 201)
    sign_off(api, o, slide)
    _, files = exported(api, o, task)
    features = json.loads(files[f"slides/{o.slides[0]}.geojson"])["features"]
    found = {
        item["properties"]["parfocal"]["id"]: item
        for item in features
        if item["properties"]["objectType"] == "cell"
    }
    assert {name: item["geometry"] for name, item in found.items()} == {
        "C1+": points["C1"],
        "C2+": points["C2"],
        "C4": points["C4"],
    }
    assert found["C1+"]["properties"]["parfocal"]["differs_from_ai"] == "same"
    keyed = [item for item in found.values() if item["properties"]["parfocal"]["class_key"]]
    drawn, uncut = labelled_of(keyed)
    assert (drawn, uncut.points) == ([], len(keyed))


def test_the_reviewed_export_keeps_a_retyped_cell_that_is_a_point(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    found = owner(
        database,
        f"SELECT object_key FROM result_chunks c JOIN result_sets s "
        f"ON s.id = c.result_set_id WHERE s.slide_id = '{r.slide}'",
    )
    cells = [Cell(number, [100.0 * number, 40.0], 0, 200) for number in range(1, 6)]
    (only,) = build_cells(STAND_IN, STAND_IN, STAND_IN, cells, 2).chunks
    put_chunk(str(found[0][0]), only.data)
    person = api(r.people["first"])
    ok(person.put(f"{r.base}/edits/C2", json={"class_id": str(r.tumor)}))
    features = ok(person.get(f"{r.base}/export"))["features"]
    shapes = {item["id"]: item["geometry"] for item in features if item["id"].startswith("C")}
    assert shapes == {"C2": {"type": "Point", "coordinates": [200.0, 40.0]}}


def test_a_review_lists_the_place_of_a_cell_that_is_a_point(api: ApiAs, database: str) -> None:
    r = review(api, database)
    found = owner(
        database,
        f"SELECT object_key FROM result_chunks c JOIN result_sets s "
        f"ON s.id = c.result_set_id WHERE s.slide_id = '{r.slide}'",
    )
    ring = [500.0, 40.0, 510.0, 40.0, 510.0, 50.0]
    cells = [Cell(1, [100.0, 40.0], 0, 200), Cell(2, ring, 0, 200)]
    (only,) = build_cells(STAND_IN, STAND_IN, STAND_IN, cells, 2).chunks
    put_chunk(str(found[0][0]), only.data)
    task = api(r.people["owner"]).post(
        f"/api/projects/{r.project}/review-tasks",
        json={
            "name": "Cells",
            "slide_ids": [str(r.slide)],
            "result_sets": [{"slide_id": str(r.slide), "result_set_id": str(r.result_set)}],
            "reviewer_ids": [str(r.people["first"].user_id)],
            "split": "everyone",
            "scope": {"kind": "random-cells", "count": 2},
            "decision": {"style": "agree"},
        },
    )
    base = f"/api/review-tasks/{ok(task, 201)['id']}/slides/{r.slide}"
    run_orders(database, r.people["first"].tenant_id)
    listed = ok(api(r.people["first"]).get(f"{base}/objects"))
    assert listed["order"] == "ready"
    outlines = {item["object"]: item["outline"] for item in listed["objects"]}
    assert outlines == {"C1": [100.0, 40.0], "C2": ring}
