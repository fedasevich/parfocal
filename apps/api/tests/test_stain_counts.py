import csv
import io
import json
import uuid
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from db_support import ApiAs
from hand_case_support import good
from storage_support import with_store
from test_region_measurements import NONE, STROMA, TUMOR, Made, made
from workspace_support import owner

from parfocal_common.cell_stain import StainFacts, packed_stain, stain_key
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import ObjectResultStore

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

EXAMPLE = json.loads(
    (Path(__file__).parents[3] / "packages/test-fixtures/stain-counting.json").read_text()
)
CLASSES = {0: TUMOR, 1: STROMA, 255: NONE}
CELLS = [
    (cell["number"], CLASSES[cell["class"]], 200, 100.0 * cell["number"], 100.0)
    for cell in EXAMPLE["cells"]
]
HAND_MARKS = [(1, "positive"), (2, "positive"), (3, "negative"), (4, "undefined")]
AREA = "POLYGON((0 0,2000 0,2000 200,0 200,0 0))"


def base(m: Made) -> str:
    return f"/api/result-sets/{m.layer}/stain"


def measured_set(database: str) -> Made:
    return with_stain(database, made(database, [AREA], CELLS))


def with_stain(database: str, m: Made) -> Made:
    columns = [
        np.array([cell["density"][at] for cell in EXAMPLE["cells"]], np.uint16) for at in range(3)
    ]
    body = packed_stain(len(CELLS), StainFacts((240, 240, 240), 0.5, 13, 0.1), columns)
    key = stain_key(result_set_prefix(m.workspace.tenant_id, m.slide, m.layer))
    with_store(lambda store: ObjectResultStore(store).put(key, body))
    owner(
        database,
        "INSERT INTO stain_measurements (tenant_id, result_set_id, status, measured, "
        f"brown_outside) VALUES ('{m.workspace.tenant_id}', '{m.layer}', 'ready', 13, 0.1)",
    )
    return m


def rules(**changed: Any) -> dict[str, Any]:
    return {"cutoffs": [0.2], "undefined": 0.03, "classes_left_out": [], **changed}


def viewer_count(
    database: str, m: Made, marks: list[tuple[int, str]] = HAND_MARKS, **changed: Any
) -> None:
    tenant = m.workspace.tenant_id
    [[count]] = owner(
        database,
        "INSERT INTO stain_counts (tenant_id, result_set_id, revision, rules) "
        f"VALUES ('{tenant}', '{m.layer}', 1, '{json.dumps(rules(**changed))}') RETURNING id",
    )
    for cell, mark in marks:
        owner(
            database,
            "INSERT INTO stain_marks (tenant_id, count_id, cell_number, mark) "
            f"VALUES ('{tenant}', '{count}', {cell}, '{mark}')",
        )


def test_a_count_made_in_the_viewer_can_be_read_and_not_changed(api: ApiAs, database: str) -> None:
    m = measured_set(database)
    viewer_count(database, m)
    client = api(m.workspace.people["owner"])
    for answer in (
        client.put(f"{base(m)}/count", json={"revision": 1, "rules": rules()}),
        client.put(f"{base(m)}/marks", json={"marks": [{"cell": 1, "mark": "negative"}]}),
        client.put(f"{base(m)}/lock", json={"locked": True}),
    ):
        assert (answer.status_code, answer.json()["code"]) == (409, "counting-moved-to-tasks")
    state = good(client.get(base(m))).json()
    assert (state["count"]["revision"], state["can_change"], state["can_measure"]) == (
        1,
        False,
        True,
    )
    assert good(client.get(f"{base(m)}/marks")).json()["positive"] == [1, 2]


def test_asking_queues_one_job_and_asking_again_none(api: ApiAs, database: str) -> None:
    m = made(database, [AREA], CELLS)
    client = api(m.workspace.people["owner"])
    assert good(client.get(base(m))).json()["status"] is None
    for _ in range(2):
        assert good(client.post(base(m)), 202).json()["status"] == "queued"
    waiting = (
        "SELECT status FROM jobs WHERE kind = 'cell-stain' "
        f"AND input->>'result_set_id' = '{m.layer}'"
    )
    assert len(owner(database, waiting)) == 1
    owner(
        database,
        f"UPDATE stain_measurements SET status = 'failed' WHERE result_set_id = '{m.layer}'",
    )
    assert good(client.post(base(m)), 202).json()["status"] == "queued"
    assert len(owner(database, waiting)) == 2


def test_nothing_is_counted_before_the_stain_is_measured(api: ApiAs, database: str) -> None:
    m = made(database, [AREA], CELLS)
    client = api(m.workspace.people["owner"])
    for answer in (
        client.get(f"{base(m)}/table"),
        client.get(f"{base(m)}/cells"),
    ):
        assert (answer.status_code, answer.json()["code"]) == (404, "stain-not-measured")


def test_a_reviewer_without_a_task_on_the_slide_sees_nothing(api: ApiAs, database: str) -> None:
    m = measured_set(database)
    client = api(m.workspace.people["reader"])
    assert client.get(base(m)).status_code == 404
    assert client.post(base(m)).status_code == 404
    assert client.get(f"/api/result-sets/{uuid.uuid4()}/stain").status_code == 404


def draw(m: Made, client: Any, shape: list[list[int]]) -> None:
    ring = [*shape, shape[0]]
    body = {"kind": "roi", "geometry": {"type": "Polygon", "coordinates": [ring]}}
    good(client.post(f"/api/slides/{m.slide}/annotations", json=body), 201)


def test_a_drawn_region_counts_only_the_cells_inside_it(api: ApiAs, database: str) -> None:
    m = measured_set(database)
    client = api(m.workspace.people["owner"])
    viewer_count(database, m)
    draw(m, client, [[50, 50], [450, 50], [450, 150], [50, 150]])
    table = good(client.get(f"{base(m)}/table")).json()
    drawn, result = table["regions"]
    assert (drawn["source"], result["source"]) == ("drawn", "result")
    keys = ("positive", "negative", "undefined", "left_out", "positive_share")
    assert tuple(drawn[key] for key in keys) == (2, 1, 1, 0, 2 / 3)
    assert drawn["area_mm2"] == 0.01
    assert (drawn["counted_per_mm2"], drawn["positive_per_mm2"]) == (300.0, 200.0)
    assert table["whole"]["area_mm2"] is None


def test_the_file_says_what_the_table_says_and_how_it_was_counted(
    api: ApiAs, database: str
) -> None:
    m = measured_set(database)
    client = api(m.workspace.people["owner"])
    viewer_count(database, m, cutoffs=[0.25])
    draw(m, client, [[50, 50], [450, 50], [450, 150], [50, 150]])
    table = good(client.get(f"{base(m)}/table")).json()
    answer = good(client.get(f"{base(m)}/table.csv"))
    assert answer.headers["content-type"].startswith("text/csv")
    lines = list(csv.DictReader(io.StringIO(answer.text)))
    assert [line["region"] for line in lines] == [
        "whole slide",
        *(row["object"] for row in table["regions"]),
    ]
    for line, row in zip(lines, [table["whole"], *table["regions"]], strict=True):
        assert [int(line[key]) for key in ("positive", "negative", "undefined")] == [
            row["positive"],
            row["negative"],
            row["undefined"],
        ]
        assert float(line["positive_percent"]) == round(100 * row["positive_share"], 2)
        assert (line["cutoffs"], line["undefined_within"]) == ("0.25", "0.03")
        assert (line["cells_set_by_hand"], line["count_version"]) == ("4", "1")
