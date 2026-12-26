import csv
import io
import time
import uuid
from dataclasses import dataclass
from typing import Any

import pytest
from chunk_support import cells_of
from db_support import ApiAs
from hand_case_support import good, make_layer
from storage_support import with_store
from workspace_support import Workspace, join_project, make_project, make_workspace, owner

from parfocal_api.region_measurements import NO_PIXEL_SIZE
from parfocal_api.tables import Role
from parfocal_common.chunk_store import build_cells, write_cells
from parfocal_common.result_store import ObjectResultStore

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

TUMOR, STROMA, NONE = 0, 1, 255
RING_WITH_HOLE = (
    "POLYGON((0 0,2000 0,2000 2000,0 2000,0 0),(500 500,1500 500,1500 1500,500 1500,500 500))"
)
OVERLAPPING = "POLYGON((1000 0,3000 0,3000 400,1000 400,1000 0))"
ALONE = "POLYGON((0 0,100 0,100 100,0 100,0 0))"
HAND_CELLS = [
    (1, TUMOR, 200, 100.0, 100.0),
    (2, STROMA, 200, 1500.0, 200.0),
    (3, TUMOR, 200, 1000.0, 1000.0),
    (4, TUMOR, 200, 2000.0, 1800.0),
    (5, TUMOR, 200, 1999.5, 1000.0),
    (6, TUMOR, 200, 2500.0, 100.0),
    (7, STROMA, 200, 5000.0, 5000.0),
    (8, NONE, 200, 200.0, 300.0),
]


@dataclass(frozen=True)
class Made:
    workspace: Workspace
    project: uuid.UUID
    slide: uuid.UUID
    layer: uuid.UUID


def add_layer(
    database: str,
    workspace: Workspace,
    project: uuid.UUID,
    shapes: list[str],
    cells: list[Any],
    mpp: float | None = 0.5,
) -> tuple[uuid.UUID, uuid.UUID]:
    tenant = workspace.tenant_id
    slide, layer = make_layer(database, tenant, project, {}, mpp or 1)
    if mpp is None:
        owner(database, f"UPDATE slides SET mpp_x = NULL, mpp_y = NULL WHERE id = '{slide}'")
    for position, name in enumerate(("Tumor", "=Stroma")):
        owner(
            database,
            "INSERT INTO result_set_classes "
            "(tenant_id, project_id, result_set_id, position, source_name) "
            f"VALUES ('{tenant}', '{project}', '{layer}', {position}, '{name}')",
        )
    values = ",".join(
        f"('{tenant}', '{layer}', 'region', {at}, ST_GeomFromText('{shape}', 0), 200, 0)"
        for at, shape in enumerate(shapes, 1)
    )
    owner(
        database,
        "INSERT INTO result_objects "
        f"(tenant_id, result_set_id, kind, number, geometry, score, class_index) VALUES {values}",
    )
    if cells:
        built = build_cells(tenant, slide, layer, cells_of(cells, None, 2), 2)
        with_store(lambda store: write_cells(ObjectResultStore(store), built))
    owner(
        database,
        f"UPDATE result_sets SET status = 'ready', region_count = {len(shapes)}, "
        f"cell_count = {len(cells)} WHERE id = '{layer}'",
    )
    return slide, layer


def made(database: str, shapes: list[str], cells: list[Any], mpp: float | None = 0.5) -> Made:
    workspace = make_workspace(database, {"owner": Role.RESEARCHER, "reader": Role.REVIEWER})
    project = make_project(database, workspace.tenant_id)
    join_project(database, project, workspace.people["owner"], "owner")
    join_project(database, project, workspace.people["reader"], "reviewer")
    return Made(workspace, project, *add_layer(database, workspace, project, shapes, cells, mpp))


def measured(api: ApiAs, m: Made, who: str = "owner") -> Any:
    path = f"/api/result-sets/{m.layer}/region-measurements"
    return good(api(m.workspace.people[who]).get(path)).json()


