import gzip
import json
import uuid
from typing import Any

import numpy as np
import pytest
from db_support import ApiAs
from test_blinding import step_to, study
from test_model_estimates import mask_png, put_object
from test_model_runs import Lab, make_lab, ok, problem, read, start
from test_tumor_maps import work
from test_tumor_runs import tumor_runs
from workspace_support import owner

from parfocal_common.ingest import slide_prefix
from parfocal_common.result_imports import HEATMAP_FACTS, HEATMAP_GRID, result_set_prefix

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

TUMOR_AREAS: dict[str, Any] = {"kind": "selection", "tumor_areas": {}}
CELLS: dict[str, Any] = {"detector": {"name": "pathosam-hovernext"}}


@pytest.fixture
def lab(api: ApiAs, database: str) -> Lab:
    return make_lab(api, database)


def mapped(api: ApiAs, database: str, lab: Lab, slide: uuid.UUID) -> str:
    run = ok(tumor_runs(api, lab, [slide]))[0]
    assert work(database, lab.tenant)
    return str(run["result_set_id"])


def cell_runs(api: ApiAs, lab: Lab, slides: list[uuid.UUID], **changes: Any) -> Any:
    return start(api, lab, slides, **{"scope": TUMOR_AREAS, "parameters": CELLS, **changes})


def test_a_cell_run_on_tumor_areas_needs_a_finished_tumor_map_on_every_slide(
    api: ApiAs, database: str, lab: Lab
) -> None:
    assert problem(cell_runs(api, lab, lab.slides[:2])) == (409, "tumor-map-missing")
    ok(tumor_runs(api, lab, lab.slides[:1]))
    assert problem(cell_runs(api, lab, lab.slides[:1])) == (409, "tumor-map-missing")


def test_a_cell_run_on_tumor_areas_pins_the_latest_tumor_map_of_each_slide(
    api: ApiAs, database: str, lab: Lab
) -> None:
    first, second = (mapped(api, database, lab, slide) for slide in lab.slides[:2])
    runs = ok(cell_runs(api, lab, lab.slides[:2]))
    assert [run["scope"] for run in runs] == [
        {
            "kind": "selection",
            "tumor_areas": {"result_set_id": first},
            "geometry": None,
            "objects": None,
        },
        {
            "kind": "selection",
            "tumor_areas": {"result_set_id": second},
            "geometry": None,
            "objects": None,
        },
    ]
    stored = owner(
        database,
        f"SELECT scope_kind, scope::text FROM model_runs WHERE job_id = '{runs[0]['id']}'",
    )
    assert stored == [("selection", f'{{"tumor_areas": {{"result_set_id": "{first}"}}}}')]
    assert ok(read(api, lab, runs[0]))["scope"]["tumor_areas"] == {"result_set_id": first}


def test_tumor_areas_take_a_parfocal_cell_model_and_one_kind_of_selection(
    api: ApiAs, database: str, lab: Lab
) -> None:
    mapped(api, database, lab, lab.slides[0])
    tumor = {"detector": {"name": "camelyon-tumor"}}
    assert problem(cell_runs(api, lab, lab.slides[:1], parameters=tumor)) == (
        400,
        "tumor-map-whole-slide",
    )
    box = {"type": "Polygon", "coordinates": [[[0, 0], [9, 0], [9, 9], [0, 0]]]}
    both = {**TUMOR_AREAS, "geometry": box}
    assert cell_runs(api, lab, lab.slides[:1], scope=both).status_code == 422
    pinned = {"kind": "selection", "tumor_areas": {"result_set_id": str(uuid.uuid4())}}
    assert cell_runs(api, lab, lab.slides[:2], scope=pinned).status_code == 422
    assert problem(cell_runs(api, lab, lab.slides[:1], scope=pinned)) == (409, "tumor-map-missing")
    assert problem(
        cell_runs(api, lab, lab.slides[:1], parameters={"detector": {"name": "hovernet"}})
    ) == (
        400,
        "tumor-areas-cells-only",
    )


