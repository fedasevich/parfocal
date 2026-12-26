import io
import json
import zipfile
from itertools import pairwise
from types import SimpleNamespace
from typing import Any, cast

import pytest
from db_support import ApiAs
from edit_support import Latest
from hand_case_support import good
from submit_support import submitted
from test_outline_disagreements import home_open, queue, rectangle
from test_regrouped_regions import HALVES, answered, merge
from test_reviewed_layer import Review
from test_reviewed_layer import review as reviewed
from test_training_examples import Called, captured
from workspace_support import owner

from parfocal_ingest.patch_export import labelled_of

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

THIRDS = [{"geometry": rectangle(0, 0, 20, 50)}, {"geometry": rectangle(20, 0, 80, 50)}]
SWAPPED = [HALVES[1], HALVES[0]]


def review(api: ApiAs, database: str, reviewers: tuple[str, ...] = ("first", "second")) -> Review:
    r = reviewed(api, database, reviewers=reviewers)
    owner(
        database,
        "UPDATE result_objects SET geometry = ST_MakeEnvelope(110, 0, 210, 50, 0) "
        f"WHERE result_set_id = '{r.result_set}' AND kind = 'region' AND number = 2 RETURNING 1",
    )
    return r


def split(api: ApiAs, r: Review, who: str, parts: list[dict[str, Any]], name: str = "T1") -> None:
    body = {"parts": parts}
    good(Latest(api(r.people[who])).post(f"{r.base}/edits/{name}/split", json=body), 201)


def task_of(r: Review) -> str:
    return f"/api/review-tasks/{r.task}"


def sign(api: ApiAs, r: Review) -> None:
    good(api(r.people["owner"]).post(f"{task_of(r)}/sign-off"))


def layer(database: str, r: Review) -> dict[str, tuple[str, float | None]]:
    rows = owner(
        database,
        "SELECT (entry->>'number') || (entry->>'split'), entry->>'state', "
        "ST_Area(ST_GeomFromGeoJSON(NULLIF(entry->'geometry', 'null'::jsonb))) "
        "FROM final_layers l, jsonb_array_elements(objects::jsonb) entry "
        f"WHERE slide_id = '{r.slide}' AND entry->>'kind' = 'region' "
        "AND build = (SELECT max(build) FROM final_layers m WHERE m.task_id = l.task_id)",
    )
    return {str(name): (str(state), area) for name, state, area in rows}  # type: ignore[misc]


def exported(api: ApiAs, r: Review) -> dict[str, float]:
    found = good(api(r.people["owner"]).get(f"{r.base}/export", params={"consensus": True})).json()[
        "features"
    ]
    return {item["id"]: area(item["geometry"]) for item in found if item["id"].startswith("T")}


def area(geometry: dict[str, Any]) -> float:
    ring = geometry["coordinates"][0]
    pairs = pairwise(ring)
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in pairs)) / 2


def dice(api: ApiAs, r: Review) -> float:
    found = good(api(r.people["owner"]).get(f"{task_of(r)}/evaluation")).json()
    return found["overall_dice"]["value"]


def dataset(api: ApiAs, r: Review) -> dict[str, dict[str, Any]]:
    answer = good(api(r.people["owner"]).get(f"{task_of(r)}/training-dataset"))
    with zipfile.ZipFile(io.BytesIO(answer.content)) as archive:
        name = next(n for n in archive.namelist() if n.endswith(f"{r.slide}.geojson"))
        features = json.loads(archive.read(name))["features"]
    return {f["properties"]["name"]: f for f in features if f["properties"]["name"][0] == "T"}


def settle(api: ApiAs, r: Review, body: dict[str, Any]) -> dict[str, Any]:
    path = f"{task_of(r)}/disagreement-queue/{r.slide}/T1/outline"
    return good(api(r.people["owner"]).put(path, json=body)).json()


def decide(api: ApiAs, r: Review, answer: str = "agree") -> None:
    path = f"{task_of(r)}/disagreements/{r.slide}/T1"
    good(api(r.people["owner"]).put(path, json={"answer": answer}))


