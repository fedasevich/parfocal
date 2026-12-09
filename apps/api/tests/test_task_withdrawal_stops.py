import pytest
from db_support import ApiAs
from submit_support import submitted as finished_submit
from test_evaluation_api import scenario
from test_report_links import created, opened
from test_reviewed_layer import review

pytestmark = pytest.mark.db


def code_of(response: object) -> tuple[int, str]:
    return response.status_code, response.json()["code"]  # type: ignore[attr-defined]


def test_a_withdrawn_task_refuses_submit_sign_off_and_freeze_and_restores(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    task = f"/api/review-tasks/{r.task}"
    slide = f"{task}/slides/{r.slide}"
    assert api(r.people["owner"]).post(f"{task}/withdraw").status_code == 200
    submitted = finished_submit(api(r.people["first"]), slide)
    assert code_of(submitted) == (409, "task-withdrawn")
    assert code_of(api(r.people["owner"]).post(f"{task}/sign-off")) == (409, "task-withdrawn")
    assert code_of(api(r.people["owner"]).post(f"{task}/dataset-versions", json={})) == (
        409,
        "task-withdrawn",
    )
    assert code_of(api(r.people["owner"]).post(f"{task}/evaluation/links")) == (
        409,
        "task-withdrawn",
    )
    reviewer_restore = api(r.people["first"]).post(f"{task}/restore")
    assert reviewer_restore.status_code == 403
    restored = api(r.people["owner"]).post(f"{task}/restore")
    assert restored.status_code == 200, restored.text
    assert restored.json()["withdrawn_at"] is None
    assert api(r.people["owner"]).post(f"{task}/restore").json()["withdrawn_at"] is None
    assert code_of(api(r.people["owner"]).post(f"{task}/sign-off")) != (409, "task-withdrawn")
    assert finished_submit(api(r.people["first"]), slide).status_code == 200


def test_a_shared_link_stops_while_its_task_is_withdrawn_and_returns_on_restore(
    api: ApiAs, database: str
) -> None:
    r = scenario(api, database)
    task = f"/api/review-tasks/{r.task}"
    link = created(api, r)
    assert opened(api, link["token"]).status_code == 200
    assert api(r.people["owner"]).post(f"{task}/withdraw").status_code == 200
    gone = opened(api, link["token"])
    assert (gone.status_code, gone.json()["code"]) == (410, "report-link-gone")
    assert "project_name" not in gone.text
    api(r.people["owner"]).post(f"{task}/restore")
    assert opened(api, link["token"]).status_code == 200
