import uuid
from typing import Any

import pytest
from db_support import ApiAs
from storage_support import ensure_bucket
from upload_support import Lab, start_upload
from workspace_support import join_project, make_folder, make_slide, owner, person

from parfocal_api.principals import ServicePrincipal
from parfocal_api.tables import Role

pytestmark = pytest.mark.db

DROP = [
    {"path": "P07-upload/Liver/A1_HE.svs", "size": 100},
    {"path": "P07-upload/Liver/A1_HE.geojson"},
    {"path": "P07-upload/Kidney/B1_HE.svs", "size": 100},
    {"path": "P07-upload/tumor_031.tif", "size": 100},
    {"path": "P07-upload/results/tumor_031_prob.png"},
    {"path": "P07-upload/readme.txt"},
]


def sort(api: ApiAs, lab: Lab, route: str = "sorting", **body: Any) -> Any:
    return api(lab.lead).post(
        f"/api/uploads/{route}", json={"project_id": str(lab.project), "files": DROP, **body}
    )


def sorted_ok(api: ApiAs, lab: Lab, route: str = "sorting", **body: Any) -> dict[str, Any]:
    response = sort(api, lab, route, **body)
    assert response.status_code == 200, response.text
    return response.json()


def slides_of(body: dict[str, Any]) -> dict[str, tuple[Any, ...]]:
    return {
        item["path"].removeprefix("P07-upload/"): (
            item["outcome"],
            item["folder"]["name"] if item["folder"] else None,
            item["rule"],
        )
        for item in body["slides"]
    }


def results_of(body: dict[str, Any]) -> dict[str, tuple[Any, ...]]:
    return {
        item["path"].removeprefix("P07-upload/"): (item["outcome"], item["slide"], item["rule"])
        for item in body["results"]
    }


def folder_rows(database: str, lab: Lab) -> list[tuple[Any, ...]]:
    return owner(
        database,
        f"SELECT name FROM folders WHERE project_id = '{lab.project}' ORDER BY name",
    )


def test_each_slide_goes_to_the_folder_it_sits_in_or_to_the_project(
    api: ApiAs, database: str, lab: Lab
) -> None:
    existing = make_folder(database, lab.tenant_id, lab.project, "Kidney")
    body = sorted_ok(api, lab)
    assert slides_of(body) == {
        "Liver/A1_HE.svs": ("in-folder", "Liver", "folder"),
        "Kidney/B1_HE.svs": ("in-folder", "Kidney", "folder"),
        "tumor_031.tif": ("in-project", None, None),
    }
    assert [item["folder"]["folder_id"] for item in body["slides"] if item["folder"]] == [
        None,
        str(existing),
    ]
    assert body["new_folders"] == ["Liver"]
    assert body["others"] == ["P07-upload/readme.txt"]
    assert results_of(body) == {
        "Liver/A1_HE.geojson": (
            "paired",
            {"path": "P07-upload/Liver/A1_HE.svs", "slide_id": None},
            "next-to-slide",
        ),
        "results/tumor_031_prob.png": (
            "paired",
            {"path": "P07-upload/tumor_031.tif", "slide_id": None},
            "file-name",
        ),
    }
    assert folder_rows(database, lab) == [("Kidney",)]


def test_choosing_no_folders_puts_every_slide_in_the_project(api: ApiAs, lab: Lab) -> None:
    body = sorted_ok(api, lab, folders="none")
    assert {outcome for outcome, _, _ in slides_of(body).values()} == {"in-project"}
    assert body["new_folders"] == []


def test_every_decision_can_be_changed_before_applying(api: ApiAs, database: str, lab: Lab) -> None:
    project_slide = make_slide(database, lab.tenant_id, lab.project, "Elsewhere")
    body = sorted_ok(
        api,
        lab,
        slide_decisions=[
            {"path": "P07-upload/Liver/A1_HE.svs", "in_project": True},
            {"path": "P07-upload/tumor_031.tif", "folder_name": "Spleen"},
            {"path": "P07-upload/Kidney/B1_HE.svs", "keep": False},
        ],
        result_decisions=[
            {"path": "P07-upload/Liver/A1_HE.geojson", "slide_id": str(project_slide)},
            {"path": "P07-upload/results/tumor_031_prob.png"},
        ],
    )
    assert slides_of(body) == {
        "Liver/A1_HE.svs": ("in-project", None, None),
        "Kidney/B1_HE.svs": ("left-out", "Kidney", "folder"),
        "tumor_031.tif": ("in-folder", "Spleen", "picked"),
    }
    assert body["new_folders"] == ["Spleen"]
    assert results_of(body) == {
        "Liver/A1_HE.geojson": (
            "paired",
            {"path": None, "slide_id": str(project_slide)},
            "picked",
        ),
        "results/tumor_031_prob.png": ("unmatched", None, None),
    }


