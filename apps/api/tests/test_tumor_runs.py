import uuid
from typing import Any

import pytest
from db_support import ApiAs
from test_model_runs import Lab, control, make_lab, ok, problem, read, start
from test_tumor_maps import work
from workspace_support import owner

from parfocal_common.region_maps import COLON_TYPER, GRANDQC, KATHER, REGION_MAPS
from parfocal_common.tumor_maps import KIND, STEPS

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

TUMOR = {"name": "camelyon-tumor"}
SEEDED = "samples/camelyon16/test_065/original.tif"


@pytest.fixture
def lab(api: ApiAs, database: str) -> Lab:
    return make_lab(api, database)


def tumor_runs(api: ApiAs, lab: Lab, slides: list[uuid.UUID], **parameters: Any) -> Any:
    return start(api, lab, slides, parameters={"detector": TUMOR, **parameters})


def job_row(database: str, run: dict[str, Any]) -> tuple[Any, ...]:
    return owner(
        database,
        "SELECT kind, input->>'result_set_id', input->>'folder', input->>'slide_id' "
        f"FROM jobs WHERE id = '{run['id']}'",
    )[0]


def set_of(api: ApiAs, lab: Lab, run: dict[str, Any]) -> dict[str, Any]:
    listed = ok(api(lab.people["owner"]).get(f"/api/slides/{run['slide_id']}/result-sets"))
    return next(item for item in listed if item["id"] == run["result_set_id"])


def test_a_tumor_regions_run_starts_a_tumor_map_job_per_slide(
    api: ApiAs, database: str, lab: Lab
) -> None:
    owner(database, f"UPDATE slides SET original_key = '{SEEDED}' WHERE id = '{lab.slides[1]}'")
    response = tumor_runs(api, lab, lab.slides[:2])
    assert response.status_code == 201, response.text
    runs = response.json()
    assert len({run["batch_id"] for run in runs}) == 1
    first, seeded = runs
    assert first["parameters"]["detector"] == {"name": "camelyon-tumor", "version": "v1.0"}
    assert first["parameters"]["typer"] is None
    assert (first["status"], first["actions"]) == ("queued", ["cancel"])
    assert [item["name"] for item in first["stages"]] == list(STEPS)
    assert job_row(database, first) == (KIND, first["result_set_id"], None, str(lab.slides[0]))
    assert job_row(database, seeded) == (
        KIND,
        seeded["result_set_id"],
        "samples/camelyon16/test_065/",
        str(lab.slides[1]),
    )
    mine = set_of(api, lab, first)
    assert (mine["name"], mine["source"], mine["status"]) == (
        "CAMELYON tumor model v1.0 map",
        "run",
        "importing",
    )
    audit = owner(
        database,
        "SELECT action, details::jsonb->>'detector' FROM audit_events "
        f"WHERE target_id = '{first['id']}'",
    )
    assert audit == [("model-run.started", "camelyon-tumor@v1.0")]
    listed = ok(api(lab.people["owner"]).get(lab.runs, params={"batch_id": first["batch_id"]}))
    assert {run["id"] for run in listed} == {first["id"], seeded["id"]}
    job = ok(api(lab.people["owner"]).get(f"/api/projects/{lab.project}/jobs/{first['id']}"))
    assert (job["kind"], job["status"]) == (KIND, "queued")


