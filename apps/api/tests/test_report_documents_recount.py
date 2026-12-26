import csv
import io
import json
import math
import re
import uuid
from collections import Counter, defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from fractions import Fraction
from html.parser import HTMLParser
from itertools import combinations
from statistics import fmean
from typing import Any, cast

import docx
import pytest
from chunk_support import CellRow, chunk_bytes, put_chunk
from db_support import ApiAs
from hand_case_support import box, good, make_layer
from pypdf import PdfReader
from shapely import from_wkt
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union
from storage_support import ensure_bucket
from submit_support import submitted
from test_review_order import add_chunk
from workspace_support import join_project, make_project, make_workspace, owner

from parfocal_api.principals import MemberPrincipal
from parfocal_api.tables import Role
from parfocal_common.chunk_store import chunk_key
from parfocal_common.result_imports import result_set_prefix

pytestmark = pytest.mark.db

NAMES = {"first": "<img src=x> & Ada", "second": '=SUM("Ben")', "third": "Cyd 'Ω'"}
TUMOR, STROMA = "<b>Tumor</b>", "=Stroma"
AGREE = {"value": "agree"}
UNSURE = {"value": "unsure"}
SAID = {"agree": "Agree", "disagree": "Disagree", "unsure": "Not sure"}
NO = {"value": "disagree", "reasons": ["artefact"]}
METRICS = ["sensitivity", "precision", "f1", "dice"]
STROMA_OBJECTS = {("region", 3), ("region", 4), ("cell", 3), ("cell", 4)}
LAYOUT: dict[str, Any] = {
    "blocks": [
        {"kind": "headline-numbers", "title": "H", "metrics": [*METRICS, "kappa"]},
        {"kind": "region-metrics", "title": "R", "columns": METRICS},
        {"kind": "confusion-matrix", "title": "M"},
        {"kind": "reviewer-agreement", "title": "A", "parts": ["regions", "cells"]},
        {"kind": "disagreement-reasons", "title": "D"},
        {"kind": "opinion-answers", "title": "O"},
        {"kind": "slide-table", "title": "S", "columns": ["objects", "disagreements"]},
        {"kind": "worst-objects", "title": "W"},
    ],
    "format": {"decimals": 3, "orientation": "landscape", "appendices": ["methods"]},
}


@dataclass(frozen=True)
class Awkward:
    people: dict[str, MemberPrincipal]
    task: str
    slides: list[uuid.UUID]
    deleted: uuid.UUID

    def base(self, place: int) -> str:
        return f"{self.task}/slides/{self.slides[place]}"