def test_a_slide_the_project_already_has_is_left_out_and_its_results_go_to_it(
    api: ApiAs, database: str, lab: Lab
) -> None:
    folder = make_folder(database, lab.tenant_id, lab.project, "Liver")
    held = make_slide(database, lab.tenant_id, lab.project, "A1_HE", folder)
    owner(database, f"UPDATE slides SET file_bytes = 100 WHERE id = '{held}'")
    make_slide(database, lab.tenant_id, lab.project, "tumor_031", folder)
    body = sorted_ok(api, lab)
    duplicate = body["slides"][0]
    assert (duplicate["outcome"], duplicate["duplicate_of"]) == ("left-out", str(held))
    assert slides_of(body)["tumor_031.tif"] == ("in-project", None, None)
    assert results_of(body)["Liver/A1_HE.geojson"] == (
        "paired",
        {"path": None, "slide_id": str(held)},
        "file-name",
    )
    kept = sorted_ok(
        api, lab, slide_decisions=[{"path": "P07-upload/Liver/A1_HE.svs", "keep": True}]
    )
    assert kept["slides"][0]["outcome"] == "in-folder"
    owner(database, f"UPDATE slides SET file_bytes = 999 WHERE id = '{held}'")
    other_size = sorted_ok(api, lab)
    assert (other_size["slides"][0]["outcome"], other_size["slides"][0]["duplicate_of"]) == (
        "in-folder",
        None,
    )


def test_a_de_identified_slide_is_found_again_by_its_uploaded_file_name(
    api: ApiAs, database: str, lab: Lab
) -> None:
    ensure_bucket()
    folder = make_folder(database, lab.tenant_id, lab.project, "Liver")
    upload = start_upload(api, lab.lead, lab.project, "A1_HE.svs", 100)
    held = make_slide(database, lab.tenant_id, lab.project, "Slide 1", folder)
    owner(
        database,
        "UPDATE slides SET file_bytes = 100, original_key = 'k', "
        f"upload_id = '{upload['uploadId']}' "
        f"WHERE id = '{held}'",
    )
    body = sorted_ok(api, lab)
    duplicate = body["slides"][0]
    assert (duplicate["outcome"], duplicate["duplicate_of"]) == ("left-out", str(held))
    assert slides_of(body)["tumor_031.tif"] == ("in-project", None, None)


def test_applying_creates_the_folders_once_and_answers_their_ids(
    api: ApiAs, database: str, lab: Lab
) -> None:
    applied = sorted_ok(api, lab, "sorting/apply")
    assert applied["new_folders"] == ["Kidney", "Liver"]
    assert folder_rows(database, lab) == [("Kidney",), ("Liver",)]
    ids = {
        str(name): str(folder_id)
        for name, folder_id in owner(
            database, f"SELECT name, id::text FROM folders WHERE project_id = '{lab.project}'"
        )
    }
    assert {
        item["folder"]["name"]: item["folder"]["folder_id"]
        for item in applied["slides"]
        if item["folder"]
    } == ids
    audited = owner(
        database,
        "SELECT count(*) FROM audit_events WHERE action = 'folder.created' "
        f"AND tenant_id = '{lab.tenant_id}'",
    )
    assert audited == [(2,)]
    again = sorted_ok(api, lab, "sorting/apply")
    assert again["new_folders"] == []
    assert len(folder_rows(database, lab)) == 2


def test_a_failed_apply_leaves_no_folder_behind(api: ApiAs, database: str, lab: Lab) -> None:
    refused = sort(
        api,
        lab,
        "sorting/apply",
        result_decisions=[
            {"path": "P07-upload/Liver/A1_HE.geojson", "slide_id": str(uuid.uuid4())}
        ],
    )
    assert refused.status_code == 404, refused.text
    left_out_target = sort(
        api,
        lab,
        "sorting/apply",
        slide_decisions=[{"path": "P07-upload/tumor_031.tif", "keep": False}],
        result_decisions=[
            {
                "path": "P07-upload/results/tumor_031_prob.png",
                "slide_path": "P07-upload/tumor_031.tif",
            }
        ],
    )
    assert (left_out_target.status_code, left_out_target.json()["code"]) == (
        400,
        "not-a-dropped-slide",
    )
    assert folder_rows(database, lab) == []
    assert owner(
        database,
        f"SELECT count(*) FROM audit_events WHERE tenant_id = '{lab.tenant_id}' "
        "AND action = 'folder.created'",
    ) == [(0,)]


