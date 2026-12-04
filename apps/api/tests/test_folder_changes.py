import json
import uuid
from dataclasses import dataclass

import pytest
from db_support import ApiAs
from test_disagreements import queued_review
from test_reviewed_layer import Review
from test_sign_off import REASON
from upload_support import start_upload
from workspace_support import (
    Workspace,
    give_security_contact,
    join_project,
    make_project,
    make_workspace,
    owner,
    person,
)

from parfocal_api.principals import MemberPrincipal
from parfocal_api.tables import Role

pytestmark = pytest.mark.db

PEOPLE = {
    "owner": Role.RESEARCHER,
    "project_reviewer": Role.RESEARCHER,
    "project_viewer": Role.RESEARCHER,
    "outsider": Role.RESEARCHER,
    "reviewer": Role.REVIEWER,
    "admin": Role.RESEARCHER,
}


@dataclass(frozen=True)
class Lab:
    workspace: Workspace
    project: uuid.UUID
    other_project: uuid.UUID

    @property
    def people(self) -> dict[str, MemberPrincipal]:
        return self.workspace.people

    @property
    def tenant_id(self) -> uuid.UUID:
        return self.workspace.tenant_id


def make_lab(database: str) -> Lab:
    workspace = make_workspace(database, PEOPLE, admins={"admin"})
    give_security_contact(database, workspace.tenant_id)
    project = make_project(database, workspace.tenant_id)
    other_project = make_project(database, workspace.tenant_id)
    join_project(database, project, workspace.people["owner"], "owner")
    join_project(database, project, workspace.people["project_reviewer"], "reviewer")
    join_project(database, project, workspace.people["project_viewer"], "viewer")
    join_project(database, project, workspace.people["reviewer"], "viewer")
    join_project(database, other_project, workspace.people["owner"], "owner")
    return Lab(workspace, project, other_project)


def add_folder(database: str, tenant_id: uuid.UUID, project_id: uuid.UUID, name: str) -> uuid.UUID:
    return uuid.UUID(
        str(
            owner(
                database,
                "INSERT INTO folders (tenant_id, project_id, name) "
                f"VALUES ('{tenant_id}', '{project_id}', '{name}') RETURNING id",
            )[0][0]
        )
    )


def add_slide(
    database: str,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    label: str,
    folder_id: uuid.UUID | None = None,
    position: int | None = None,
) -> uuid.UUID:
    folder_sql = f"'{folder_id}'" if folder_id is not None else "NULL"
    pos_sql = str(position) if position is not None else "NULL"
    rows = owner(
        database,
        "INSERT INTO slides (tenant_id, project_id, folder_id, label, position) "
        f"VALUES ('{tenant_id}', '{project_id}', {folder_sql}, '{label}', {pos_sql}) RETURNING id",
    )
    return uuid.UUID(str(rows[0][0]))


def audit_entries(database: str, folder_id: uuid.UUID, action: str) -> list[dict[str, object]]:
    rows = owner(
        database,
        "SELECT details FROM audit_events "
        f"WHERE target_id = '{folder_id}' AND action = '{action}' ORDER BY seq",
    )
    return [json.loads(str(row[0])) for row in rows]


def tenant_of(database: str, r: Review) -> uuid.UUID:
    return uuid.UUID(
        str(owner(database, f"SELECT tenant_id FROM projects WHERE id = '{r.project}'")[0][0])
    )


def review_folder(
    database: str, r: Review, name: str = "Review folder"
) -> tuple[uuid.UUID, MemberPrincipal]:
    tenant = tenant_of(database, r)
    folder_id = add_folder(database, tenant, r.project, name)
    owner(database, f"UPDATE slides SET folder_id = '{folder_id}' WHERE id = '{r.slide}'")
    who = person(database, tenant, f"owner-{uuid.uuid4().hex[:6]}", Role.RESEARCHER)
    join_project(database, r.project, who, "owner")
    return folder_id, who