def awkward(api: ApiAs, database: str) -> Awkward:
    ensure_bucket()
    space = make_workspace(
        database, {"owner": Role.RESEARCHER, **dict.fromkeys(NAMES, Role.REVIEWER)}
    )
    people, tenant = space.people, space.tenant_id
    project = make_project(database, tenant)
    join_project(database, project, people["owner"], "owner")
    for who, name in NAMES.items():
        join_project(database, project, people[who], "reviewer")
        shown = name.replace("'", "''")
        owner(
            database,
            f"UPDATE users SET display_name = '{shown}' WHERE id = '{people[who].user_id}'",
        )
    classes = [
        owner(
            database,
            "INSERT INTO project_classes (tenant_id, project_id, key, name, colour) "
            f"VALUES ('{tenant}', '{project}', {key}, '{name}', '#f87171') RETURNING id",
        )[0][0]
        for key, name in ((1, TUMOR), (2, STROMA), (3, "Immune"))
    ]
    regions = [
        {
            n: (box(n * 200, 0, n * 200 + 100, 100), at)
            for n, at in enumerate((0, 0, 1, 1, 0, 1), 1)
        },
        {1: (box(0, 0, 100, 100), 0)},
        {},
        {1: (box(0, 0, 100, 100), 0)},
    ]
    layers = [make_layer(database, tenant, project, found, 0.5) for found in regions]
    for _, layer in layers:
        for position, class_id in enumerate(classes[:2]):
            owner(
                database,
                "INSERT INTO result_set_classes "
                "(tenant_id, project_id, result_set_id, position, source_name, class_id) "
                f"VALUES ('{tenant}', '{project}', '{layer}', {position}, 'm{position}', "
                f"'{class_id}')",
            )
    slide, layer = layers[0]
    owner(
        database,
        "UPDATE result_objects SET geometry = ST_GeomFromText('POLYGON((200 0,300 0,300 100,"
        "200 100,200 0),(220 20,280 20,280 80,220 80,220 20))', 0) "
        f"WHERE result_set_id = '{layer}' AND number = 1",
    )
    cells: list[CellRow] = [(n, int(n > 2), 100, n * 100.0, 300.0) for n in range(1, 5)]
    key = chunk_key(result_set_prefix(tenant, slide, layer), 0)
    add_chunk(database, tenant, key, layer, 0, cells)
    put_chunk(key, chunk_bytes(cells, None))
    owner(database, f"UPDATE result_sets SET cell_count = 4 WHERE id = '{layer}'")
    owner(
        database,
        f"UPDATE slide_counters SET last = 4 WHERE slide_id = '{slide}' AND letter = 'C'",
    )
    ids = ", ".join(f"'{found}'" for _, found in layers)
    owner(database, f"UPDATE result_sets SET status = 'ready' WHERE id IN ({ids})")
    lead = api(people["owner"])
    made = good(
        lead.post(
            f"/api/projects/{project}/review-tasks",
            json={
                "name": "Awkward <task>",
                "slide_ids": [str(found) for found, _ in layers],
                "result_sets": [
                    {"slide_id": str(on), "result_set_id": str(found)} for on, found in layers
                ],
                "reviewer_ids": [str(people[who].user_id) for who in NAMES],
                "split": "everyone",
                "scope": {"kind": "all-regions"},
                "decision": {"style": "agree"},
            },
        ),
        201,
    ).json()
    deleted = layers[3][0]
    good(lead.post(f"/api/projects/{project}/slides/delete", json={"slide_ids": [str(deleted)]}))
    owner(
        database,
        f"UPDATE review_tasks SET report_layout = '{json.dumps(LAYOUT)}' WHERE id = '{made['id']}'",
    )
    case = Awkward(
        people, f"/api/review-tasks/{made['id']}", [found for found, _ in layers[:3]], deleted
    )
    wrong = {"value": "disagree", "reasons": ["wrong_class"], "reason_class_id": str(classes[1])}
    answers: dict[tuple[int, str], tuple[Any, Any, Any]] = {
        (0, "T1"): (AGREE, AGREE, AGREE),
        (0, "T2"): (AGREE, NO, UNSURE),
        (0, "T3"): (UNSURE, UNSURE, UNSURE),
        (0, "T4"): (NO, NO, NO),
        (0, "T5"): (AGREE, None, None),
        (0, "C1"): (AGREE, AGREE, AGREE),
        (0, "C2"): (wrong, wrong, wrong),
        (0, "C3"): (AGREE, UNSURE, AGREE),
        (0, "C4"): (None, {"value": "disagree", "reasons": ["not_a_cell"]}, None),
        (1, "T1"): (AGREE, AGREE, AGREE),
    }
    for (place, name), given in answers.items():
        for who, answer in zip(NAMES, given, strict=True):
            if answer is not None:
                path = f"{case.base(place)}/decisions/{name}"
                good(api(people[who]).put(path, json=answer))
    first = api(people["first"])
    good(first.put(f"{case.base(1)}/edits/T1", json={"geometry": box(0, 0, 50, 100)}))
    added = {"kind": "region", "geometry": box(0, 0, 10, 10), "class_id": str(classes[1])}
    good(api(people["second"]).post(f"{case.base(2)}/added", json=added), 201)
    good(first.put(f"{case.base(1)}/opinion", json={"answers": {"acceptable": 4}}))
    good(submitted(api(people["first"]), case.base(1)))
    return case


