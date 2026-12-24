import csv
import io
import json
import uuid
from typing import Any

import pytest
from db_support import ApiAs
from test_model_runs import Lab, body, make_lab, ok, start, started
from workspace_support import join_project, owner

pytestmark = pytest.mark.db


@pytest.fixture
def lab(api: ApiAs, database: str) -> Lab:
    return make_lab(api, database)


def runs(api: ApiAs, lab: Lab, who: str = "owner", query: str = "") -> dict[str, dict[str, Any]]:
    page = ok(api(lab.people[who]).get(f"/api/ai-runs{query}"))
    return {launch["id"]: launch for launch in page["launches"]}


def rename(api: ApiAs, lab: Lab, launch: str, name: str | None, who: str = "owner") -> Any:
    return api(lab.people[who]).put(f"/api/ai-runs/{launch}/name", json={"name": name})


def imported(api: ApiAs, lab: Lab) -> dict[str, Any]:
    return next(launch for launch in runs(api, lab).values() if launch["kind"] == "imported")


def audited(database: str, launch: str) -> list[tuple[str | None, str | None]]:
    rows = owner(
        database,
        f"SELECT details FROM audit_events WHERE target_id = '{launch}' "
        "AND action = 'ai-run.renamed' ORDER BY seq",
    )
    details = [json.loads(str(row[0])) for row in rows]
    return [(item["old_name"], item["new_name"]) for item in details]


def test_a_run_is_named_at_its_start_and_the_name_covers_every_slide(
    api: ApiAs, database: str, lab: Lab
) -> None:
    batch = started(api, lab, lab.slides[:2], name="  Pilot round 1 ")[0]["batch_id"]
    launch = runs(api, lab)[batch]
    assert launch["name"] == "Pilot round 1"
    assert launch["model_title"] == "HoVer-Net"
    assert launch["model_version"] == "v0.9"
    assert len(launch["slides"]) == 2
    assert audited(database, batch) == [(None, "Pilot round 1")]


def test_a_start_without_a_name_or_with_a_blank_one_stays_unnamed(
    api: ApiAs, database: str, lab: Lab
) -> None:
    plain = started(api, lab, lab.slides[:1])[0]["batch_id"]
    blank = started(api, lab, lab.slides[1:2], name="   ")[0]["batch_id"]
    found = runs(api, lab)
    assert (found[plain]["name"], found[blank]["name"]) == (None, None)
    assert audited(database, blank) == []
    assert start(api, lab, name="x" * 121).status_code == 422


def test_a_repeated_start_keeps_the_name_given_since(api: ApiAs, lab: Lab) -> None:
    client = api(lab.people["owner"])
    headers = {"Idempotency-Key": "one-start"}
    draft = body(lab.slides[:1], name="First")
    batch = ok(client.post(lab.runs, json=draft, headers=headers))[0]["batch_id"]
    ok(rename(api, lab, batch, "Second"))
    ok(client.post(lab.runs, json=draft, headers=headers))
    assert runs(api, lab)[batch]["name"] == "Second"


def test_a_run_is_renamed_found_by_its_name_and_exported_with_it(
    api: ApiAs, database: str, lab: Lab
) -> None:
    batch = started(api, lab, name="First name")[0]["batch_id"]
    other = started(api, lab, lab.slides[1:2])[0]["batch_id"]
    changed = ok(rename(api, lab, batch, "=Second name"))
    assert (changed["id"], changed["name"]) == (batch, "=Second name")
    assert ok(rename(api, lab, batch, "=Second name"))["name"] == "=Second name"
    assert list(runs(api, lab, query="?q=second%20NAME")) == [batch]
    assert runs(api, lab, query="?q=First") == {}
    assert other in runs(api, lab, query="?q=hovernet")
    text = api(lab.people["owner"]).get("/api/ai-runs/export").text
    rows = {row["launch_id"]: row for row in csv.DictReader(io.StringIO(text))}
    assert (rows[batch]["name"], rows[batch]["model"]) == ("'=Second name", "HoVer-Net")
    assert rows[other]["name"] == ""
    assert audited(database, batch) == [(None, "First name"), ("First name", "=Second name")]


@pytest.mark.parametrize("empty", [None, "", "  "])
def test_clearing_the_name_brings_the_model_title_back(
    api: ApiAs, database: str, lab: Lab, empty: str | None
) -> None:
    batch = started(api, lab, name="Short lived")[0]["batch_id"]
    assert ok(rename(api, lab, batch, empty))["name"] is None
    launch = runs(api, lab)[batch]
    assert (launch["name"], launch["model_title"]) == (None, "HoVer-Net")
    assert audited(database, batch)[-1] == ("Short lived", None)
    assert owner(database, f"SELECT 1 FROM ai_run_names WHERE launch_id = '{batch}'") == []