def review_task(
    api: ApiAs, m: Made, layers: list[tuple[uuid.UUID, uuid.UUID]], style: str
) -> uuid.UUID:
    people = m.workspace.people
    task = api(people["owner"]).post(
        f"/api/projects/{m.project}/review-tasks",
        json={
            "name": "Measured",
            "slide_ids": [str(slide) for slide, _ in layers],
            "result_sets": [
                {"slide_id": str(slide), "result_set_id": str(layer)} for slide, layer in layers
            ],
            "reviewer_ids": [str(people["reader"].user_id)],
            "split": "everyone",
            "scope": {"kind": "all-regions"},
            "decision": {"style": style},
        },
    )
    return uuid.UUID(good(task, 201).json()["id"])


def test_the_table_matches_the_case_counted_by_hand(api: ApiAs, database: str) -> None:
    m = made(database, [RING_WITH_HOLE, OVERLAPPING], HAND_CELLS)
    found = measured(api, m)
    assert [item["name"] for item in found["classes"]] == ["Tumor", "=Stroma", "unclassified"]
    [slide] = found["slides"]
    assert slide["pixel_size_known"] is True
    keys = ("area_mm2", "cells", "cells_by_class", "cells_per_mm2")
    rows = {row["object"]: tuple(row[key] for key in keys) for row in slide["regions"]}
    assert rows == {"T1": (0.75, 4, [2, 1, 1], 5.33), "T2": (0.2, 2, [1, 1, 0], 10.0)}
    assert tuple(slide["total"][key] for key in keys) == (0.85, 5, [3, 1, 1], 5.88)
    assert found["total"] == slide["total"]
    assert [row["class_name"] for row in slide["regions"]] == ["Tumor", "Tumor"]


def square(x: int, y: int) -> str:
    return f"POLYGON(({x} {y},{x + 1000} {y},{x + 1000} {y + 1000},{x} {y + 1000},{x} {y}))"


def test_a_total_lies_between_the_largest_row_and_the_sum(api: ApiAs, database: str) -> None:
    cells = [
        (1, TUMOR, 200, 100.0, 100.0),
        (2, TUMOR, 200, 700.0, 500.0),
        (3, STROMA, 200, 800.0, 500.0),
        (4, STROMA, 200, 1200.0, 500.0),
        (5, TUMOR, 200, 3500.0, 500.0),
        (6, TUMOR, 200, 2500.0, 500.0),
    ]
    m = made(database, [square(0, 0), square(500, 0), square(3000, 0)], cells)
    [slide] = measured(api, m)["slides"]
    rows, total = slide["regions"], slide["total"]
    assert [row["cells_by_class"] for row in rows] == [[2, 1], [1, 2], [1, 0]]
    assert (total["cells"], total["cells_by_class"], total["area_mm2"]) == (5, [3, 2], 0.625)
    for whole, parts in (
        (total["cells"], [row["cells"] for row in rows]),
        (total["area_mm2"], [row["area_mm2"] for row in rows]),
        *(
            (total["cells_by_class"][at], [row["cells_by_class"][at] for row in rows])
            for at in range(2)
        ),
    ):
        assert max(parts) <= whole <= sum(parts)


def test_the_table_lists_the_regions_the_review_lists(api: ApiAs, database: str) -> None:
    m = made(database, [RING_WITH_HOLE, OVERLAPPING, ALONE], HAND_CELLS)
    task = review_task(api, m, [(m.slide, m.layer)], "agree")
    path = f"/api/review-tasks/{task}/slides/{m.slide}/objects"
    listed = good(api(m.workspace.people["reader"]).get(path)).json()["objects"]
    table = measured(api, m, "reader")["slides"][0]["regions"]
    assert len(table) == 3
    assert [(row["object"], row["class_name"]) for row in table] == [
        (item["object"], item["class_name"]) for item in listed if item["kind"] == "region"
    ]


def test_a_slide_without_a_pixel_size_has_no_mm2_and_says_why(api: ApiAs, database: str) -> None:
    m = made(database, [RING_WITH_HOLE], HAND_CELLS, mpp=None)
    [slide] = measured(api, m)["slides"]
    [row] = slide["regions"]
    assert slide["pixel_size_known"] is False
    assert (row["area_mm2"], row["cells"], row["cells_per_mm2"]) == (None, 4, None)
    file = api(m.workspace.people["owner"]).get(
        f"/api/result-sets/{m.layer}/region-measurements.csv"
    )
    [line] = csv.DictReader(io.StringIO(good(file).text))
    assert (line["area_mm2"], line["cells"], line["note"]) == ("", "4", NO_PIXEL_SIZE)