def test_an_owner_renames_a_folder_and_audits_the_change(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    folder_id = add_folder(database, lab.tenant_id, lab.project, "Batch 1")
    slide_id = add_slide(database, lab.tenant_id, lab.project, "A1", folder_id)
    path = f"/api/projects/{lab.project}/folders/{folder_id}"

    renamed = api(lab.people["owner"]).patch(path, json={"name": "  Batch 2  "})
    assert renamed.status_code == 200, renamed.text
    body = renamed.json()
    assert body["name"] == "Batch 2"
    assert [slide["id"] for slide in body["slides"]] == [str(slide_id)]
    assert audit_entries(database, folder_id, "folder.renamed") == [
        {"old_name": "Batch 1", "new_name": "Batch 2"}
    ]

    same = api(lab.people["owner"]).patch(path, json={"name": "Batch 2"})
    assert same.status_code == 200, same.text
    assert len(audit_entries(database, folder_id, "folder.renamed")) == 1


def test_rename_refuses_a_taken_name_and_allows_other_projects_and_deleted_names(
    api: ApiAs, database: str
) -> None:
    lab = make_lab(database)
    first = add_folder(database, lab.tenant_id, lab.project, "Batch 1")
    second = add_folder(database, lab.tenant_id, lab.project, "Batch 2")
    other = add_folder(database, lab.tenant_id, lab.other_project, "Batch 2")
    who = lab.people["owner"]

    clashed = api(who).patch(
        f"/api/projects/{lab.project}/folders/{first}", json={"name": "Batch 2"}
    )
    assert (clashed.status_code, clashed.json()["code"]) == (409, "folder-name-taken")
    assert audit_entries(database, first, "folder.renamed") == []

    deleted = api(who).delete(f"/api/projects/{lab.project}/folders/{second}")
    assert deleted.status_code == 200, deleted.text
    reused = api(who).patch(
        f"/api/projects/{lab.project}/folders/{first}", json={"name": "Batch 2"}
    )
    assert reused.status_code == 200, reused.text
    assert reused.json()["name"] == "Batch 2"

    same_elsewhere = api(who).patch(
        f"/api/projects/{lab.other_project}/folders/{other}", json={"name": "Batch 2"}
    )
    assert same_elsewhere.status_code == 200, same_elsewhere.text


@pytest.mark.parametrize("name", ["", "   ", "~", " ~ ", "x" * 101])
def test_rename_refuses_invalid_names(api: ApiAs, database: str, name: str) -> None:
    lab = make_lab(database)
    folder_id = add_folder(database, lab.tenant_id, lab.project, "Batch 1")
    response = api(lab.people["owner"]).patch(
        f"/api/projects/{lab.project}/folders/{folder_id}", json={"name": name}
    )
    assert response.status_code == 422


def test_delete_moves_slides_resolves_label_clashes_and_keeps_every_slide(
    api: ApiAs, database: str
) -> None:
    lab = make_lab(database)
    folder_id = add_folder(database, lab.tenant_id, lab.project, "Batch 7")
    loose_a1 = add_slide(database, lab.tenant_id, lab.project, "A1")
    loose_a1_2 = add_slide(database, lab.tenant_id, lab.project, "A1 (2)")
    long_label = "L" * 200
    loose_long = add_slide(database, lab.tenant_id, lab.project, long_label)

    in_folder_a1 = add_slide(database, lab.tenant_id, lab.project, "A1", folder_id, position=0)
    in_folder_b1 = add_slide(database, lab.tenant_id, lab.project, "B1", folder_id, position=1)
    in_folder_long = add_slide(
        database, lab.tenant_id, lab.project, long_label, folder_id, position=2
    )
    who = lab.people["owner"]

    deleted = api(who).delete(f"/api/projects/{lab.project}/folders/{folder_id}")
    assert deleted.status_code == 200, deleted.text
    assert deleted.json() == {"id": str(folder_id), "slides_moved": 3}

    assert api(who).get(f"/api/projects/{lab.project}/folders/{folder_id}").status_code == 404
    assert api(who).delete(f"/api/projects/{lab.project}/folders/{folder_id}").status_code == 404
    assert api(who).get(f"/api/projects/{lab.project}/folders").json() == []
    deleted_at = owner(database, f"SELECT deleted_at FROM folders WHERE id = '{folder_id}'")
    assert deleted_at[0][0] is not None

    rows = owner(
        database,
        "SELECT id, folder_id, position, label FROM slides "
        f"WHERE project_id = '{lab.project}' AND deleted_at IS NULL",
    )
    by_id = {row[0]: (row[1], row[2], row[3]) for row in rows}
    assert set(by_id) == {
        loose_a1,
        loose_a1_2,
        loose_long,
        in_folder_a1,
        in_folder_b1,
        in_folder_long,
    }
    assert by_id[loose_a1] == (None, None, "A1")
    assert by_id[loose_a1_2] == (None, None, "A1 (2)")
    assert by_id[loose_long] == (None, None, long_label)
    assert by_id[in_folder_a1] == (None, None, "A1 (3)")
    assert by_id[in_folder_b1] == (None, None, "B1")
    moved_long = by_id[in_folder_long]
    assert moved_long[0] is None
    assert moved_long[1] is None
    moved_long_label = str(moved_long[2])
    assert moved_long_label.endswith(" (2)")
    assert len(moved_long_label) <= 200
    assert audit_entries(database, folder_id, "folder.deleted") == [
        {"name": "Batch 7", "slides_moved": 3}
    ]


def test_delete_preserves_folder_slide_with_suffix_when_base_clashes(
    api: ApiAs, database: str
) -> None:
    lab = make_lab(database)
    folder_id = add_folder(database, lab.tenant_id, lab.project, "Batch 8")
    add_slide(database, lab.tenant_id, lab.project, "A1")
    clash = add_slide(database, lab.tenant_id, lab.project, "A1", folder_id, position=0)
    suffixed = add_slide(database, lab.tenant_id, lab.project, "A1 (2)", folder_id, position=1)

    deleted = api(lab.people["owner"]).delete(f"/api/projects/{lab.project}/folders/{folder_id}")
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["slides_moved"] == 2
    label_rows = owner(
        database,
        f"SELECT id, label FROM slides WHERE id IN ('{clash}', '{suffixed}')",
    )
    labels = {row[0]: str(row[1]) for row in label_rows}
    assert labels == {suffixed: "A1 (2)", clash: "A1 (3)"}


def test_delete_empty_folder_soft_deletes_and_audits_zero_slides(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    folder_id = add_folder(database, lab.tenant_id, lab.project, "Empty batch")
    deleted = api(lab.people["owner"]).delete(f"/api/projects/{lab.project}/folders/{folder_id}")
    assert deleted.status_code == 200, deleted.text
    assert deleted.json() == {"id": str(folder_id), "slides_moved": 0}
    assert audit_entries(database, folder_id, "folder.deleted") == [
        {"name": "Empty batch", "slides_moved": 0}
    ]


def test_an_upload_still_running_into_a_deleted_folder_lands_in_the_project(
    api: ApiAs, database: str
) -> None:
    lab = make_lab(database)
    folder_id = add_folder(database, lab.tenant_id, lab.project, "Arriving batch")
    upload = start_upload(api, lab.people["owner"], lab.project, "late-scan.tiff", 1000)
    owner(
        database,
        f"UPDATE uploads SET folder_id = '{folder_id}' WHERE id = '{upload['uploadId']}'",
    )
    deleted = api(lab.people["owner"]).delete(f"/api/projects/{lab.project}/folders/{folder_id}")
    assert deleted.status_code == 200, deleted.text
    assert owner(database, f"SELECT folder_id FROM uploads WHERE id = '{upload['uploadId']}'") == [
        (None,)
    ]


def test_delete_keeps_result_sets_decisions_and_threads(api: ApiAs, database: str) -> None:
    r, task = queued_review(api, database)
    folder_id, who = review_folder(database, r, "Active review")
    thread = api(r.people["owner"]).post(
        f"{r.base}/threads",
        json={
            "title": "Check border",
            "body": "Look closely",
            "anchor": {"kind": "point", "geometry": {"type": "Point", "coordinates": [12, 18]}},
        },
    )
    assert thread.status_code == 201, thread.text
    before_sets = api(who).get(f"/api/slides/{r.slide}/result-sets").json()
    before_decisions = owner(
        database, f"SELECT count(*) FROM review_decisions WHERE slide_id = '{r.slide}'"
    )

    deleted = api(who).delete(f"/api/projects/{r.project}/folders/{folder_id}")
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["slides_moved"] == 1
    assert owner(database, f"SELECT folder_id FROM slides WHERE id = '{r.slide}'") == [(None,)]
    assert api(who).get(f"/api/slides/{r.slide}/result-sets").json() == before_sets
    assert (
        owner(database, f"SELECT count(*) FROM review_decisions WHERE slide_id = '{r.slide}'")
        == before_decisions
    )
    assert [item["id"] for item in api(r.people["owner"]).get(f"{r.base}/threads").json()] == [
        thread.json()["id"]
    ]
    assert [
        slide["slide_id"] for slide in api(r.people["owner"]).get(f"{task}/states").json()["slides"]
    ] == [str(r.slide)]


def test_rename_and_delete_wait_while_a_signed_off_task_holds_a_slide(
    api: ApiAs, database: str
) -> None:
    r, task = queued_review(api, database)
    folder_id, who = review_folder(database, r, "Signed batch")
    decide = f"{task}/disagreements/{r.slide}"
    api(r.people["owner"]).put(f"{decide}/T1", json={"answer": "agree"})
    api(r.people["owner"]).put(f"{decide}/T2", json={"answer": "disagree"})
    assert api(r.people["owner"]).post(f"{task}/sign-off").status_code == 200
    path = f"/api/projects/{r.project}/folders/{folder_id}"

    refused_rename = api(who).patch(path, json={"name": "After sign-off"})
    assert (refused_rename.status_code, refused_rename.json()["code"]) == (409, "task-signed-off")
    refused_delete = api(who).delete(path)
    assert (refused_delete.status_code, refused_delete.json()["code"]) == (409, "task-signed-off")
    assert owner(database, f"SELECT name, deleted_at FROM folders WHERE id = '{folder_id}'") == [
        ("Signed batch", None)
    ]
    assert owner(database, f"SELECT folder_id FROM slides WHERE id = '{r.slide}'") == [(folder_id,)]
    assert audit_entries(database, folder_id, "folder.renamed") == []
    assert audit_entries(database, folder_id, "folder.deleted") == []

    reopened = api(r.people["owner"]).post(f"{task}/evaluation-versions", json=REASON)
    assert reopened.status_code == 201, reopened.text
    assert api(who).patch(path, json={"name": "Reopened batch"}).status_code == 200
    assert api(who).delete(path).status_code == 200


def test_rename_and_delete_wait_while_a_task_slide_is_signed_off(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    folder_id = add_folder(database, lab.tenant_id, lab.project, "Slide sign-off")
    slide_id = add_slide(database, lab.tenant_id, lab.project, "A1", folder_id)
    who = lab.people["owner"]
    created = api(who).post(
        f"/api/projects/{lab.project}/review-tasks",
        json={
            "name": "Annotate sign-off",
            "kind": "annotate",
            "slide_ids": [str(slide_id)],
            "result_sets": [],
            "reviewer_ids": [str(who.user_id)],
            "split": "everyone",
            "scope": {"kind": "whole-slide"},
        },
    )
    assert created.status_code == 201, created.text
    task_id = created.json()["id"]
    owner(
        database,
        "UPDATE review_task_slides SET signed_off_at = now() "
        f"WHERE task_id = '{task_id}' AND slide_id = '{slide_id}'",
    )
    path = f"/api/projects/{lab.project}/folders/{folder_id}"
    assert api(who).patch(path, json={"name": "Blocked"}).json()["code"] == "task-signed-off"
    assert api(who).delete(path).json()["code"] == "task-signed-off"
    assert owner(database, f"SELECT folder_id FROM slides WHERE id = '{slide_id}'") == [
        (folder_id,)
    ]


def test_only_project_owners_rename_and_delete_folders(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    folder_id = add_folder(database, lab.tenant_id, lab.project, "Guarded")
    path = f"/api/projects/{lab.project}/folders/{folder_id}"
    expectations = {
        "project_reviewer": 403,
        "project_viewer": 403,
        "reviewer": 403,
        "outsider": 404,
        "admin": 404,
    }
    for key, expected in expectations.items():
        who = lab.people[key]
        assert api(who).patch(path, json={"name": "Changed"}).status_code == expected
        assert api(who).delete(path).status_code == expected

    assert api(lab.people["owner"]).post(f"/api/projects/{lab.project}/archive").status_code == 200
    assert api(lab.people["owner"]).patch(path, json={"name": "Archived"}).status_code == 409
    assert api(lab.people["owner"]).delete(path).status_code == 409

    assert api(lab.people["owner"]).post(f"/api/projects/{lab.project}/restore").status_code == 200
    assert api(lab.people["owner"]).patch(path, json={"name": "Allowed"}).status_code == 200
    assert api(lab.people["owner"]).delete(path).status_code == 200