def test_only_the_starter_and_the_owners_rename(api: ApiAs, database: str, lab: Lab) -> None:
    batch = started(api, lab, name="Kept")[0]["batch_id"]
    owner(
        database,
        "UPDATE model_runs SET started_by_user_id = "
        f"'{lab.people['colleague'].user_id}' WHERE batch_id = '{batch}'",
    )
    join_project(database, lab.project, lab.people["outsider"], "viewer")
    seen = {who: runs(api, lab, who).get(batch) for who in ("owner", "viewer", "outsider")}
    assert {who: launch and launch["may_rename"] for who, launch in seen.items()} == {
        "owner": True,
        "viewer": False,
        "outsider": False,
    }
    refused = rename(api, lab, batch, "Taken", "viewer")
    assert (refused.status_code, refused.json()["code"]) == (403, "renaming-run-not-allowed")
    assert rename(api, lab, batch, "Taken", "reader").status_code == 403
    assert runs(api, lab)[batch]["name"] == "Kept"
    assert ok(rename(api, lab, batch, "By an owner"))["name"] == "By an owner"
    owner(
        database,
        f"UPDATE project_members SET role = 'viewer' WHERE project_id = '{lab.project}' "
        f"AND user_id = '{lab.people['colleague'].user_id}'",
    )
    assert runs(api, lab, "colleague")[batch]["may_rename"] is True
    assert ok(rename(api, lab, batch, "By the starter", "colleague"))["name"] == "By the starter"


def test_an_archived_project_keeps_its_run_names(api: ApiAs, database: str, lab: Lab) -> None:
    batch = started(api, lab, name="Kept")[0]["batch_id"]
    owner(database, f"UPDATE projects SET archived_at = now() WHERE id = '{lab.project}'")
    assert runs(api, lab)[batch]["may_rename"] is False
    assert rename(api, lab, batch, "Late").status_code == 409
    assert runs(api, lab)[batch]["name"] == "Kept"


def test_another_workspace_neither_reads_nor_changes_a_name(
    api: ApiAs, database: str, lab: Lab
) -> None:
    batch = started(api, lab, name="Private name")[0]["batch_id"]
    neighbour = make_lab(api, database)
    assert batch not in runs(api, neighbour)
    assert runs(api, neighbour, query="?q=Private") == {}
    assert rename(api, neighbour, batch, "Stolen").status_code == 404
    assert rename(api, neighbour, str(uuid.uuid4()), "Nothing").status_code == 404
    assert runs(api, lab)[batch]["name"] == "Private name"
    assert audited(database, batch) == [(None, "Private name")]


def test_an_imported_run_keeps_its_link_and_name_when_its_result_set_is_renamed(
    api: ApiAs, lab: Lab
) -> None:
    before = imported(api, lab)
    ok(rename(api, lab, before["id"], "Outside results"))
    named = imported(api, lab)
    assert (named["id"], named["name"]) == (before["id"], "Outside results")
    assert named["file_name"] == before["file_name"] == "HoVer-NeXt"
    client = api(lab.people["owner"])
    for name in ("HoVer-NeXt v2", "HoVer-NeXt v3"):
        ok(client.patch(f"/api/result-sets/{before['result_set_ids'][0]}", json={"name": name}))
        after = imported(api, lab)
        assert (after["id"], after["name"]) == (before["id"], "Outside results")
        assert after["file_name"] == name


def test_an_automatic_run_has_a_plain_title_and_takes_a_name(
    api: ApiAs, database: str, lab: Lab
) -> None:
    owner(
        database,
        "INSERT INTO jobs (tenant_id, project_id, kind, status, input) VALUES "
        f"('{lab.tenant}', '{lab.project}', 'view-embedding', 'done', "
        f'\'{{"slide_id": "{lab.slides[2]}"}}\')',
    )
    index = next(run for run in runs(api, lab).values() if run["kind"] == "view-embedding")
    assert (index["model_title"], index["name"]) == ("Similar slides index", None)
    assert index["id"] in runs(api, lab, query="?q=similar%20slides")
    assert ok(rename(api, lab, index["id"], "Upload of May"))["name"] == "Upload of May"
    assert runs(api, lab)[index["id"]]["name"] == "Upload of May"
