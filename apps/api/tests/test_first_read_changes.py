import csv
import io
from typing import Any

import pytest
from db_support import ApiAs
from submit_support import submitted as finished_submit
from test_blinding import ok, study, task_on_form

from parfocal_api.first_read_changes import FIRST_READ_COLUMNS

pytestmark = pytest.mark.db

READER_FORM = {
    "questions": [
        {
            "kind": "choice",
            "key": "diagnosis",
            "label": "Your diagnosis",
            "options": ["No tumour", "Macrometastasis"],
            "asked": "both",
        },
        {"kind": "scale", "key": "certainty", "label": "How sure are you?", "asked": "both"},
        {"kind": "text", "key": "comment", "label": "Comment", "asked": "first-read"},
    ]
}


def rows_of(text: str) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(text)))


def seeded(api: ApiAs, database: str) -> tuple[Any, str, str]:
    s = study(api, database, blinded=True, hidden=True)
    base = task_on_form(api, s, READER_FORM, hidden=True)
    task = base.split("/")[3]
    first = api(s.people["first"])
    ok(first.post(f"{s.base}/first-read"))
    first_answers = {"diagnosis": "No tumour", "certainty": 2, "comment": "Blind"}
    ok(first.put(f"{base}/opinion", json={"answers": first_answers}))
    ok(first.post(f"{base}/first-read"))
    ok(first.put(f"{base}/opinion", json={"answers": {"diagnosis": "Macrometastasis"}}))
    ok(first.put(f"{base}/opinion", json={"answers": {"certainty": 4}}))
    assert finished_submit(first, base).status_code == 200
    return s, task, base


def test_the_first_read_csv_pairs_unaided_and_aided_answers(api: ApiAs, database: str) -> None:
    s, task, _ = seeded(api, database)
    response = api(s.people["owner"]).get(
        f"/api/review-tasks/{task}/evaluation/exports/first-reads.csv"
    )
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/csv")
    assert next(iter(csv.reader(io.StringIO(response.text)))) == list(FIRST_READ_COLUMNS)
    rows = {row["question"]: row for row in rows_of(response.text)}
    assert set(rows) == {"diagnosis", "certainty", "comment"}
    assert rows["diagnosis"]["unaided_answer"] == "No tumour"
    assert rows["diagnosis"]["aided_answer"] == "Macrometastasis"
    assert rows["diagnosis"]["outcome"] == "changed"
    assert rows["certainty"]["unaided_answer"] == "2"
    assert rows["certainty"]["aided_answer"] == "4"
    assert rows["certainty"]["outcome"] == "raised"
    assert rows["comment"]["aided_answer"] == ""
    assert rows["comment"]["outcome"] == ""
    assert {row["reviewer_id"] for row in rows.values()} == {s.user("first")}


def test_the_report_counts_how_answers_changed_once_the_ai_was_shown(
    api: ApiAs, database: str
) -> None:
    s, task, _ = seeded(api, database)
    report = ok(api(s.people["owner"]).get(f"/api/review-tasks/{task}/evaluation-report")).json()
    found = {row["question_key"]: row for row in report["first_read_changes"]}
    assert set(found) == {"diagnosis", "certainty"}
    diagnosis = found["diagnosis"]
    assert diagnosis["reviewer_id"] == s.user("first")
    assert (diagnosis["answer"], diagnosis["stayed"], diagnosis["changed"]) == ("No tumour", 0, 1)
    assert diagnosis["moves"] == [{"to": "Macrometastasis", "count": 1}]
    assert diagnosis["share"]["interval"] is not None
    certainty = found["certainty"]
    assert (certainty["raised"], certainty["lowered"]) == (1, 0)


def test_the_first_read_block_renders_in_html_and_word(api: ApiAs, database: str) -> None:
    s, task, _ = seeded(api, database)
    owner_api = api(s.people["owner"])
    layout = {
        "blocks": [{"kind": "first-read-changes", "title": "Unaided against aided"}],
        "format": {"downloads": ["html", "docx", "first-reads"]},
    }
    ok(owner_api.put(f"/api/review-tasks/{task}/report-layout", json=layout))
    html = ok(owner_api.get(f"/api/review-tasks/{task}/evaluation/exports/report.html")).text
    assert "Unaided against aided" in html
    assert "Macrometastasis" in html
    word = ok(owner_api.get(f"/api/review-tasks/{task}/evaluation/exports/report.docx"))
    assert word.content[:2] == b"PK"
    report = ok(owner_api.get(f"/api/review-tasks/{task}/evaluation-report")).json()
    assert [item["key"] for item in report["formats"]] == ["html", "docx", "first-reads"]
