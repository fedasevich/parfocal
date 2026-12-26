import json
import uuid
from typing import Any

import pytest
from db_support import ApiAs
from order_support import run_orders
from storage_support import with_store
from submit_support import submitted as finished_submit
from test_blinding import SURE, Study, ok, study
from test_blinding_sweep import changed, everything_shown_to
from test_result_chunks import ring
from workspace_support import owner

from parfocal_api.tables import DecisionStyle
from parfocal_common.cell_chunks import UNCLASSIFIED, decode, without_scores
from parfocal_common.chunk_store import Cell, build_cells, write_cells
from parfocal_common.result_store import ObjectResultStore

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

STYLES = [DecisionStyle.YES_NO.value, DecisionStyle.BLIND.value]
PLACES = {1: (100, 100), 2: (300, 100), 3: (500, 500), 4: (700, 700), 5: (900, 900)}


def quietly(database: str, *statements: str) -> None:
    body = "; ".join(statements)
    owner(
        database,
        f"DO $$ BEGIN SET LOCAL session_replication_role = replica; {body}; END $$",
    )


def write_files(s: Study, tenant: uuid.UUID, tumor: int) -> list[Any]:
    cells = [
        Cell(
            number,
            ring(*at),
            tumor if number % 2 else 1 - tumor,
            40 + number + 60 * tumor,
            probs=[200, 55] if tumor else [55, 200],
            alt_class=1 - tumor,
        )
        for number, at in PLACES.items()
    ]
    built = build_cells(tenant, s.slide, s.result_set, cells, 2)

    with_store(lambda store: write_cells(ObjectResultStore(store), built))
    return list(built.entries)


def tenant_of(s: Study) -> uuid.UUID:
    return s.people["owner"].tenant_id


def classes_in(database: str, s: Study) -> dict[str, str]:
    rows = owner(database, f"SELECT name, id FROM project_classes WHERE project_id = '{s.project}'")
    return {str(name): str(class_id) for name, class_id in rows}


def blind_study(api: ApiAs, database: str, style: str, *, first_read: bool = False) -> Study:
    s = study(api, database, blinded=False, hidden=first_read, style=style)
    tenant = tenant_of(s)
    owner(
        database,
        "INSERT INTO project_classes (tenant_id, project_id, name, key, colour) "
        f"VALUES ('{tenant}', '{s.project}', 'Stroma', 2, '#112233')",
    )
    named = classes_in(database, s)
    (tumor,) = [class_id for name, class_id in named.items() if name != "Stroma"]
    entries = write_files(s, tenant, 0)
    quietly(
        database,
        *(
            "INSERT INTO result_set_classes (tenant_id, project_id, result_set_id, position, "
            f"source_name, class_id, object_count) VALUES ('{tenant}', '{s.project}', "
            f"'{s.result_set}', {position}, '{name}', '{class_id}', {5 - 2 * position})"
            for position, (name, class_id) in enumerate(
                [("tumor", tumor), ("stroma", named["Stroma"])]
            )
        ),
        "UPDATE result_objects SET class_index = number - 1, "
        f"probabilities = ARRAY[200, 55] WHERE result_set_id = '{s.result_set}'",
        *(
            "INSERT INTO result_chunks (tenant_id, result_set_id, chunk, x, y, width, height, "
            f"cell_count, vertex_count, object_key) VALUES ('{tenant}', '{s.result_set}', "
            f"{entry.chunk}, {entry.x}, {entry.y}, {entry.width}, {entry.height}, "
            f"{entry.cell_count}, {entry.vertex_count}, '{entry.object_key}')"
            for entry in entries
        ),
    )
    run_orders(database, tenant)
    return s


def pressed(database: str, s: Study, style: str, name: str = "Stroma") -> dict[str, Any]:
    if style != "blind":
        return dict(SURE[style])
    return {"answer": "class", "answer_class_id": classes_in(database, s)[name]}


