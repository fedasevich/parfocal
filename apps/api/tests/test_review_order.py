import uuid
from collections.abc import Sequence
from dataclasses import dataclass, replace
from typing import Any

import pytest
from chunk_support import CellRow, chunk_bytes, delete_chunk, put_chunk
from db_support import ApiAs
from order_support import retry_order, run_orders
from test_annotations import make_slide
from workspace_support import join_project, make_project, make_workspace, owner

from parfocal_api.cell_crop_jobs import CROP_PLAN
from parfocal_api.principals import MemberPrincipal
from parfocal_api.review_order import (
    MIN_ESTIMATE_SECONDS,
    ORDER_PLAN,
    TYPICAL_ORDER_SECONDS,
    remaining_seconds,
)
from parfocal_api.review_order_job import REVIEW_ORDER
from parfocal_api.tables import Role
from parfocal_common.cell_chunks import encode
from parfocal_common.chunk_store import chunk_key
from parfocal_common.jobs import Step, StepRun, Workflow
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.scope import sample
from parfocal_ingest.__main__ import DEFAULT_WORKFLOWS
from parfocal_ingest.cell_crop_job import CELL_CROPS

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

type Region = tuple[int, int | None, int | None, str | None]

SCORED: list[Region] = [
    (1, 0, None, "{230,25}"),
    (2, None, 40, None),
    (3, 1, None, "{100,155}"),
    (4, None, None, None),
    (5, None, 155, None),
    (6, None, None, None),
]
UNSCORED: list[Region] = [(number, None, None, None) for number in (1, 2, 3, 4)]
TYPED: list[CellRow] = [
    (1, 0, 200, 100, 100),
    (2, 1, 20, 300, 100),
    (3, 0, 10, 500, 500),
    (4, 255, 30, 700, 700),
]
TYPED_PROBS = [30, 225, 100, 155, 240, 15, 128, 127]
IMPORTED: list[CellRow] = [(5, 0, 5, 2100, 100), (6, 1, 250, 2300, 100)]
CELL_CERTAINTY = {"C1": 30, "C2": 155, "C3": 240, "C4": None, "C5": None, "C6": None}
ROI = "POLYGON((25 -5,400 -5,400 400,25 400,25 -5))"
ZONE = "POLYGON((450 450,800 450,800 800,450 800,450 450))"
SMALL_ZONE = "POLYGON((650 650,750 650,750 750,650 750,650 650))"


@dataclass(frozen=True)
class Ordered:
    people: dict[str, MemberPrincipal]
    project: uuid.UUID
    slides: list[uuid.UUID]
    sets: list[uuid.UUID]
    tenant: uuid.UUID
    task: uuid.UUID

    def key(self, chunk: int) -> str:
        return chunk_key(result_set_prefix(self.tenant, self.slides[0], self.sets[0]), chunk)


def sql(value: object) -> str:
    return "NULL" if value is None else f"'{value}'" if isinstance(value, str) else str(value)


def add_chunk(
    database: str, tenant: uuid.UUID, key: str, set_id: uuid.UUID, chunk: int, cells: list[CellRow]
) -> None:
    owner(
        database,
        "INSERT INTO result_chunks (tenant_id, result_set_id, chunk, x, y, width, height, "
        f"cell_count, vertex_count, object_key) VALUES ('{tenant}', '{set_id}', {chunk}, "
        f"{chunk * 2048}, 0, 2048, 2048, {len(cells)}, {4 * len(cells)}, "
        f"'{key}')",
    )


