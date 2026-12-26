import csv
import io
import json
import uuid
from typing import Any

import pytest
from chunk_support import CellRow, chunk_bytes, put_chunk
from db_support import ApiAs
from submit_support import submitted
from test_evaluation_api import put
from test_evaluation_exports import docx_text_of, exported, text_of
from test_reviewed_layer import Review, review
from workspace_support import owner

from parfocal_api.evaluation_paper_scores import MISSED_BY_BOTH, NOT_MEASURED
from parfocal_common.chunk_store import chunk_key
from parfocal_common.result_imports import result_set_prefix

pytestmark = pytest.mark.db

LEAD = (
    "Keep only the cells the AI scores 0.70 or higher: 86% of them are right, and they still "
    "hold 71% of the cells the reviewers confirmed or added."
)
HIGH, LOW, NONE = 204, 102, 0


def judged(api: ApiAs, database: str) -> Review:
    r = review(api, database, cell_count=30, reviewers=("first",))
    tenant = uuid.UUID(
        str(owner(database, f"SELECT tenant_id FROM slides WHERE id = '{r.slide}'")[0][0])
    )
    rows: list[CellRow] = [
        (
            number,
            255,
            HIGH if number <= 14 else LOW if number <= 24 else NONE,
            number * 100.0 % 2000,
            100.0 + number * 100 // 2000 * 30,
        )
        for number in range(1, 31)
    ]
    put_chunk(
        chunk_key(result_set_prefix(tenant, r.slide, r.result_set), 0), chunk_bytes(rows, None)
    )
    wrong = {"value": "disagree", "reasons": ["not_a_cell"]}
    for number in range(1, 26):
        right = number <= 12 or 15 <= number <= 18 or number == 25
        given: Any = {"value": "agree"} if right else wrong
        put(api, r, "first", f"decisions/C{number}", {"value": "unsure"} if number == 24 else given)
    point = {"type": "Point", "coordinates": [1900, 1900]}
    added = api(r.people["first"]).post(
        f"{r.base}/added", json={"kind": "cell", "geometry": point, "class_id": str(r.tumor)}
    )
    assert added.status_code == 201, added.text
    for number in (1, 2):
        put(api, r, "first", f"decisions/T{number}", {"value": "agree"})
    assert submitted(api(r.people["first"]), r.base).status_code == 200
    return r


def layout(api: ApiAs, r: Review, cutoff: float | None) -> None:
    response = api(r.people["owner"]).put(
        f"/api/review-tasks/{r.task}/report-layout",
        json={
            "blocks": [{"kind": "ai-scores", "title": "Score", "cutoff": cutoff}],
            "format": {},
        },
    )
    assert response.status_code == 200, response.text


def test_the_scores_match_the_case_counted_by_hand(api: ApiAs, database: str) -> None:
    r = judged(api, database)
    body = api(r.people["owner"]).get(f"/api/review-tasks/{r.task}/evaluation").json()["scores"]
    regions, cells = body["overall"]
    assert (regions["kind"], regions["judged"], regions["kept_right"]) == ("region", 2, [])
    assert (cells["kind"], cells["judged"], cells["real"]) == ("cell", 23, 16 + 1)
    assert [cells["kept_right"][at] for at in (0, 40, 41, 80, 81)] == [16, 16, 12, 12, 0]
    assert [cells["kept_wrong"][at] for at in (0, 40, 41, 80, 81)] == [7, 7, 2, 2, 0]
    assert [(row["lowest"], row["judged"], row["right"]) for row in cells["bands"]] == [
        (0.8, 14, 12),
        (0.55, 0, 0),
        (0.4, 9, 4),
        (0.0, 0, 0),
    ]
    assert [row["share"] is None for row in cells["bands"]] == [False, True, False, True]
    assert body["coverage"][1] == {
        "kind": "cell",
        "found": 30,
        "judged": 23,
        "left_out": 1,
        "without_score": 1,
    }


