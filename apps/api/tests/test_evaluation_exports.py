import csv
import io
import json
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any

import docx
import pytest
from chunk_support import CellRow, chunk_bytes, put_chunk
from db_support import ApiAs
from pypdf import PdfReader
from test_evaluation_api import scenario
from test_locales import REPORT
from test_reviewed_layer import Review
from workspace_support import owner

from parfocal_api.evaluation_exports import (
    CHECKSUM_HEADER,
    DECISION_COLUMNS,
    OBJECT_COLUMNS,
    Version,
    pdf_of,
)
from parfocal_api.report_template import render_report
from parfocal_common.chunk_store import chunk_key
from parfocal_common.report_blocks import HeadlineNumbers, TextBlock
from parfocal_common.result_imports import result_set_prefix

KINDS = (
    "report.pdf",
    "report.docx",
    "report.html",
    "decisions.csv",
    "objects.csv",
    "annotations.json",
    "annotations.geojson",
)
EXPORT_OF_DOWNLOAD = {
    "pdf": "report.pdf",
    "docx": "report.docx",
    "html": "report.html",
    "decisions": "decisions.csv",
    "objects": "objects.csv",
    "geojson": "annotations.geojson",
    "json": "annotations.json",
}


def docx_text_of(raw: bytes) -> str:
    document = docx.Document(io.BytesIO(raw))
    parts = [paragraph.text for paragraph in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            parts.extend(cell.text for cell in row.cells)
    for section in document.sections:
        parts.extend(paragraph.text for paragraph in section.footer.paragraphs)
    return " ".join(" ".join(parts).split())


def text_of(pdf: bytes) -> str:
    return " ".join(
        " ".join((page.extract_text() or "").split()) for page in PdfReader(io.BytesIO(pdf)).pages
    )


def exported(api: ApiAs, r: Review, kind: str, who: str = "owner") -> Any:
    response = api(r.people[who]).get(f"/api/review-tasks/{r.task}/evaluation/exports/{kind}")
    assert response.status_code == 200, response.text
    return response


def rows_of(text: str) -> tuple[list[str], list[dict[str, str]]]:
    reader = csv.DictReader(io.StringIO(text))
    return list(reader.fieldnames or []), list(reader)


def test_the_pdf_follows_the_block_order_and_carries_the_checksum() -> None:
    data = replace(
        REPORT,
        blocks=(
            TextBlock(kind="text", title="Methods first", body="Two pathologists read."),
            HeadlineNumbers(kind="headline-numbers", title="Numbers after", metrics=["dice"]),
        ),
        headline={"dice": 0.6},
    )
    version = Version(1, "sha256:0123abcd", datetime(2026, 11, 3, 12, tzinfo=UTC))
    pdf = pdf_of(render_report(data), version)
    text = text_of(pdf)
    for expected in (
        "Evaluation report",
        "PROJECT-SENTINEL",
        "Checksum sha256:0123abcd",
        "Signed off 03/11/2026",
        "Two pathologists read.",
        "Dice 0.60",
        "Agree 7",
    ):
        assert expected in text, (expected, text)
    assert text.index("Methods first") < text.index("Numbers after") < text.index("Decisions")
    assert pdf_of(render_report(data), version) == pdf


@pytest.mark.db
def test_every_export_carries_the_same_checksum(api: ApiAs, database: str) -> None:
    r = scenario(api, database)
    (checksum,) = {exported(api, r, kind).headers[CHECKSUM_HEADER] for kind in KINDS}
    assert checksum.startswith("sha256:")
    assert len(checksum) == len("sha256:") + 64
    _, decisions = rows_of(exported(api, r, "decisions.csv").text)
    _, objects = rows_of(exported(api, r, "objects.csv").text)
    assert {row["evaluation_checksum"] for row in decisions + objects} == {checksum}
    assert json.loads(exported(api, r, "annotations.json").text)["evaluation"] == {
        "version": 1,
        "checksum": checksum,
        "signed": False,
        "changes_after_sign_off": 0,
    }
    geojson = json.loads(exported(api, r, "annotations.geojson").text)
    assert geojson["parfocal"]["evaluation"]["checksum"] == checksum
    assert checksum in text_of(exported(api, r, "report.pdf").content)
    assert checksum in docx_text_of(exported(api, r, "report.docx").content)
    assert checksum in exported(api, r, "report.html").text


@pytest.mark.db
def test_the_decisions_csv_has_one_row_per_reviewer_and_object(api: ApiAs, database: str) -> None:
    r = scenario(api, database)
    response = exported(api, r, "decisions.csv")
    assert response.headers["content-type"].startswith("text/csv")
    columns, rows = rows_of(response.text)
    assert tuple(columns) == DECISION_COLUMNS
    assert len(rows) == 8
    by_object: dict[str, list[dict[str, str]]] = {}
    for row in rows:
        by_object.setdefault(row["object_id"].rsplit("/", 1)[1], []).append(row)
    assert sorted(by_object) == ["C1", "C2", "T1", "T2"]
    assert all(row["object_id"].count("/") == 3 for row in rows)
    assert [row["decision"] for row in by_object["T1"]] == ["agree", "agree"]
    assert {row["consensus"] for row in by_object["T1"]} == {"agree"}
    assert sorted(row["reasons"] for row in by_object["T2"]) == ["boundary_off", "not_class"]
    assert {row["reason_class"] for row in by_object["C2"]} == {"Tumor"}
    assert {row["queue_decision"] for row in by_object["C1"]} == {"disagree"}
    assert len({row["reviewer_id"] for row in rows}) == 2


@pytest.mark.db
def test_the_objects_csv_lists_ai_and_added_objects(api: ApiAs, database: str) -> None:
    r = scenario(api, database)
    columns, rows = rows_of(exported(api, r, "objects.csv").text)
    assert tuple(columns) == OBJECT_COLUMNS
    assert len(rows) == 5
    origins = [row["origin"] for row in rows]
    assert (origins.count("ai"), origins.count("added")) == (4, 1)
    by_id = {row["object_id"].rsplit("/", 1)[1]: row for row in rows}
    assert (by_id["T1"]["agree"], by_id["T1"]["consensus"]) == ("2", "agree")
    assert (by_id["C1"]["agree"], by_id["C1"]["disagree"], by_id["C1"]["queue_decision"]) == (
        "1",
        "1",
        "disagree",
    )
    (added,) = (row for row in rows if row["origin"] == "added")
    assert added["object_id"].endswith("+")
    assert (added["kind"], added["class"]) == ("region", "Tumor")


@pytest.mark.db
def test_the_annotations_export_holds_the_consensus_layer(api: ApiAs, database: str) -> None:
    r = scenario(api, database)
    geojson = json.loads(exported(api, r, "annotations.geojson").text)
    assert geojson["type"] == "FeatureCollection"
    features = geojson["features"]
    assert len(features) == 2
    assert sorted(f["properties"]["parfocal"]["consensus"] for f in features) == [
        "added",
        "agree",
    ]
    assert all(f["properties"]["parfocal"]["path"].count("/") == 3 for f in features)
    document = json.loads(exported(api, r, "annotations.json").text)
    assert document["format"] == "parfocal-evaluation-annotations"
    ((slide),) = document["slides"]
    assert len(slide["objects"]) == 2
    assert {item["source_id"] for item in slide["objects"]} == {
        f["properties"]["parfocal"]["id"] for f in features
    }
    assert {f["id"] for f in features} == {f["properties"]["parfocal"]["path"] for f in features}


@pytest.mark.db
def test_the_pdf_export_names_the_task_and_its_blocks(api: ApiAs, database: str) -> None:
    r = scenario(api, database)
    response = exported(api, r, "report.pdf")
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF")
    text = text_of(response.content)
    report = api(r.people["owner"]).get(f"/api/review-tasks/{r.task}/evaluation-report").json()
    shown = [
        report["lab"]["name"],
        "Parfocal · research output",
        "Evaluation report",
        f"{report['task_code']} · {report['model']}",
        "Evaluation v1 · draft",
        "Project",
        f"{report['project']['name']} ({report['project']['code']})",
        "Task",
        "Model",
        "Slides",
        "Reviewers",
        "Template",
        f"{report['template']['name']} v{report['template']['version']}",
        f"{report['task_code']} · Evaluation v1 · draft",
    ]
    squeezed = text.replace("\n", " ")
    at = 0
    for expected in shown:
        found = squeezed.find(expected, at)
        assert found >= 0, (expected, squeezed)
        at = found + len(expected)
    for gone in ("Draft, not signed off", "Measure", "Signed off"):
        assert gone not in text
    assert exported(api, r, "report.pdf").content == response.content


@pytest.mark.db
def test_reviewers_cannot_export_the_evaluation(api: ApiAs, database: str) -> None:
    r = scenario(api, database)
    hidden = api(r.people["first"]).get(
        f"/api/review-tasks/{r.task}/evaluation/exports/objects.csv"
    )
    assert (hidden.status_code, hidden.json()["code"]) == (403, "evaluation-hidden")
    unknown = api(r.people["owner"]).get(f"/api/review-tasks/{r.task}/evaluation/exports/x.txt")
    assert unknown.status_code == 422


@pytest.mark.db
def test_the_decisions_csv_names_the_class_of_chunked_cells(api: ApiAs, database: str) -> None:
    r = scenario(api, database)
    tenant = r.people["owner"].tenant_id
    owner(
        database,
        "DO $$ BEGIN PERFORM set_config('session_replication_role', 'replica', true); "
        "INSERT INTO result_set_classes (tenant_id, project_id, result_set_id, position, "
        f"source_name) VALUES ('{tenant}', '{r.project}', '{r.result_set}', 0, 'Stroma cell'); "
        "END $$",
    )
    cells: list[CellRow] = [(number, 0, 100, number * 100.0, 100.0) for number in range(1, 6)]
    key = chunk_key(result_set_prefix(tenant, r.slide, r.result_set), 0)
    put_chunk(key, chunk_bytes(cells, None))
    _, rows = rows_of(exported(api, r, "decisions.csv").text)
    classes = {row["object_id"].rsplit("/", 1)[1]: row["class"] for row in rows}
    assert classes["C1"] == "Stroma cell"
    assert classes["C2"] == "Stroma cell"
    assert classes["T1"] == "unclassified"
    _, objects = rows_of(exported(api, r, "objects.csv").text)
    assert {row["class"] for row in objects if row["kind"] == "cell"} == {"Stroma cell"}


@pytest.mark.db
def test_the_evaluation_names_the_class_of_chunked_cells(api: ApiAs, database: str) -> None:
    r = scenario(api, database)
    tenant = r.people["owner"].tenant_id
    owner(
        database,
        "DO $$ BEGIN PERFORM set_config('session_replication_role', 'replica', true); "
        "INSERT INTO result_set_classes (tenant_id, project_id, result_set_id, position, "
        f"source_name) VALUES ('{tenant}', '{r.project}', '{r.result_set}', 0, 'Stroma cell'); "
        "END $$",
    )
    cells: list[CellRow] = [(number, 0, 100, number * 100.0, 100.0) for number in range(1, 6)]
    key = chunk_key(result_set_prefix(tenant, r.slide, r.result_set), 0)
    put_chunk(key, chunk_bytes(cells, None))
    response = api(r.people["owner"]).get(f"/api/review-tasks/{r.task}/evaluation")
    assert response.status_code == 200, response.text
    classes = {(row["kind"], row["class_name"]) for row in response.json()["classes"]}
    assert ("cell", "Stroma cell") in classes
    assert ("cell", "unclassified") not in classes


@pytest.mark.db
def test_every_listed_format_downloads_with_intervals_f1_and_recorded_review_time(
    api: ApiAs, database: str
) -> None:
    r = scenario(api, database)
    owner(
        database,
        f"UPDATE review_decisions SET created_at = submitted.submitted_at - interval '14 minutes' "
        f"FROM (SELECT task_id, slide_id, user_id, submitted_at FROM review_assignments "
        f"WHERE task_id = '{r.task}') AS submitted "
        f"WHERE review_decisions.task_id = submitted.task_id "
        f"AND review_decisions.slide_id = submitted.slide_id "
        f"AND review_decisions.user_id = submitted.user_id",
    )
    layout = {
        "blocks": [
            {
                "kind": "headline-numbers",
                "title": "Results",
                "metrics": ["sensitivity", "precision", "f1", "dice", "kappa", "cell-agreement"],
                "confidence_intervals": True,
            },
            {
                "kind": "region-metrics",
                "title": "Regions",
                "columns": ["sensitivity", "precision", "f1", "dice"],
            },
            {
                "kind": "reviewer-agreement",
                "title": "Agreement between reviewers",
                "parts": ["regions", "cells"],
            },
            {
                "kind": "slide-table",
                "title": "Each slide",
                "columns": ["objects", "disagreements", "time"],
                "sort_by": "time",
            },
            {"kind": "text", "title": "Methods"},
        ],
        "format": {
            "downloads": ["pdf", "docx", "html", "decisions", "objects", "geojson", "json"],
        },
    }
    saved = api(r.people["owner"]).put(f"/api/review-tasks/{r.task}/report-layout", json=layout)
    assert saved.status_code == 200, saved.text

    report = api(r.people["owner"]).get(f"/api/review-tasks/{r.task}/evaluation-report").json()
    listed_keys = [item["key"] for item in report["formats"]]
    assert listed_keys == ["pdf", "docx", "html", "decisions", "objects", "geojson", "json"]
    assert 840_000 <= report["slide_rows"][0]["review_ms"] < 845_000

    responses = {key: exported(api, r, EXPORT_OF_DOWNLOAD[key]) for key in listed_keys}
    assert responses["pdf"].headers["content-type"] == "application/pdf"
    assert (
        responses["docx"].headers["content-type"]
        == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    assert responses["html"].headers["content-type"].startswith("text/html")

    pdf_text = text_of(responses["pdf"].content)
    word_text = docx_text_of(responses["docx"].content)
    html_text = responses["html"].text
    for rendered in (pdf_text, word_text, html_text):
        assert "14 min" in rendered
        assert "Not recorded" not in rendered
        assert "0.09 to 0.91" in rendered
        assert "2000 resamples, seed 42" in rendered
        assert "F1, regions" in rendered
