import csv
import gzip
import io
import json
import uuid
from typing import Any, cast

import pytest
from db_support import ApiAs
from order_support import run_orders
from storage_support import with_store
from test_result_chunks import CELLS, build_cells, stored_set, write_cells
from test_result_sets import DRAFT, SQUARE, Lab, in_tenant, lab
from workspace_support import owner

from parfocal_api.result_sets import ChunkRow, RegionRow, add_chunks, add_regions, finish
from parfocal_api.tables import ResultObjectKind
from parfocal_common.cell_chunks import decode
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import ObjectResultStore

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

REASON = "Read the shapes before the score"
LOCKED = {"defaults": {"confidence": "hidden"}, "locks": {"confidence": REASON}}
REVIEW = {
    "scope": {"kind": "all-regions"},
    "blinded": False,
    "ai_hidden_first_read": False,
    "decision": {"style": "agree"},
}
SCORES = {"score", "probabilities", "Confidence", "detector_score", "score_bins"}


def ok(response: Any) -> Any:
    assert response.is_success, response.text
    return response


def task_on(
    api: ApiAs, lb: Lab, set_id: uuid.UUID, display: dict[str, Any], kind: str = "review"
) -> uuid.UUID:
    boss = api(lb.people["owner"])
    created = ok(
        boss.post(
            f"/api/projects/{lb.project}/review-tasks",
            json={
                "name": "Confidence task",
                "kind": kind,
                "slide_ids": [str(lb.slide)],
                "result_sets": [{"slide_id": str(lb.slide), "result_set_id": str(set_id)}],
                "reviewer_ids": [str(lb.people["reviewer"].user_id)],
                "split": "everyone",
                **(REVIEW if kind == "review" else {"preset": "mixed"}),
            },
        )
    )
    task = uuid.UUID(created.json()["id"])
    ok(boss.patch(f"/api/review-tasks/{task}", json={"display": display}))
    return task


def files(api: ApiAs, lb: Lab, who: str, set_id: uuid.UUID) -> dict[str, Any]:
    paths = ("cell-summary", "cell-chunks/0")
    return {
        path: ok(api(lb.people[who]).get(f"/api/result-sets/{set_id}/{path}")) for path in paths
    }


def scores_told(response: Any) -> bool:
    header, arrays = decode(response.content)
    blank = not any(arrays["score"]) and not any(arrays["flags"])
    assert header.get("scores_hidden", False) is blank
    assert blank is ("probs" not in arrays and "alt_class" not in arrays and blank)
    return not blank


def test_a_locked_hidden_confidence_keeps_the_scores_from_the_reviewer(
    api: ApiAs, database: str
) -> None:
    lb = lab(database)
    set_id, _ = stored_set(api, database, lb)
    task = task_on(api, lb, set_id, LOCKED)
    before = files(api, lb, "owner", set_id)
    seen = files(api, lb, "reviewer", set_id)
    for path, response in seen.items():
        assert scores_told(before[path]), path
        assert not scores_told(response), path
        assert response.headers["cache-control"] == "no-store"
        _, mine = decode(response.content)
        _, whole = decode(before[path].content)
        assert bytes(mine["class"]) == bytes(whole["class"])
    owner(
        database,
        f"UPDATE review_assignments SET submitted_at = now() WHERE task_id = '{task}'",
    )
    assert all(scores_told(item) for item in files(api, lb, "reviewer", set_id).values())


@pytest.mark.parametrize(
    "display",
    [
        {"defaults": {"confidence": "hidden"}, "locks": {}},
        {"defaults": {"confidence": "word"}, "locks": {"confidence": REASON}},
    ],
)
def test_a_free_or_shown_confidence_keeps_the_scores(
    api: ApiAs, database: str, display: dict[str, Any]
) -> None:
    lb = lab(database)
    set_id, _ = stored_set(api, database, lb)
    task_on(api, lb, set_id, display)
    assert all(scores_told(item) for item in files(api, lb, "reviewer", set_id).values())


