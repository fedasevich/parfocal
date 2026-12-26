from typing import Any

import pytest
from db_support import ApiAs
from edit_support import Latest
from hand_case_support import good
from submit_support import submitted
from test_outline_disagreements import home_open, queue, rectangle
from test_reviewed_layer import Review, review
from workspace_support import owner

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

BOTH = rectangle(0, 0, 210, 50)
HALVES = [{"geometry": rectangle(0, 0, 50, 50)}, {"geometry": rectangle(50, 0, 50, 50)}]


def merge(api: ApiAs, r: Review, who: str, geometry: dict[str, Any] = BOTH) -> None:
    body = {"objects": ["T1", "T2"], "geometry": geometry}
    good(Latest(api(r.people[who])).post(f"{r.base}/merges", json=body), 201)


def split(api: ApiAs, r: Review, who: str) -> None:
    good(Latest(api(r.people[who])).post(f"{r.base}/edits/T1/split", json={"parts": HALVES}), 201)


def answered(api: ApiAs, r: Review, reviewers: tuple[str, ...] = ("first", "second")) -> None:
    for who in reviewers:
        for name in ("T1", "T2"):
            good(api(r.people[who]).put(f"{r.base}/decisions/{name}", json={"value": "agree"}))
        good(submitted(api(r.people[who]), r.base))


def final_regions(api: ApiAs, database: str, r: Review) -> dict[int, tuple[str, float | None]]:
    good(api(r.people["owner"]).post(f"/api/review-tasks/{r.task}/sign-off"))
    rows = owner(
        database,
        "SELECT (entry->>'number')::int, entry->>'state', "
        "ST_Area(ST_GeomFromGeoJSON(NULLIF(entry->'geometry', 'null'::jsonb))) "
        "FROM final_layers, jsonb_array_elements(objects::jsonb) entry "
        f"WHERE slide_id = '{r.slide}' AND entry->>'kind' = 'region'",
    )
    return {int(str(number)): (str(state), area) for number, state, area in rows}  # type: ignore[misc]


def test_a_merge_by_one_reviewer_asks_one_question(api: ApiAs, database: str) -> None:
    r = review(api, database)
    merge(api, r, "first")
    answered(api, r)
    [item] = queue(api, r)
    first = str(r.people["first"].user_id)
    assert (item["object"], item["why"]) == ("T1", "outlines-differ")
    assert item["regrouped"] == [{"user_id": first, "merged_with": ["T2"], "parts": 0}]
    assert [entry["user_id"] for entry in item["outlines"]] == [first]
    assert home_open(api, r) == 1
    head = api(r.people["owner"])
    task = f"/api/review-tasks/{r.task}"
    [row] = good(head.get(f"{task}/disagreement-queue")).json()["rows"]
    assert (row["tag"], row["outline_differs"], row["regrouped"]) == (
        "outline",
        True,
        item["regrouped"],
    )
    refused = head.post(f"{task}/sign-off")
    assert (refused.status_code, refused.json()["code"]) == (409, "disagreements-open")


@pytest.mark.parametrize("apart", [False, True])
def test_the_answer_decides_whether_merged_regions_stay_apart(
    api: ApiAs, database: str, apart: bool
) -> None:
    r = review(api, database)
    merge(api, r, "first")
    answered(api, r)
    head = api(r.people["owner"])
    task = f"/api/review-tasks/{r.task}"
    if apart:
        settled = head.put(f"{task}/disagreement-queue/{r.slide}/T1/outline", json={"ai": True})
        assert good(settled).json()["settled_outline"]["from_user_id"] is None
    good(head.put(f"{task}/disagreements/{r.slide}/T1", json={"answer": "agree"}))
    assert home_open(api, r) == 0
    exported = good(head.get(f"{r.base}/export", params={"consensus": True})).json()["features"]
    names = {item["properties"]["parfocal"]["id"] for item in exported}
    assert names == ({"T1", "T2"} if apart else {"T1"})
    dice = good(head.get(f"{task}/evaluation")).json()["overall_dice"]["value"]
    assert dice == pytest.approx(1 if apart else 2 * 10000 / (10000 + 10500))
    assert final_regions(api, database, r) == (
        {1: ("edited", 5000), 2: ("confirmed", None)}
        if apart
        else {1: ("edited", 10500), 2: ("merged", None)}
    )


