import uuid
from typing import Any

import pytest
from chunk_support import CellRow, chunk_bytes, put_chunk
from db_support import ApiAs
from storage_support import ensure_bucket
from test_final_layers import ok, worked_review
from test_review_order import add_chunk
from test_reviewed_layer import Review
from workspace_support import owner

from parfocal_common.chunk_store import chunk_key
from parfocal_common.result_imports import result_set_prefix

pytestmark = pytest.mark.db


def polygon(box: tuple[float, float, float, float]) -> str:
    x1, y1, x2, y2 = box
    return f"POLYGON(({x1} {y1},{x2} {y1},{x2} {y2},{x1} {y2},{x1} {y1}))"


def second_model(database: str, r: Review, name: str = "HoVer-NeXt 2") -> uuid.UUID:
    tenant = uuid.UUID(
        str(owner(database, f"SELECT tenant_id FROM projects WHERE id = '{r.project}'")[0][0])
    )
    created = uuid.UUID(
        str(
            owner(
                database,
                "INSERT INTO result_sets (tenant_id, project_id, slide_id, name, source, "
                f"model_version) VALUES ('{tenant}', '{r.project}', '{r.slide}', '{name}', "
                "'import', '2') RETURNING id",
            )[0][0]
        )
    )
    boxes = [
        (0, 0, 100, 50),
        (0, 0, 80, 80),
        (302, 302, 342, 342),
        (900, 900, 910, 910),
    ]
    for number, box in enumerate(boxes, start=1):
        owner(
            database,
            "INSERT INTO result_objects (tenant_id, result_set_id, kind, number, geometry, score) "
            f"VALUES ('{tenant}', '{created}', 'region', {number}, "
            f"ST_GeomFromText('{polygon(box)}', 0), 200)",
        )
    ensure_bucket()
    key = chunk_key(result_set_prefix(tenant, r.slide, created), 0)
    cells: list[CellRow] = [
        (1, 255, 100, 400.0, 100.0),
        (2, 255, 100, 500.0, 100.0),
        (3, 255, 100, 100.0, 100.0),
    ]
    add_chunk(database, tenant, key, created, 0, cells)
    put_chunk(key, chunk_bytes(cells, None))
    owner(
        database,
        f"UPDATE result_sets SET status = 'ready', region_count = {len(boxes)}, "
        f"cell_count = {len(cells)} WHERE id = '{created}'",
    )
    return created


def by_kind(scores: list[dict[str, Any]]) -> dict[str, tuple[int, int, int]]:
    return {
        item["kind"]: (item["true_positives"], item["false_positives"], item["false_negatives"])
        for item in scores
    }


def test_a_second_result_set_is_scored_against_the_signed_final_layer(
    api: ApiAs, database: str
) -> None:
    r = worked_review(api, database)
    owner(database, f"UPDATE slides SET mpp_x = 1, mpp_y = 1 WHERE id = '{r.slide}'")
    task = f"/api/review-tasks/{r.task}"
    second = second_model(database, r)
    early = api(r.people["owner"]).post(f"{task}/rescores", json={"result_set_ids": [str(second)]})
    assert (early.status_code, early.json()["code"]) == (409, "task-not-signed-off")
    ok(api(r.people["owner"]).post(f"{task}/sign-off"))
    refused = api(r.people["first"]).post(
        f"{task}/rescores", json={"result_set_ids": [str(second)]}
    )
    assert refused.status_code in {403, 404}
    unusable = api(r.people["owner"]).post(
        f"{task}/rescores", json={"result_set_ids": [str(uuid.uuid4())]}
    )
    assert (unusable.status_code, unusable.json()["code"]) == (409, "rescore-result-set-unusable")
    found = ok(
        api(r.people["owner"]).post(
            f"{task}/rescores", json={"result_set_ids": [str(second)], "note": "Run 2"}
        ),
        201,
    ).json()
    assert (found["number"], found["result_set_name"], found["model_version"]) == (
        1,
        "HoVer-NeXt 2",
        "2",
    )
    assert (found["match_iou"], found["match_distance_um"]) == (0.5, 4.0)
    assert found["original_name"] == "HoVer-NeXt"
    assert by_kind(found["scores"]) == {"region": (3, 1, 0), "cell": (1, 1, 0)}
    region = next(item for item in found["scores"] if item["kind"] == "region")
    assert region["precision"]["value"] == 0.75
    assert region["recall"]["value"] == 1.0
    assert region["f1"] == pytest.approx(6 / 7)
    assert found["original"]
    assert {item["kind"] for item in found["original"]} >= {"region", "cell"}
    stored = ok(api(r.people["owner"]).get(f"{task}/rescores/1")).json()
    assert stored["scores"] == found["scores"]
    again = ok(
        api(r.people["owner"]).post(f"{task}/rescores", json={"result_set_ids": [str(second)]}), 201
    )
    assert again.json()["number"] == 2
    hidden = api(r.people["first"]).get(f"{task}/rescores")
    assert (hidden.status_code, hidden.json()["code"]) == (403, "evaluation-hidden")
    listed = ok(api(r.people["owner"]).get(f"{task}/rescores")).json()
    assert [item["number"] for item in listed] == [2, 1]
    missing = api(r.people["owner"]).get(f"{task}/rescores/9")
    assert missing.status_code == 404
    audited = owner(
        database,
        f"SELECT count(*) FROM audit_events WHERE action = 'review.rescored' "
        f"AND target_id = '{r.task}'",
    )
    assert audited == [(2,)]


def test_a_stricter_threshold_on_the_project_changes_the_matches(api: ApiAs, database: str) -> None:
    r = worked_review(api, database)
    owner(database, f"UPDATE slides SET mpp_x = 1, mpp_y = 1 WHERE id = '{r.slide}'")
    owner(
        database,
        f"UPDATE projects SET match_iou = 0.99, match_distance_um = 1 WHERE id = '{r.project}'",
    )
    task = f"/api/review-tasks/{r.task}"
    ok(api(r.people["owner"]).post(f"{task}/sign-off"))
    second = second_model(database, r)
    found = ok(
        api(r.people["owner"]).post(f"{task}/rescores", json={"result_set_ids": [str(second)]}), 201
    ).json()
    assert (found["match_iou"], found["match_distance_um"]) == (0.99, 1.0)
    assert by_kind(found["scores"])["region"] == (2, 2, 1)


def test_the_original_result_set_scored_again_gets_the_same_numbers_on_both_sides(
    api: ApiAs, database: str
) -> None:
    r = worked_review(api, database)
    owner(database, f"UPDATE slides SET mpp_x = 1, mpp_y = 1 WHERE id = '{r.slide}'")
    task = f"/api/review-tasks/{r.task}"
    ok(api(r.people["owner"]).post(f"{task}/sign-off"))
    first = owner(
        database, f"SELECT result_set_id FROM review_task_slides WHERE task_id = '{r.task}'"
    )[0][0]
    found = ok(
        api(r.people["owner"]).post(f"{task}/rescores", json={"result_set_ids": [str(first)]}), 201
    ).json()
    assert by_kind(found["original"]) == by_kind(found["scores"])
    assert [item["precision"] for item in found["original"]] == [
        item["precision"] for item in found["scores"]
    ]
    assert [item["sensitivity"] for item in found["original"]] == [
        item["recall"] for item in found["scores"]
    ]