def test_a_result_without_cells_measures_the_area_alone(api: ApiAs, database: str) -> None:
    m = made(database, [ALONE], [])
    found = measured(api, m)
    [row] = found["slides"][0]["regions"]
    assert (row["area_mm2"], row["cells"], row["cells_by_class"]) == (0.0025, None, [])
    assert found["classes"] == []


def test_a_whole_task_comes_as_one_table_and_one_file(api: ApiAs, database: str) -> None:
    m = made(database, [RING_WITH_HOLE, OVERLAPPING], HAND_CELLS)
    other = add_layer(database, m.workspace, m.project, [ALONE], [(1, STROMA, 9, 50.0, 50.0)], None)
    task = review_task(api, m, [(m.slide, m.layer), other], "agree")
    path = f"/api/review-tasks/{task}/region-measurements"
    head = api(m.workspace.people["owner"])
    found = good(head.get(path)).json()
    assert [item["name"] for item in found["classes"]] == ["Tumor", "=Stroma", "unclassified"]
    assert found["total"] == {
        "area_mm2": None,
        "cells": 6,
        "cells_by_class": [3, 2, 1],
        "cells_per_mm2": None,
    }
    lines = list(csv.DictReader(io.StringIO(good(head.get(f"{path}.csv")).text)))
    by_slide = {(line["slide_id"], line["region"]): line for line in lines}
    assert len(lines) == 3
    first = by_slide[(str(m.slide), "T1")]
    assert (first["area_mm2"], first["cells_Tumor"], first["cells_per_mm2"]) == (
        "0.750000",
        "2",
        "5.33",
    )
    assert by_slide[(str(other[0]), "T1")]["cells_=Stroma"] == "1"
    refused = api(m.workspace.people["reader"]).get(path)
    assert (refused.status_code, refused.json()["code"]) == (403, "evaluation-hidden")
    assert api(m.workspace.people["reader"]).get(f"{path}.csv").status_code == 403


def test_a_task_that_hides_the_class_hides_it_here_too(api: ApiAs, database: str) -> None:
    m = made(database, [RING_WITH_HOLE], HAND_CELLS)
    task = review_task(api, m, [(m.slide, m.layer)], "blind")
    found = measured(api, m, "reader")
    [row] = found["slides"][0]["regions"]
    assert found["classes"] == []
    assert (row["class_name"], row["colour"], row["cells_by_class"], row["cells"]) == (
        None,
        None,
        [],
        4,
    )
    path = f"/api/result-sets/{m.layer}/region-measurements.csv"
    text = good(api(m.workspace.people["reader"]).get(path)).text
    assert "Tumor" not in text
    assert "Stroma" not in text
    owner(database, f"UPDATE review_tasks SET ai_hidden_first_read = true WHERE id = '{task}'")
    hidden = api(m.workspace.people["reader"]).get(path)
    assert (hidden.status_code, hidden.json()["code"]) == (403, "ai-hidden")


def test_a_hundred_thousand_cells_answer_in_time(api: ApiAs, database: str) -> None:
    side = 1000
    shapes = [
        f"POLYGON(({x} {y},{x + side} {y},{x + side} {y + side},{x} {y + side},{x} {y}))"
        for x in range(0, 20 * side, side)
        for y in range(0, 10 * side, side)
    ]
    cells = [
        (at + 1, at % 2, 200, 10.0 + (at % 500) * 40, 25.0 + (at // 500) * 50)
        for at in range(100_000)
    ]
    m = made(database, shapes, cells)
    started = time.perf_counter()
    found = measured(api, m)
    took = time.perf_counter() - started
    print(f"100,000 cells in 200 regions took {took:.2f} s")
    total = found["slides"][0]["total"]
    assert (total["area_mm2"], total["cells"], total["cells_by_class"]) == (
        50.0,
        100_000,
        [50_000] * 2,
    )
    assert {row["cells"] for row in found["slides"][0]["regions"]} == {500}
    assert took < 10
