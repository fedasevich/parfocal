import asyncio
import uuid
from typing import Any

import httpx2
import pytest
from db_support import APP_URL, ApiAs, with_database
from fixture_support import fixture_path
from storage_support import TEST_STORAGE, with_store
from test_model_runs import Lab, make_lab, ok, problem
from test_tumor_map_job import mapped_in_one_pass
from tumor_map_support import STORED_SLIDE, CentreScorer, fixture_slide, levels_json, opener
from workspace_support import owner

from parfocal_common.db import create_engine
from parfocal_common.ingest import sample_folder, slide_prefix
from parfocal_common.jobs import claim, run_job
from parfocal_common.object_store import ObjectStore
from parfocal_common.result_store import ObjectResultStore
from parfocal_common.tumor_maps import KIND, STEPS
from parfocal_ml.gpu_pool import POOLS, cpu_stand_in
from parfocal_ml.modal_pool import pool_entry
from parfocal_ml.priority_gate import Kind
from parfocal_ml.tumor_map import Scorer
from parfocal_ml.tumor_map_job import POOL_FAMILY, tumor_map_workflow
from parfocal_ml.tumor_map_worker import OnnxTumorScorer, drained_from_storage, local_weights

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]


@pytest.fixture
def lab(api: ApiAs, database: str) -> Lab:
    return make_lab(api, database)


def maps_of(lab: Lab, slide: uuid.UUID | None = None) -> str:
    return f"/api/projects/{lab.project}/slides/{slide or lab.slides[0]}/tumor-maps"


def start(api: ApiAs, lab: Lab, who: str = "owner", slide: uuid.UUID | None = None) -> Any:
    return api(lab.people[who]).post(maps_of(lab, slide))


class DarkScorer(CentreScorer):
    def score(self, rgb: Any) -> Any:
        return 1 - super().score(rgb)


def work(database: str, tenant: uuid.UUID, scorer: Scorer | None = None) -> bool:
    async def go() -> bool:
        engine = create_engine(with_database(APP_URL, database))
        try:
            async with httpx2.AsyncClient(timeout=30) as http:
                store = ObjectResultStore(ObjectStore(TEST_STORAGE, http))
                plan = tumor_map_workflow(opener(fixture_slide()), scorer or CentreScorer(), store)
                claimed = await claim(engine, "gpu-1", {KIND: plan}, tenant)
                if claimed is None:
                    return False
                await run_job(engine, claimed[0], claimed[1], "gpu-1")
                return True
        finally:
            await engine.dispose()

    return asyncio.run(go())


def test_a_started_tumor_map_is_served_through_the_heatmap_route(
    api: ApiAs, database: str, lab: Lab
):
    response = start(api, lab)
    assert response.status_code == 201, response.text
    started = response.json()
    assert started["status"] == "queued"
    assert started["slide_id"] == str(lab.slides[0])
    set_id = started["result_set_id"]
    reader = api(lab.people["owner"])
    waiting = reader.get(f"/api/result-sets/{set_id}/heatmap")
    assert (waiting.status_code, waiting.json()) == (200, None)
    assert problem(reader.get(f"/api/result-sets/{set_id}/heatmap/grid")) == (404, "no-heatmap")

    assert work(database, lab.tenant)

    job = ok(reader.get(f"/api/projects/{lab.project}/jobs/{started['job_id']}"))
    assert (job["kind"], job["status"]) == (KIND, "done")
    assert [step["name"] for step in job["steps"]] == list(STEPS)
    assert job["steps"][0]["units_done"] == job["steps"][0]["units_total"] == 4
    sets = ok(reader.get(f"/api/slides/{lab.slides[0]}/result-sets"))
    mine = next(item for item in sets if item["id"] == set_id)
    assert (mine["status"], mine["source"], mine["cell_count"]) == ("ready", "run", 0)
    facts = ok(reader.get(f"/api/result-sets/{set_id}/heatmap"))
    assert (facts["width"], facts["height"], facts["downsample"], facts["level"]) == (
        44,
        40,
        64.0,
        6,
    )
    grid = reader.get(f"/api/result-sets/{set_id}/heatmap/grid")
    assert grid.status_code == 200
    assert grid.content == mapped_in_one_pass().tobytes()


