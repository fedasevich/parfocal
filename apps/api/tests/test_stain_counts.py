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
    m = made(database, [AREA], CELLS)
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


@pytest.mark.parametrize("case", EXAMPLE["cases"], ids=lambda case: case["name"])
def test_the_numbers_match_the_shared_example(
    api: ApiAs, database: str, case: dict[str, Any]
) -> None:
    m = measured_set(database)
    client = api(m.workspace.people["owner"])
    good(client.put(f"{base(m)}/count", json={"revision": 0, "rules": case["rules"]}))
    if case["marks"]:
        marks = [{"cell": int(cell), "mark": mark} for cell, mark in case["marks"].items()]
        good(client.put(f"{base(m)}/marks", json={"marks": marks}))
    table = good(client.get(f"{base(m)}/table")).json()
    found = table["whole"]
    assert table["set_by_hand"] == len(case["marks"])
    [region] = table["regions"]
    assert (region["source"], region["object"]) == ("result", "T1")
    for name in ("positive", "negative", "undefined", "h_score", "positive_share"):
        assert region[name] == found[name]
    for name, value in case["numbers"].items():
        assert found[name] == value
    assert found["unmeasured"] == case["states"].count("unmeasured")
    assert found["left_out"] == case["states"].count("left-out")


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
        client.put(f"{base(m)}/count", json={"revision": 0, "rules": rules()}),
        client.put(f"{base(m)}/marks", json={"marks": [{"cell": 1, "mark": "positive"}]}),
    ):
        assert (answer.status_code, answer.json()["code"]) == (404, "stain-not-measured")


def test_a_stale_change_is_refused_and_every_revision_is_kept(api: ApiAs, database: str) -> None:
    m = measured_set(database)
    client = api(m.workspace.people["owner"])
    first = good(
        client.put(f"{base(m)}/count", json={"revision": 0, "rules": rules(cutoffs=[0.3])})
    ).json()
    assert first["revision"] == 1
    assert first["changed_by_user_id"] == str(m.workspace.people["owner"].user_id)
    late = client.put(f"{base(m)}/count", json={"revision": 0, "rules": rules(cutoffs=[0.5])})
    assert (late.status_code, late.json()["code"]) == (409, "stain-count-changed")
    good(client.put(f"{base(m)}/count", json={"revision": 1, "rules": rules()}))
    kept = owner(
        database,
        "SELECT r.revision, r.rules->'cutoffs'->>0 FROM stain_count_revisions r "
        f"JOIN stain_counts c ON c.id = r.count_id WHERE c.result_set_id = '{m.layer}' ORDER BY 1",
    )
    assert [tuple(row) for row in kept] == [(0, "0.2"), (1, "0.3"), (2, "0.2")]


def test_marks_tell_what_they_replaced_and_can_be_taken_away(api: ApiAs, database: str) -> None:
    m = measured_set(database)
    client = api(m.workspace.people["owner"])

    def change(cell: int, mark: str | None) -> Any:
        body = {"marks": [{"cell": cell, "mark": mark}]}
        return good(client.put(f"{base(m)}/marks", json=body)).json()["marks"][0]["mark"]

    assert change(1, "positive") is None
    assert change(1, "undefined") == "positive"
    assert good(client.get(f"{base(m)}/marks")).json()["undefined"] == [1]
    good(client.put(f"{base(m)}/count", json={"revision": 0, "rules": rules(cutoffs=[0.9])}))
    assert good(client.get(f"{base(m)}/marks")).json()["undefined"] == [1]
    assert change(1, None) == "undefined"
    assert good(client.get(f"{base(m)}/marks")).json()["undefined"] == []
    stray = {"marks": [{"cell": 1, "mark": "positive"}, {"cell": 4_000_000, "mark": "positive"}]}
    refused = client.put(f"{base(m)}/marks", json=stray)
    assert (refused.status_code, refused.json()["code"]) == (404, "no-such-cell")
    assert good(client.get(f"{base(m)}/marks")).json()["positive"] == []


def test_a_locked_count_changes_only_after_an_owner_opens_it(api: ApiAs, database: str) -> None:
    m = measured_set(database)
    client = api(m.workspace.people["owner"])
    good(client.put(f"{base(m)}/lock", json={"locked": True}))
    for answer in (
        client.put(f"{base(m)}/count", json={"revision": 0, "rules": rules()}),
        client.put(f"{base(m)}/marks", json={"marks": [{"cell": 1, "mark": "positive"}]}),
    ):
        assert (answer.status_code, answer.json()["code"]) == (409, "stain-count-locked")
    assert good(client.put(f"{base(m)}/lock", json={"locked": False})).json()["locked_at"] is None
    good(client.put(f"{base(m)}/count", json={"revision": 0, "rules": rules()}))


@pytest.mark.parametrize(
    "wrong",
    [
        rules(cutoffs=[0.2, 0.4]),
        rules(cutoffs=[0.4, 0.3, 0.6], undefined=0),
        rules(cutoffs=[0.2, 0.4, 0.6]),
        rules(cutoffs=[]),
        rules(undefined=-0.1),
    ],
)
def test_rules_that_make_no_sense_are_refused(
    api: ApiAs, database: str, wrong: dict[str, Any]
) -> None:
    m = measured_set(database)
    client = api(m.workspace.people["owner"])
    answer = client.put(f"{base(m)}/count", json={"revision": 0, "rules": wrong})
    assert answer.status_code == 422


def test_two_colors_too_alike_are_refused(api: ApiAs, database: str) -> None:
    m = measured_set(database)
    client = api(m.workspace.people["owner"])
    alike = rules(hematoxylin=[0.5, 0.5, 0.5], dab=[0.5, 0.5, 0.5])
    answer = client.put(f"{base(m)}/count", json={"revision": 0, "rules": alike})
    assert (answer.status_code, answer.json()["code"]) == (400, "stain-colours-too-alike")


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
    marks = [{"cell": cell, "mark": mark} for cell, mark in HAND_MARKS]
    good(client.put(f"{base(m)}/marks", json={"marks": marks}))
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
    marks = [{"cell": cell, "mark": mark} for cell, mark in HAND_MARKS]
    good(client.put(f"{base(m)}/marks", json={"marks": marks}))
    good(client.put(f"{base(m)}/count", json={"revision": 0, "rules": rules(cutoffs=[0.25])}))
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