def shown(value: float | None, places: int = 3) -> str:
    if value is None:
        return "n/a"
    scaled = math.floor(Fraction(value) * 10**places + Fraction(1, 2))
    return f"{scaled // 10**places}.{scaled % 10**places:0{places}d}"


def wilson(part: int, whole: int) -> tuple[float, float]:
    z = 1.959963984540054
    centre = part + z * z / 2
    spread = z * math.sqrt(part * (whole - part) / whole + z * z / 4)
    return max(0.0, (centre - spread) / (whole + z * z)), min(
        1.0, (centre + spread) / (whole + z * z)
    )


def rate_text(part: int, whole: int) -> str:
    if whole == 0:
        return "n/a"
    low, high = wilson(part, whole)
    return f"{shown(part / whole)} ({shown(low)} to {shown(high)})"


def cohen(pairs: Sequence[tuple[str, str]]) -> float | None:
    size = len(pairs)
    left, right = Counter(a for a, _ in pairs), Counter(b for _, b in pairs)
    chance = sum(left[name] * right[name] for name in left) / size**2
    return None if chance == 1 else (sum(a == b for a, b in pairs) / size - chance) / (1 - chance)


@dataclass
class Recount:
    tallies: dict[tuple[str, str], Counter[str]]
    dice: dict[str, float]
    overall_dice: float
    mean_kappa: float
    fleiss: float
    between: tuple[int, int]
    with_ai: tuple[int, int]
    reasons: Counter[str]
    values: Counter[str]
    objects: dict[str, tuple[int, int]]
    labels: dict[Any, str]
    confusion: Counter[tuple[str, str]]
    given: dict[Any, dict[str, str]]

    def total(self, name: str) -> int:
        return sum(found[name] for (kind, _), found in self.tallies.items() if kind == "region")