def work_of_the_first(api: ApiAs, database: str, s: Study, style: str) -> None:
    first = api(s.people["first"])
    given = pressed(database, s, style)
    ok(first.put(f"{s.base}/decisions/T1", json={**given, "note": "Looked twice"}))
    ok(first.put(f"{s.base}/decisions/C1", json=given))
    ok(first.put(f"{s.base}/skips/C2", json={}))
    ok(first.put(f"{s.base}/edits/C3", json={"class_id": classes_in(database, s)["Stroma"]}))


def as_if_the_ai_had_said_otherwise(database: str, s: Study) -> None:
    write_files(s, tenant_of(s), 1)
    flipped = "(CASE value WHEN 'agree' THEN 'disagree' ELSE 'agree' END)"
    quietly(
        database,
        "UPDATE result_objects SET class_index = 1 - class_index, score = 7, "
        f"probabilities = ARRAY[3, 252] WHERE result_set_id = '{s.result_set}'",
        "UPDATE result_set_classes SET object_count = 8 - object_count "
        f"WHERE result_set_id = '{s.result_set}'",
        f"UPDATE review_decisions SET value = {flipped}, ai_score = 7, ai_class_id = NULL "
        f"WHERE task_id = '{s.task}'",
        f"UPDATE review_skips SET ai_score = 7, ai_class_id = NULL WHERE task_id = '{s.task}'",
    )


@pytest.mark.parametrize("style", STYLES)
def test_nothing_shown_before_the_submit_depends_on_the_claim_the_task_hides(
    api: ApiAs, database: str, style: str
) -> None:
    s = blind_study(api, database, style)
    work_of_the_first(api, database, s, style)
    before = everything_shown_to(api, s, "first")
    whole_before = everything_shown_to(api, s, "owner")
    objects = ok(api(s.people["first"]).get(f"{s.base}/objects")).json()
    assert {item["object"] for item in objects["objects"]} == {"T1", "T2"}
    as_if_the_ai_had_said_otherwise(database, s)
    assert changed(before, everything_shown_to(api, s, "first")) == set()
    assert objects["claim_hidden"] is True
    told_to_the_owner = changed(whole_before, everything_shown_to(api, s, "owner"))
    assert {"listReviewObjects", "getCellChunk", "getSlideResultStats"} <= told_to_the_owner


@pytest.mark.parametrize("style", STYLES)
def test_everything_is_there_after_the_submit_and_after_a_reopen(
    api: ApiAs, database: str, style: str
) -> None:
    s = blind_study(api, database, style)
    work_of_the_first(api, database, s, style)
    first = api(s.people["first"])
    before = everything_shown_to(api, s, "first")
    ok(first.put(f"{s.base}/decisions/T2", json=pressed(database, s, style)))
    ok(finished_submit(first, s.base))
    for reopened in (False, True):
        if reopened:
            ok(api(s.people["first"]).post(f"{s.base}/reopen"))
        after = everything_shown_to(api, s, "first")
        assert {
            "listReviewObjects",
            "listDecisions",
            "listDecisionNotes",
            "listSkips",
            "getResultSet",
            "getCellChunk",
            "getCellSummary",
            "listResultSetRegions",
            "getSlideResultStats",
            "downloadResultSet",
            "getRegionMeasurements",
            "exportReviewedLayer",
            "listReviewEditHistory",
            "getMyTrackRecord",
            "getMyHome",
        } <= changed(before, after)
        objects = json.loads(after["listReviewObjects"][1])
        assert objects["claim_hidden"] is False
        assert all(item["class_name"] and item["score"] for item in objects["objects"])
        assert {item["value"] for item in json.loads(after["listDecisions"][1])} <= {
            "agree",
            "disagree",
        }