def test_a_tumor_map_stores_its_tumor_areas_as_regions_of_a_tumor_class(
    api: ApiAs, database: str, lab: Lab
):
    started = ok(start(api, lab))
    assert work(database, lab.tenant, DarkScorer())
    reader = api(lab.people["owner"])
    detail = ok(reader.get(f"/api/result-sets/{started['result_set_id']}"))
    assert (detail["status"], detail["region_count"]) == ("ready", 1)
    classes = [(c["position"], c["source_name"], c["object_count"]) for c in detail["classes"]]
    assert classes == [(0, "Tumor", 1)]
    rows = owner(
        database,
        "SELECT kind, class_index, score, ST_IsValid(geometry), ST_Area(geometry), "
        "ST_XMin(geometry), ST_YMin(geometry), ST_XMax(geometry), ST_YMax(geometry) "
        f"FROM result_objects WHERE result_set_id = '{started['result_set_id']}'",
    )
    assert rows == [("region", 0, 235, True, 34 * 32 * 64.0 * 64.0, 384.0, 256.0, 2560.0, 2304.0)]
    listed = ok(reader.get(f"/api/result-sets/{started['result_set_id']}/regions"))
    [region] = listed["regions"]
    assert (region["kind"], region["class_index"]) == ("region", 0)
    assert region["score"] == pytest.approx(235 / 255)
    assert region["outline"] == [384.0, 256.0, 2560.0, 256.0, 2560.0, 2304.0, 384.0, 2304.0]


def test_a_tumor_map_with_no_area_over_the_cut_stores_an_empty_tumor_class(
    api: ApiAs, database: str, lab: Lab
):
    started = ok(start(api, lab))
    assert work(database, lab.tenant)
    detail = ok(api(lab.people["owner"]).get(f"/api/result-sets/{started['result_set_id']}"))
    assert detail["region_count"] == 0
    assert [(c["source_name"], c["object_count"]) for c in detail["classes"]] == [("Tumor", 0)]


def test_only_members_who_run_models_start_a_tumor_map(api: ApiAs, database: str, lab: Lab):
    for who in ("viewer", "reader", "outsider"):
        assert start(api, lab, who).status_code in {403, 404}
    assert not work(database, lab.tenant)


def test_the_job_input_names_the_folder_beside_the_slide_original(
    api: ApiAs, database: str, lab: Lab
):
    owner(
        database,
        f"UPDATE slides SET original_key = NULL WHERE id = '{lab.slides[0]}' RETURNING id",
    )
    plain = ok(start(api, lab))
    owner(
        database,
        "UPDATE slides SET original_key = 'samples/camelyon16/test_065/original.tif' "
        f"WHERE id = '{lab.slides[0]}' RETURNING id",
    )
    seeded = ok(start(api, lab))
    rows = owner(
        database,
        "SELECT id::text, input->>'folder' FROM jobs "
        f"WHERE id IN ('{plain['job_id']}', '{seeded['job_id']}')",
    )
    inputs = {row[0]: row[1] for row in rows}
    assert inputs == {plain["job_id"]: None, seeded["job_id"]: "samples/camelyon16/test_065/"}


def test_a_tumor_map_needs_a_slide_of_the_project(api: ApiAs, lab: Lab):
    assert problem(start(api, lab, slide=uuid.uuid4())) == (400, "slide-not-in-project")


