import json
import uuid

import pytest
from db_support import ApiAs
from test_evaluation_past_versions import exported, signed_first_version
from test_result_sets import DRAFT, imported, lab
from workspace_support import owner


@pytest.mark.db
def test_the_protocol_is_edited_by_owners_and_read_by_members(api: ApiAs, database: str) -> None:
    lb = lab(database)
    url = f"/api/projects/{lb.project}"
    assert api(lb.people["owner"]).get(url).json()["protocol"] == ""
    text = "Aim: compare two models.\n\nMethods: two reviewers per slide."
    saved = api(lb.people["owner"]).patch(url, json={"protocol": text})
    assert saved.status_code == 200, saved.text
    assert saved.json()["protocol"] == text
    assert api(lb.people["viewer"]).get(url).json()["protocol"] == text
    assert api(lb.people["viewer"]).patch(url, json={"protocol": "x"}).status_code == 403
    cleared = api(lb.people["owner"]).patch(url, json={"protocol": ""})
    assert cleared.json()["protocol"] == ""
    rows = owner(
        database,
        f"SELECT details FROM audit_events WHERE target_id = '{lb.project}' "
        "AND action = 'project.changed' ORDER BY seq",
    )
    assert [json.loads(str(row[0]))["fields"] for row in rows] == [["protocol"], ["protocol"]]


@pytest.mark.db
def test_one_set_is_renamed_and_noted_with_an_audit_row(api: ApiAs, database: str) -> None:
    lb = lab(database)
    client = api(lb.people["owner"])
    set_id = client.post(lb.sets, json=DRAFT).json()["id"]
    imported(database, lb, uuid.UUID(set_id))
    changed = client.patch(
        f"/api/result-sets/{set_id}", json={"name": "HoVer-NeXt v2", "note": "Retrained"}
    )
    assert changed.status_code == 200, changed.text
    assert (changed.json()["name"], changed.json()["note"]) == ("HoVer-NeXt v2", "Retrained")
    assert client.get(f"/api/result-sets/{set_id}").json()["name"] == "HoVer-NeXt v2"
    unchanged = client.patch(f"/api/result-sets/{set_id}", json={"name": "HoVer-NeXt v2"})
    assert unchanged.status_code == 200
    blank = client.patch(f"/api/result-sets/{set_id}", json={"name": "  "})
    assert blank.status_code == 422
    rows = owner(
        database,
        f"SELECT details FROM audit_events WHERE target_id = '{set_id}' "
        "AND action = 'result-set.changed' ORDER BY seq",
    )
    assert len(rows) == 1
    details = json.loads(str(rows[0][0]))
    assert details["fields"] == ["name", "note"]
    assert (details["from_name"], details["name"]) == ("HoVer-NeXt", "HoVer-NeXt v2")
    viewer = api(lb.people["viewer"]).patch(f"/api/result-sets/{set_id}", json={"note": "x"})
    assert viewer.status_code == 403


@pytest.mark.db
def test_a_project_wide_rename_changes_every_set_with_that_name(api: ApiAs, database: str) -> None:
    lb = lab(database)
    client = api(lb.people["owner"])
    first = client.post(lb.sets, json=DRAFT).json()["id"]
    other = client.post(lb.sets, json={**DRAFT, "name": "hover-next"}).json()["id"]
    different = client.post(lb.sets, json={**DRAFT, "name": "Other model"}).json()["id"]
    for set_id in (first, other, different):
        imported(database, lb, uuid.UUID(set_id))
    renamed = client.post(
        f"/api/projects/{lb.project}/result-sets/rename",
        json={"from_name": "HoVer-NeXt", "name": "HoVer-NeXt v2", "note": "Round two"},
    )
    assert (renamed.status_code, renamed.json()) == (200, {"renamed": 2})
    names = {s["id"]: (s["name"], s["note"]) for s in client.get(lb.sets).json()}
    assert names[first] == names[other] == ("HoVer-NeXt v2", "Round two")
    assert names[different] == ("Other model", None)
    rows = owner(
        database,
        "SELECT target_id::text, details FROM audit_events "
        f"WHERE action = 'result-set.changed' AND target_id IN ('{first}', '{other}') "
        "ORDER BY seq",
    )
    assert {row[0] for row in rows} == {first, other}
    assert all(json.loads(str(row[1]))["scope"] == "project" for row in rows)
    missing = client.post(
        f"/api/projects/{lb.project}/result-sets/rename",
        json={"from_name": "Nothing", "name": "Else"},
    )
    assert missing.status_code == 404
    denied = api(lb.people["viewer"]).post(
        f"/api/projects/{lb.project}/result-sets/rename",
        json={"from_name": "Other model", "name": "Else"},
    )
    assert denied.status_code == 403


@pytest.mark.db
def test_a_signed_report_keeps_the_name_it_was_signed_with(api: ApiAs, database: str) -> None:
    r, task = signed_first_version(api, database)
    owner_client = api(r.people["owner"])
    old = owner_client.get(f"{task}/evaluation-report").json()["model"]
    before = exported(api, r, task, 1, "report.html")
    assert old in before.text
    renamed = owner_client.patch(f"/api/result-sets/{r.result_set}", json={"name": "Renamed model"})
    assert renamed.status_code == 200, renamed.text
    assert owner_client.get(f"{task}/evaluation-report").json()["model"] == old
    after = exported(api, r, task, 1, "report.html")
    assert after.text == before.text
    assert "Renamed model" not in after.text
    reopened = owner_client.post(f"{task}/evaluation-versions", json={"reason": "Measured again"})
    assert reopened.status_code == 201, reopened.text
    assert owner_client.get(f"{task}/evaluation-report").json()["model"] == "Renamed model"
