import io
import json
import threading
import time
import uuid
from dataclasses import replace
from typing import Any

import docx
import pytest
from db_support import ApiAs
from submit_support import submitted
from test_evaluation_paper import FIXTURE, inputs_of
from test_reviewed_layer import Review, review
from workspace_support import owner

from parfocal_api.evaluation import COUNTING_RULES
from parfocal_api.evaluation_documents import docx_of
from parfocal_api.evaluation_paper import Builder, ObjectsTable, Table, paper_of
from parfocal_api.evaluation_paper_text import text_of
from parfocal_common.report_blocks import WorstObjects

db = pytest.mark.db

QUARTER = {"type": "Polygon", "coordinates": [[[0, 0], [25, 0], [25, 50], [0, 50], [0, 0]]]}
SMALL = {"type": "Polygon", "coordinates": [[[0, 0], [50, 0], [50, 50], [0, 50], [0, 0]]]}


def decide(api: ApiAs, r: Review, who: str, object_id: str, body: dict[str, Any]) -> None:
    saved = api(r.people[who]).put(f"{r.base}/decisions/{object_id}", json=body)
    assert saved.status_code == 200, saved.text


def submit(api: ApiAs, r: Review, *people: str) -> None:
    for who in people:
        done = submitted(api(r.people[who]), r.base)
        assert done.status_code == 200, done.text


def evaluation(api: ApiAs, r: Review, task: uuid.UUID | None = None) -> dict[str, Any]:
    found = api(r.people["owner"]).get(f"/api/review-tasks/{task or r.task}/evaluation")
    assert found.status_code == 200, found.text
    return dict(found.json())


def settle(api: ApiAs, r: Review, object_id: str, answer: str) -> None:
    done = api(r.people["owner"]).put(
        f"/api/review-tasks/{r.task}/disagreements/{r.slide}/{object_id}", json={"answer": answer}
    )
    assert done.status_code == 200, done.text


def test_the_worst_objects_put_each_answer_under_the_reviewer_who_gave_it() -> None:
    inputs = inputs_of(FIXTURE)
    first, second = inputs.report.reviewer_ids[:2]
    given = inputs.report.worst[0]
    late = given.answers[0].model_copy(update={"user_id": second, "raw": "disagree"})
    report = inputs.report.model_copy(
        update={
            "reviewer_ids": [first, second],
            "worst": [given.model_copy(update={"answers": [late]})],
        }
    )
    block = next(item for item in inputs.blocks if isinstance(item, WorstObjects))
    table = Builder(replace(inputs, report=report)).worst(block)[0]
    assert isinstance(table, ObjectsTable)
    assert table.rows[0][3] == ("", "disagree")


def test_two_worst_objects_with_one_id_each_name_their_slide() -> None:
    inputs = inputs_of(FIXTURE)
    given = inputs.report.worst[0]
    report = inputs.report.model_copy(
        update={
            "worst": [
                given.model_copy(update={"object": "T1", "slide_label": label})
                for label in ("A1", "B2", None)
            ]
        }
    )
    block = next(item for item in inputs.blocks if isinstance(item, WorstObjects))
    table = Builder(replace(inputs, report=report)).worst(block)[0]
    assert isinstance(table, ObjectsTable)
    assert [row[:2] for row in table.rows] == [("T1", "A1"), ("T1", "B2"), ("T1", "Not recorded")]


def test_the_word_report_names_the_slide_and_keeps_the_change_rows() -> None:
    inputs = inputs_of(FIXTURE)
    word = docx.Document(io.BytesIO(docx_of(paper_of(inputs), inputs.format)))
    rows = [[cell.text for cell in row.cells] for table in word.tables for row in table.rows]
    assert ["T4", "A1", "Tumor region", "Not sure", "Disagree"] in rows
    changed = next(row for row in rows if row[0] == "T4 on A1")
    assert changed[1].startswith("disagree changed to not sure")
    assert changed[2] == "Daniel Hruška"


def test_a_report_signed_by_no_person_still_says_it_is_signed() -> None:
    inputs = inputs_of(FIXTURE)
    report = inputs.report.model_copy(update={"signed_by_user_id": None})
    pages = text_of(paper_of(replace(inputs, report=report)))
    texts = [text for page in pages for text in page]
    assert "Not signed yet." not in texts
    assert any(text.startswith("Signed on 15 Oct 2026 at ") for text in texts)


