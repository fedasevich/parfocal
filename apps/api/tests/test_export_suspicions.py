import asyncio
import uuid
from typing import Any

import pytest
from db_support import APP_URL, OWNER_URL, ApiAs, with_database
from edit_support import Latest
from hand_case_support import HandCase, answered, good, hand_case
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from submit_support import submitted
from test_blinding import study
from test_reviewed_layer import edit, review
from workspace_support import owner

from parfocal_api.validation_split import PlacedSlide, split_groups
from parfocal_common.db import async_database_url

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]


def signed(api: ApiAs, database: str) -> HandCase:
    case = hand_case(api, database)
    answered(api, case)
    good(api(case.here.people["owner"]).post(f"/api/review-tasks/{case.here.task}/sign-off"))
    return case


def test_slides_of_one_folder_or_one_file_share_a_group() -> None:
    one, two, three, four, folder, other = (uuid.UUID(int=index) for index in range(1, 7))
    groups = split_groups(
        [
            PlacedSlide(one, folder, "a"),
            PlacedSlide(two, folder, "b"),
            PlacedSlide(three, None, "b"),
            PlacedSlide(four, other, None),
            PlacedSlide(folder, None, None),
        ]
    )
    assert groups == {one: folder, two: folder, three: folder, four: other, folder: folder}


def test_a_dataset_keeps_every_folder_on_one_side(api: ApiAs, database: str) -> None:
    case = signed(api, database)
    r = case.here
    head = api(r.people["owner"])
    sides: set[str] = set()
    for index in range(24):
        folder = uuid.uuid4()
        owner(
            database,
            "INSERT INTO folders (id, tenant_id, project_id, name) "
            f"SELECT '{folder}', tenant_id, id, 'Case {index}' FROM projects "
            f"WHERE id = '{r.project}'",
        )
        owner(
            database, f"UPDATE slides SET folder_id = '{folder}' WHERE project_id = '{r.project}'"
        )
        found = good(head.get(f"/api/review-tasks/{r.task}/dataset?split=folder")).json()
        both = {slide["split"] for slide in found["slides"]}
        assert len(both) == 1
        assert found["split"]["split_by"] == "folder"
        sides |= both
    assert sides == {"training", "validation"}


def test_a_blind_reviewer_never_gets_the_state_of_another_in_an_answer(
    api: ApiAs, database: str
) -> None:
    s = study(api, database, blinded=True, hidden=False)
    first = api(s.people["first"])
    for object_id in ("T1", "T2"):
        good(first.put(f"{s.base}/decisions/{object_id}", json={"value": "agree"}))
    good(first.put(f"{s.base}/opinion", json={"answers": {"comment": "Mine"}}))
    good(submitted(first, s.base))
    answer = good(first.post(f"{s.base}/reopen")).json()
    assert answer == good(first.get(f"/api/review-tasks/{s.task}/states")).json()
    [slide] = answer["slides"]
    assert [reviewer["user_id"] for reviewer in slide["reviewers"]] == [s.user("first")]


def test_a_retyped_cell_stays_in_the_reviewed_layer(api: ApiAs, database: str) -> None:
    r = review(api, database)
    good(edit(api, r, "first", "C3", {"class_id": str(r.tumor)}))
    found = good(api(r.people["first"]).get(f"{r.base}/export")).json()["features"]
    cells = {
        item["id"]: (item["properties"]["classification"]["name"], item["geometry"]["type"])
        for item in found
        if item["properties"]["objectType"] == "cell"
    }
    assert cells == {"C3": ("Tumor", "Polygon")}


def test_a_split_never_leaves_its_old_outline_in_the_final_layer(api: ApiAs, database: str) -> None:
    case = hand_case(api, database)
    r = case.here
    moved = {"type": "Polygon", "coordinates": [[[0, 0], [90, 0], [90, 99], [0, 99], [0, 0]]]}
    halves = [
        {"type": "Polygon", "coordinates": [[[x, 0], [x + 50, 0], [x + 50, 99], [x, 99], [x, 0]]]}
        for x in (0, 50)
    ]
    good(edit(api, r, "first", "T1", {"geometry": moved}))
    good(
        Latest(api(r.people["first"])).post(
            f"{r.base}/edits/T1/split", json={"parts": [{"geometry": part} for part in halves]}
        ),
        201,
    )
    answered(api, case, frozenset({"T1"}))
    task = f"/api/review-tasks/{r.task}"
    good(api(r.people["owner"]).post(f"{task}/sign-off"))
    states = owner(
        database,
        "SELECT entry->>'split', entry->>'state' FROM final_layers, "
        "jsonb_array_elements(objects::jsonb) entry "
        f"WHERE slide_id = '{r.slide}' AND entry->>'number' = '1'",
    )
    assert states == [("", "split"), ("a", "edited"), ("b", "edited")]


