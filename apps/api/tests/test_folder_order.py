import uuid

import pytest
from alembic import command
from db_support import OWNER_URL, ApiAs, alembic_config, with_database
from test_folder_changes import add_folder, make_lab
from workspace_support import owner

from parfocal_api.principals import MemberPrincipal

pytestmark = pytest.mark.db


def groups(api: ApiAs, lab_owner: MemberPrincipal, project: uuid.UUID) -> list[dict[str, object]]:
    response = api(lab_owner).get(f"/api/projects/{project}/overview")
    assert response.status_code == 200, response.text
    return response.json()["folder_groups"]


def test_a_new_folder_comes_last_and_the_order_is_saved(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    who = lab.people["owner"]
    base = f"/api/projects/{lab.project}/folders"
    first = api(who).post(base, json={"name": "Zulu"}).json()["id"]
    second = api(who).post(base, json={"name": "Alpha"}).json()["id"]
    third = api(who).post(base, json={"name": "Mike"}).json()["id"]
    assert [g["id"] for g in groups(api, who, lab.project)] == [first, second, third]

    saved = api(who).put(f"{base}/order", json={"folder_ids": [third, first, second]})
    assert saved.status_code == 200, saved.text
    assert [g["id"] for g in groups(api, who, lab.project)] == [third, first, second]

    fourth = api(who).post(base, json={"name": "Bravo"}).json()["id"]
    assert [g["id"] for g in groups(api, who, lab.project)] == [third, first, second, fourth]


def test_an_order_that_misses_or_adds_a_folder_is_refused(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    who = lab.people["owner"]
    base = f"/api/projects/{lab.project}/folders"
    first = api(who).post(base, json={"name": "One"}).json()["id"]
    api(who).post(base, json={"name": "Two"})
    short = api(who).put(f"{base}/order", json={"folder_ids": [first]})
    assert (short.status_code, short.json()["code"]) == (409, "folder-order-stale")
    stranger = api(who).put(f"{base}/order", json={"folder_ids": [first, str(uuid.uuid4())]})
    assert (stranger.status_code, stranger.json()["code"]) == (409, "folder-order-stale")


def test_the_collapsed_setting_is_saved_per_folder(api: ApiAs, database: str) -> None:
    lab = make_lab(database)
    who = lab.people["owner"]
    base = f"/api/projects/{lab.project}/folders"
    first = api(who).post(base, json={"name": "One"}).json()["id"]
    second = api(who).post(base, json={"name": "Two"}).json()["id"]
    assert [g["starts_collapsed"] for g in groups(api, who, lab.project)] == [False, False]

    saved = api(who).put(f"{base}/{second}/start", json={"starts_collapsed": True})
    assert saved.status_code == 200, saved.text
    assert saved.json() == {"id": second, "starts_collapsed": True}
    by_id = {g["id"]: g["starts_collapsed"] for g in groups(api, who, lab.project)}
    assert by_id == {first: False, second: True}

    missing = api(who).put(f"{base}/{uuid.uuid4()}/start", json={"starts_collapsed": True})
    assert missing.status_code == 404


@pytest.mark.parametrize("person", ["project_reviewer", "project_viewer", "outsider"])
def test_someone_who_cannot_edit_the_project_changes_neither(
    api: ApiAs, database: str, person: str
) -> None:
    lab = make_lab(database)
    folder_id = str(add_folder(database, lab.tenant_id, lab.project, "One"))
    base = f"/api/projects/{lab.project}/folders"
    who = lab.people[person]
    order = api(who).put(f"{base}/order", json={"folder_ids": [folder_id]})
    start = api(who).put(f"{base}/{folder_id}/start", json={"starts_collapsed": True})
    assert order.status_code in (403, 404), order.text
    assert start.status_code in (403, 404), start.text
    rows = owner(database, f"SELECT starts_collapsed FROM folders WHERE id = '{folder_id}'")
    assert rows == [(False,)]


def test_the_migration_gives_existing_folders_the_order_people_see_today(
    api: ApiAs, database: str
) -> None:
    lab = make_lab(database)
    ids = {
        name: add_folder(database, lab.tenant_id, lab.project, name)
        for name in ("charlie", "Alpha", "bravo")
    }
    config = alembic_config(with_database(OWNER_URL, database))
    command.downgrade(config, "0173")
    command.upgrade(config, "0174")
    rows = owner(
        database,
        f"SELECT id, position, starts_collapsed FROM folders WHERE project_id = '{lab.project}' "
        "ORDER BY position",
    )
    command.upgrade(config, "head")
    assert [row[0] for row in rows] == [ids["Alpha"], ids["bravo"], ids["charlie"]]
    assert [row[1] for row in rows] == [1, 2, 3]
    assert [row[2] for row in rows] == [False, False, False]