def result_set(
    database: str,
    tenant: uuid.UUID,
    project: uuid.UUID,
    slide: uuid.UUID,
    regions: list[Region],
    cells: bool = False,
    job: uuid.UUID | None = None,
    placed: Sequence[tuple[int, int, int]] = (),
) -> uuid.UUID:
    set_id = uuid.UUID(
        str(
            owner(
                database,
                "INSERT INTO result_sets (tenant_id, project_id, slide_id, name, source) "
                f"VALUES ('{tenant}', '{project}', '{slide}', 'HoVer-NeXt', 'import') RETURNING id",
            )[0][0]
        )
    )
    for number, class_index, score, probabilities in regions:
        owner(
            database,
            "INSERT INTO result_objects "
            "(tenant_id, result_set_id, kind, number, geometry, class_index, score, probabilities) "
            f"VALUES ('{tenant}', '{set_id}', 'region', {number}, "
            f"ST_GeomFromText('POLYGON((0 0,{number}0 0,{number}0 9,0 9,0 0))', 0), "
            f"{sql(class_index)}, {sql(score)}, {sql(probabilities)})",
        )
    for number, x, y in placed:
        owner(
            database,
            "INSERT INTO result_objects (tenant_id, result_set_id, kind, number, geometry) "
            f"VALUES ('{tenant}', '{set_id}', 'region', {number}, ST_GeomFromText('POLYGON(("
            f"{x} {y},{x + 10} {y},{x + 10} {y + 10},{x} {y + 10},{x} {y}))', 0))",
        )
    for number, shape in ((1, ZONE), (2, SMALL_ZONE)):
        owner(
            database,
            "INSERT INTO result_objects "
            "(tenant_id, result_set_id, kind, number, geometry, score) VALUES "
            f"('{tenant}', '{set_id}', 'zone', {number}, ST_GeomFromText('{shape}', 0), 1)",
        )
    if cells:
        prefix = result_set_prefix(tenant, slide, set_id)
        for chunk, rows, probs in ((0, TYPED, TYPED_PROBS), (1, IMPORTED, None)):
            add_chunk(database, tenant, chunk_key(prefix, chunk), set_id, chunk, rows)
            put_chunk(chunk_key(prefix, chunk), chunk_bytes(rows, probs))
    owner(
        database,
        f"UPDATE result_sets SET status = 'ready', region_count = {len(regions) + len(placed)}, "
        "zone_count = 2, "
        f"job_id = {sql(job and str(job))} WHERE id = '{set_id}'",
    )
    return set_id


def create_task(
    api: ApiAs,
    o: Ordered,
    scope: dict[str, Any] | None = None,
    extra: list[dict[str, Any]] | None = None,
    **more: Any,
) -> Any:
    return api(o.people["owner"]).post(
        f"/api/projects/{o.project}/review-tasks",
        json={
            "name": "Least sure first",
            "slide_ids": [str(slide) for slide in o.slides],
            "result_sets": [
                {"slide_id": str(slide), "result_set_id": str(set_id)}
                for slide, set_id in zip(o.slides, o.sets, strict=True)
            ],
            "reviewer_ids": [str(o.people[who].user_id) for who in ("first", "second")],
            "split": "everyone",
            "scope": scope or {"kind": "all-regions"},
            "extra_scopes": extra or [],
            **more,
        },
    )


def made(api: ApiAs, o: Ordered, scope: dict[str, Any] | None = None) -> uuid.UUID:
    task = create_task(api, o, scope)
    assert task.status_code == 201, task.text
    return uuid.UUID(task.json()["id"])


def add_roi(database: str, o: Ordered, number: int, shape: str) -> None:
    owner(
        database,
        "INSERT INTO annotations (tenant_id, project_id, slide_id, kind, number, geometry) "
        f"VALUES ('{o.tenant}', '{o.project}', '{o.slides[0]}', 'roi', {number}, "
        f"ST_GeomFromText('{shape}', 0))",
    )