async def lock_waits(database: str, first: str, second: Any) -> Any:
    engine = create_async_engine(async_database_url(with_database(OWNER_URL, database)))
    try:
        async with engine.connect() as connection:
            await connection.execute(text(first))
            waiting = asyncio.create_task(asyncio.to_thread(second))
            await asyncio.sleep(0.5)
            assert not waiting.done()
            await connection.commit()
            return await waiting
    finally:
        await engine.dispose()


@pytest.mark.parametrize("path", ["final-layer", "dataset-versions"])
def test_a_layer_waits_for_a_late_decision_and_holds_it(
    api: ApiAs, database: str, path: str
) -> None:
    case = signed(api, database)
    r = case.here
    head = api(r.people["owner"])
    late = (
        f"WITH held AS (SELECT id FROM review_tasks WHERE id = '{r.task}' FOR SHARE), "
        "ruled AS (UPDATE disagreement_decisions d SET value = 'disagree' FROM held "
        f"WHERE d.task_id = held.id AND d.slide_id = '{r.slide}' AND d.number = 8) "
        "INSERT INTO evaluation_changes "
        "(tenant_id, task_id, version, slide_id, object_id, change, reason, changed_at) "
        "SELECT p.tenant_id, held.id, 1, "
        f"'{r.slide}', 'T8', 'disagree', 'Late', clock_timestamp() "
        f"FROM held, projects p WHERE p.id = '{r.project}'"
    )

    def build() -> Any:
        return head.post(f"/api/review-tasks/{r.task}/{path}", json={})

    good(asyncio.run(lock_waits(database, late, build)), 200 if path == "final-layer" else 201)
    layer = good(head.get(f"/api/review-tasks/{r.task}/dataset")).json()["final_layer"]
    assert (layer["counts"]["rejected"], layer["current"]) == (2, True)


def test_a_change_that_starts_before_a_build_and_ends_after_it_marks_the_layer_old(
    api: ApiAs, database: str
) -> None:
    case = signed(api, database)
    r = case.here
    head = api(r.people["owner"])
    task = f"/api/review-tasks/{r.task}"

    async def change() -> None:
        engine = create_async_engine(async_database_url(with_database(APP_URL, database)))
        try:
            async with engine.connect() as connection:
                await connection.execute(text("SELECT now()"))
                await asyncio.to_thread(lambda: good(head.post(f"{task}/final-layer")))
                await connection.execute(
                    text(
                        f"SELECT set_config('app.tenant_id', '{r.people['owner'].tenant_id}', true)"
                    )
                )
                from parfocal_api.disagreements import changed_after_sign_off
                from parfocal_api.review_tasks import task_row
                from parfocal_common.object_ids import parse

                await changed_after_sign_off(
                    connection,
                    r.people["owner"],
                    await task_row(connection, r.task),
                    r.slide,
                    parse("T8"),
                    "disagree",
                    "Late",
                )
                await connection.commit()
        finally:
            await engine.dispose()

    asyncio.run(change())
    refused = head.get(f"{task}/dataset")
    assert (refused.status_code, refused.json()["code"]) == (409, "final-layer-missing")


INSERTED = (
    "INSERT INTO review_assignments (tenant_id, task_id, slide_id, user_id) "
    "SELECT t.tenant_id, t.id, '{slide}', u.id "
    "FROM review_tasks t, users u WHERE t.id = '{task}' AND u.id IN ({people})"
)


def numbers(database: str, task: uuid.UUID) -> list[int]:
    rows = owner(
        database,
        "SELECT user_id, min(reviewer_number), max(reviewer_number) FROM review_assignments "
        f"WHERE task_id = '{task}' GROUP BY user_id",
    )
    assert all(low == high for _, low, high in rows)
    return sorted(int(str(low)) for _, low, _ in rows)


def test_two_people_assigned_at_once_get_two_numbers(api: ApiAs, database: str) -> None:
    r = review(api, database, reviewers=("first",))

    def statement(*who: str) -> str:
        people = ", ".join(f"'{r.people[each].user_id}'" for each in who)
        return INSERTED.format(slide=r.slide, task=r.task, people=people)

    asyncio.run(
        lock_waits(
            database, statement("second"), lambda: owner(database, statement("third", "viewer"))
        )
    )
    assert numbers(database, r.task) == [1, 2, 3, 4]