def recount(database: str, case: Awkward) -> Recount:
    task = case.task.rsplit("/", 1)[-1]
    regions = {
        (slide, "region", int(str(number))): (str(name), from_wkt(str(outline)))
        for slide, number, name, outline in owner(
            database,
            "SELECT s.slide_id, o.number, c.name, ST_AsText(o.geometry) "
            "FROM review_task_slides s JOIN result_objects o USING (result_set_id) "
            "JOIN result_set_classes k ON k.result_set_id = o.result_set_id "
            "AND k.position = o.class_index JOIN project_classes c ON c.id = k.class_id "
            f"WHERE s.task_id = '{task}'",
        )
    }
    names: dict[Any, str] = {key: name for key, (name, _) in regions.items()}
    names |= {
        (case.slides[0], "cell", number): TUMOR if number < 3 else STROMA for number in range(1, 5)
    }
    given: dict[Any, dict[Any, str]] = defaultdict(dict)
    reasons: Counter[str] = Counter()
    picked: dict[Any, set[str | None]] = defaultdict(set)
    for slide, kind, number, user, value, codes, other in owner(
        database,
        "SELECT d.slide_id, d.kind, d.number, d.user_id, d.value, d.reasons, c.name "
        "FROM review_decisions d LEFT JOIN project_classes c ON c.id = d.reason_class_id "
        f"WHERE d.task_id = '{task}'",
    ):
        key = (slide, str(kind), int(str(number)))
        given[key][user] = str(value)
        if value == "disagree":
            reasons.update(cast("list[str]", codes))
            picked[key].add(None if other is None else str(other))
    tallies: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    confusion: Counter[tuple[str, str]] = Counter()
    settled: dict[Any, str] = {}
    for key in {*regions, *given}:
        said = set(given[key].values())
        settled[key] = said.pop() if len(said) == 1 else "undecided"
        tallies[key[1], names[key]][settled[key]] += 1
        others: set[str | None] = picked[key] if settled[key] == "disagree" else set()
        other = next(iter(others)) if len(others) == 1 else None
        if other is not None:
            tallies[key[1], other]["missed"] += 1
        if key[1] == "cell" and (settled[key] == "agree" or other is not None):
            confusion[names[key], other or names[key]] += 1
    drawn = {
        (slide, "region", int(str(number))): from_wkt(str(outline))
        for slide, number, outline in owner(
            database,
            "SELECT slide_id, number, ST_AsText(geometry) FROM review_edits "
            f"WHERE task_id = '{task}' AND geometry IS NOT NULL",
        )
    }
    ai: dict[Any, list[BaseGeometry]] = defaultdict(list)
    people: dict[Any, list[BaseGeometry]] = defaultdict(list)
    for key, (name, outline) in regions.items():
        if settled[key] in ("agree", "disagree"):
            ai[key[0], name].append(outline)
        if settled[key] == "agree":
            people[key[0], name].append(drawn.get(key, outline))
    for slide, name, outline in owner(
        database,
        "SELECT a.slide_id, c.name, ST_AsText(a.geometry) FROM annotations a "
        f"JOIN project_classes c ON c.id = a.class_id WHERE a.task_id = '{task}' "
        "AND a.deleted_at IS NULL",
    ):
        tallies["region", str(name)]["missed"] += 1
        people[slide, str(name)].append(from_wkt(str(outline)))
    by_class: dict[str, list[float]] = defaultdict(list)
    by_slide: dict[Any, list[float]] = defaultdict(list)
    for slide, name in {*ai, *people}:
        one, other_area = unary_union(ai[slide, name]), unary_union(people[slide, name])
        value = 2 * one.intersection(other_area).area / (one.area + other_area.area)
        by_class[name].append(value)
        by_slide[slide].append(value)
    users = sorted({user for found in given.values() for user in found}, key=str)
    kappas = [
        cohen([(f[a], f[b]) for f in given.values() if a in f and b in f])
        for a, b in combinations(users, 2)
    ]
    full = [Counter(found.values()) for found in given.values() if len(found) == 3]
    seen = fmean((sum(n * n for n in row.values()) - 3) / 6 for row in full)
    chance = sum((sum(row[v] for row in full) / (3 * len(full))) ** 2 for v in settled_values())
    cells = {key: found for key, found in given.items() if key[1] == "cell" and found}
    shared = [found for found in cells.values() if len(found) > 1]
    labels = {key: str(label) for key, label in owner(database, "SELECT id, label FROM slides")}
    objects = {
        labels[slide]: (
            sum(key[0] == slide for key in settled),
            sum(
                "disagree" in given[key].values() or len(set(given[key].values())) > 1
                for key in settled
                if key[0] == slide
            ),
        )
        for slide in case.slides
    }
    return Recount(
        labels=labels,
        tallies=dict(tallies),
        dice={name: fmean(found) for name, found in by_class.items()},
        overall_dice=fmean(fmean(found) for found in by_slide.values()),
        mean_kappa=fmean(value for value in kappas if value is not None),
        fleiss=(seen - chance) / (1 - chance),
        between=(sum(len(set(found.values())) == 1 for found in shared), len(shared)),
        with_ai=(
            sum(settled[key] == "agree" for key in cells),
            sum(settled[key] != "undecided" for key in cells),
        ),
        reasons=reasons,
        values=Counter(value for found in given.values() for value in found.values()),
        objects=objects,
        confusion=confusion,
        given={
            key: {str(user): value for user, value in found.items()}
            for key, found in given.items()
            if found
        },
    )


def settled_values() -> tuple[str, str, str]:
    return "agree", "disagree", "unsure"