def test_the_estimate_of_tumor_areas_projects_only_the_flagged_tissue(
    api: ApiAs, database: str, lab: Lab
) -> None:
    slide = lab.slides[0]
    prefix = result_set_prefix(lab.tenant, slide, uuid.UUID(mapped(api, database, lab, slide)))
    owner(database, f"UPDATE slides SET mpp_x = 0.25, mpp_y = 0.25 WHERE id = '{slide}'")
    put_object(f"{slide_prefix(lab.tenant, slide)}tissue.png", mask_png())
    flagged = np.zeros((40, 40), np.uint8)
    flagged[:10, :10] = 200
    facts = {"width": 40, "height": 40, "object_key": f"{prefix}{HEATMAP_GRID}"}
    put_object(f"{prefix}{HEATMAP_FACTS}", json.dumps(facts).encode())
    put_object(f"{prefix}{HEATMAP_GRID}", gzip.compress(flagged.tobytes()))
    path = f"/api/projects/{lab.project}/models/pathosam-hovernext/estimates"
    whole, areas = (
        ok(api(lab.people["owner"]).get(path, params={"slide_id": [str(slide)], "area": area}))[0]
        for area in ("slide", "tumor-areas")
    )
    assert whole["tissue_mm2"] > 0
    assert areas["unknown_because"] is None, areas
    assert areas["tissue_mm2"] == pytest.approx(whole["tissue_mm2"] / 4, abs=0.01)
    assert areas["minutes"] <= whole["minutes"]
    assert areas["projected"] is True


def test_a_reader_kept_blind_to_the_ai_gets_no_tumor_areas_in_the_estimate(
    api: ApiAs, database: str
) -> None:
    s = study(api, database, blinded=True, hidden=True)
    step_to(api, s, "before-first-read")
    tenant = owner(database, f"SELECT tenant_id FROM slides WHERE id = '{s.slide}'")[0][0]
    job = owner(
        database,
        "INSERT INTO jobs (tenant_id, project_id, kind, status) "
        f"VALUES ('{tenant}', '{s.project}', 'tumor-map', 'done') RETURNING id",
    )[0][0]
    tumor_map = owner(
        database,
        "INSERT INTO result_sets (tenant_id, project_id, slide_id, name, source, job_id) "
        f"VALUES ('{tenant}', '{s.project}', '{s.slide}', 'Map', 'run', '{job}') RETURNING id",
    )[0][0]
    owner(database, f"UPDATE result_sets SET status = 'ready' WHERE id = '{tumor_map}'")
    prefix = result_set_prefix(uuid.UUID(str(tenant)), s.slide, uuid.UUID(str(tumor_map)))
    facts = {"width": 4, "height": 4, "object_key": f"{prefix}{HEATMAP_GRID}"}
    put_object(f"{prefix}{HEATMAP_FACTS}", json.dumps(facts).encode())
    put_object(f"{prefix}{HEATMAP_GRID}", gzip.compress(np.full(16, 200, np.uint8).tobytes()))
    path = f"/api/projects/{s.project}/models/pathosam-hovernext/estimates"
    params = {"slide_id": [str(s.slide)], "area": "tumor-areas"}
    seen = {
        who: ok(api(s.people[who]).get(path, params=params))[0]["unknown_because"]
        for who in ("owner", "first")
    }
    assert seen["first"] == "no-tumor-map"
    assert seen["owner"] != "no-tumor-map"


def imported(database: str, lab: Lab, slide: uuid.UUID, with_heatmap: bool) -> str:
    set_id = owner(
        database,
        "INSERT INTO result_sets (tenant_id, project_id, slide_id, name, source, status) "
        f"VALUES ('{lab.tenant}', '{lab.project}', '{slide}', 'Tumor model', 'import', 'ready') "
        "RETURNING id",
    )[0][0]
    if with_heatmap:
        prefix = result_set_prefix(lab.tenant, slide, uuid.UUID(str(set_id)))
        facts = {"width": 4, "height": 4, "object_key": f"{prefix}{HEATMAP_GRID}"}
        put_object(f"{prefix}{HEATMAP_FACTS}", json.dumps(facts).encode())
        put_object(f"{prefix}{HEATMAP_GRID}", gzip.compress(np.full(16, 255, np.uint8).tobytes()))
    return str(set_id)


def test_an_imported_tumor_result_with_a_heatmap_counts_as_a_tumor_map(
    api: ApiAs, database: str, lab: Lab
) -> None:
    slide = lab.slides[0]
    heatmap = imported(database, lab, slide, with_heatmap=True)
    imported(database, lab, slide, with_heatmap=False)
    runs = ok(cell_runs(api, lab, [slide]))
    assert runs[0]["scope"]["tumor_areas"] == {"result_set_id": heatmap}


def test_an_imported_result_without_a_heatmap_is_no_tumor_map(
    api: ApiAs, database: str, lab: Lab
) -> None:
    slide = lab.slides[0]
    imported(database, lab, slide, with_heatmap=False)
    assert problem(cell_runs(api, lab, [slide])) == (409, "tumor-map-missing")
    path = f"/api/projects/{lab.project}/models/pathosam-hovernext/estimates"
    estimate = ok(
        api(lab.people["owner"]).get(path, params={"slide_id": [str(slide)], "area": "tumor-areas"})
    )[0]
    assert estimate["unknown_because"] == "no-tumor-map"
