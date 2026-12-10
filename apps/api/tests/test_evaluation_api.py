from typing import Any

import pytest
from db_support import ApiAs
from submit_support import submitted as finished_submit
from test_decision_styles import ai_says_tumor, answer, task_of
from test_reviewed_layer import Review, review

pytestmark = pytest.mark.db

SMALL_SQUARE = {"type": "Polygon", "coordinates": [[[0, 0], [50, 0], [50, 50], [0, 50], [0, 0]]]}
FAR_REGION = {
    "type": "Polygon",
    "coordinates": [[[300, 0], [400, 0], [400, 50], [300, 50], [300, 0]]],
}


def put(api: ApiAs, r: Review, who: str, path: str, body: dict[str, Any]) -> None:
    response = api(r.people[who]).put(f"{r.base}/{path}", json=body)
    assert response.status_code == 200, response.text


def scenario(api: ApiAs, database: str) -> Review:
    r = review(api, database)
    tumor = str(r.tumor)
    wrong = {"value": "disagree", "reasons": ["wrong_class"], "reason_class_id": tumor}
    for object_id, body in {
        "T1": {"value": "agree"},
        "T2": {"value": "disagree", "reasons": ["boundary_off"]},
        "C1": {"value": "agree"},
        "C2": wrong,
    }.items():
        put(api, r, "first", f"decisions/{object_id}", body)
    for object_id, body in {
        "T1": {"value": "agree"},
        "T2": {"value": "disagree", "reasons": ["not_class"]},
        "C1": {"value": "disagree", "reasons": ["not_a_cell"]},
        "C2": wrong,
    }.items():
        put(api, r, "second", f"decisions/{object_id}", body)
    put(api, r, "first", "edits/T1", {"geometry": SMALL_SQUARE})
    added = api(r.people["first"]).post(
        f"{r.base}/added", json={"kind": "region", "geometry": FAR_REGION, "class_id": tumor}
    )
    assert added.status_code == 201, added.text
    put(api, r, "first", "opinion", {"answers": {"acceptable": 4, "main_error": "Boundaries"}})
    put(api, r, "second", "opinion", {"answers": {"acceptable": 2}})
    for who in ("first", "second"):
        assert finished_submit(api(r.people[who]), f"{r.base}").status_code == 200
    decided = api(r.people["owner"]).put(
        f"/api/review-tasks/{r.task}/disagreements/{r.slide}/C1",
        json={"answer": "disagree"},
    )
    assert decided.status_code == 200, decided.text
    return r


def test_the_evaluation_matches_the_hand_computed_task(api: ApiAs, database: str) -> None:
    r = scenario(api, database)
    response = api(r.people["owner"]).get(f"/api/review-tasks/{r.task}/evaluation")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["ai_result"] is True
    task_detail = api(r.people["owner"]).get(f"/api/review-tasks/{r.task}").json()
    assert task_detail["drawn"] is False
    by_class = {(item["kind"], item["class_name"]): item for item in body["classes"]}
    regions = by_class[("region", "unclassified")]
    assert (regions["true_positives"], regions["false_positives"], regions["false_negatives"]) == (
        1,
        1,
        0,
    )
    assert regions["precision"]["value"] == 0.5
    assert (regions["precision"]["numerator"], regions["precision"]["denominator"]) == (1, 2)
    assert regions["precision"]["interval"] == {
        "low": pytest.approx(0.094531, abs=1e-6),
        "high": pytest.approx(0.905469, abs=1e-6),
    }
    assert regions["f1"] == pytest.approx(2 / 3)
    assert regions["f1_interval"] is None
    tumor_sensitivity = by_class[("region", "Tumor")]["sensitivity"]
    assert (
        tumor_sensitivity["value"],
        tumor_sensitivity["numerator"],
        tumor_sensitivity["denominator"],
    ) == (0.0, 0, 1)
    assert tumor_sensitivity["interval"] == {
        "low": pytest.approx(0.0, abs=1e-6),
        "high": pytest.approx(0.793451, abs=1e-6),
    }
    cells = by_class[("cell", "unclassified")]
    assert (cells["false_positives"], cells["precision"]["value"]) == (2, 0.0)
    assert by_class[("cell", "Tumor")]["false_negatives"] == 1
    assert body["dice"]["unclassified"]["value"] == pytest.approx(0.4)
    assert body["dice"]["Tumor"]["value"] == 0.0
    ((pair),) = body["kappa"]
    assert (pair["value"], pair["objects"]) == (pytest.approx(0.5), 4)
    assert body["mean_kappa"] == pytest.approx(0.5)
    assert body["fleiss_kappa"] is None
    assert body["krippendorff_alpha"] == pytest.approx(8 / 15)
    assert (body["weighted_kappa"], body["mean_weighted_kappa"]) == ([], None)
    assert body["certainty_alpha"] is None
    assert (body["bootstrap_seed"], body["bootstrap_resamples"]) == (42, 2000)
    assert (
        body["cell_agreement_with_ai"]["value"],
        body["cell_agreement_with_ai"]["numerator"],
        body["cell_agreement_with_ai"]["denominator"],
    ) == (0.0, 0, 2)
    assert body["cell_agreement_with_ai"]["interval"] == {
        "low": pytest.approx(0.0, abs=1e-6),
        "high": pytest.approx(0.657620, abs=1e-6),
    }
    assert body["cell_agreement_between_reviewers"]["interval"] is not None
    assert body["cell_agreement_between_reviewers"]["numerator"] == 1
    assert body["reasons"] == [
        ["wrong_class", 2],
        ["boundary_off", 1],
        ["not_a_cell", 1],
        ["not_class", 1],
    ]
    opinions = {item["key"]: item for item in body["opinions"]}
    assert (opinions["acceptable"]["mean"], opinions["acceptable"]["count"]) == (3.0, 2)
    assert opinions["main_error"]["counts"] == {"Boundaries": 1}
    assert (opinions["acceptable"]["alpha"], opinions["main_error"]["alpha"]) == (0.0, None)