def test_the_parts_of_a_lone_reviewer_are_the_answer_everywhere(api: ApiAs, database: str) -> None:
    r = review(api, database, reviewers=("first",))
    split(api, r, "first", HALVES)
    good(
        Latest(api(r.people["first"])).put(
            f"{r.base}/edits/T1a", json={"geometry": rectangle(0, 0, 40, 50)}
        )
    )
    answered(api, r, ("first",))
    assert queue(api, r) == []
    assert dice(api, r) == pytest.approx(2 * 9500 / (10000 + 9500))
    assert exported(api, r) == {"T1a": 2000, "T1b": 2500, "T2": 5000}
    sign(api, r)
    assert layer(database, r) == {
        "1": ("split", None),
        "1a": ("edited", 2000),
        "1b": ("edited", 2500),
        "2": ("confirmed", None),
    }
    first = dataset(api, r)
    assert {name: area(f["geometry"]) for name, f in first.items()} == exported(api, r)
    assert {f["properties"]["parfocal"]["source"] for f in first.values()} == {"T1", "T2"}
    good(api(r.people["owner"]).post(f"{task_of(r)}/final-layer"))
    again = dataset(api, r)
    assert {name: f["id"] for name, f in again.items()} == {n: f["id"] for n, f in first.items()}
    assert len({f["id"] for f in first.values()}) == 3
    for feature in first.values():
        feature["properties"]["parfocal"]["class_key"] = 1
    cut, uncut = labelled_of(list(first.values()))
    assert sorted(piece.geometry.area for piece in cut) == [2000, 2500, 5000]
    assert not any(vars(uncut).values())
    example = captured(database, cast(Called, SimpleNamespace(r=r)))[1]
    assert example.geometry is not None
    assert example.geometry["type"] == "MultiPolygon"


def test_the_same_split_by_two_reviewers_is_no_question(api: ApiAs, database: str) -> None:
    r = review(api, database)
    split(api, r, "first", HALVES)
    split(api, r, "second", SWAPPED)
    answered(api, r)
    assert queue(api, r) == []
    assert home_open(api, r) == 0
    sign(api, r)
    assert set(layer(database, r)) == {"1", "1a", "1b", "2"}


@pytest.mark.parametrize(
    ("pick", "parts"),
    [("first", {"T1a": 2500, "T1b": 2500}), ("second", {"T1a": 1000, "T1b": 4000}), (None, {})],
)
def test_the_queue_picks_whose_parts_win(
    api: ApiAs, database: str, pick: str | None, parts: dict[str, float]
) -> None:
    r = review(api, database)
    split(api, r, "first", HALVES)
    split(api, r, "second", THIRDS)
    answered(api, r)
    [item] = queue(api, r)
    assert (item["object"], item["why"]) == ("T1", "outlines-differ")
    assert {len(entry["parts"]) for entry in item["outlines"]} == {2}
    assert home_open(api, r) == 1
    if pick is None:
        assert settle(api, r, {"ai": True})["settled_outline"]["parts"] == []
    else:
        picked = str(r.people[pick].user_id)
        row = settle(api, r, {"from_user_id": picked})
        assert row["settled_outline"]["from_user_id"] == picked
        assert len(row["settled_outline"]["parts"]) == 2
    decide(api, r)
    assert exported(api, r) == (parts or {"T1": 5000}) | {"T2": 5000}
    assert dice(api, r) == pytest.approx(1)
    sign(api, r)
    signed = {name.removeprefix("T"): ("edited", size) for name, size in parts.items()}
    assert layer(database, r) == (
        {"1": ("split", None), **signed} if signed else {"1": ("edited", 5000)}
    ) | {"2": ("confirmed", None)}
    assert {n: area(f["geometry"]) for n, f in dataset(api, r).items()} == exported(api, r)