@pytest.mark.parametrize("style", STYLES)
def test_an_answer_to_a_save_is_the_same_whatever_the_ai_said(
    api: ApiAs, database: str, style: str
) -> None:
    s = blind_study(api, database, style)
    given = pressed(database, s, style)

    def saved() -> list[Any]:
        first = api(s.people["first"])
        batch = {"decisions": [{"object": code, **given} for code in ("T2", "C4", "C5")]}
        answers = [
            ok(first.put(f"{s.base}/decisions/T1", json=given)).json(),
            ok(first.put(f"{s.base}/decisions/C1", json=given)).json(),
            ok(first.put(f"{s.base}/skips/C2", json={})).json(),
            *ok(first.post(f"{s.base}/decisions/batch", json=batch)).json(),
        ]
        ok(first.post(f"{s.base}/decisions/batch-clear", json={"objects": ["T2", "C4", "C5"]}))
        return [{**answer, "updated_at": None} for answer in answers]

    answers = saved()
    assert all(item.get("value") is None and item["ai_class_id"] is None for item in answers)
    assert all(item["ai_score"] is None for item in answers)
    kept = owner(
        database,
        "SELECT ai_class_id IS NOT NULL AND ai_score IS NOT NULL FROM review_decisions "
        f"WHERE task_id = '{s.task}' AND user_id = '{s.user('first')}'",
    )
    assert {row[0] for row in kept} == {True}
    as_if_the_ai_had_said_otherwise(database, s)
    assert saved() == answers


def test_a_class_picked_blind_takes_no_reason_until_the_submit(api: ApiAs, database: str) -> None:
    s = blind_study(api, database, "blind")
    first = api(s.people["first"])
    refusals: list[Any] = []
    for name in classes_in(database, s):
        given = {**pressed(database, s, "blind", name), "reasons": ["boundary_off"]}
        answer = first.put(f"{s.base}/decisions/T1", json=given)
        refusals.append((answer.status_code, answer.json()))
    assert refusals[0][0] == 400
    assert refusals[0] == refusals[1]
    unsure = {"answer": "unsure", "reasons": ["need_ihc"]}
    saved = ok(first.put(f"{s.base}/decisions/T1", json=unsure)).json()
    assert (saved["value"], saved["reasons"]) == ("unsure", ["need_ihc"])


def test_reasons_given_earlier_outlive_a_new_note_and_stay_untold(
    api: ApiAs, database: str
) -> None:
    s = blind_study(api, database, "blind")
    first = api(s.people["first"])
    given = pressed(database, s, "blind")
    ok(first.put(f"{s.base}/decisions/T1", json=given))
    reasons = "SELECT reasons FROM review_decisions WHERE user_id = '" + s.user("first") + "'"
    quietly(
        database,
        "UPDATE review_decisions SET reasons = ARRAY['boundary_off'] "
        f"WHERE user_id = '{s.user('first')}'",
    )
    saved = ok(first.put(f"{s.base}/decisions/T1", json={**given, "note": "Again"})).json()
    assert saved["reasons"] == []
    assert owner(database, reasons)[0][0] == ["boundary_off"]


def test_the_first_read_and_the_hidden_claim_open_one_after_the_other(
    api: ApiAs, database: str
) -> None:
    s = blind_study(api, database, "blind", first_read=True)
    first = api(s.people["first"])
    path = f"{s.base}/objects"
    assert ok(first.get(path)).json()["objects"] == []
    ok(first.post(f"{s.base}/first-read"))
    shown = ok(first.get(path)).json()["objects"]
    assert shown
    assert {item["class_name"] for item in shown} == {""}


def test_an_owner_who_reviews_keeps_the_claim_and_learns_that_the_task_hides_it(
    api: ApiAs, database: str
) -> None:
    s = blind_study(api, database, "yes-no")
    owner(
        database,
        f"UPDATE project_members SET role = 'owner' WHERE user_id = '{s.user('first')}'",
    )
    first = api(s.people["first"])
    found = ok(first.get(f"{s.base}/objects")).json()
    assert found["claim_hidden"] is True
    assert all(item["class_name"] for item in found["objects"])
    saved = ok(first.put(f"{s.base}/decisions/T1", json={"answer": "yes"})).json()
    assert saved["value"] == "agree"