def test_reviewers_and_other_workspaces_do_not_see_the_evaluation(
    api: ApiAs, database: str
) -> None:
    r = scenario(api, database)
    path = f"/api/review-tasks/{r.task}/evaluation"
    hidden = api(r.people["first"]).get(path)
    assert (hidden.status_code, hidden.json()["code"]) == (403, "evaluation-hidden")
    assert api(r.people["viewer"]).get(path).status_code == 200
    other = review(api, database)
    assert api(other.people["owner"]).get(path).status_code == 404


def test_a_certainty_task_counts_three_ways_and_keeps_the_raw_spread(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    task = task_of(api, r, None)
    given = {"first": {"T1": "5", "T2": "3", "C1": "1"}, "second": {"T1": "4", "T2": "2"}}
    for who, answers in given.items():
        for object_id, key in answers.items():
            saved = answer(api, r, task, object_id, {"answer": key}, who)
            assert saved.status_code == 200, saved.text
    found = api(r.people["owner"]).get(f"/api/review-tasks/{task}/evaluation").json()
    assert found["decisions"] == {
        "style": "certainty",
        "counts_as": ["disagree", "disagree", "unsure", "agree", "agree"],
        "counted": {"agree": 2, "disagree": 2, "unsure": 1},
        "answers": {"1": 1, "2": 1, "3": 1, "4": 1, "5": 1},
    }
    regions = next(item for item in found["overall"] if item["kind"] == "region")
    assert (regions["true_positives"], regions["unsure"], regions["undecided"]) == (1, 0, 1)
    ((pair),) = found["weighted_kappa"]
    assert (pair["value"], pair["objects"]) == (pytest.approx(2 / 3), 2)
    assert found["mean_weighted_kappa"] == pytest.approx(2 / 3)
    assert found["certainty_alpha"] == pytest.approx(0.7)


def test_a_class_answer_retypes_the_object_and_undecided_objects_still_count(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    stroma = ai_says_tumor(database, r)
    task = task_of(api, r, {"style": "blind"})
    saved = answer(api, r, task, "T1", {"answer": "class", "answer_class_id": str(stroma)})
    assert saved.status_code == 200, saved.text
    found = api(r.people["owner"]).get(f"/api/review-tasks/{task}/evaluation").json()
    by_class = {(item["kind"], item["class_name"]): item for item in found["classes"]}
    assert by_class[("region", "Tumor")]["false_positives"] == 1
    assert by_class[("region", "Stroma")]["false_negatives"] == 1
    assert by_class[("region", "unclassified")]["undecided"] == 1
    regions = next(item for item in found["overall"] if item["kind"] == "region")
    assert (regions["false_positives"], regions["undecided"]) == (1, 1)