def test_decisions_must_name_dropped_files_and_real_folders(api: ApiAs, lab: Lab) -> None:
    unknown = sort(api, lab, slide_decisions=[{"path": "nowhere.svs", "in_project": True}])
    assert (unknown.status_code, unknown.json()["code"]) == (400, "not-a-dropped-file")
    loose_mark = sort(api, lab, slide_decisions=[{"path": DROP[0]["path"], "folder_name": "~"}])
    assert loose_mark.status_code == 422
    both = sort(
        api,
        lab,
        slide_decisions=[{"path": DROP[0]["path"], "folder_name": "X", "in_project": True}],
    )
    assert both.status_code == 422


def test_only_project_owners_create_folders_by_sorting(api: ApiAs, database: str, lab: Lab) -> None:
    viewer = person(database, lab.tenant_id, "viewer", Role.RESEARCHER)
    join_project(database, lab.project, viewer, "viewer")
    body = {"project_id": str(lab.project), "files": DROP}
    refused = api(viewer).post("/api/uploads/sorting/apply", json=body)
    assert (refused.status_code, refused.json()["code"]) == (403, "uploading-not-allowed")
    assert folder_rows(database, lab) == []


def test_a_service_account_creates_folders_by_sorting_with_no_author(
    api: ApiAs, database: str, lab: Lab
) -> None:
    scopes = frozenset({"edit-projects", "upload-slides"})
    account = owner(
        database,
        "INSERT INTO service_accounts (tenant_id, name, scopes) "
        f"VALUES ('{lab.tenant_id}', 'Pilot import', '{{edit-projects,upload-slides}}') "
        "RETURNING id",
    )[0][0]
    service = ServicePrincipal(uuid.UUID(str(account)), lab.tenant_id, scopes)
    body = {"project_id": str(lab.project), "files": DROP}
    applied = api(service).post("/api/uploads/sorting/apply", json=body)
    assert applied.status_code == 200, applied.text
    assert applied.json()["new_folders"] == ["Kidney", "Liver"]
    assert owner(
        database,
        "SELECT count(*) FROM folders "
        f"WHERE project_id = '{lab.project}' AND created_by_user_id IS NULL",
    ) == [(2,)]


def allow(api: ApiAs, allowance: int | None) -> None:
    api.app.settings = api.app.settings.model_copy(
        update={"project_storage_allowance_bytes": allowance}
    )


def test_sorting_answers_the_room_the_kept_files_need(api: ApiAs, database: str, lab: Lab) -> None:
    folder = make_folder(database, lab.tenant_id, lab.project, "Liver")
    held = make_slide(database, lab.tenant_id, lab.project, "old", folder)
    owner(database, f"UPDATE slides SET file_bytes = 250 WHERE id = '{held}'")
    assert sorted_ok(api, lab)["room"] == {
        "used_bytes": 250,
        "needed_bytes": 300,
        "allowance_bytes": None,
    }
    allow(api, 500)
    room = sorted_ok(api, lab)["room"]
    assert (room["used_bytes"] + room["needed_bytes"], room["allowance_bytes"]) == (550, 500)
    start_upload(api, lab.lead, lab.project, "arriving.svs", 50)
    assert sorted_ok(api, lab)["room"]["used_bytes"] == 300


def test_an_upload_past_the_allowance_is_refused_as_storage_full(api: ApiAs, lab: Lab) -> None:
    allow(api, 150)
    start_upload(api, lab.lead, lab.project, "first.svs", 100)
    refused = api(lab.lead).post(
        "/api/uploads/s3/multipart",
        json={
            "filename": "second.svs",
            "type": "application/octet-stream",
            "metadata": {"project_id": str(lab.project), "size": 100},
        },
    )
    assert (refused.status_code, refused.json()["code"]) == (409, "storage-full")
    start_upload(api, lab.lead, lab.project, "small.svs", 50)
    overview = api(lab.lead).get(f"/api/projects/{lab.project}/overview").json()
    assert overview["storage"]["allowance_gb"] == 150 / 1_000_000_000


def test_a_flat_drop_of_one_folder_makes_that_folder_and_rootless_files_make_none(
    api: ApiAs, lab: Lab
) -> None:
    flat = api(lab.lead).post(
        "/api/uploads/sorting",
        json={
            "project_id": str(lab.project),
            "files": [{"path": "Spleen/A1.svs", "size": 5}, {"path": "Spleen/A2.svs", "size": 5}],
        },
    )
    assert flat.status_code == 200, flat.text
    assert [item["folder"]["name"] for item in flat.json()["slides"]] == ["Spleen", "Spleen"]
    assert flat.json()["new_folders"] == ["Spleen"]
    rootless = api(lab.lead).post(
        "/api/uploads/sorting",
        json={"project_id": str(lab.project), "files": [{"path": "A1.svs", "size": 5}]},
    )
    assert [(item["outcome"], item["folder"]) for item in rootless.json()["slides"]] == [
        ("in-project", None)
    ]
    assert rootless.json()["new_folders"] == []