def test_a_kept_type_counts_and_prints_as_disagree() -> None:
    inputs = inputs_of(FIXTURE)
    row = next(item for item in inputs.queue if item.decision is not None)
    assert row.decision is not None
    kept = row.model_copy(
        update={"decision": row.decision.model_copy(update={"raw": "", "kept_type": "Immune"})}
    )
    section = Builder(replace(inputs, queue=[kept])).appendix("objects")
    table = section.parts[0]
    assert isinstance(table, Table)
    assert table.rows[0][-1] == "Disagree"


@db
def test_a_settled_decision_ends_when_the_reviewers_come_to_agree(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    decide(api, r, "first", "T1", {"value": "agree"})
    decide(api, r, "second", "T1", {"value": "disagree", "reasons": ["not_class"]})
    submit(api, r, "first", "second")
    settle(api, r, "T1", "disagree")
    assert evaluation(api, r)["overall"][0]["false_positives"] == 1
    assert api(r.people["second"]).post(f"{r.base}/reopen").status_code == 200
    decide(api, r, "second", "T1", {"value": "agree"})
    submit(api, r, "second")
    queue = api(r.people["owner"]).get(f"/api/review-tasks/{r.task}/disagreements").json()
    assert queue == []
    counts = evaluation(api, r)["overall"][0]
    assert (counts["true_positives"], counts["false_positives"]) == (2, 0)


@db
def test_a_ruling_is_in_force_exactly_while_the_queue_shows_its_object(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    head = api(r.people["owner"])
    decide(api, r, "first", "T1", {"value": "agree"})
    decide(api, r, "second", "T1", {"value": "disagree", "reasons": ["not_class"]})
    submit(api, r, "first", "second")
    settle(api, r, "T1", "agree")
    outline = api(r.people["owner"]).put(
        f"/api/review-tasks/{r.task}/disagreement-queue/{r.slide}/T1/outline",
        json={"geometry": QUARTER},
    )
    assert outline.status_code == 200, outline.text

    def region() -> tuple[int, int, int, list[str] | None]:
        counts = evaluation(api, r)["overall"][0]
        found = api(r.people["owner"]).get(f"{r.base}/export", params={"consensus": "true"})
        assert found.status_code == 200, found.text
        changed = {
            feature["id"].rsplit(":", 1)[-1]: feature["properties"]["parfocal"]["changed"]
            for feature in found.json()["features"]
        }
        shown = next((v for k, v in changed.items() if k.endswith("T1")), None)
        return counts["true_positives"], counts["false_positives"], counts["undecided"], shown

    def answer(value: dict[str, Any]) -> None:
        assert api(r.people["second"]).post(f"{r.base}/reopen").status_code == 200
        decide(api, r, "second", "T1", value)
        submit(api, r, "second")

    ruled = region()
    assert ruled == (2, 0, 0, ["reshaped", "settled"])
    answer({"value": "agree"})
    assert region() == (2, 0, 0, [])
    answer({"value": "disagree", "reasons": ["not_class"]})
    queue = head.get(f"/api/review-tasks/{r.task}/disagreements")
    assert api(r.people["owner"]).get(queue.request.url.path).json()[0]["decision"] is not None
    assert region() == ruled


@db
def test_a_reviewer_who_handed_the_slide_over_is_out_of_every_number(
    api: ApiAs, database: str
) -> None:
    r = review(api, database, reviewers=("first", "second", "third"))
    for who, value in (("first", "agree"), ("second", "agree")):
        decide(api, r, who, "T1", {"value": value})
    decide(api, r, "third", "T1", {"value": "disagree", "reasons": ["not_class"]})
    saved = api(r.people["third"]).put(f"{r.base}/opinion", json={"answers": {"acceptable": 1}})
    assert saved.status_code == 200, saved.text
    submit(api, r, "first", "second")
    owner(
        database,
        "UPDATE review_assignments SET released_at = now() "
        f"WHERE task_id = '{r.task}' AND user_id = '{r.people['third'].user_id}'",
    )
    body = evaluation(api, r)
    counts = body["overall"][0]
    assert (counts["true_positives"], counts["undecided"]) == (2, 0)
    assert body["decisions"]["counted"] == {"agree": 4, "disagree": 0, "unsure": 0}
    assert len(body["kappa"]) == 1
    assert body["reasons"] == []
    assert "1" not in body["opinions"][0]["counts"]


@db
def test_dice_uses_the_settled_outline(api: ApiAs, database: str) -> None:
    r = review(api, database)
    for who, shape in (("first", SMALL), ("second", QUARTER)):
        decide(api, r, who, "T1", {"value": "agree"})
        decide(api, r, who, "T2", {"value": "disagree", "reasons": ["not_class"]})
        edited = api(r.people[who]).put(f"{r.base}/edits/T1", json={"geometry": shape})
        assert edited.status_code == 200, edited.text
    submit(api, r, "first", "second")
    assert evaluation(api, r)["dice"]["unclassified"]["value"] == pytest.approx(0.4)
    settled = api(r.people["owner"]).put(
        f"/api/review-tasks/{r.task}/disagreement-queue/{r.slide}/T1/outline",
        json={"from_user_id": str(r.people["second"].user_id)},
    )
    assert settled.status_code == 200, settled.text
    body = evaluation(api, r)
    expected = 2 * 1250 / (10000 + 1250)
    assert body["dice"]["unclassified"]["value"] == pytest.approx(expected)
    assert body["overall_dice"]["value"] == pytest.approx(expected)


@db
def test_regions_nobody_was_asked_about_have_no_dice(api: ApiAs, database: str) -> None:
    r = review(api, database)
    task = api(r.people["owner"]).post(
        f"/api/projects/{r.project}/review-tasks",
        json={
            "name": "Cells only",
            "slide_ids": [str(r.slide)],
            "result_sets": [{"slide_id": str(r.slide), "result_set_id": str(r.result_set)}],
            "reviewer_ids": [str(r.people["first"].user_id)],
            "split": "everyone",
            "scope": {"kind": "random-cells", "count": 5},
            "decision": {"style": "agree"},
        },
    )
    assert task.status_code == 201, task.text
    cells = replace(r, task=uuid.UUID(task.json()["id"]))
    decide(api, cells, "first", "C1", {"value": "agree"})
    submit(api, cells, "first")
    body = evaluation(api, cells)
    assert body["cell_agreement_with_ai"]["value"] == 1.0
    assert body["dice"] == {}
    assert body["overall_dice"]["value"] is None


@db
@pytest.mark.parametrize(
    ("scale", "missed"),
    [
        ("0.5", 2),
        ("0.25", 1),
        ("NULL", 1),
    ],
)
def test_added_cells_are_one_object_within_four_microns(
    api: ApiAs, database: str, scale: str, missed: int
) -> None:
    r = review(api, database)
    owner(database, f"UPDATE slides SET mpp_x = {scale}, mpp_y = {scale} WHERE id = '{r.slide}'")
    for who, x in (("first", 500), ("second", 512)):
        added = api(r.people[who]).post(
            f"{r.base}/added",
            json={
                "kind": "cell",
                "geometry": {"type": "Point", "coordinates": [x, 500]},
                "class_id": str(r.tumor),
            },
        )
        assert added.status_code == 201, added.text
    counts = evaluation(api, r)["overall"][1]
    assert counts["false_negatives"] == missed


def held(database: str, statement: str, request: Any) -> Any:
    slow = f"WITH changed AS ({statement} RETURNING 1) SELECT pg_sleep(2) FROM changed"
    other = threading.Thread(target=owner, args=(database, slow))
    other.start()
    time.sleep(1)
    answer = request()
    other.join(timeout=20)
    return answer


@db
def test_a_decision_waits_for_a_submit_or_sign_off_in_progress(api: ApiAs, database: str) -> None:
    r = review(api, database)
    client = api(r.people["first"])

    def press() -> Any:
        return client.put(f"{r.base}/decisions/T1", json={"value": "agree"})

    mine = f"task_id = '{r.task}' AND user_id = '{r.people['first'].user_id}'"
    late = held(database, f"UPDATE review_assignments SET submitted_at = now() WHERE {mine}", press)
    assert (late.status_code, late.json()["code"]) == (409, "already-submitted")
    owner(database, f"UPDATE review_assignments SET submitted_at = NULL WHERE {mine}")
    signed = held(
        database, f"UPDATE review_tasks SET signed_off_at = now() WHERE id = '{r.task}'", press
    )
    assert signed.status_code == 409, json.dumps(signed.json())
    assert owner(database, f"SELECT count(*) FROM review_decisions WHERE {mine}")[0][0] == 0


@db
def test_a_recount_does_not_lengthen_the_review_time(api: ApiAs, database: str) -> None:
    r = review(api, database)
    decide(api, r, "first", "T1", {"value": "agree"})
    submit(api, r, "first", "second")
    for table, change in (
        ("review_assignments", "submitted_at = now() - interval '59 minutes'"),
        ("review_decisions", "created_at = now() - interval '60 minutes'"),
    ):
        owner(database, f"UPDATE {table} SET {change} WHERE task_id = '{r.task}'")
    report = api(r.people["owner"]).get(f"/api/review-tasks/{r.task}/evaluation-report").json()
    assert report["slide_rows"][0]["review_ms"] == pytest.approx(60_000, abs=2_000)


@db
@pytest.mark.parametrize("path", ["decisions/T2", "decisions/batch", "skips/T2", "opinion"])
def test_every_answer_waits_for_a_sign_off_in_progress(
    api: ApiAs, database: str, path: str
) -> None:
    r = review(api, database)
    client = api(r.people["first"])
    sent: dict[str, tuple[str, dict[str, Any]]] = {
        "decisions/T2": ("PUT", {"value": "agree"}),
        "decisions/batch": ("POST", {"decisions": [{"object": "T2", "value": "agree"}]}),
        "skips/T2": ("PUT", {}),
        "opinion": ("PUT", {"answers": {"acceptable": 1}}),
    }
    method, body = sent[path]
    signing = f"UPDATE review_tasks SET signed_off_at = now() WHERE id = '{r.task}'"
    late = held(database, signing, lambda: client.request(method, f"{r.base}/{path}", json=body))
    assert late.status_code == 409, late.text


@db
def test_a_submit_and_a_hand_over_wait_for_a_decision_in_progress(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    decide(api, r, "first", "T1", {"value": "agree"})
    whose = f"task_id = '{r.task}' AND user_id = '{r.people['first'].user_id}'"
    deciding = (
        f"SELECT pg_sleep(2) FROM (SELECT 1 FROM review_assignments WHERE {whose} FOR SHARE) mine"
    )
    for press in (
        lambda: submitted(api(r.people["first"]), r.base),
        lambda: api(r.people["first"]).post(f"{r.base}/reopen"),
        lambda: api(r.people["owner"]).post(
            f"/api/review-tasks/{r.task}/reassignments",
            json={
                "from_user_id": str(r.people["first"].user_id),
                "to_user_id": str(r.people["third"].user_id),
                "what": "all",
            },
        ),
    ):
        other = threading.Thread(target=owner, args=(database, deciding))
        other.start()
        time.sleep(0.7)
        began = time.monotonic()
        done = press()
        waited = time.monotonic() - began
        other.join(timeout=20)
        assert done.status_code in {200, 201}, done.text
        assert waited > 0.7


@db
def test_decisions_submits_and_sign_offs_at_once_never_deadlock(api: ApiAs, database: str) -> None:
    r = review(api, database, reviewers=("owner",))
    client = api(r.people["owner"])
    task = f"/api/review-tasks/{r.task}"
    again = {"reason": "Another round of the same race"}
    one = {"decisions": [{"object": "T2", "value": "agree"}]}
    turns: list[list[tuple[str, str, dict[str, Any] | None]]] = [
        [("PUT", f"{r.base}/decisions/T1", {"value": "agree"})],
        [
            ("POST", f"{r.base}/decisions/batch", one),
            ("POST", f"{r.base}/decisions/batch-clear", {"objects": ["T2"]}),
            ("DELETE", f"{r.base}/decisions/T1", None),
        ],
        [("POST", f"{r.base}/submit", None), ("POST", f"{r.base}/reopen", None)],
        [("POST", f"{task}/sign-off", None), ("POST", f"{task}/reopen", again)],
    ]
    seen: list[int] = []

    def work(calls: list[tuple[str, str, dict[str, Any] | None]]) -> None:
        for turn in range(20):
            method, path, body = calls[turn % len(calls)]
            seen.append(client.request(method, path, json=body).status_code)

    threads = [threading.Thread(target=work, args=(calls,)) for calls in turns]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=120)
    assert len(seen) == 80
    assert {200, 204, 409} <= set(seen)
    assert max(seen) < 500, sorted(set(seen))
    stats = "SELECT deadlocks FROM pg_stat_database WHERE datname = current_database()"
    assert owner(database, stats)[0][0] == 0


@db
def test_a_signed_evaluation_keeps_its_numbers_when_the_rules_change(
    api: ApiAs, database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    r = review(api, database)
    for who, x in (("first", 500), ("second", 505)):
        added = api(r.people[who]).post(
            f"{r.base}/added",
            json={
                "kind": "cell",
                "geometry": {"type": "Point", "coordinates": [x, 500]},
                "class_id": str(r.tumor),
            },
        )
        assert added.status_code == 201, added.text
    submit(api, r, "first", "second")
    task = f"/api/review-tasks/{r.task}"
    with monkeypatch.context() as older:
        older.setattr("parfocal_api.evaluation.COUNTING_RULES", 1)
        older.setattr("parfocal_api.evaluation.CELL_PIXELS", 1.0)
        older.setattr("parfocal_api.evaluation.CELL_MICRONS", 0.1)
        signed = api(r.people["owner"]).post(f"{task}/sign-off")
        assert signed.status_code == 200, signed.text
        before = evaluation(api, r)
    assert (before["rules"], before["overall"][1]["false_negatives"]) == (1, 2)
    stored = api(r.people["owner"]).get(f"{task}/evaluation-versions/1").json()
    assert evaluation(api, r) == stored == before
    [entry] = api(r.people["owner"]).get(f"{task}/evaluation-versions").json()
    assert entry["newest_rules"] == COUNTING_RULES > stored["rules"]
    again = api(r.people["owner"]).post(
        f"{task}/reopen", json={"reason": "Count by the newer rules"}
    )
    assert again.status_code == 200, again.text
    live = evaluation(api, r)
    assert (live["rules"], live["overall"][1]["false_negatives"]) == (COUNTING_RULES, 1)
    assert api(r.people["owner"]).post(f"{task}/sign-off").status_code == 200
    first, second = (
        api(r.people["owner"]).get(f"{task}/evaluation-versions/{n}").json() for n in (1, 2)
    )
    assert first == before
    assert second == live


@db
def test_the_slide_numbers_follow_the_queue_and_count_cells(api: ApiAs, database: str) -> None:
    r = review(api, database)
    wrong = {"value": "disagree", "reasons": ["not_a_cell"]}
    decide(api, r, "first", "T1", {"value": "agree"})
    decide(api, r, "second", "T1", {"value": "disagree", "reasons": ["not_class"]})
    for who in ("first", "second"):
        decide(api, r, who, "C1", {"value": "agree"})
        decide(api, r, who, "C2", wrong if who == "second" else {"value": "agree"})
    submit(api, r, "first", "second")
    settle(api, r, "T1", "disagree")
    settle(api, r, "C2", "disagree")
    body = api(r.people["owner"]).get(f"{r.base}/result-stats").json()["ai_vs_reviewed"]
    assert {"object": "T1", "agreement": "ai_only"} in body["objects"]
    assert body["cells_agree_percent"] == 50.0


def add(api: ApiAs, r: Review, who: str, kind: str, geometry: dict[str, Any], named: bool) -> None:
    body = {"kind": kind, "geometry": geometry, "class_id": str(r.tumor) if named else None}
    added = api(r.people[who]).post(f"{r.base}/added", json=body)
    assert added.status_code == 201, added.text


@db
def test_two_missed_cells_of_one_reviewer_stay_two(api: ApiAs, database: str) -> None:
    r = review(api, database)
    for who, x in (("first", 500), ("first", 510), ("second", 505)):
        add(api, r, who, "cell", {"type": "Point", "coordinates": [x, 500]}, named=True)
    assert evaluation(api, r)["overall"][1]["false_negatives"] == 2


@db
def test_dice_takes_a_region_added_twice_once(api: ApiAs, database: str) -> None:
    r = review(api, database)
    for who, right in (("first", 1100), ("second", 1120)):
        for region in ("T1", "T2"):
            decide(api, r, who, region, {"value": "agree"})
        ring = [[1000, 0], [right, 0], [right, 100], [1000, 100], [1000, 0]]
        add(api, r, who, "region", {"type": "Polygon", "coordinates": [ring]}, named=False)
    body = evaluation(api, r)
    assert body["overall"][0]["false_negatives"] == 1
    expected = 2 * 10_000 / (10_000 + 20_000)
    assert body["dice"]["unclassified"]["value"] == pytest.approx(expected)


@db
def test_dice_leaves_out_regions_nobody_has_settled(api: ApiAs, database: str) -> None:
    r = review(api, database)
    untouched = evaluation(api, r)
    assert untouched["dice"] == {}
    assert untouched["overall_dice"]["value"] is None
    decide(api, r, "first", "T1", {"value": "agree"})
    assert evaluation(api, r)["overall_dice"]["value"] == 1.0
    decide(api, r, "first", "T2", {"value": "unsure"})
    assert evaluation(api, r)["overall_dice"]["value"] == 1.0
    decide(api, r, "first", "T2", {"value": "disagree", "reasons": ["not_class"]})
    assert evaluation(api, r)["overall_dice"]["value"] < 1.0


@db
def test_the_review_time_leaves_out_a_reviewer_without_a_start_or_a_submit(
    api: ApiAs, database: str
) -> None:
    r = review(api, database, reviewers=("first", "second", "third"))
    decide(api, r, "first", "T1", {"value": "agree"})
    decide(api, r, "third", "T1", {"value": "agree"})
    submit(api, r, "first")
    for table, who, change in (
        ("review_assignments", "first", "submitted_at = now() - interval '59 minutes'"),
        ("review_decisions", "first", "created_at = now() - interval '60 minutes'"),
        ("review_decisions", "third", "created_at = now() - interval '5 days'"),
        (
            "review_assignments",
            "second",
            "submitted_at = now(), assigned_at = now() - interval '9 days'",
        ),
    ):
        mine = f"task_id = '{r.task}' AND user_id = '{r.people[who].user_id}'"
        owner(database, f"UPDATE {table} SET {change} WHERE {mine}")
    report = api(r.people["owner"]).get(f"/api/review-tasks/{r.task}/evaluation-report").json()
    assert report["slide_rows"][0]["review_ms"] == pytest.approx(60_000, abs=2_000)


@db
def test_a_reopened_task_is_the_next_draft_everywhere(api: ApiAs, database: str) -> None:
    r = review(api, database)
    submit(api, r, "first", "second")
    task = f"/api/review-tasks/{r.task}"
    head = api(r.people["owner"])
    assert head.post(f"{task}/sign-off").status_code == 200
    signed = head.get(f"{task}/evaluation-report").json()
    assert (signed["version"], signed["signed_at"] is None) == (1, False)
    again = head.post(f"{task}/reopen", json={"reason": "Look at the numbers again"})
    assert again.status_code == 200, again.text
    report = head.get(f"{task}/evaluation-report").json()
    assert (report["version"], report["signed_at"]) == (2, None)
    assert report["signed_by_user_id"] is None
    found = head.get(f"{task}/evaluation/exports/decisions.csv")
    assert found.headers["X-Parfocal-Evaluation-Version"] == "2"


@db
def test_the_report_counts_the_reviewers_who_read_and_says_blind_only_when_they_were(
    api: ApiAs, database: str
) -> None:
    r = review(api, database, reviewers=("first", "second", "third"))
    owner(database, f"UPDATE review_tasks SET blinded = false WHERE id = '{r.task}'")
    owner(
        database,
        "UPDATE review_assignments SET released_at = now() "
        f"WHERE task_id = '{r.task}' AND user_id = '{r.people['third'].user_id}'",
    )
    task = f"/api/review-tasks/{r.task}"
    report = api(r.people["owner"]).get(f"{task}/evaluation-report").json()
    assert (len(report["reviewer_ids"]), report["blinded"]) == (2, False)
    page = api(r.people["owner"]).get(f"{task}/evaluation/exports/report.html").text
    assert "2 reviewers" in page
    assert "blind reviewers" not in page
