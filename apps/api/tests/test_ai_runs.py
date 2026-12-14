import csv
import io
from typing import Any

import pytest
from db_support import ApiAs
from test_ai_usage import metered_plan
from test_model_runs import DETECTOR, Lab, claim, execute, make_lab, ok, started
from workspace_support import owner

from parfocal_common import gpu_rates

pytestmark = pytest.mark.db

HOUR = 3600.0


@pytest.fixture
def lab(api: ApiAs, database: str) -> Lab:
    return make_lab(api, database)


def runs(api: ApiAs, lab: Lab, who: str = "owner", query: str = "") -> Any:
    return ok(api(lab.people[who]).get(f"/api/ai-runs{query}"))


def by_id(page: Any) -> dict[str, Any]:
    return {launch["id"]: launch for launch in page["launches"]}


def run_on(api: ApiAs, database: str, lab: Lab, slide: int, gpu: str) -> dict[str, Any]:
    run = started(api, lab, [lab.slides[slide]])[0]
    execute(database, claim(database, lab, metered_plan([HOUR], gpu=gpu)))
    return run


def test_each_run_is_priced_at_the_rate_of_its_own_gpu(api: ApiAs, database: str, lab: Lab) -> None:
    t4 = run_on(api, database, lab, 0, "T4")
    l40s = run_on(api, database, lab, 1, "L40S")
    launches = by_id(runs(api, lab))
    assert launches[t4["batch_id"]]["gpus"] == ["T4"]
    assert launches[t4["batch_id"]]["cost_dollars"] == 0.59
    assert launches[l40s["batch_id"]]["gpus"] == ["L40S"]
    assert launches[l40s["batch_id"]]["cost_dollars"] == 1.95
    assert launches[t4["batch_id"]]["source"] == "parfocal"
    assert launches[t4["batch_id"]]["status"] == "done"
    page = runs(api, lab, query="?gpu=L40S")
    assert [launch["id"] for launch in page["launches"]] == [l40s["batch_id"]]
    assert page["totals"]["cost_dollars"] == 1.95
    assert page["visible_projects_only"] is True


def test_a_rate_change_never_rewrites_a_recorded_cost(
    api: ApiAs, database: str, lab: Lab, monkeypatch: pytest.MonkeyPatch
) -> None:
    run = run_on(api, database, lab, 0, "T4")
    monkeypatch.setitem(gpu_rates.GPU_HOURLY_USD, "T4", 9.99)
    assert by_id(runs(api, lab))[run["batch_id"]]["cost_dollars"] == 0.59
    rate = owner(database, f"SELECT usd_per_hour FROM gpu_usage WHERE job_id = '{run['id']}'")
    assert rate == [(0.59,)]


def test_a_lab_model_run_shows_external_with_the_admin_estimate_kept_out_of_totals(
    api: ApiAs, database: str, lab: Lab
) -> None:
    owner(
        database,
        "INSERT INTO lab_models (tenant_id, name, version, address, sign_in, tile_size, "
        "magnification, taxonomy, class_map, who_can_run, estimate_usd_per_slide) VALUES "
        f"('{lab.tenant}', '{DETECTOR['name']}', '{DETECTOR['version']}', "
        "'https://lab.example/run', 'none', 512, 40, 'cells', '{}', 'researchers', 0.25)",
    )
    run = run_on(api, database, lab, 1, "L4")
    launch = by_id(runs(api, lab))[run["batch_id"]]
    assert launch["source"] == "lab"
    assert launch["cost_dollars"] is None
    assert launch["gpus"] == []
    assert launch["external_estimate_dollars"] == 0.25
    page = runs(api, lab, query="?source=lab")
    assert page["totals"]["cost_dollars"] is None
    assert page["totals"]["external_estimate_dollars"] == 0.25


def test_an_imported_result_set_shows_as_an_imported_file_with_no_cost(
    api: ApiAs, lab: Lab
) -> None:
    imported = [launch for launch in runs(api, lab)["launches"] if launch["kind"] == "imported"]
    assert len(imported) == 1
    assert imported[0]["source"] == "imported"
    assert imported[0]["status"] == "imported"
    assert imported[0]["cost_dollars"] is None
    assert imported[0]["file_name"] == "HoVer-NeXt"
    assert imported[0]["cells"] == 5
    assert imported[0]["regions"] == 2