@pytest.mark.parametrize("change", [merge, split])
def test_the_same_change_by_everyone_is_no_question(api: ApiAs, database: str, change: Any) -> None:
    r = review(api, database)
    change(api, r, "first")
    change(api, r, "second")
    answered(api, r)
    assert queue(api, r) == []
    assert home_open(api, r) == 0


def test_a_lone_reviewer_is_not_asked_about_their_own_merge(api: ApiAs, database: str) -> None:
    r = review(api, database, reviewers=("first",))
    merge(api, r, "first")
    answered(api, r, ("first",))
    assert queue(api, r) == []


def test_only_a_merged_or_split_region_can_go_back_to_the_ai_outline(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    far = {"geometry": rectangle(0, 0, 20, 50)}
    good(Latest(api(r.people["first"])).put(f"{r.base}/edits/T1", json=far))
    answered(api, r)
    [item] = queue(api, r)
    assert item["regrouped"] == []
    refused = api(r.people["owner"]).put(
        f"/api/review-tasks/{r.task}/disagreement-queue/{r.slide}/T1/outline", json={"ai": True}
    )
    assert (refused.status_code, refused.json()["code"]) == (400, "not-a-reviewer-outline")


def test_the_adjudicator_sees_the_merge_under_a_letter(api: ApiAs, database: str) -> None:
    r = review(api, database)
    merge(api, r, "first")
    answered(api, r)
    head = api(r.people["owner"])
    task = f"/api/review-tasks/{r.task}"
    good(
        head.post(
            f"{task}/disagreements/adjudications",
            json={
                "adjudicator_user_id": str(r.people["third"].user_id),
                "objects": [{"slide_id": str(r.slide), "object": "T1"}],
            },
        ),
        201,
    )
    third = api(r.people["third"])
    [item] = good(third.get(f"{task}/adjudication")).json()["objects"]
    [made] = item["regrouped"]
    assert (made["merged_with"], made["parts"]) == (["T2"], 0)
    assert made["reviewer"] in {"A", "B"}
    assert str(r.people["first"].user_id) not in str(item)
    settled = third.put(f"{task}/adjudication/{r.slide}/T1/outline", json={"ai": True})
    assert good(settled).json()["settled_outline"]["from_reviewer"] is None


def test_the_parts_of_a_split_come_with_their_own_holes(api: ApiAs, database: str) -> None:
    r = review(api, database)
    hole = [[60, 10], [80, 10], [80, 30], [60, 30], [60, 10]]
    holed = {
        "type": "Polygon",
        "coordinates": [*rectangle(50, 0, 50, 50)["coordinates"], hole],
    }
    parts = [HALVES[0], {"geometry": holed}]
    first = api(r.people["first"])
    good(Latest(first).post(f"{r.base}/edits/T1/split", json={"parts": parts}), 201)
    answered(api, r)
    [item] = queue(api, r)
    [shown] = [entry for entry in item["outlines"] if entry["parts"]]
    assert len(shown["parts"]) == 2
    plain, kept = shown["whole_parts"]
    assert plain is None
    assert [len(ring) for ring in kept["coordinates"]] == [5, 5]
    settled = api(r.people["owner"]).put(
        f"/api/review-tasks/{r.task}/disagreement-queue/{r.slide}/T1/outline",
        json={"from_user_id": str(r.people["first"].user_id)},
    )
    [bare, again] = good(settled).json()["settled_outline"]["whole_parts"]
    assert bare is None
    assert [len(ring) for ring in again["coordinates"]] == [5, 5]