class Rows(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.rows: list[list[str]] = []
        self.words: list[str] = []
        self.tags: set[str] = set()
        self.open = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.tags.add(tag)
        if tag == "tr":
            self.rows.append([])
        if tag in ("td", "th"):
            self.rows[-1].append("")
            self.open = True

    def handle_endtag(self, tag: str) -> None:
        if tag in ("td", "th"):
            self.open = False

    def handle_data(self, data: str) -> None:
        self.words.append(data)
        if self.open:
            self.rows[-1][-1] += data


def squeezed(text: str) -> str:
    return re.sub(r"\s+", "", text)


def test_every_number_in_each_document_equals_a_count_from_the_stored_rows(
    api: ApiAs, database: str
) -> None:
    case = awkward(api, database)
    mine = recount(database, case)
    tumor, stroma = mine.tallies["region", TUMOR], mine.tallies["region", STROMA]
    assert (tumor["agree"], tumor["undecided"], tumor["missed"]) == (3, 1, 0)
    assert (stroma["disagree"], stroma["unsure"], stroma["undecided"]) == (1, 1, 1)
    assert stroma["missed"] == 1
    assert mine.overall_dice == pytest.approx((0.5 + 2 / 3 + 0) / 3)
    head = api(case.people["owner"])
    screen = good(head.get(f"{case.task}/evaluation")).json()
    report = good(head.get(f"{case.task}/evaluation-report")).json()
    names = {"agree": "true_positives", "disagree": "false_positives", "missed": "false_negatives"}
    names |= {"unsure": "unsure", "undecided": "undecided"}
    assert {
        (row["kind"], row["class_name"]): {name: row[key] for name, key in names.items()}
        for row in screen["classes"]
    } == {key: {name: found[name] for name in names} for key, found in mine.tallies.items()}
    assert screen["overall_dice"]["value"] == pytest.approx(mine.overall_dice)
    assert screen["mean_kappa"] == pytest.approx(mine.mean_kappa)
    assert screen["fleiss_kappa"] == pytest.approx(mine.fleiss)
    assert screen["decisions"]["counted"] == dict(mine.values)
    assert dict(screen["reasons"]) == dict(mine.reasons)
    assert (screen["cell_agreement_with_ai"]["numerator"]) == mine.with_ai[0]
    assert (screen["cell_agreement_with_ai"]["denominator"]) == mine.with_ai[1]
    assert report["slides"] == 3

    called = {str(case.people[who].user_id): name for who, name in NAMES.items()}
    assert set(report["reviewer_ids"]) == set(called)
    label_of = {
        (slide, kind, number): STROMA if (kind, number) in STROMA_OBJECTS else TUMOR
        for slide, kind, number in mine.given
    }

    def spanned(value: float | None, interval: dict[str, float] | None) -> str:
        if interval is None or value is None:
            return shown(value)
        return f"{shown(value)} ({shown(interval['low'])} to {shown(interval['high'])})"

    def f1(found: Counter[str]) -> float | None:
        whole = 2 * found["agree"] + found["disagree"] + found["missed"]
        return 2 * found["agree"] / whole if whole else None

    screened = {row["class_name"]: row for row in screen["classes"] if row["kind"] == "region"}
    counted_slides = [(label, found) for label, found in mine.objects.items() if found[0]]
    tables = [
        [
            name,
            rate_text(found["agree"], found["agree"] + found["missed"]),
            rate_text(found["agree"], found["agree"] + found["disagree"]),
            spanned(f1(found), screened[name]["f1_interval"]),
            spanned(mine.dice[name], screen["dice"][name]["interval"]),
        ]
        for name, found in ((TUMOR, tumor), (STROMA, stroma))
    ]
    tables += [
        ["Fleiss kappa", spanned(mine.fleiss, screen["fleiss_kappa_interval"])],
        ["Cohen kappa", spanned(mine.mean_kappa, screen["mean_kappa_interval"])],
        ["Cell agreement between reviewers", rate_text(*mine.between)],
        *([label, str(total), str(against)] for label, (total, against) in counted_slides),
        ["ID", "Slide", "Object", *(called[user] for user in report["reviewer_ids"])],
        *(
            [
                f"{'T' if kind == 'region' else 'C'}{number}",
                mine.labels[slide],
                f"{label_of[slide, kind, number]} {kind}",
                *(SAID.get(found.get(user, ""), "") for user in report["reviewer_ids"]),
            ]
            for (slide, kind, number), found in mine.given.items()
        ),
        *(
            [ai, *(str(mine.confusion[ai, agreed]) for agreed in sorted((TUMOR, STROMA)))]
            for ai in (TUMOR, STROMA)
        ),
    ]
    tp, fp, fn = (mine.total(name) for name in ("agree", "disagree", "missed"))
    tiles = [
        shown(tp / (tp + fn)),
        shown(tp / (tp + fp)),
        shown(2 * tp / (2 * tp + fp + fn)),
        shown(mine.overall_dice),
        shown(mine.mean_kappa),
    ]
    tally = ", ".join(
        f"{mine.values[value]} {word}"
        for value, word in (("agree", "agree"), ("disagree", "disagree"), ("unsure", "not sure"))
    )
    exports = f"{case.task}/evaluation/exports"
    page = good(head.get(f"{exports}/report.html")).text
    web = Rows()
    web.feed(page)
    assert "img" not in web.tags
    word = docx.Document(io.BytesIO(good(head.get(f"{exports}/report.docx")).content))
    word_rows = [[cell.text for cell in row.cells] for t in word.tables for row in t.rows]
    word_text = " ".join(
        [*(p.text for p in word.paragraphs), *(cell for row in word_rows for cell in row)]
    )
    pdf = PdfReader(io.BytesIO(good(head.get(f"{exports}/report.pdf")).content))
    pdf_text = squeezed("".join(found.extract_text() or "" for found in pdf.pages))
    for row in tables:
        assert row in web.rows, (row, web.rows)
        assert row in word_rows, (row, word_rows)
        assert squeezed("".join(row)) in pdf_text, (row, pdf_text)
    for text in (squeezed(" ".join(web.words)), squeezed(word_text), pdf_text):
        assert squeezed(f"The decisions count as {tally}.") in text
        assert "3slides·9objects" not in text
        for value in tiles:
            assert value in text, value
        assert str(case.deleted) not in text


def test_the_csv_files_hold_the_stored_rows_and_no_formula(api: ApiAs, database: str) -> None:
    case = awkward(api, database)
    mine = recount(database, case)
    head = api(case.people["owner"])
    exports = f"{case.task}/evaluation/exports"
    decisions, objects = (
        list(csv.DictReader(io.StringIO(good(head.get(f"{exports}/{name}")).text)))
        for name in ("decisions.csv", "objects.csv")
    )
    assert Counter(row["decision"] for row in decisions) == mine.values
    counted: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    for row in objects:
        said = "missed" if row["origin"] == "added" else row["consensus"]
        counted[row["kind"], row["class"].lstrip("'")][said] += 1
    counted["cell", STROMA]["missed"] += 1
    assert dict(counted) == mine.tallies
    for row in (*decisions, *objects):
        assert not any(value.startswith("=") for value in row.values())
        assert row["slide_id"] != str(case.deleted)


def test_a_shared_link_shows_the_same_headline_numbers_as_the_report(
    api: ApiAs, database: str
) -> None:
    case = awkward(api, database)
    mine = recount(database, case)
    head = api(case.people["owner"])
    link = good(head.post(f"{case.task}/evaluation/links"), 201).json()
    screen = good(head.get(f"{case.task}/evaluation")).json()
    api.principal = None
    answer = good(api.client.get(f"/api/shared-reports/{link['token']}"))
    shared = answer.json()["evaluation"]
    assert shared["overall_dice"] == screen["overall_dice"]
    assert shared["overall_dice"]["value"] == pytest.approx(mine.overall_dice)
    assert next(iter(shared["dice"].values()))["value"] != pytest.approx(mine.overall_dice)
    assert (shared["ai_result"], shared["rules"]) == (True, screen["rules"])
    for hidden in (*NAMES.values(), *(p.user_id for p in case.people.values()), *case.slides):
        assert json.dumps(str(hidden))[1:-1] not in answer.text