def test_a_view_embedding_without_a_model_run_row_is_listed_on_upload(
    api: ApiAs, database: str, lab: Lab
) -> None:
    job = owner(
        database,
        "INSERT INTO jobs (tenant_id, project_id, kind, status, input) VALUES "
        f"('{lab.tenant}', '{lab.project}', 'view-embedding', 'done', "
        f'\'{{"slide_id": "{lab.slides[2]}"}}\') RETURNING id',
    )[0][0]
    owner(
        database,
        "INSERT INTO gpu_usage (tenant_id, job_id, kind, worker, seconds, gpu, usd_per_hour) "
        f"VALUES ('{lab.tenant}', '{job}', 'view-embedding', 'api', 7200, 'L4', 0.8)",
    )
    embedded = [item for item in runs(api, lab)["launches"] if item["kind"] == "view-embedding"]
    assert len(embedded) == 1
    assert embedded[0]["on_upload"] is True
    assert embedded[0]["cost_dollars"] == 1.6
    assert embedded[0]["slides"][0]["run_id"] == str(job)


def test_a_run_on_a_slide_the_person_cannot_read_is_hidden(
    api: ApiAs, database: str, lab: Lab
) -> None:
    mine = run_on(api, database, lab, 0, "T4")
    other = run_on(api, database, lab, 1, "T4")
    assert {mine["batch_id"], other["batch_id"]} <= set(by_id(runs(api, lab)))
    seen = by_id(runs(api, lab, "reader"))
    assert mine["batch_id"] in seen
    assert other["batch_id"] not in seen
    assert seen[mine["batch_id"]]["slides"][0]["actions"] == []
    assert runs(api, lab, "stranger")["launches"] == []
    assert runs(api, lab, "outsider")["launches"] == []
    assert runs(api, lab, "outsider")["totals"]["launches"] == 0


def test_filters_page_and_export_follow_the_same_rows(api: ApiAs, database: str, lab: Lab) -> None:
    first = run_on(api, database, lab, 0, "T4")
    run_on(api, database, lab, 1, "L4")
    page = runs(api, lab, query=f"?project_id={lab.project}&limit=1")
    assert len(page["launches"]) == 1
    assert page["next_offset"] == 1
    assert page["totals"]["launches"] == 3
    assert page["options"]["gpus"] == ["L4", "T4"]
    response = api(lab.people["owner"]).get("/api/ai-runs/export?gpu=T4")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    rows = list(csv.DictReader(io.StringIO(response.text)))
    assert [row["launch_id"] for row in rows] == [first["batch_id"]]
    assert rows[0]["gpu"] == "T4"
    assert rows[0]["cost_usd"] == "0.5900"


def test_a_workspace_admin_sets_the_lab_estimate_and_others_cannot(
    api: ApiAs, database: str
) -> None:
    lab = make_lab(api, database, admins=("owner",))
    model = owner(
        database,
        "INSERT INTO lab_models (tenant_id, name, version, address, sign_in, tile_size, "
        "magnification, taxonomy, class_map, who_can_run) VALUES "
        f"('{lab.tenant}', '{DETECTOR['name']}', '{DETECTOR['version']}', "
        "'https://lab.example/run', 'none', 512, 40, 'sentinel-node', '[]', 'researchers') "
        "RETURNING id",
    )[0][0]
    path = f"/api/tenant/models/{model}/estimate"
    refused = api(lab.people["viewer"]).put(path, json={"usd_per_slide": 1.0})
    assert refused.status_code == 403
    assert api(lab.people["owner"]).put(path, json={"usd_per_slide": -1}).status_code == 422
    saved = ok(api(lab.people["owner"]).put(path, json={"usd_per_slide": 0.3}))
    assert saved["estimate_usd_per_slide"] == 0.3
    listed = ok(api(lab.people["owner"]).get("/api/tenant/models"))
    assert [m["estimate_usd_per_slide"] for m in listed["models"] if m["id"] == str(model)] == [0.3]
    run = run_on(api, database, lab, 1, "L4")
    page = runs(api, lab)
    launch = by_id(page)[run["batch_id"]]
    assert launch["external_estimate_dollars"] == 0.3
    assert launch["cost_dollars"] is None
    assert page["totals"]["external_estimate_dollars"] == 0.3
    parfocal_only = runs(api, lab, query="?source=parfocal")["totals"]
    assert parfocal_only["external_estimate_dollars"] is None
    cleared = ok(api(lab.people["owner"]).put(path, json={"usd_per_slide": None}))
    assert cleared["estimate_usd_per_slide"] is None