def test_a_tumor_regions_run_lists_its_steps_and_gpu_seconds_when_done(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = ok(tumor_runs(api, lab, lab.slides[:1]))[0]
    assert work(database, lab.tenant)
    done = ok(read(api, lab, run))
    assert done["status"] == "done"
    assert [(item["name"], item["status"]) for item in done["stages"]] == [
        (name, "done") for name in STEPS
    ]
    scored = done["stages"][0]
    assert scored["units_done"] == scored["units_total"] == 4
    recorded = owner(
        database,
        f"SELECT coalesce(sum(seconds), 0)::text FROM gpu_usage WHERE job_id = '{run['id']}'",
    )[0][0]
    assert done["gpu_seconds"] == round(float(str(recorded)), 1)
    assert set_of(api, lab, run)["status"] == "ready"
    heatmap = ok(api(lab.people["owner"]).get(f"/api/result-sets/{run['result_set_id']}/heatmap"))
    assert heatmap["width"] > 0


def test_a_tumor_regions_run_covers_whole_slides_without_a_typer(api: ApiAs, lab: Lab) -> None:
    view = {"kind": "view", "x": 0, "y": 0, "width": 100, "height": 100}
    assert problem(start(api, lab, lab.slides[:1], scope=view, parameters={"detector": TUMOR})) == (
        400,
        "tumor-map-whole-slide",
    )
    typer = {"name": "pathosam-hovernext"}
    assert problem(tumor_runs(api, lab, lab.slides[:1], typer=typer)) == (
        400,
        "tumor-map-no-typer",
    )
    old = {"name": "camelyon-tumor", "version": "v0.5"}
    assert problem(start(api, lab, lab.slides[:1], parameters={"detector": old})) == (
        400,
        "model-not-found",
    )
    assert ok(api(lab.people["owner"]).get(lab.runs)) == []


def test_the_best_tumor_tier_starts_a_tumor_map(api: ApiAs, database: str, lab: Lab) -> None:
    tier = {"task": "tumor", "tier": "best"}
    run = ok(start(api, lab, lab.slides[:1], parameters={"tier": tier}))[0]
    assert run["parameters"]["tier"] == "best"
    assert job_row(database, run)[0] == KIND


def test_a_retried_tumor_run_maps_into_its_reopened_result_set(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = ok(tumor_runs(api, lab, lab.slides[:1]))[0]
    owner(
        database,
        "UPDATE jobs SET status = 'failed', error_code = 'gpu-lost', finished_at = now() "
        f"WHERE id = '{run['id']}'",
    )
    owner(
        database,
        "UPDATE result_sets SET status = 'failed', error_code = 'gpu-lost' "
        f"WHERE id = '{run['result_set_id']}'",
    )
    retried = ok(control(api, lab, run, "retry"))
    assert retried["status"] == "queued"
    assert retried["result_set_id"] not in {None, run["result_set_id"]}
    assert job_row(database, retried)[1] == retried["result_set_id"]
    assert work(database, lab.tenant)
    assert set_of(api, lab, retried)["status"] == "ready"


def test_a_tumor_regions_run_cancels_like_a_cell_run(api: ApiAs, lab: Lab) -> None:
    run = ok(tumor_runs(api, lab, lab.slides[:1]))[0]
    assert ok(control(api, lab, run, "cancel"))["status"] == "cancelled"


def test_the_tumor_model_reads_as_served_and_counts_its_maps(api: ApiAs, lab: Lab) -> None:
    listed = ok(api(lab.people["owner"]).get(f"/api/projects/{lab.project}/models"))
    tumor = next(model for model in listed if model["name"] == "camelyon-tumor")
    assert tumor["serving"] == "ready"
    run = ok(tumor_runs(api, lab, lab.slides[:1]))[0]
    mine = ok(api(lab.people["owner"]).get("/api/me/jobs"))
    found = next(item for item in mine if item["id"] == run["id"])
    assert (found["kind"], found["title"], found["unit"]) == (
        "model-run",
        "CAMELYON tumor model v1.0",
        "tile",
    )


@pytest.mark.parametrize(
    ("model", "title", "classes"),
    [
        (KATHER, "Kather colorectal tissue types v1.0 map", REGION_MAPS[KATHER].classes),
        (GRANDQC, "GrandQC v1.0 map", REGION_MAPS[GRANDQC].classes),
    ],
)
def test_a_tissue_type_or_scan_quality_run_starts_a_map_job_that_names_its_model(
    api: ApiAs, database: str, lab: Lab, model: str, title: str, classes: tuple[str, ...]
) -> None:
    response = start(api, lab, lab.slides[:1], parameters={"detector": {"name": model}})
    assert response.status_code == 201, response.text
    (run,) = response.json()
    assert run["parameters"]["detector"] == {"name": model, "version": "v1.0"}
    found = owner(database, f"SELECT kind, input->>'model' FROM jobs WHERE id = '{run['id']}'")
    assert found == [(KIND, model)]
    mine = set_of(api, lab, run)
    assert mine["name"] == title
    named = owner(
        database,
        "SELECT source_name FROM result_set_classes "
        f"WHERE result_set_id = '{run['result_set_id']}' ORDER BY position",
    )
    assert [name for (name,) in named] == list(classes)


def test_the_new_models_list_with_their_outputs_licences_and_tissue(api: ApiAs, lab: Lab) -> None:
    listed = ok(api(lab.people["owner"]).get(f"/api/projects/{lab.project}/models"))
    by_name = {item["name"]: item for item in listed}
    assert [item["output"] for item in by_name[GRANDQC]["outputs"]] == ["scan-quality"]
    assert [item["output"] for item in by_name[KATHER]["outputs"]] == ["tissue-types"]
    assert [item["output"] for item in by_name[COLON_TYPER]["outputs"]] == ["cell-types"]
    assert by_name[GRANDQC]["licence"] == "CC BY-NC-SA 4.0, non-commercial use only"
    assert by_name[KATHER]["licence"] == "CC BY 4.0, credit the authors"
    assert by_name[COLON_TYPER]["tissue"] == "colon"
    assert by_name["camelyon-tumor"]["licence"] is None


def test_a_colon_cell_run_types_with_the_colon_typer(api: ApiAs, lab: Lab) -> None:
    response = start(
        api,
        lab,
        lab.slides[:1],
        parameters={"detector": {"name": "pathosam-hovernext"}, "typer": {"name": COLON_TYPER}},
    )
    assert response.status_code == 201, response.text
    (run,) = response.json()
    assert run["parameters"]["typer"] == {"name": COLON_TYPER, "version": "v1.0"}