def ordered(database: str, api: ApiAs) -> Ordered:
    workspace = make_workspace(
        database,
        {
            "owner": Role.RESEARCHER,
            "first": Role.REVIEWER,
            "second": Role.REVIEWER,
            "third": Role.REVIEWER,
        },
    )
    people, tenant = workspace.people, workspace.tenant_id
    project = make_project(database, tenant)
    join_project(database, project, people["owner"], "owner")
    for label in ("first", "second", "third"):
        join_project(database, project, people[label], "reviewer")
    slides = [make_slide(database, tenant, project) for _ in range(2)]
    sets = [
        result_set(database, tenant, project, slides[0], SCORED, cells=True),
        result_set(database, tenant, project, slides[1], UNSCORED),
    ]
    owner(
        database,
        "INSERT INTO annotations (tenant_id, project_id, slide_id, kind, number, geometry) "
        f"VALUES ('{tenant}', '{project}', '{slides[0]}', 'roi', 1, ST_GeomFromText('{ROI}', 0))",
    )
    draft = Ordered(people, project, slides, sets, tenant, uuid.uuid4())
    return Ordered(people, project, slides, sets, tenant, made(api, draft))


def order_of(
    api: ApiAs, o: Ordered, who: str, slide: uuid.UUID, task: uuid.UUID, **page: int
) -> Any:
    return api(o.people[who]).get(f"/api/review-tasks/{task}/slides/{slide}/order", params=page)


def objects(api: ApiAs, o: Ordered, who: str, task: uuid.UUID, slide: int = 0) -> list[str]:
    response = order_of(api, o, who, o.slides[slide], task)
    assert response.status_code == 200, response.text
    return [item["object"] for item in response.json()["objects"]]


def shared(api: ApiAs, o: Ordered, task: uuid.UUID, slide: int = 0) -> list[str]:
    first = objects(api, o, "first", task, slide)
    assert objects(api, o, "second", task, slide) == first
    assert objects(api, o, "owner", task, slide) == first
    return first