def test_every_report_file_answers_at_the_chosen_cutoff(api: ApiAs, database: str) -> None:
    pytest.importorskip("typst")
    r = judged(api, database)
    layout(api, r, 0.7)
    page = exported(api, r, "report.html").text
    for shown in (
        page,
        text_of(exported(api, r, "report.pdf").content),
        docx_text_of(exported(api, r, "report.docx").content),
    ):
        assert LEAD in shown
        assert "2 regions have an AI score and a clear answer. It takes 20" in shown
        assert "Reviewers judged 25 of the 30 cells the AI found" in shown
    assert page.count("<svg") == 1
    layout(api, r, None)
    assert "scores 0.40 or higher: 70% of them are right" in exported(api, r, "report.html").text


def test_the_objects_file_carries_the_score_and_leaves_it_empty_where_there_is_none(
    api: ApiAs, database: str
) -> None:
    r = judged(api, database)
    rows = list(csv.DictReader(io.StringIO(exported(api, r, "objects.csv").text)))
    scores = {(row["kind"], row["number"], row["origin"]): row["score"] for row in rows}
    assert scores[("cell", "1", "ai")] == "0.8"
    assert scores[("cell", "15", "ai")] == "0.4"
    assert scores[("cell", "25", "ai")] == ""
    assert scores[("region", "1", "ai")] == "0.7843"
    assert [score for (_, _, origin), score in scores.items() if origin == "added"] == [""]


def test_a_task_that_hides_the_score_keeps_it_from_its_reviewers(api: ApiAs, database: str) -> None:
    r = judged(api, database)
    owner(
        database,
        "UPDATE review_tasks SET decision_style = 'blind', display = jsonb_build_object("
        "'defaults', jsonb_build_object('confidence', 'hidden'), "
        "'locks', jsonb_build_object('confidence', 'Scores would lead the reviewers')) "
        f"WHERE id = '{r.task}'",
    )
    task = f"/api/review-tasks/{r.task}"
    for path in ("evaluation", "evaluation/exports/objects.csv", "evaluation/exports/report.html"):
        assert api(r.people["first"]).get(f"{task}/{path}").status_code == 403, path
        assert api(r.people["owner"]).get(f"{task}/{path}").status_code == 200, path
    head = api(r.people["owner"])
    link = head.post(f"{task}/evaluation/links", json={})
    assert link.status_code == 201, link.text
    shared = head.get(f"/api/shared-reports/{link.json()['token']}")
    assert shared.status_code == 200, shared.text
    assert "scores" not in shared.json()["evaluation"]


def test_a_version_signed_before_the_scores_stays_as_it_was(api: ApiAs, database: str) -> None:
    r = judged(api, database)
    layout(api, r, 0.7)
    task = f"/api/review-tasks/{r.task}"
    head = api(r.people["owner"])
    for item in head.get(f"{task}/disagreements").json():
        decided = head.put(
            f"{task}/disagreements/{r.slide}/{item['object']}", json={"answer": "disagree"}
        )
        assert decided.status_code == 200, decided.text
    signed = head.post(f"{task}/sign-off")
    assert signed.status_code == 200, signed.text
    before = exported(api, r, "report.html")
    assert LEAD in before.text
    layout(api, r, 0.4)
    assert LEAD in exported(api, r, "report.html").text
    [[found]] = owner(
        database, f"SELECT evaluation::text FROM evaluation_versions WHERE task_id = '{r.task}'"
    )
    stored: dict[str, Any] = json.loads(str(found))
    stored.pop("scores")
    owner(database, "ALTER TABLE evaluation_versions DISABLE TRIGGER USER")
    try:
        owner(
            database,
            f"UPDATE evaluation_versions SET evaluation = '{json.dumps(stored)}' "
            f"WHERE task_id = '{r.task}'",
        )
    finally:
        owner(database, "ALTER TABLE evaluation_versions ENABLE TRIGGER USER")
    older = exported(api, r, "report.html")
    assert head.get(f"{task}/evaluation").json()["scores"] is None
    assert NOT_MEASURED.replace("'", "&#x27;") in older.text
    assert MISSED_BY_BOTH.replace("'", "&#x27;") not in older.text
    header = "X-Parfocal-Evaluation-Checksum"
    assert older.headers[header] == before.headers[header]