def test_a_reviewer_reads_a_tumor_map_job_only_on_a_slide_they_review(api: ApiAs, lab: Lab):
    on_task = ok(start(api, lab))
    off_task = ok(start(api, lab, slide=lab.slides[1]))
    reader = api(lab.people["reader"])
    jobs = f"/api/projects/{lab.project}/jobs"
    assert reader.get(f"{jobs}/{on_task['job_id']}").status_code == 200
    assert reader.get(f"{jobs}/{off_task['job_id']}").status_code == 404


def chosen_scorer(name: str) -> Scorer:
    if name == "centre":
        return CentreScorer()
    weights = local_weights()
    if weights is None:
        pytest.skip(
            "camelyon-tumor.onnx is not exported, run workers/ml/spike/export_tumor_onnx.py"
        )
    return OnnxTumorScorer(weights)


def stand_in_pool_call(database: str, tenant: uuid.UUID, scorer: Scorer) -> dict[str, object]:
    pool = next(pool for pool in POOLS if pool.family is POOL_FAMILY)

    def runner(call: Any) -> dict[str, object]:
        async def go() -> int:
            engine = create_engine(with_database(APP_URL, database))
            try:
                async with httpx2.AsyncClient(timeout=60) as http:
                    storage = ObjectStore(TEST_STORAGE, http)
                    return await drained_from_storage(engine, storage, scorer, call)
            finally:
                await engine.dispose()

        return {"finished": asyncio.run(go())}

    entry = pool_entry(cpu_stand_in(pool, max_containers=1), {Kind.TUMOR_MAP: runner})
    call: dict[str, object] = {
        "kind": KIND,
        "idle_exit_seconds": 0.5,
        "poll_seconds": 0.1,
        "tenant_id": str(tenant),
    }
    return entry(call)


@pytest.mark.parametrize(
    ("scorer_name", "seeded"),
    [
        ("centre", False),
        ("centre", True),
        pytest.param("resnet18", False, marks=pytest.mark.weights),
    ],
)
def test_one_pool_call_maps_a_stored_slide_on_a_cpu_stand_in(
    api: ApiAs, database: str, lab: Lab, scorer_name: str, seeded: bool
):
    pytest.importorskip("openslide")
    scorer = chosen_scorer(scorer_name)
    path = fixture_path(STORED_SLIDE)
    prefix = slide_prefix(lab.tenant, lab.slides[0])
    if seeded:
        prefix = sample_folder(f"test-{uuid.uuid4().hex[:12]}")
        owner(
            database,
            f"UPDATE slides SET original_key = '{prefix}original.svs' "
            f"WHERE id = '{lab.slides[0]}' RETURNING id",
        )

    async def put(storage: ObjectStore) -> None:
        await storage.put_object(f"{prefix}original.svs", path.read_bytes(), "image/tiff")
        await storage.put_object(f"{prefix}levels.json", levels_json(path), "application/json")

    async def remove(storage: ObjectStore) -> None:
        tenant_keys = await storage.list_keys(f"t/{lab.tenant}/")
        for key in {*tenant_keys, *await storage.list_keys(prefix)}:
            await storage.delete_object(key)

    with_store(put)
    try:
        started = ok(start(api, lab))
        reply = stand_in_pool_call(database, lab.tenant, scorer)
        assert reply == {"family": POOL_FAMILY.value, "kind": KIND, "finished": 1}
        reader = api(lab.people["owner"])
        job = ok(reader.get(f"/api/projects/{lab.project}/jobs/{started['job_id']}"))
        assert job["status"] == "done"
        assert job["steps"][0]["units_done"] == job["steps"][0]["units_total"] == 2
        facts = ok(reader.get(f"/api/result-sets/{started['result_set_id']}/heatmap"))
        assert (facts["width"], facts["height"], facts["level"]) == (35, 47, None)
        grid = reader.get(f"/api/result-sets/{started['result_set_id']}/heatmap/grid")
        assert len(grid.content) == 35 * 47
        assert max(grid.content) > 0
    finally:
        with_store(remove)