def scored_set(api: ApiAs, database: str, lb: Lab) -> uuid.UUID:
    created = ok(api(lb.people["owner"]).post(lb.sets, json=DRAFT)).json()
    set_id = uuid.UUID(created["id"])
    built = build_cells(lb.tenant_id, lb.slide, set_id, CELLS, len(DRAFT["classes"]))
    entries = with_store(lambda store: write_cells(ObjectResultStore(store), built))
    prefix = result_set_prefix(lb.tenant_id, lb.slide, set_id)
    facts = {
        "width": 1,
        "height": 1,
        "level": 0,
        "downsample": 1.0,
        "mpp": None,
        "tissue_share": 1.0,
    }
    for name, body in (
        ("heatmap.json", json.dumps({**facts, "object_key": f"{prefix}heatmap.bin"}).encode()),
        ("heatmap.bin", gzip.compress(b"\x80")),
    ):
        with_store(
            lambda store, name=name, body=body: store.put_new_object(
                f"{prefix}{name}", body, "application/octet-stream"
            )
        )

    async def rows(connection: Any) -> None:
        region = RegionRow(ResultObjectKind.REGION, 1, SQUARE, 0, 230, [230, 20])
        await add_regions(connection, set_id, [region])
        await add_chunks(connection, set_id, [ChunkRow.of(entry) for entry in entries])
        await finish(connection, set_id)

    in_tenant(database, lb.tenant_id, rows)
    return set_id


def scores_in(found: Any) -> list[Any]:
    if isinstance(found, dict):
        fields = cast("dict[str, Any]", found)
        blank = (None, [0] * 10)
        here = [fields[key] for key in SCORES & fields.keys() if fields[key] not in blank]
        return here + [score for value in fields.values() for score in scores_in(value)]
    if isinstance(found, list):
        return [score for value in cast("list[Any]", found) for score in scores_in(value)]
    return []


def told(response: Any) -> list[Any]:
    if response.headers["content-type"].startswith("text/csv"):
        rows = list(csv.DictReader(io.StringIO(ok(response).text.split("\n", 1)[1])))
        assert rows
        return [row["confidence"] for row in rows if row["confidence"]]
    return scores_in(ok(response).json())


def check(api: ApiAs, lb: Lab, database: str, task: uuid.UUID, paths: list[str]) -> None:
    for path in paths:
        assert told(api(lb.people["owner"]).get(path)), path
        assert told(api(lb.people["reviewer"]).get(path)) == [], path
    owner(
        database,
        f"UPDATE review_assignments SET submitted_at = now() WHERE task_id = '{task}'",
    )
    for path in paths:
        assert told(api(lb.people["reviewer"]).get(path)), path


def test_a_locked_hidden_confidence_leaves_every_list_chart_and_file(
    api: ApiAs, database: str
) -> None:
    lb = lab(database)
    set_id = scored_set(api, database, lb)
    task = task_on(api, lb, set_id, LOCKED)
    run_orders(database, lb.tenant_id)
    heat = f"/api/result-sets/{set_id}/heatmap"
    files = (heat, f"{heat}/grid", f"/api/result-sets/{set_id}/download?format=png")
    for path in files:
        assert ok(api(lb.people["owner"]).get(path)).content != b"null", path
    assert ok(api(lb.people["reviewer"]).get(files[0])).json() is None
    assert [api(lb.people["reviewer"]).get(path).status_code for path in files[1:]] == [404, 404]
    check(
        api,
        lb,
        database,
        task,
        [
            f"/api/review-tasks/{task}/slides/{lb.slide}/objects",
            f"/api/review-tasks/{task}/slides/{lb.slide}/result-stats",
            f"/api/result-sets/{set_id}/regions",
            f"/api/result-sets/{set_id}/download?format=geojson",
            f"/api/result-sets/{set_id}/download?format=csv",
            f"/api/slides/{lb.slide}/export?format=geojson&result_set_id={set_id}",
        ],
    )
    assert ok(api(lb.people["reviewer"]).get(files[1])).content


def test_a_locked_hidden_confidence_leaves_the_shared_layer(api: ApiAs, database: str) -> None:
    lb = lab(database)
    set_id = scored_set(api, database, lb)
    task = task_on(api, lb, set_id, LOCKED, "annotate")
    path = f"/api/review-tasks/{task}/slides/{lb.slide}/shared-layer/ai"
    check(api, lb, database, task, [path])