def test_two_reviewers_get_the_same_least_sure_first_order(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    regions = shared(api, o, o.task)
    assert regions[:4] == ["T2", "T3", "T5", "T1"]
    assert sorted(regions[4:]) == ["T4", "T6"]
    assert sorted(shared(api, o, o.task, slide=1)) == ["T1", "T2", "T3", "T4"]
    body = order_of(api, o, "first", o.slides[0], o.task).json()
    assert (body["task_id"], body["slide_id"], body["total"]) == (str(o.task), str(o.slides[0]), 6)
    assert body["objects"][0] == {"object": "T2", "kind": "region", "number": 2}


def test_random_cells_order_only_the_sample(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    task = made(api, o, {"kind": "random-cells", "count": 3})
    run_orders(database, o.tenant)
    seed = int(
        str(owner(database, f"SELECT scope_seed FROM review_tasks WHERE id = '{task}'")[0][0])
    )
    picked = [f"C{number}" for number in sample(range(1, 7), 3, seed, str(o.slides[0]))]
    order = shared(api, o, task)
    assert sorted(order) == sorted(picked)
    scored = sorted((value, name) for name in picked if (value := CELL_CERTAINTY[name]) is not None)
    assert order[: len(scored)] == [name for _, name in scored]
    assert objects(api, o, "first", task, slide=1) == []


def test_cells_below_a_score_filter_on_the_detection_score(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    task = made(api, o, {"kind": "cells-below-score", "score": 0.1})
    run_orders(database, o.tenant)
    assert shared(api, o, task) == ["C2", "C3", "C5"]


def test_inside_rois_mixes_regions_and_cells(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    task = made(api, o, {"kind": "inside-rois"})
    run_orders(database, o.tenant)
    order = shared(api, o, task)
    assert order[:4] == ["C1", "C2", "T3", "T5"]
    assert sorted(order[4:]) == ["T4", "T6"]


def test_unsure_zones_order_the_cells_inside_zones(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    task = made(api, o, {"kind": "unsure-zones"})
    run_orders(database, o.tenant)
    assert shared(api, o, task) == ["C3", "C4"]


def test_the_order_comes_in_pages(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    whole = objects(api, o, "first", o.task)
    page = order_of(api, o, "first", o.slides[0], o.task, offset=2, limit=3).json()
    assert (page["total"], page["offset"]) == (6, 2)
    assert [item["object"] for item in page["objects"]] == whole[2:5]
    past = order_of(api, o, "first", o.slides[0], o.task, offset=10).json()
    assert (past["total"], past["objects"]) == (6, [])
    assert order_of(api, o, "first", o.slides[0], o.task, limit=0).status_code == 422


def test_someone_without_the_slide_gets_no_order(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    assert order_of(api, o, "third", o.slides[0], o.task).status_code == 404
    assert order_of(api, o, "first", uuid.uuid4(), o.task).status_code == 404


def test_a_scope_change_rebuilds_the_order(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    changed = api(o.people["owner"]).patch(
        f"/api/review-tasks/{o.task}", json={"scope": {"kind": "unsure-zones"}}
    )
    assert changed.status_code == 200, changed.text
    run_orders(database, o.tenant)
    assert shared(api, o, o.task) == ["C3", "C4"]
    renamed = api(o.people["owner"]).patch(f"/api/review-tasks/{o.task}", json={"name": "Again"})
    assert renamed.status_code == 200
    assert shared(api, o, o.task) == ["C3", "C4"]


def test_a_missing_cell_file_fails_the_order(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    delete_chunk(o.key(1))
    task = made(api, o, {"kind": "cells-below-score", "score": 0.1})
    run_orders(database, o.tenant)
    refused = order_of(api, o, "first", o.slides[0], task)
    assert (refused.status_code, refused.json()["code"]) == (409, "result-files-missing")
    assert create_task(api, o).status_code == 201


@pytest.mark.parametrize(
    "data",
    [b"not a chunk", encode({"version": 2, "kind": "cells", "count": 0}, [])],
)
def test_an_unreadable_or_later_cell_file_fails_the_order(
    api: ApiAs, database: str, data: bytes
) -> None:
    o = ordered(database, api)
    put_chunk(o.key(1), data)
    task = made(api, o, {"kind": "cells-below-score", "score": 0.1})
    run_orders(database, o.tenant)
    refused = order_of(api, o, "first", o.slides[0], task)
    assert (refused.status_code, refused.json()["code"]) == (409, "result-files-unreadable")


def test_a_recalibration_leaves_a_running_task_unchanged(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    task = made(api, o, {"kind": "inside-rois"})
    run_orders(database, o.tenant)
    regions, mixed = shared(api, o, o.task), shared(api, o, task)
    owner(
        database,
        "UPDATE result_objects SET probabilities = '{5,250}' "
        f"WHERE result_set_id = '{o.sets[0]}' AND kind = 'region' AND number = 1",
    )
    owner(
        database,
        "UPDATE result_objects SET score = 250 "
        f"WHERE result_set_id = '{o.sets[0]}' AND kind = 'region' AND number = 2",
    )
    recalibrated = [250, 5, 100, 155, 240, 15, 128, 127]
    put_chunk(o.key(0), chunk_bytes(TYPED, recalibrated))
    assert shared(api, o, o.task) == regions
    assert shared(api, o, task) == mixed
    same = api(o.people["owner"]).patch(
        f"/api/review-tasks/{task}", json={"name": "Renamed", "scope": {"kind": "inside-rois"}}
    )
    assert same.status_code == 200, same.text
    assert shared(api, o, task) == mixed
    assert shared(api, o, made(api, o))[:4] == ["T1", "T3", "T5", "T2"]
    later_task = made(api, o, {"kind": "inside-rois"})
    run_orders(database, o.tenant)
    later = shared(api, o, later_task)
    assert later[:4] == ["C2", "T3", "T5", "C1"]


def test_a_scope_of_two_kinds_orders_both_and_counts_both(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    zones = {"kind": "unsure-zones"}
    created = create_task(api, o, extra=[zones])
    assert created.status_code == 201, created.text
    assert created.json()["scopes"] == [
        {"kind": "all-regions", "count": None, "score": None, "zones": None},
        {"kind": "unsure-zones", "count": None, "score": None, "zones": None},
    ]
    task = uuid.UUID(created.json()["id"])
    run_orders(database, o.tenant)
    both = shared(api, o, task)
    assert sorted(both) == ["C3", "C4", "T1", "T2", "T3", "T4", "T5", "T6"]
    assert order_of(api, o, "first", o.slides[0], task).json()["total"] == 8
    assert sorted(shared(api, o, task, slide=1)) == ["T1", "T2", "T3", "T4"]


def test_an_old_single_kind_task_reads_as_a_list_of_one(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    task = api(o.people["owner"]).get(f"/api/review-tasks/{o.task}").json()
    assert task["scopes"] == [task["scope"]]


def test_a_scope_part_of_a_repeated_kind_is_refused(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    repeated = create_task(api, o, extra=[{"kind": "all-regions"}])
    assert repeated.status_code == 422
    changed = api(o.people["owner"]).patch(
        f"/api/review-tasks/{o.task}", json={"extra_scopes": [{"kind": "all-regions"}]}
    )
    assert (changed.status_code, changed.json()["code"]) == (400, "scope-kinds-repeated")


def test_adding_a_scope_part_rebuilds_the_order(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    sample = {"kind": "random-cells", "count": 2}
    changed = api(o.people["owner"]).patch(
        f"/api/review-tasks/{o.task}", json={"extra_scopes": [sample]}
    )
    assert changed.status_code == 200, changed.text
    run_orders(database, o.tenant)
    after = shared(api, o, o.task)
    assert len(after) == 8
    assert sum(item.startswith("C") for item in after) == 2
    again = api(o.people["owner"]).patch(
        f"/api/review-tasks/{o.task}", json={"extra_scopes": [sample]}
    )
    assert again.status_code == 200
    assert shared(api, o, o.task) == after


def order_jobs_of(database: str, task: uuid.UUID) -> list[tuple[Any, ...]]:
    return owner(
        database,
        "SELECT id, status, error_code FROM jobs "
        f"WHERE kind = 'review-order' AND input->>'task_id' = '{task}' ORDER BY created_at",
    )


def test_a_cell_scope_order_is_not_ready_until_its_job_runs(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    task = made(api, o, {"kind": "inside-rois"})
    waiting = order_of(api, o, "first", o.slides[0], task)
    assert (waiting.status_code, waiting.json()["code"]) == (409, "review-order-not-ready")
    assert [status for _, status, _ in order_jobs_of(database, task)] == ["queued"]
    run_orders(database, o.tenant)
    order = shared(api, o, task)
    assert order[:4] == ["C1", "C2", "T3", "T5"]
    assert sorted(order[4:]) == ["T4", "T6"]
    assert shared(api, o, task, slide=1) == []
    assert [status for _, status, _ in order_jobs_of(database, task)] == ["done"]


def objects_of(api: ApiAs, o: Ordered, task: uuid.UUID, slide: int = 0) -> Any:
    return api(o.people["first"]).get(f"/api/review-tasks/{task}/slides/{o.slides[slide]}/objects")


def test_a_preparing_order_answers_a_waiting_state_instead_of_a_conflict(
    api: ApiAs, database: str
) -> None:
    o = ordered(database, api)
    task = made(api, o, {"kind": "inside-rois"})
    waiting = objects_of(api, o, task)
    assert waiting.status_code == 200, waiting.text
    body = waiting.json()
    assert (body["order"], body["objects"]) == ("preparing", [])
    assert MIN_ESTIMATE_SECONDS <= body["ready_in_seconds"] <= TYPICAL_ORDER_SECONDS
    run_orders(database, o.tenant)
    ready = objects_of(api, o, task)
    assert ready.status_code == 200, ready.text
    assert (ready.json()["order"], ready.json()["ready_in_seconds"]) == ("ready", None)
    assert [item["object"] for item in ready.json()["objects"]][:4] == ["C1", "C2", "T3", "T5"]


def test_the_wait_estimate_counts_down_from_the_typical_order_time() -> None:
    assert remaining_seconds(30.0, 0.0) == 30
    assert remaining_seconds(30.0, 12.4) == 18
    assert remaining_seconds(30.0, 90.0) == MIN_ESTIMATE_SECONDS


async def crashing_crop(_run: StepRun) -> None:
    raise AttributeError("unhydrated image")


CRASHING_CROPS = Workflow(CELL_CROPS.kind, [Step(CELL_CROPS.steps[0].name, crashing_crop)])


def test_a_crashing_older_job_does_not_keep_a_new_order_from_being_built(
    api: ApiAs, database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("parfocal_common.jobs.CRASH_BACKOFF_SECONDS", 3.0)
    o = ordered(database, api)
    assert crop_jobs_of(database, o.slides[0]) == [("queued",)]
    task = made(api, o, {"kind": "inside-rois"})
    assert run_orders(database, o.tenant, CRASHING_CROPS) >= 2
    assert shared(api, o, task)[:4] == ["C1", "C2", "T3", "T5"]
    assert [status for _, status, _ in order_jobs_of(database, task)] == ["done"]
    crashed = owner(
        database,
        "SELECT DISTINCT crops.status, crops.error_code, crops.finished_at > built.finished_at "
        f"FROM jobs crops JOIN jobs built ON built.id = '{order_jobs_of(database, task)[0][0]}' "
        f"WHERE crops.kind = 'cell-crops' AND crops.tenant_id = '{o.tenant}'",
    )
    assert crashed == [("failed", "too-many-claims", True)]


def test_a_failed_order_job_retried_leaves_one_order_per_slide(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    delete_chunk(o.key(1))
    flipped = Ordered(o.people, o.project, o.slides[::-1], o.sets[::-1], o.tenant, o.task)
    task = made(api, flipped, {"kind": "cells-below-score", "score": 0.1})
    run_orders(database, o.tenant)
    [(job_id, status, code)] = order_jobs_of(database, task)
    assert (status, code) == ("failed", "result-files-missing")
    assert objects(api, o, "first", task, slide=1) == []
    put_chunk(o.key(1), chunk_bytes(IMPORTED, None))
    retry_order(database, o.tenant, uuid.UUID(str(job_id)))
    run_orders(database, o.tenant)
    assert [status for _, status, _ in order_jobs_of(database, task)] == ["done"]
    assert shared(api, o, task) == ["C2", "C3", "C5"]
    assert (
        owner(
            database,
            f"SELECT slide_id, count(*) FROM review_order WHERE task_id = '{task}' "
            "GROUP BY slide_id HAVING count(*) > 1",
        )
        == []
    )
    assert owner(
        database, f"SELECT count(*), count(DISTINCT unit) FROM job_units WHERE job_id = '{job_id}'"
    ) == [(2, 2)]


def test_a_rescope_cancels_a_waiting_order_job(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    task = made(api, o, {"kind": "inside-rois"})
    changed = api(o.people["owner"]).patch(
        f"/api/review-tasks/{task}", json={"scope": {"kind": "unsure-zones"}}
    )
    assert changed.status_code == 200, changed.text
    assert [status for _, status, _ in order_jobs_of(database, task)] == ["cancelled", "queued"]
    run_orders(database, o.tenant)
    assert shared(api, o, task) == ["C3", "C4"]
    back = api(o.people["owner"]).patch(
        f"/api/review-tasks/{task}", json={"scope": {"kind": "all-regions"}}
    )
    assert back.status_code == 200, back.text
    assert shared(api, o, task)[:4] == ["T2", "T3", "T5", "T1"]


def test_the_queued_plan_matches_the_worker_workflow() -> None:
    assert (ORDER_PLAN.kind, [step.name for step in ORDER_PLAN.steps]) == (
        REVIEW_ORDER.kind,
        [step.name for step in REVIEW_ORDER.steps],
    )
    assert "parfocal_api.review_order_job:REVIEW_ORDER" in DEFAULT_WORKFLOWS


def crop_jobs_of(database: str, slide: uuid.UUID) -> list[tuple[Any, ...]]:
    return owner(
        database,
        "SELECT status FROM jobs "
        f"WHERE kind = 'cell-crops' AND input->>'slide_id' = '{slide}' ORDER BY created_at",
    )


def test_a_written_order_queues_one_crop_job_for_its_slide(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    assert crop_jobs_of(database, o.slides[0]) == [("queued",)]
    task = made(api, o, {"kind": "inside-rois"})
    run_orders(database, o.tenant)
    assert shared(api, o, task)
    assert crop_jobs_of(database, o.slides[0]) == [("queued",)]
    assert crop_jobs_of(database, o.slides[1]) == [("queued",)]


def test_the_crop_plan_matches_the_worker_workflow() -> None:
    assert (CROP_PLAN.kind, [step.name for step in CROP_PLAN.steps]) == (
        CELL_CROPS.kind,
        [step.name for step in CELL_CROPS.steps],
    )
    assert "parfocal_ingest.cell_crop_job:CELL_CROPS" in DEFAULT_WORKFLOWS


def typer_run(database: str, o: Ordered, typer: str, version: str, views: int) -> uuid.UUID:
    job = owner(
        database,
        "INSERT INTO jobs (tenant_id, project_id, kind) "
        f"VALUES ('{o.tenant}', '{o.project}', 'model-run') RETURNING id",
    )[0][0]
    owner(
        database,
        "INSERT INTO model_runs (job_id, tenant_id, project_id, slide_id, batch_id, scope_kind, "
        "detector, detector_version, test_time_views, ordering) "
        f"VALUES ('{job}', '{o.tenant}', '{o.project}', '{o.slides[0]}', '{uuid.uuid4()}', "
        f"'slide', '{typer}', '{version}', {views}, 'raster')",
    )
    return uuid.UUID(str(job))


def test_the_typer_temperature_reorders_cells_when_a_task_is_made(
    api: ApiAs, database: str
) -> None:
    o = ordered(database, api)
    job = typer_run(database, o, "pathosam-hovernext", "v1.2", 1)
    typed = result_set(database, o.tenant, o.project, o.slides[0], SCORED, cells=True, job=job)
    run = replace(o, sets=[typed, o.sets[1]])
    three_classes = chunk_bytes(TYPED, [170, 85, 0, 38, 180, 37, 255, 0, 0, 0, 0, 0], classes=3)
    put_chunk(o.key(0), three_classes)
    put_chunk(run.key(0), three_classes)
    every_cell = {"kind": "random-cells", "count": 6}
    raw, calibrated = made(api, o, every_cell), made(api, run, every_cell)
    run_orders(database, o.tenant)
    assert shared(api, o, raw)[:3] == ["C1", "C2", "C3"]
    assert shared(api, o, calibrated)[:3] == ["C2", "C1", "C3"]


def test_an_annotate_task_answers_the_order_of_its_sample(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    response = api(o.people["owner"]).post(
        f"/api/projects/{o.project}/review-tasks",
        json={
            "name": "Check a sample",
            "kind": "annotate",
            "slide_ids": [str(o.slides[0])],
            "result_sets": [{"slide_id": str(o.slides[0]), "result_set_id": str(o.sets[0])}],
            "reviewer_ids": [str(o.people["first"].user_id)],
            "split": "everyone",
            "blinded": False,
            "check": {"scope": [{"kind": "random-cells", "count": 3}]},
        },
    )
    assert response.status_code == 201, response.text
    run_orders(database, o.tenant)
    listed = objects(api, o, "first", uuid.UUID(response.json()["id"]))
    assert (len(listed), {item[0] for item in listed}) == (3, {"C"})


def test_a_task_stays_inside_the_picked_rois(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    add_roi(database, o, 2, "POLYGON((450 450,550 450,550 550,450 550,450 450))")
    everything = [{"kind": "random-cells", "count": 10}, {"kind": "unsure-zones"}]
    first = create_task(api, o, extra=everything, only_inside=["ROI 1"])
    assert first.status_code == 201, first.text
    assert first.json()["only_inside"] == ["ROI 1"]
    second = create_task(api, o, extra=everything, only_inside=["ROI 2"])
    both = create_task(api, o, extra=everything, only_inside=["ROI 2", "ROI 1"])
    run_orders(database, o.tenant)
    inside = ["C1", "C2", "T3", "T4", "T5", "T6"]
    assert sorted(shared(api, o, uuid.UUID(first.json()["id"]))) == inside
    assert shared(api, o, uuid.UUID(second.json()["id"])) == ["C3"]
    assert sorted(shared(api, o, uuid.UUID(both.json()["id"]))) == sorted([*inside, "C3"])
    assert shared(api, o, uuid.UUID(both.json()["id"]), slide=1) == []


def test_a_sample_is_drawn_from_the_cells_inside_the_picked_roi(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    sample = {"kind": "random-cells", "count": 2}
    task = create_task(api, o, sample, only_inside=["ROI 1"])
    run_orders(database, o.tenant)
    assert sorted(shared(api, o, uuid.UUID(task.json()["id"]))) == ["C1", "C2"]


def test_only_the_picked_unsure_zones_are_reviewed(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    picked = create_task(api, o, {"kind": "unsure-zones", "zones": [2]})
    assert picked.json()["scopes"] == [
        {"kind": "unsure-zones", "count": None, "score": None, "zones": [2]}
    ]
    every = made(api, o, {"kind": "unsure-zones"})
    run_orders(database, o.tenant)
    assert shared(api, o, uuid.UUID(picked.json()["id"])) == ["C4"]
    assert shared(api, o, every) == ["C3", "C4"]


def test_picking_and_dropping_a_roi_rebuilds_the_order(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    before = shared(api, o, o.task)
    task = api(o.people["owner"])
    changed = task.patch(f"/api/review-tasks/{o.task}", json={"only_inside": ["ROI 1"]})
    assert (changed.status_code, changed.json()["only_inside"]) == (200, ["ROI 1"])
    run_orders(database, o.tenant)
    assert sorted(shared(api, o, o.task)) == ["T3", "T4", "T5", "T6"]
    renamed = task.patch(f"/api/review-tasks/{o.task}", json={"name": "Again"})
    assert renamed.json()["only_inside"] == ["ROI 1"]
    dropped = task.patch(f"/api/review-tasks/{o.task}", json={"only_inside": None})
    assert dropped.json()["only_inside"] is None
    run_orders(database, o.tenant)
    assert shared(api, o, o.task) == before


def test_a_scope_names_zones_only_for_unsure_zones(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    assert create_task(api, o, {"kind": "all-regions", "zones": [1]}).status_code == 422
    assert create_task(api, o, {"kind": "unsure-zones", "zones": []}).status_code == 422
    assert create_task(api, o, only_inside=[]).status_code == 422


def undecided_in(evaluation: dict[str, Any]) -> int:
    return sum(item["undecided"] for item in evaluation["classes"])


def test_the_review_and_the_evaluation_hold_only_the_objects_inside_the_picked_roi(
    api: ApiAs, database: str
) -> None:
    o = ordered(database, api)
    task = uuid.UUID(create_task(api, o, only_inside=["ROI 1"]).json()["id"])
    run_orders(database, o.tenant)
    listed = objects_of(api, o, task).json()["objects"]
    assert sorted(item["object"] for item in listed) == ["T3", "T4", "T5", "T6"]
    whole, picked = (
        api(o.people["owner"]).get(f"/api/review-tasks/{name}/evaluation").json()
        for name in (o.task, task)
    )
    assert [undecided_in(whole), undecided_in(picked)] == [10, 4]
