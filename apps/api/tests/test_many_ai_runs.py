import asyncio
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from db_support import OWNER_URL, ApiAs, async_database_url, with_database
from sqlalchemy.ext.asyncio import create_async_engine
from test_model_runs import Lab, make_lab, ok
from workspace_support import owner

from parfocal_api import model_area
from parfocal_api.ai_runs import classes_of

pytestmark = pytest.mark.db


@pytest.fixture
def lab(api: ApiAs, database: str) -> Lab:
    return make_lab(api, database)


@pytest.fixture
def runs_table(database: str) -> Iterator[None]:
    yield
    owner(database, "DROP TABLE IF EXISTS many_runs")


def many_runs(database: str, lab: Lab, launches: int) -> None:
    owns = f"'{lab.tenant}', '{lab.project}'"
    for statement in (
        "CREATE TABLE many_runs AS "
        "WITH made AS MATERIALIZED (SELECT gen_random_uuid() AS batch, "
        f"now() - g * interval '1 hour' AS at_time FROM generate_series(1, {launches}) g) "
        "SELECT gen_random_uuid() AS job, batch, id AS slide, at_time FROM made "
        f"JOIN slides ON project_id = '{lab.project}'",
        "INSERT INTO jobs (id, tenant_id, project_id, kind, status, input, created_at, "
        f"finished_at) SELECT job, {owns}, 'model-run', 'done', '{{}}', at_time, at_time "
        "FROM many_runs",
        "INSERT INTO model_runs (job_id, batch_id, tenant_id, project_id, slide_id, detector, "
        "detector_version, test_time_views, ordering, scope_kind, created_at) "
        f"SELECT job, batch, {owns}, slide, 'pathosam-hovernext', '1', 1, 'raster', 'slide', "
        "at_time FROM many_runs",
        "INSERT INTO gpu_usage (tenant_id, job_id, kind, worker, seconds, gpu, usd_per_hour) "
        f"SELECT '{lab.tenant}', job, 'model-run', 'w', 3600, 'L4', 0.5 FROM many_runs",
    ):
        owner(database, statement)


def listed(api: ApiAs, lab: Lab, query: str) -> Any:
    return ok(api(lab.people["owner"]).get(f"/api/ai-runs?source=parfocal&{query}"))


@pytest.mark.usefixtures("runs_table")
def test_the_totals_and_an_old_run_do_not_stop_at_the_newest_five_thousand_slides(
    api: ApiAs, database: str, lab: Lab
) -> None:
    many_runs(database, lab, 1700)
    page = listed(api, lab, "limit=25")
    assert page["totals"]["launches"] == 1700
    assert page["totals"]["slides"] == 5100
    assert page["totals"]["cost_dollars"] == 2550.0
    oldest = str(owner(database, "SELECT batch FROM many_runs ORDER BY at_time LIMIT 1")[0][0])
    assert oldest not in [launch["id"] for launch in page["launches"]]
    linked = listed(api, lab, f"launch_id={oldest}")
    assert [launch["id"] for launch in linked["launches"]] == [oldest]
    assert len(linked["launches"][0]["slides"]) == 3
    assert listed(api, lab, f"launch_id={uuid.uuid4()}")["launches"] == []


def test_the_classes_of_more_sets_than_a_statement_takes_values_are_read(
    database: str, lab: Lab
) -> None:
    async def read() -> object:
        engine = create_async_engine(async_database_url(with_database(OWNER_URL, database)))
        async with engine.connect() as connection:
            found = await classes_of(
                connection, lab.people["owner"], [uuid.uuid4() for _ in range(40_000)]
            )
        await engine.dispose()
        return found

    assert asyncio.run(read()) == {}


def test_the_slides_picked_for_a_run_fit_one_run(
    api: ApiAs, database: str, lab: Lab, monkeypatch: pytest.MonkeyPatch
) -> None:
    owner_of = api(lab.people["owner"])
    url = f"/api/projects/{lab.project}/model-runs/defaults"
    owner(
        database,
        f"UPDATE slides SET original_key = 'k' || id WHERE project_id = '{lab.project}'",
    )
    assert len(ok(owner_of.get(url))["slide_ids"]) == 2
    monkeypatch.setattr(model_area, "DEFAULT_SLIDES", 1)
    assert len(ok(owner_of.get(url))["slide_ids"]) == 1