def test_a_part_with_another_class_is_a_question_and_counts_there(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    [(stroma,)] = owner(
        database,
        "SELECT c.id FROM project_classes c JOIN review_tasks t ON t.project_id = c.project_id "
        f"WHERE t.id = '{r.task}' AND c.id NOT IN (SELECT class_id FROM result_set_classes "
        "WHERE class_id IS NOT NULL) ORDER BY c.key LIMIT 1",
    )
    typed = [HALVES[0], {**HALVES[1], "class_id": str(stroma)}]
    split(api, r, "first", HALVES)
    split(api, r, "second", typed)
    answered(api, r)
    assert [item["object"] for item in queue(api, r)] == ["T1"]
    before = good(api(r.people["owner"]).get(f"{task_of(r)}/evaluation")).json()["dice"]
    settle(api, r, {"from_user_id": str(r.people["second"].user_id)})
    decide(api, r)
    after = good(api(r.people["owner"]).get(f"{task_of(r)}/evaluation")).json()["dice"]
    assert len(after) == len(before) + 1
    assert 0 in {found["value"] for found in after.values()}


def test_a_rejected_parent_takes_its_parts_with_it(api: ApiAs, database: str) -> None:
    r = review(api, database)
    split(api, r, "first", HALVES)
    answered(api, r)
    settle(api, r, {"from_user_id": str(r.people["first"].user_id)})
    decide(api, r, "disagree")
    assert exported(api, r) == {"T2": 5000}
    sign(api, r)
    assert layer(database, r) == {"1": ("rejected", None), "2": ("confirmed", None)}


def test_deleted_undone_and_merged_parts(api: ApiAs, database: str) -> None:
    r = review(api, database, reviewers=("first",))
    split(api, r, "first", HALVES)
    good(Latest(api(r.people["first"])).put(f"{r.base}/edits/T1b", json={"deleted": True}))
    for name in ("T1", "T2"):
        good(api(r.people["first"]).put(f"{r.base}/decisions/{name}", json={"value": "agree"}))
    assert exported(api, r) == {"T1a": 2500, "T2": 5000}
    good(Latest(api(r.people["first"])).put(f"{r.base}/edits/T1a", json={"deleted": True}))
    assert exported(api, r) == {"T1": 5000, "T2": 5000}
    assert Latest(api(r.people["first"])).delete(f"{r.base}/edits/T1").status_code == 200
    assert exported(api, r) == {"T1": 5000, "T2": 5000}
    split(api, r, "first", HALVES)
    body = {"objects": ["T1b", "T2"], "geometry": rectangle(50, 0, 160, 50)}
    good(Latest(api(r.people["first"])).post(f"{r.base}/merges", json=body), 201)
    assert exported(api, r) == {"T1a": 2500, "T1b": 8000}
    good(submitted(api(r.people["first"]), r.base))
    sign(api, r)
    assert layer(database, r)["2"] == ("merged", None)


def test_a_settled_split_keeps_what_the_owner_saw(api: ApiAs, database: str) -> None:
    r = review(api, database)
    split(api, r, "first", HALVES)
    answered(api, r)
    settle(api, r, {"from_user_id": str(r.people["first"].user_id)})
    decide(api, r)
    sign(api, r)
    signed = good(api(r.people["owner"]).get(f"{task_of(r)}/evaluation")).json()
    good(api(r.people["owner"]).post(f"{task_of(r)}/reopen", json={"reason": "Look again"}))
    owner(
        database,
        "UPDATE review_edits SET geometry = ST_Scale(geometry, 0.5, 0.5) "
        f"WHERE task_id = '{r.task}' AND split = 'a' RETURNING 1",
    )
    assert exported(api, r) == {"T1a": 2500, "T1b": 2500, "T2": 5000}
    past = good(api(r.people["owner"]).get(f"{task_of(r)}/evaluation-versions/1")).json()
    assert past["overall_dice"] == signed["overall_dice"]


def test_a_part_merged_into_a_region_kept_apart_comes_back(api: ApiAs, database: str) -> None:
    r = review(api, database)
    merge(api, r, "first")
    good(Latest(api(r.people["first"])).delete(f"{r.base}/edits/T1"))
    far = [{"geometry": rectangle(110, 0, 50, 50)}, {"geometry": rectangle(160, 0, 50, 50)}]
    split(api, r, "first", far, "T2")
    body = {"objects": ["T1", "T2a"], "geometry": rectangle(0, 0, 160, 50)}
    good(Latest(api(r.people["first"])).post(f"{r.base}/merges", json=body), 201)
    answered(api, r)
    assert [item["object"] for item in queue(api, r)] == ["T1", "T2"]
    decide(api, r)
    assert exported(api, r) == {"T1": 8000, "T2b": 2500}
    settle(api, r, {"ai": True})
    assert exported(api, r) == {"T1": 5000, "T2a": 2500, "T2b": 2500}


def test_the_adjudicator_settles_a_split_under_a_letter(api: ApiAs, database: str) -> None:
    r = review(api, database)
    split(api, r, "first", HALVES)
    split(api, r, "second", THIRDS)
    answered(api, r)
    sent = {
        "adjudicator_user_id": str(r.people["third"].user_id),
        "objects": [{"slide_id": str(r.slide), "object": "T1"}],
    }
    good(api(r.people["owner"]).post(f"{task_of(r)}/disagreements/adjudications", json=sent), 201)
    third = api(r.people["third"])
    [item] = good(third.get(f"{task_of(r)}/adjudication")).json()["objects"]
    assert [(o["reviewer"], len(o["parts"])) for o in item["outlines"]] == [("A", 2), ("B", 2)]
    assert not any(str(r.people[who].user_id) in str(item) for who in ("first", "second"))
    path = f"{task_of(r)}/adjudication/{r.slide}/T1"
    settled = good(third.put(f"{path}/outline", json={"reviewer": "B"})).json()["settled_outline"]
    assert (settled["from_reviewer"], len(settled["parts"])) == ("B", 2)
    good(third.post(path, json={"raw": "agree"}))
    assert exported(api, r)["T1a"] in (1000, 2500)
