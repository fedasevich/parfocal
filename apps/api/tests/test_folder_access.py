import uuid
from typing import Any

import pytest
from db_support import ApiAs
from test_review_tasks import Study, draft, study
from workspace_support import owner

pytestmark = pytest.mark.db

REASON = "Barcode read against the wrong accession"


def folders_path(s: Study) -> str:
    return f"/api/projects/{s.project}/folders"


def add_folder(database: str, s: Study, name: str) -> uuid.UUID:
    return uuid.UUID(
        str(
            owner(
                database,
                "INSERT INTO folders (tenant_id, project_id, name) "
                f"VALUES ('{s.tenant_id}', '{s.project}', '{name}') RETURNING id",
            )[0][0]
        )
    )


def place(database: str, slide: uuid.UUID, folder: uuid.UUID | None) -> None:
    target = "NULL" if folder is None else f"'{folder}'"
    owner(database, f"UPDATE slides SET folder_id = {target} WHERE id = '{slide}'")


def test_an_owner_creates_lists_reads_and_orders_a_folder(api: ApiAs, database: str) -> None:
    s = study(database)
    me = api(s.people["owner"])
    created = me.post(folders_path(s), json={"name": "Fresh folder"})
    assert created.status_code == 201, created.text
    folder = created.json()["id"]
    assert me.get(f"{folders_path(s)}/{folder}").json()["name"] == "Fresh folder"
    assert "Fresh folder" in [row["name"] for row in me.get(folders_path(s)).json()]
    in_folder = [s.slides[2], s.slides[3]]
    ordered = me.put(
        f"{folders_path(s)}/{s.case}/slide-order",
        json={"slide_ids": [str(slide) for slide in reversed(in_folder)]},
    )
    assert ordered.status_code == 200, ordered.text
    again = me.get(f"{folders_path(s)}/{s.case}").json()["slides"]
    assert [row["id"] for row in again] == [str(slide) for slide in reversed(in_folder)]
    taken = me.post(folders_path(s), json={"name": "Fresh folder"})
    assert (taken.status_code, taken.json()["code"]) == (409, "folder-name-taken")


def test_a_reviewer_without_assigned_slides_sees_no_folder_and_neither_creates_nor_orders_them(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    reviewer = api(s.people["first"])
    assert reviewer.get(folders_path(s)).status_code == 200
    assert reviewer.get(f"{folders_path(s)}/{s.case}").status_code == 404
    assert reviewer.post(folders_path(s), json={"name": "Nope"}).status_code == 403
    order = reviewer.put(f"{folders_path(s)}/{s.case}/slide-order", json={"slide_ids": []})
    assert order.status_code == 403


def test_a_person_outside_the_project_finds_no_folder_and_can_change_none(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    stranger = api(s.people["outsider"])
    assert stranger.get(f"{folders_path(s)}/{s.case}").status_code == 404
    listed = stranger.get(folders_path(s))
    assert (listed.status_code, listed.json()) == (200, [])
    assert stranger.post(folders_path(s), json={"name": "Nope"}).status_code in (403, 404)
    order = stranger.put(f"{folders_path(s)}/{s.case}/slide-order", json={"slide_ids": []})
    assert order.status_code in (403, 404)
    assert owner(database, f"SELECT count(*) FROM folders WHERE project_id = '{s.project}'") == [
        (1,)
    ]


def test_an_owner_moves_a_slide_into_between_and_out_of_folders(api: ApiAs, database: str) -> None:
    s = study(database)
    other = add_folder(database, s, "Second folder")
    slide = s.slides[0]
    path = f"/api/slides/{slide}/move"
    me = api(s.people["owner"])
    steps: list[tuple[uuid.UUID | None, uuid.UUID | None]] = [
        (None, s.case),
        (s.case, other),
        (other, None),
    ]
    for source, target in steps:
        moved = me.post(
            path, json={"folder_id": None if target is None else str(target), "reason": REASON}
        )
        assert moved.status_code == 200, moved.text
        body = moved.json()
        assert body["from_folder_id"] == (None if source is None else str(source))
        assert body["to_folder_id"] == (None if target is None else str(target))


def moves(who: Any, s: Study, folder: uuid.UUID) -> Any:
    return who.post(
        f"/api/slides/{s.slides[0]}/move", json={"folder_id": str(folder), "reason": REASON}
    )


def test_a_reviewer_and_an_outsider_cannot_move_a_slide(api: ApiAs, database: str) -> None:
    s = study(database)
    other = add_folder(database, s, "Second folder")
    assert moves(api(s.people["first"]), s, other).status_code == 403
    assert moves(api(s.people["outsider"]), s, other).status_code in (403, 404)
    assert owner(database, f"SELECT folder_id FROM slides WHERE id = '{s.slides[0]}'") == [(None,)]


def test_a_task_made_from_folder_ids_only_for_an_owner(api: ApiAs, database: str) -> None:
    s = study(database)
    body = draft(s, slide_ids=[], folder_ids=[str(s.case)])
    made = api(s.people["owner"]).post(s.tasks, json=body)
    assert made.status_code == 201, made.text
    assert sorted(row["slide_id"] for row in made.json()["slides"]) == sorted(
        str(slide) for slide in s.slides[2:]
    )
    assert api(s.people["first"]).post(s.tasks, json=body).status_code == 403
    assert api(s.people["outsider"]).post(s.tasks, json=body).status_code in (403, 404)
    unknown = draft(s, slide_ids=[], folder_ids=[str(uuid.uuid4())])
    refused = api(s.people["owner"]).post(s.tasks, json=unknown)
    assert (refused.status_code, refused.json()["code"]) == (400, "unknown-slide")
