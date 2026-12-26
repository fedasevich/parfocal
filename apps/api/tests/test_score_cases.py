import copy
import io
import itertools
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
    band_table,
    coverage_line,
    curves,
    edges_of,
    label_x,
    lead,
    picture,
    share,
    too_few,
    x_of,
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
        "over 99%",
        "under 1%",
        "100%",
        "0%",
    ]


def test_the_band_table_speaks_in_percentages() -> None:
    [cells] = ScoreQuality.model_validate(CASES["almost-all"]["scores"]).overall
    assert [row[3] for row in band_table(cells)[1]] == [
        "over 99% (99% to over 99%)",
        "100% (over 99% to 100%)",
        "100% (99% to 100%)",
        "None judged",
    ]


def test_the_lines_stop_where_fewer_than_five_are_left() -> None:
    [group] = ScoreQuality.model_validate(CASES["one-kept"]["scores"]).overall
    for _, _, _, points in curves(group):
        last = points[-1][0]
        assert group.kept_right[last] + group.kept_wrong[last] >= 5
        assert group.kept_right[last + 1] + group.kept_wrong[last + 1] < 5


def test_every_band_is_as_wide_as_the_others_and_the_cutoff_stays_in_its_band() -> None:
    [group] = ScoreQuality.model_validate(CASES["normal"]["scores"]).overall
    edges = edges_of(group)
    places = [x_of(step, edges) for step in (0, 40, 55, 80, 100)]
    assert {round(b - a, 1) for a, b in itertools.pairwise(places)} == {95.0}
    assert x_of(90, edges) == (places[3] + places[4]) / 2


def test_no_text_of_the_picture_lies_under_the_pale_cover() -> None:
    for case in CASES.values():
        for group in ScoreQuality.model_validate(case["scores"]).overall:
            if group.kept_right:
                before, after = picture(group, case["cutoff"]).split('fill-opacity="0.68"/>')
                counts = [f">{band.judged:,}</text>" for band in group.bands]
                assert not any(count in before for count in counts)
                assert all(count in after for count in counts)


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
    assert abs(heights[0] - heights[1]) >= 13
    assert [label_x(100, line) for line in (99, 101, 60)] == [113, 87, 100]


@pytest.mark.filterwarnings("ignore::DeprecationWarning")
def test_a_sentence_stays_on_the_page_of_its_picture() -> None:
    pytest.importorskip("typst")
    [page] = [
        page for page in pages_of("regions-and-cells") if "Of the cells the AI scores" in page
    ]
    assert "Cells judged" in page
    assert "Inflammatory" in page
    assert "Reviewers judged 2,550 of the 18,245 cells" in page


@pytest.mark.filterwarnings("ignore::DeprecationWarning")
def test_a_heading_never_ends_a_page_without_its_text() -> None:
    pytest.importorskip("typst")
    [page] = [page for page in pages_of("all-right") if "Signature" in page]
    assert "Signature Signed by Daniel" in page
