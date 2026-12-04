import uuid
from dataclasses import dataclass
from typing import Any

import pytest
from db_support import ApiAs
from workspace_support import (
    Workspace,
    give_security_contact,
    join_project,
    make_project,
    make_workspace,
    owner,
)

from parfocal_api.principals import MemberPrincipal
from parfocal_api.tables import Role

pytestmark = pytest.mark.db

PEOPLE = {
    "researcher": Role.RESEARCHER,
    "colleague": Role.RESEARCHER,
    "reviewer": Role.REVIEWER,
    "admin": Role.RESEARCHER,
}


@dataclass(frozen=True)
class Lab:
    workspace: Workspace
    project: uuid.UUID
    second_project: uuid.UUID

    @property
    def people(self) -> dict[str, MemberPrincipal]:
        return self.workspace.people

    @property
    def tenant_id(self) -> uuid.UUID:
        return self.workspace.tenant_id


def make_lab(database: str) -> Lab:
    workspace = make_workspace(database, PEOPLE, admins={"admin"})
    give_security_contact(database, workspace.tenant_id)
    lab = Lab(
        workspace,
        make_project(database, workspace.tenant_id),
        make_project(database, workspace.tenant_id),
    )
    for project in (lab.project, lab.second_project):
        for label in ("researcher", "colleague"):
            join_project(database, project, workspace.people[label], "owner")
    return lab


def draft(lab: Lab, **changes: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "project_id": str(lab.project),
        "name": f"S26-{uuid.uuid4().hex[:6].upper()}",
    }
    return body | changes


def create(api: ApiAs, who: MemberPrincipal, body: dict[str, Any]) -> Any:
    fields = {key: value for key, value in body.items() if key != "project_id"}
    return api(who).post(f"/api/projects/{body['project_id']}/folders", json=fields)


def test_a_researcher_creates_a_folder_with_only_a_name(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    response = create(api, lab.people["researcher"], draft(lab, name="tcga-0042"))
    assert response.status_code == 201, response.text
    folder = response.json()
    assert set(folder) == {"id", "project_id", "name", "slides"}
    assert (folder["project_id"], folder["name"], folder["slides"]) == (
        str(lab.project),
        "tcga-0042",
        [],
    )
    details = owner(
        database,
        f"SELECT action, details FROM audit_events WHERE target_id = '{folder['id']}'",
    )
    assert details == [("folder.created", "{}")]


def test_a_folder_works_in_any_project(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    for project in (lab.project, lab.second_project):
        response = create(api, lab.people["researcher"], draft(lab, project_id=str(project)))
        assert response.status_code == 201, response.text
        folder = response.json()
        assert folder["project_id"] == str(project)
        assert {"patient", "clinical_note", "specimens", "requested_by", "source"}.isdisjoint(
            folder
        )


def test_a_tilde_cannot_be_a_folder_name(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    body = {"project_id": str(lab.second_project), "name": " ~ "}
    response = create(api, lab.people["researcher"], body)
    assert (response.status_code, response.json()["code"]) == (422, "validation")
    tilde_inside = {"project_id": str(lab.second_project), "name": "S26~1"}
    assert create(api, lab.people["researcher"], tilde_inside).status_code == 201


def test_a_folder_needs_a_project_of_this_workspace(api: ApiAs, database: str) -> None:
    lab, other = make_lab(database), make_lab(database)
    for project in (other.project, uuid.uuid4()):
        response = create(api, lab.people["researcher"], draft(lab, project_id=str(project)))
        assert response.status_code == 404


def test_a_folder_id_is_unique_within_its_project(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    first = create(api, lab.people["colleague"], draft(lab, name="  Batch 7 / 12 "))
    assert first.json()["name"] == "Batch 7 / 12"
    again = create(api, lab.people["colleague"], draft(lab, name="Batch 7 / 12"))
    assert (again.status_code, again.json()["code"]) == (409, "folder-name-taken")
    elsewhere = create(
        api,
        lab.people["colleague"],
        draft(lab, name="Batch 7 / 12", project_id=str(lab.second_project)),
    )
    assert elsewhere.status_code == 201, elsewhere.text


@pytest.mark.parametrize(
    "changes",
    [
        {"name": None},
        {"name": "   "},
        {"name": "x" * 101},
    ],
)
def test_invalid_drafts_are_refused(api: ApiAs, database: str, changes: dict[str, Any]) -> None:
    lab = make_lab(database)
    assert create(api, lab.people["researcher"], draft(lab, **changes)).status_code == 422


def test_reviewers_do_not_create_folders_and_admin_rights_open_no_project(
    api: ApiAs, database: str
) -> None:
    lab = make_lab(database)
    assert create(api, lab.people["reviewer"], draft(lab)).status_code == 403
    assert create(api, lab.people["admin"], draft(lab)).status_code == 404
