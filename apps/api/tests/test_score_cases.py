import copy
import io
import json
from datetime import UTC, datetime
from typing import Any

import pytest
from pypdf import PdfReader
from test_evaluation_paper import FIXTURE, ROOT, inputs_of

from parfocal_api.evaluation_exports import Version, paper_report, pdf_of
from parfocal_api.evaluation_paper import paper_of
from parfocal_api.evaluation_paper_scores import (
    MEASURES,
    coverage_line,
    label_x,
    lead,
    picture,
    share,
    too_few,
)
from parfocal_api.evaluation_paper_text import text_of
from parfocal_api.evaluation_scores import ScoreQuality
from parfocal_api.locales import DEFAULT_LOCALE
from parfocal_common.report_blocks import ReportFormat

CASES: dict[str, dict[str, Any]] = json.loads(
    (ROOT / "packages" / "test-fixtures" / "score-cases.json").read_text()
)


def report_of(name: str) -> Any:
    case = CASES[name]
    fixture = copy.deepcopy(FIXTURE)
    fixture["inputs"]["evaluation"]["scores"] = case["scores"]
    fixture["inputs"]["blocks"] = [
        {"kind": "ai-scores", "title": "How far to trust the score", "cutoff": case["cutoff"]}
    ]
    return paper_of(inputs_of(fixture))


def pages_of(name: str) -> list[str]:
    signed = datetime(2026, 10, 15, tzinfo=UTC)
    version = Version(number=1, checksum="sha256:0", signed_at=signed)
    report = paper_report(report_of(name), ReportFormat(), DEFAULT_LOCALE)
    reader = PdfReader(io.BytesIO(pdf_of(report, version)))
    return [" ".join(page.extract_text().split()) for page in reader.pages]


@pytest.mark.parametrize("name", list(CASES))
def test_the_sentences_match_the_cases_the_screen_is_tested_with(name: str) -> None:
    case = CASES[name]
    scores = ScoreQuality.model_validate(case["scores"])
    lines = [
        lead(group, case["cutoff"]) if group.kept_right else too_few(group)
        for group in scores.overall
    ]
    assert lines == case["lines"]
    assert [coverage_line(row) or "" for row in scores.coverage] == case["covered"]


def test_a_share_is_never_rounded_to_all_or_nothing() -> None:
    assert [share(1999, 2000), share(1, 2000), share(20, 20), share(0, 20)] == [
        ">99%",
        "<1%",
        "100%",
        "0%",
    ]


def test_precision_is_explained_only_where_it_is_shown() -> None:
    def shown(name: str) -> list[str]:
        return [text for page in text_of(report_of(name)) for text in page]

    assert MEASURES in shown("normal")
    assert MEASURES not in shown("19-judged")
    assert MEASURES not in shown("nothing-judged")


def test_the_two_names_and_the_counts_never_touch_a_line() -> None:
    group = ScoreQuality.model_validate(CASES["same-end"]["scores"]).overall[0]
    drawn = picture(group, 0.7)
    heights = [
        float(drawn.split(f">{name}<")[0].rsplit(' y="', 1)[1].split('"')[0])
        for name in ("Precision", "Sensitivity")
    ]
    assert abs(heights[0] - heights[1]) >= 10
    assert [label_x(100, line) for line in (99, 101, 60)] == [113, 87, 100]


@pytest.mark.filterwarnings("ignore::DeprecationWarning")
def test_a_sentence_stays_on_the_page_of_its_picture() -> None:
    pytest.importorskip("typst")
    [page] = [page for page in pages_of("regions-and-cells") if "Keep only the cells" in page]
    assert "Cells judged" in page
    assert "Reviewers judged 2,550 of the 18,245 cells" in page


@pytest.mark.filterwarnings("ignore::DeprecationWarning")
def test_a_heading_never_ends_a_page_without_its_text() -> None:
    pytest.importorskip("typst")
    [page] = [page for page in pages_of("all-right") if "Signature" in page]
    assert "Signature Signed by Daniel" in page