def test_the_personal_data_leaves_out_what_an_answer_counts_as(api: ApiAs, database: str) -> None:
    s = blind_study(api, database, "blind")
    work_of_the_first(api, database, s, "blind")
    first = api(s.people["first"])

    def values() -> set[Any]:
        found = ok(first.get("/api/me/personal-data")).json()["workspaces"][0]["records"]
        return {row["value"] for row in found["review_decisions"]}

    assert values() == {None}
    ok(finished_submit(api(s.people["first"]), s.base))
    first = api(s.people["first"])
    assert None not in values()


def test_a_task_that_shows_the_claim_waits_for_the_one_that_hides_it(
    api: ApiAs, database: str
) -> None:
    s = blind_study(api, database, "blind")
    open_task = ok(
        api(s.people["owner"]).post(
            f"/api/projects/{s.project}/review-tasks",
            json={
                "name": "Open task",
                "slide_ids": [str(s.slide)],
                "result_sets": [{"slide_id": str(s.slide), "result_set_id": str(s.result_set)}],
                "reviewer_ids": [s.user("first")],
                "split": "everyone",
                "scope": {"kind": "all-regions"},
                "blinded": False,
                "ai_hidden_first_read": False,
                "decision": {"style": "agree"},
            },
        )
    ).json()["id"]
    run_orders(database, tenant_of(s))
    base = f"/api/review-tasks/{open_task}/slides/{s.slide}"
    first = api(s.people["first"])
    found = ok(first.get(f"{base}/objects")).json()
    assert found["claim_hidden"] is True
    assert {item["class_name"] for item in found["objects"]} == {""}
    refused = first.put(f"{base}/decisions/T1", json={"value": "agree"})
    assert (refused.status_code, refused.json()["code"]) == (409, "claim-hidden-elsewhere")
    ok(finished_submit(first, s.base))
    ok(api(s.people["first"]).put(f"{base}/decisions/T1", json={"value": "agree"}))


@pytest.mark.parametrize("path", ["cell-chunks/0", "cell-summary"])
def test_a_cell_file_tells_places_and_no_classes(api: ApiAs, database: str, path: str) -> None:
    s = blind_study(api, database, "blind")
    url = f"/api/result-sets/{s.result_set}/{path}"
    seen = ok(api(s.people["first"]).get(url))
    whole = ok(api(s.people["owner"]).get(url))
    header, arrays = decode(seen.content)
    _, all_of = decode(whole.content)
    assert seen.headers["cache-control"] == "no-store"
    assert set(arrays["class"]) == {UNCLASSIFIED}
    assert len(set(all_of["class"])) == 2
    assert "probs" not in arrays
    assert not any(arrays["score"])
    assert bytes(arrays["number"]) == bytes(all_of["number"])
    assert header["classes_hidden"] is True
    for entry in header.get("chunks", []):
        assert set(entry["class_counts"]) == {0}
        assert entry["unclassified"] == entry["count"]
    assert "classes_hidden" not in decode(without_scores(whole.content))[0]


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("view-map/0/0", None),
        ("outline-types", {"outlines": [{"points": [0, 0, 9, 0, 9, 9, 0, 9]}]}),
    ],
)
def test_no_model_is_asked_for_a_class_while_the_task_hides_it(
    api: ApiAs, database: str, path: str, body: dict[str, Any] | None
) -> None:
    s = blind_study(api, database, "blind")
    answer = api(s.people["first"]).post(f"/api/slides/{s.slide}/{path}", json=body)
    assert (answer.status_code, answer.json()["code"]) == (403, "claim-hidden")


def test_the_list_of_runs_counts_no_classes_on_a_slide_that_hides_them(
    api: ApiAs, database: str
) -> None:
    s = blind_study(api, database, "blind")

    def counted(who: str) -> list[Any]:
        page = ok(api(s.people[who]).get(f"/api/ai-runs?slide_id={s.slide}")).json()
        return [item for launch in page["launches"] for item in launch["classes"]]

    assert counted("first") == []
    assert counted("owner")
    work_of_the_first(api, database, s, "blind")
    first = api(s.people["first"])
    ok(first.put(f"{s.base}/decisions/T2", json=pressed(database, s, "blind")))
    ok(finished_submit(first, s.base))
    assert counted("first") == counted("owner")
