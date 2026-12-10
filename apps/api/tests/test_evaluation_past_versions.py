from typing import Any

import pytest
from db_support import ApiAs
from submit_support import submitted as finished_submit
from test_disagreements import queued_review
from test_evaluation_exports import docx_text_of, text_of
from test_reviewed_layer import Review

from parfocal_api.evaluation_exports import CHECKSUM_HEADER, VERSION_HEADER

REASON = {"reason": "Measured again on deeper levels of A1"}


def signed_first_version(api: ApiAs, database: str) -> tuple[Review, str]:
    r, task = queued_review(api, database)
    decide = f"{task}/disagreements/{r.slide}"
    api(r.people["owner"]).put(f"{decide}/T1", json={"answer": "agree"})
    api(r.people["owner"]).put(f"{decide}/T2", json={"answer": "disagree"})
    assert api(r.people["owner"]).post(f"{task}/sign-off").status_code == 200
    return r, task


def signed_second_version(api: ApiAs, r: Review, task: str) -> None:
    assert (
        api(r.people["owner"]).post(f"{task}/evaluation-versions", json=REASON).status_code == 201
    )
    assert api(r.people["first"]).post(f"{r.base}/reopen").status_code == 200
    changed = api(r.people["first"]).put(f"{r.base}/decisions/T1", json={"value": "unsure"})
    assert changed.status_code == 200, changed.text
    finished_submit(api(r.people["first"]), f"{r.base}")
    assert api(r.people["owner"]).post(f"{task}/sign-off").status_code == 200


def exported(api: ApiAs, r: Review, task: str, version: int, kind: str) -> Any:
    response = api(r.people["owner"]).get(f"{task}/evaluation-versions/{version}/exports/{kind}")
    assert response.status_code == 200, response.text
    return response


def link_of(api: ApiAs, r: Review, task: str) -> dict[str, Any]:
    response = api(r.people["owner"]).post(f"{task}/evaluation/links")
    assert response.status_code == 201, response.text
    return response.json()


def shared(api: ApiAs, token: str) -> dict[str, Any]:
    api.principal = None
    response = api.client.get(f"/api/shared-reports/{token}")
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.db
def test_the_versions_of_a_task_are_listed_and_an_earlier_one_opens_with_its_numbers(
    api: ApiAs, database: str
) -> None:
    r, task = signed_first_version(api, database)
    listed = api(r.people["owner"]).get(f"{task}/evaluation-versions")
    assert listed.status_code == 200, listed.text
    [first] = listed.json()
    assert (first["version"], first["signed"], first["latest"]) == (1, True, True)
    assert first["checksum"].startswith("sha256:")
    signed_numbers = api(r.people["owner"]).get(f"{task}/evaluation").json()
    signed_summary = api(r.people["owner"]).get(f"{task}/sign-off-summary").json()
    assert signed_summary["signature"]["checksum"] == first["checksum"]

    signed_second_version(api, r, task)
    listed = api(r.people["owner"]).get(f"{task}/evaluation-versions").json()
    assert [(item["version"], item["signed"], item["latest"]) for item in listed] == [
        (2, True, True),
        (1, True, False),
    ]
    assert listed[0]["reason"] == REASON["reason"]
    live = api(r.people["owner"]).get(f"{task}/evaluation").json()
    assert live["decisions"] != signed_numbers["decisions"]

    opened = api(r.people["owner"]).get(f"{task}/evaluation-versions/1")
    assert opened.status_code == 200, opened.text
    body = opened.json()
    for key in ("decisions", "classes", "overall", "kappa", "reasons", "mean_kappa"):
        assert body[key] == signed_numbers[key]
    unknown = api(r.people["owner"]).get(f"{task}/evaluation-versions/9")
    assert unknown.status_code == 404


@pytest.mark.db
def test_an_earlier_version_exports_unchanged_after_new_decisions(
    api: ApiAs, database: str
) -> None:
    r, task = signed_first_version(api, database)
    before = {kind: exported(api, r, task, 1, kind) for kind in ("report.html", "report.docx")}
    checksum = before["report.html"].headers[CHECKSUM_HEADER]
    assert before["report.html"].headers[VERSION_HEADER] == "1"
    assert checksum in before["report.html"].text

    signed_second_version(api, r, task)

    after = {kind: exported(api, r, task, 1, kind) for kind in ("report.html", "report.docx")}
    assert after["report.html"].text == before["report.html"].text
    assert after["report.docx"].content == before["report.docx"].content
    assert after["report.html"].headers[CHECKSUM_HEADER] == checksum
    assert checksum in docx_text_of(after["report.docx"].content)

    pdf = exported(api, r, task, 1, "report.pdf")
    assert pdf.headers[CHECKSUM_HEADER] == checksum
    assert checksum in text_of(pdf.content)

    second = exported(api, r, task, 2, "report.html")
    assert second.headers[VERSION_HEADER] == "2"
    assert second.headers[CHECKSUM_HEADER] != checksum
    assert second.text != before["report.html"].text

    csv = api(r.people["owner"]).get(f"{task}/evaluation-versions/1/exports/decisions.csv")
    assert csv.status_code == 422


@pytest.mark.db
def test_a_new_link_stays_on_the_version_it_was_made_from(api: ApiAs, database: str) -> None:
    r, task = signed_first_version(api, database)
    old = link_of(api, r, task)
    assert old["version"] == 1
    before = shared(api, old["token"])
    assert (before["pinned"], before["version"]) == (True, 1)
    assert before["signed_at"] is not None

    signed_second_version(api, r, task)

    after = shared(api, old["token"])
    assert after["evaluation"] == before["evaluation"]
    assert (after["pinned"], after["version"]) == (True, 1)
    fresh = link_of(api, r, task)
    assert fresh["version"] == 2
    newest = shared(api, fresh["token"])
    assert newest["version"] == 2
    assert newest["evaluation"]["decisions"] != before["evaluation"]["decisions"]

    asked = api(r.people["owner"]).post(f"{task}/evaluation/links", json={"version": 1})
    assert asked.status_code == 201, asked.text
    assert asked.json()["version"] == 1
    missing = api(r.people["owner"]).post(f"{task}/evaluation/links", json={"version": 7})
    assert missing.status_code == 404
    listed = api(r.people["owner"]).get(f"{task}/evaluation/links").json()
    assert [item["version"] for item in listed] == [1, 2, 1]


@pytest.mark.db
def test_a_link_made_before_sign_off_still_shows_the_live_numbers(
    api: ApiAs, database: str
) -> None:
    r, task = queued_review(api, database)
    link = link_of(api, r, task)
    assert link["version"] is None
    body = shared(api, link["token"])
    assert (body["pinned"], body["version"], body["signed_at"]) == (False, None, None)
