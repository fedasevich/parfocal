import csv
import io
import json
import uuid
import zipfile
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
from chunk_support import cells_of
from db_support import ApiAs
from hand_case_support import good
from order_support import run_orders
from pypdf import PdfReader
from storage_support import TEST_STORAGE, with_store
from test_hidden_claim import quietly
from test_region_measurements import Made, add_layer
from test_stain_counts import (
    AREA,
    CELLS,
    EXAMPLE,
    HAND_MARKS,
    draw,
    rules,
    viewer_count,
    with_stain,
)
from workspace_support import join_project, make_project, make_workspace, owner

from parfocal_api.showcase_stains import STAIN_EXAMPLE
from parfocal_api.tables import Role
from parfocal_common.chunk_store import build_cells
from parfocal_common.ingest import slide_prefix
from parfocal_ingest.cell_stain_job import cell_stain_workflow
from parfocal_ingest.patch_export import patch_export_workflow
from parfocal_ingest.workflow import Resources

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

SQUARE = [600.0, 80.0, 640.0, 80.0, 640.0, 120.0, 600.0, 120.0]


@dataclass(frozen=True)
class Counting:
    api: ApiAs
    made: Made
    task: str

    @property
    def base(self) -> str:
        return f"/api/review-tasks/{self.task}/slides/{self.made.slide}/count"

    @property
    def stain(self) -> str:
        return f"/api/result-sets/{self.made.layer}/stain"

    def id_of(self, who: str) -> str:
        return str(self.made.workspace.people[who].user_id)

    def get(self, who: str, path: str = "", of: str | None = None) -> Any:
        params = {} if of is None else {"user_id": self.id_of(of)}
        return self.api(self.made.workspace.people[who]).get(f"{self.base}{path}", params=params)

    def send(self, who: str, method: str, path: str, body: Any = None) -> Any:
        client = self.api(self.made.workspace.people[who])
        return client.request(method, f"{self.base}{path}", json=body)

    def at(self, who: str, method: str, path: str, **sent: Any) -> Any:
        return self.api(self.made.workspace.people[who]).request(method, path, **sent)

    def reopen(self, who: str, of: str) -> Any:
        return self.at(who, "POST", f"{self.base}/reopen", params={"user_id": self.id_of(of)})

    def mark(self, who: str, marks: dict[int, str | None]) -> Any:
        body = {"marks": [{"cell": cell, "mark": mark} for cell, mark in marks.items()]}
        return self.send(who, "PUT", "/marks", body)

    def cut(self, who: str, revision: int, **changed: Any) -> Any:
        return self.send(who, "PUT", "/rules", {"revision": revision, "rules": rules(**changed)})

    def edit(self, who: str, **changed: Any) -> Any:
        body = {"kind": "add", "outline": SQUARE, "state": "positive", **changed}
        return self.send(who, "POST", "/edits", body)

    def submit(self, who: str, reason: str | None = None) -> Any:
        return self.send(who, "POST", "/submit", {"not_countable": reason})


def workspace(database: str) -> Made:
    people = make_workspace(
        database,
        {
            "owner": Role.RESEARCHER,
            "ann": Role.REVIEWER,
            "ben": Role.REVIEWER,
            "stranger": Role.REVIEWER,
        },
    )
    project = make_project(database, people.tenant_id)
    for label, member in people.people.items():
        join_project(database, project, member, "owner" if label == "owner" else "reviewer")
    return with_stain(
        database, Made(people, project, *add_layer(database, people, project, [AREA], CELLS))
    )


def draft(m: Made, way: str, **changed: Any) -> dict[str, Any]:
    return {
        "name": "Ki-67",
        "kind": "count",
        "count": {"way": way},
        "slide_ids": [str(m.slide)],
        "result_sets": [{"slide_id": str(m.slide), "result_set_id": str(m.layer)}],
        "reviewer_ids": [str(m.workspace.people[who].user_id) for who in ("ann", "ben")],
        "split": "everyone",
        **changed,
    }


def counting(api: ApiAs, database: str, way: str, **changed: Any) -> Counting:
    m = workspace(database)
    return add_task(api, m, way, **changed)


def add_task(api: ApiAs, m: Made, way: str, **changed: Any) -> Counting:
    client = api(m.workspace.people["owner"])
    path = f"/api/projects/{m.project}/review-tasks"
    made = good(client.post(path, json=draft(m, way, **changed)), 201).json()
    return Counting(api, m, made["id"])


def refused(answer: Any) -> tuple[int, str]:
    return answer.status_code, answer.json()["code"]


HIDDEN = (403, "other-count-hidden")


def person_in(found: dict[str, Any], c: Counting, who: str) -> dict[str, Any]:
    [person] = [item for item in found["people"] if item["user_id"] == c.id_of(who)]
    return person


def test_a_counting_task_says_how_it_counts(api: ApiAs, database: str) -> None:
    c = counting(api, database, "own", count={"way": "own", "cutoff": 0.25, "undefined": 0.05})
    path = f"/api/review-tasks/{c.task}"
    task = good(c.at("owner", "GET", path)).json()
    settings = {"way": "own", "cutoff": 0.25, "undefined": 0.05, "started": False}
    assert (task["kind"], task["count"]) == ("count", settings)
    state = good(c.get("ann")).json()
    assert state["count"]["rules"]["cutoffs"] == [0.25]
    assert (state["user_id"], state["can_change"]) == (c.id_of("ann"), True)
    good(c.at("owner", "PATCH", path, json={"count": {"way": "together"}}))
    good(c.mark("ann", {1: "positive"}))
    assert good(c.at("owner", "GET", path)).json()["count"]["started"] is True
    late = c.at("owner", "PATCH", path, json={"count": {"way": "own"}})
    assert refused(late) == (409, "count-started")
    good(c.at("owner", "PATCH", path, json={"count": {"way": "together"}, "name": "Ki-67 again"}))
    assert refused(c.at("owner", "PATCH", path, json={"kind": "annotate"})) == (
        409,
        "count-kind-fixed",
    )


@pytest.mark.parametrize(
    "wrong",
    [
        {"count": None},
        {"kind": "review", "scope": {"kind": "all-regions"}},
        {"scope": {"kind": "all-regions"}},
        {"ai_hidden_first_read": True},
        {"blind_first": True},
        {"count": {"way": "alone"}},
    ],
)
def test_a_counting_task_that_makes_no_sense_is_refused(
    api: ApiAs, database: str, wrong: dict[str, Any]
) -> None:
    m = workspace(database)
    client = api(m.workspace.people["owner"])
    body = draft(m, "own") | wrong
    assert client.post(f"/api/projects/{m.project}/review-tasks", json=body).status_code == 422


@pytest.mark.parametrize("case", EXAMPLE["cases"], ids=lambda case: case["name"])
def test_the_numbers_match_the_shared_example(
    api: ApiAs, database: str, case: dict[str, Any]
) -> None:
    c = counting(api, database, "together")
    good(c.send("ann", "PUT", "/rules", {"revision": 0, "rules": case["rules"]}))
    if case["marks"]:
        good(c.mark("ben", {int(cell): mark for cell, mark in case["marks"].items()}))
    table = good(c.get("ann", "/table")).json()
    found = table["whole"]
    [region] = table["regions"]
    assert table["set_by_hand"] == len(case["marks"])
    for name in ("positive", "negative", "undefined", "h_score", "positive_share"):
        assert region[name] == found[name]
    for name, value in case["numbers"].items():
        assert found[name] == value
    assert found["unmeasured"] == case["states"].count("unmeasured")
    assert found["left_out"] == case["states"].count("left-out")
    total = found["positive"] + found["negative"] + found["undefined"]
    assert found["share_low"] == found["positive"] / total
    assert found["share_high"] == (found["positive"] + found["undefined"]) / total


def test_two_people_share_one_count_and_the_last_mark_wins(api: ApiAs, database: str) -> None:
    c = counting(api, database, "together")
    assert good(c.mark("ann", {1: "positive"})).json()["marks"] == [{"cell": 1, "mark": None}]
    before = good(c.mark("ben", {1: "undefined"})).json()["marks"]
    assert before == [{"cell": 1, "mark": "positive"}]
    cell = good(c.get("ann", "/cells/1")).json()
    assert (cell["mark"], cell["marked_by"]) == ("undefined", c.id_of("ben"))
    first = good(c.cut("ann", 0, cutoffs=[0.3])).json()
    assert (first["revision"], first["changed_by_user_id"]) == (1, c.id_of("ann"))
    assert refused(c.cut("ben", 0, cutoffs=[0.5])) == (409, "stain-count-changed")
    seen = good(c.get("ben")).json()["count"]
    assert (seen["rules"]["cutoffs"], seen["changed_by_user_id"]) == ([0.3], c.id_of("ann"))
    good(c.mark("ann", {1: None}))
    assert good(c.get("ben", "/cells/1")).json()["mark"] is None
    assert refused(c.mark("ann", {4_000_000: "positive"})) == (404, "no-such-cell")
    alike = c.cut("ann", 1, hematoxylin=[0.5, 0.5, 0.5], dab=[0.5, 0.5, 0.5])
    assert refused(alike) == (400, "stain-colours-too-alike")
    for wrong in (rules(cutoffs=[0.2, 0.4]), rules(cutoffs=[]), rules(undefined=-0.1)):
        answer = c.send("ann", "PUT", "/rules", {"revision": 1, "rules": wrong})
        assert answer.status_code == 422


def test_a_shared_count_is_locked_for_everyone_until_an_owner_opens_it(
    api: ApiAs, database: str
) -> None:
    c = counting(api, database, "together")
    good(c.mark("ann", {1: "positive"}))
    told = good(c.submit("ben")).json()
    assert (told["submitted_by"], told["waiting_for"]) == (c.id_of("ben"), [])
    for answer in (
        c.mark("ann", {1: "negative"}),
        c.cut("ann", 0),
        c.edit("ann"),
        c.submit("ann"),
    ):
        assert refused(answer) == (409, "count-submitted")
    states = good(c.at("owner", "GET", f"/api/review-tasks/{c.task}/states")).json()
    assert states["slides"][0]["state"] == "submitted"
    assert all(person["submitted_at"] for person in states["slides"][0]["reviewers"])
    assert c.send("ann", "POST", "/reopen").status_code == 403
    again = good(c.send("owner", "POST", "/reopen")).json()
    assert (again["submitted_at"], len(again["waiting_for"])) == (None, 2)
    assert refused(c.send("owner", "POST", "/reopen")) == (409, "count-not-submitted")
    good(c.mark("ann", {1: "negative"}))
    assert refused(c.get("ann", "/agreement")) == (409, "count-is-shared")


def test_only_the_people_of_the_slide_count_it(api: ApiAs, database: str) -> None:
    c = counting(api, database, "together")
    assert refused(c.mark("owner", {1: "positive"})) == (403, "not-assigned")
    assert refused(c.submit("owner")) == (403, "not-assigned")
    assert good(c.get("owner")).json()["can_change"] is False
    for path in ("", "/marks", "/edits", "/table", "/table.csv", "/cells/1", "/inside"):
        assert c.get("stranger", path).status_code == 404
    assert c.mark("stranger", {1: "positive"}).status_code in (403, 404)


READS = ("", "/marks", "/edits", "/table", "/table.csv", "/cells/1")


def test_own_counts_stay_hidden_on_every_path_until_all_submit(api: ApiAs, database: str) -> None:
    c = counting(api, database, "own")
    viewer_count(database, c.made)
    good(c.mark("ann", {1: "positive"}))
    good(c.cut("ann", 0, cutoffs=[0.6]))
    good(c.edit("ann"), 201)
    ann_done = good(c.submit("ann")).json()
    assert ann_done["waiting_for"] == [c.id_of("ben")]
    for who in ("ben", "owner"):
        for path in READS:
            assert refused(c.get(who, path, of="ann")) == HIDDEN
        assert refused(c.get(who, "/agreement")) == (409, "counts-still-open")
    for path in READS[1:]:
        assert refused(c.get("owner", path)) == (409, "counts-still-open")
    shell = good(c.get("owner")).json()
    assert (shell["user_id"], shell["count"]["revision"]) == (None, 0)
    assert shell["count"]["rules"]["cutoffs"] == [0.2]
    waiting = [person["user_id"] for person in shell["people"] if person["submitted_at"] is None]
    assert waiting == [c.id_of("ben")]
    mine = good(c.get("ben")).json()
    assert (mine["count"]["revision"], mine["count"]["changed_by_user_id"]) == (0, None)
    assert good(c.get("ben", "/marks")).json()["positive"] == []
    assert good(c.get("ben", "/edits")).json() == []

    old = good(c.at("ben", "GET", c.stain)).json()
    assert (old["count_hidden"], old["count"]["revision"]) == (True, 0)
    for path in ("/marks", "/table", "/table.csv"):
        assert refused(c.at("ben", "GET", f"{c.stain}{path}")) == HIDDEN
    assert good(c.at("ben", "GET", f"{c.stain}/finished-counts")).json() == []
    assert good(c.at("owner", "GET", f"{c.stain}/finished-counts")).json() == []
    assert good(c.at("owner", "GET", f"{c.stain}/marks")).json()["positive"] == [1, 2]

    good(c.submit("ben"))
    for who, other in (("ben", "ann"), ("ann", "ben"), ("owner", "ann")):
        for path in READS:
            good(c.get(who, path, of=other))
    assert refused(c.get("owner", "/table")) == (400, "name-a-person")
    assert good(c.at("ben", "GET", f"{c.stain}/marks")).json()["positive"] == [1, 2]
    finished = good(c.at("ben", "GET", f"{c.stain}/finished-counts")).json()
    assert {item["user_id"] for item in finished} == {c.id_of("ann"), c.id_of("ben")}


def test_an_open_own_count_hides_a_shared_one_on_the_same_slide(api: ApiAs, database: str) -> None:
    own = counting(api, database, "own")
    shared = add_task(api, own.made, "together")
    assert refused(shared.get("ann")) == HIDDEN
    assert refused(shared.mark("ann", {1: "positive"})) == HIDDEN
    good(own.submit("ann"))
    good(shared.mark("ann", {1: "positive"}))
    assert refused(shared.get("ben")) == HIDDEN


def test_opening_a_count_again_hides_the_others_and_keeps_the_first_state(
    api: ApiAs, database: str
) -> None:
    c = counting(api, database, "own")
    good(c.submit("ann"))
    good(c.mark("ben", {5: "negative"}))
    good(c.submit("ben"))
    first = good(c.get("owner", "/agreement")).json()
    good(c.reopen("owner", "ann"))
    assert refused(c.get("ann", "/marks", of="ben")) == HIDDEN
    assert refused(c.get("owner", "/agreement")) == (409, "counts-still-open")
    good(c.mark("ann", {5: "negative"}))
    good(c.submit("ann"))
    assert good(c.get("owner", "/agreement")).json() == first
    assert good(c.get("owner", "/marks", of="ann")).json()["negative"] == [5]


def test_the_agreement_matches_the_case_worked_out_by_hand(api: ApiAs, database: str) -> None:
    c = counting(api, database, "own")
    good(c.submit("ann"))
    good(c.mark("ben", {3: "positive", 5: "negative", 12: "left-out"}))
    good(c.submit("ben"))
    found = good(c.get("owner", "/agreement")).json()
    ann, ben = (person_in(found, c, who) for who in ("ann", "ben"))
    keys = ("positive", "negative", "undefined", "left_out")
    assert tuple(ann[key] for key in keys) == (7, 4, 2, 0)
    assert tuple(ben[key] for key in keys) == (6, 5, 1, 1)
    assert (ann["positive_share"], ben["positive_share"]) == (7 / 11, 6 / 11)
    assert (ann["share_low"], ann["share_high"]) == (7 / 13, 9 / 13)
    assert found["mean_share"] == pytest.approx(13 / 22)
    assert (found["lowest_share"], found["highest_share"]) == (6 / 11, 7 / 11)
    [pair] = found["pairs"]
    assert (pair["all"]["cells"], pair["all"]["kappa_cells"]) == (13, 11)
    assert pair["all"]["same_share"] == pytest.approx(10 / 13)
    assert pair["all"]["kappa"] == pytest.approx(2 / 3)
    assert (pair["doubtful"]["cells"], pair["doubtful"]["kappa_cells"]) == (4, 2)
    assert pair["doubtful"]["same_share"] == 0.25
    assert pair["doubtful"]["kappa"] == 0


def test_a_slide_that_cannot_be_counted_has_no_share(api: ApiAs, database: str) -> None:
    c = counting(api, database, "own")
    told = good(c.submit("ann", "The stain failed")).json()
    assert told["not_countable"] == "The stain failed"
    good(c.submit("ben"))
    found = good(c.get("owner", "/agreement")).json()
    ann, ben = (person_in(found, c, who) for who in ("ann", "ben"))
    assert (ann["not_countable"], ann["positive_share"]) == ("The stain failed", None)
    assert found["mean_share"] == ben["positive_share"]
    assert found["pairs"] == []
    whole = good(c.get("owner", "/table", of="ann")).json()["whole"]
    assert (whole["positive_share"], whole["share_low"], whole["share_high"]) == (None, None, None)
    again = good(c.reopen("owner", "ann"))
    assert again.json()["submitted_at"] is None
    assert good(c.get("ann")).json()["not_countable"] is None


def test_edits_reach_the_count_and_can_be_undone(api: ApiAs, database: str) -> None:
    c = counting(api, database, "together")
    start = good(c.get("ann", "/table")).json()

    def numbers() -> tuple[int, int, int]:
        whole = good(c.get("ann", "/table")).json()["whole"]
        return whole["positive"], whole["negative"], whole["undefined"]

    assert numbers() == (7, 4, 2)
    added = good(c.edit("ann"), 201).json()
    assert (added["darkness"], added["by"], added["inside"]) == (None, c.id_of("ann"), True)
    assert numbers() == (8, 4, 2)
    merged = good(c.edit("ben", kind="merge", hides=[1, 2], state="positive"), 201).json()
    assert numbers() == (9, 2, 2)
    reshaped = good(c.edit("ben", kind="reshape", hides=[3], state="negative"), 201).json()
    assert numbers() == (9, 3, 1)
    clash = c.edit("ann", kind="merge", hides=[3, 4], state="positive")
    assert refused(clash) == (409, "cell-already-edited")
    turned = good(c.send("ann", "PATCH", f"/edits/{merged['id']}", {"state": "negative"})).json()
    assert (turned["state"], turned["by"]) == ("negative", c.id_of("ann"))
    assert numbers() == (8, 4, 1)
    table = good(c.get("ann", "/table")).json()
    assert table["edited"] == 3
    [line, _] = csv.DictReader(io.StringIO(good(c.get("ann", "/table.csv")).text))
    assert (line["positive"], line["negative"], line["cells_edited"]) == ("8", "4", "3")
    assert len(good(c.get("ben", "/edits")).json()) == 3
    for edit in (added, merged, reshaped):
        assert c.send("ben", "DELETE", f"/edits/{edit['id']}").status_code == 204
    assert good(c.get("ann", "/table")).json() == start
    gone = c.send("ben", "DELETE", f"/edits/{added['id']}")
    assert gone.status_code == 404


@pytest.mark.parametrize(
    ("wrong", "status"),
    [
        ({"outline": [0, 0, 10, 10]}, 422),
        ({"outline": [0, 0, 10, 0, 10, 10, 4]}, 422),
        ({"outline": [0, 0, 10, 10, 10, 0, 0, 10]}, 400),
        ({"outline": [0, 0, 2500, 0, 2500, 10]}, 400),
        ({"outline": [float(at) for at in range(802)]}, 422),
        ({"hides": [1]}, 422),
        ({"kind": "merge", "hides": [1]}, 422),
        ({"kind": "merge", "hides": [1, 1]}, 422),
        ({"kind": "reshape", "hides": [1, 2]}, 422),
        ({"kind": "reshape", "hides": [4_000_000]}, 404),
        ({"state": "undefined"}, 422),
    ],
)
def test_an_edit_that_makes_no_sense_is_refused(
    api: ApiAs, database: str, wrong: dict[str, Any], status: int
) -> None:
    c = counting(api, database, "together")
    assert c.edit("ann", **wrong).status_code == status


def test_submitting_asks_once_for_the_darkness_of_new_cells(api: ApiAs, database: str) -> None:
    c = counting(api, database, "together")
    made = good(c.edit("ann"), 201).json()
    good(c.submit("ann"))
    jobs = owner(
        database,
        "SELECT j.input->>'count_id' FROM jobs j JOIN stain_counts s "
        f"ON s.id::text = j.input->>'count_id' WHERE s.task_id = '{c.task}'",
    )
    assert len(jobs) == 1
    owner(
        database,
        f"UPDATE stain_edits SET density = '{{4977,8889,10420}}' WHERE id = '{made['id']}'",
    )
    [told] = good(c.get("ben", "/edits")).json()
    assert told["darkness"] == pytest.approx(0.5, abs=0.001)
    assert told["at"] == made["at"]


def with_original(database: str, m: Made) -> None:
    key = f"{slide_prefix(m.workspace.tenant_id, m.slide)}Ki67-fields.tiff"
    content = (STAIN_EXAMPLE / "Ki67-fields.tiff").read_bytes()
    with_store(lambda store: store.put_object(key, content, "image/tiff"))
    owner(database, f"UPDATE slides SET original_key = '{key}' WHERE id = '{m.slide}'")


def test_the_worker_measures_the_new_cells_of_a_submitted_count(
    api: ApiAs, database: str, tmp_path: Path
) -> None:
    c = counting(api, database, "together")
    with_original(database, c.made)
    good(c.edit("ann", outline=[100.0, 40.0, 900.0, 40.0, 900.0, 160.0, 100.0, 160.0]), 201)
    good(c.submit("ann"))
    stain = cell_stain_workflow(lambda: Resources(storage=TEST_STORAGE, work_dir=tmp_path))
    run_orders(database, c.made.workspace.tenant_id, stain)
    [measured] = good(c.get("ann", "/edits")).json()
    assert 0 < measured["darkness"] < 1


def test_a_count_stays_inside_the_chosen_regions(api: ApiAs, database: str) -> None:
    m = workspace(database)
    draw(m, api(m.workspace.people["owner"]), [[50, 50], [450, 50], [450, 150], [50, 150]])
    c = add_task(api, m, "together", only_inside=["ROI 1"])
    good(c.mark("ann", dict(HAND_MARKS)))
    assert good(c.get("ann", "/inside")).json()["cells"] == [1, 2, 3, 4]
    inside = [200.0, 80.0, 240.0, 80.0, 240.0, 120.0]
    assert good(c.edit("ann", outline=inside), 201).json()["inside"] is True
    assert good(c.edit("ann"), 201).json()["inside"] is False
    table = good(c.get("ann", "/table")).json()
    assert table["inside"] == ["ROI 1"]
    whole = table["whole"]
    assert (whole["positive"], whole["negative"], whole["undefined"]) == (3, 1, 1)
    assert (whole["share_low"], whole["share_high"]) == (0.6, 0.8)
    good(c.submit("ann"))
    [finished] = good(c.at("owner", "GET", f"{c.stain}/finished-counts")).json()
    assert (finished["positive"], finished["positive_share"]) == (3, 0.75)


def test_the_file_holds_everyone_once_all_have_submitted(api: ApiAs, database: str) -> None:
    c = counting(api, database, "own")
    good(c.submit("ann"))
    alone = list(csv.DictReader(io.StringIO(good(c.get("ann", "/table.csv")).text)))
    assert {line["counted_by"] for line in alone} == {"ann"}
    good(c.submit("ben"))
    lines = list(csv.DictReader(io.StringIO(good(c.get("owner", "/table.csv")).text)))
    assert sorted(line["counted_by"] for line in lines) == ["ann", "ann", "ben", "ben"]
    assert lines[0]["positive_percent"] == "63.64"
    assert (lines[0]["lowest_percent"], lines[0]["highest_percent"]) == ("53.85", "69.23")


def last_active(c: Counting) -> dict[str, bool]:
    activity = good(c.at("owner", "GET", f"/api/review-tasks/{c.task}/activity")).json()
    [task] = good(c.at("owner", "GET", "/api/me/team")).json()["open"]
    seen = {item["user_id"]: item["last_decision_at"] for item in task["reviewers"]}
    assert seen == {item["user_id"]: item["last_decision_at"] for item in activity["reviewers"]}
    return {who: seen[c.id_of(who)] is not None for who in ("ann", "ben")}


def test_a_counting_task_is_no_review(api: ApiAs, database: str) -> None:
    c = counting(api, database, "together")
    task = f"/api/review-tasks/{c.task}"
    slide = f"{task}/slides/{c.made.slide}"
    assert refused(c.at("ann", "POST", f"{slide}/submit")) == (409, "counting-task")
    opinion = c.at("ann", "PUT", f"{slide}/opinion", json={"answers": {}})
    assert refused(opinion) == (409, "counting-task")
    assert refused(
        c.at("owner", "POST", f"{task}/reopen", json={"reason": "Counted wrong", "change": "none"})
    ) == (409, "counting-task")
    assert refused(c.at("owner", "GET", f"{task}/disagreement-queue")) == (409, "not-a-review-task")
    assert good(c.at("owner", "GET", f"{task}/activity")).json()["open_disagreements"] == 0
    [told] = [
        item["payload"]
        for item in good(c.at("ann", "GET", "/api/me/notifications")).json()["notifications"]
        if item["kind"] == "task-assigned"
    ]
    assert told["task_kind"] == "count"
    assert last_active(c) == {"ann": False, "ben": False}
    good(c.mark("ann", {1: "positive"}))
    assert last_active(c) == {"ann": True, "ben": False}
    [mine] = good(c.at("ann", "GET", "/api/me/review-tasks")).json()
    assert (mine["kind"], mine["status"]) == ("count", "in-review")
    good(c.submit("ann"))
    given = good(c.at("owner", "GET", "/api/me/assigned-tasks")).json()
    assert [(item["kind"], item["status"]) for item in given] == [("count", "submitted")]
    team = good(c.at("owner", "GET", "/api/me/team")).json()
    assert ([item["kind"] for item in team["done"]], team["open"]) == (["count"], [])


def notices(c: Counting, who: str) -> list[dict[str, Any]]:
    listed = good(c.at(who, "GET", "/api/me/notifications")).json()["notifications"]
    return [item for item in listed if item["kind"] != "task-assigned"]


def test_the_creator_hears_once_that_everyone_has_submitted(api: ApiAs, database: str) -> None:
    c = counting(api, database, "own")
    good(c.submit("ann"))
    assert notices(c, "owner") == []
    good(c.submit("ben"))
    [told] = notices(c, "owner")
    assert (told["kind"], told["task_id"]) == ("counts-submitted", c.task)
    assert told["payload"] == {
        "task_name": "Ki-67",
        "task_kind": "count",
        "title": "Everyone has submitted their count",
    }
    good(c.reopen("owner", "ann"))
    good(c.submit("ann"))
    assert len(notices(c, "owner")) == 1


def test_opening_a_count_again_sends_no_notice_as_for_a_review(api: ApiAs, database: str) -> None:
    c = counting(api, database, "own")
    good(c.submit("ann"))
    good(c.reopen("owner", "ann"))
    assert notices(c, "ann") == []


def test_a_person_added_after_a_shared_submission_has_nothing_to_do(
    api: ApiAs, database: str
) -> None:
    c = counting(api, database, "together")
    good(c.submit("ann"))
    body = {"user_id": c.id_of("stranger")}
    good(c.at("owner", "POST", f"/api/review-tasks/{c.task}/reviewers", json=body), 201)
    assert good(c.get("stranger")).json()["waiting_for"] == []
    slide = f"/api/review-tasks/{c.task}/slides/{c.made.slide}"
    assert c.at("owner", "DELETE", slide).status_code == 409


def test_nothing_is_counted_before_the_stain_is_measured(api: ApiAs, database: str) -> None:
    c = counting(api, database, "together")
    owner(database, f"DELETE FROM stain_measurements WHERE result_set_id = '{c.made.layer}'")
    for answer in (c.mark("ann", {1: "positive"}), c.cut("ann", 0), c.edit("ann"), c.submit("ann")):
        assert refused(answer) == (404, "stain-not-measured")
    assert good(c.send("ann", "POST", "/measure"), 202).json()["status"] == "queued"
    good(c.submit("ann", "The stain failed"))


def test_an_unknown_slide_or_a_review_task_has_no_count(api: ApiAs, database: str) -> None:
    c = counting(api, database, "together")
    missing = f"/api/review-tasks/{c.task}/slides/{uuid.uuid4()}/count"
    assert c.at("owner", "GET", missing).status_code == 404
    body = draft(c.made, "own") | {
        "kind": "review",
        "count": None,
        "scope": {"kind": "all-regions"},
    }
    path = f"/api/projects/{c.made.project}/review-tasks"
    review = good(c.at("owner", "POST", path, json=body), 201).json()["id"]
    answer = c.at("owner", "GET", f"/api/review-tasks/{review}/slides/{c.made.slide}/count")
    assert refused(answer) == (409, "not-a-count-task")


def with_chunks(database: str, m: Made) -> None:
    tenant = m.workspace.tenant_id
    built = build_cells(tenant, m.slide, m.layer, cells_of(CELLS, None, 2), 2)
    values = ",".join(
        f"('{tenant}', '{m.layer}', {entry.chunk}, {entry.x}, {entry.y}, {entry.width}, "
        f"{entry.height}, {entry.cell_count}, {entry.vertex_count}, '{entry.object_key}')"
        for entry in built.entries
    )
    quietly(
        database,
        "INSERT INTO result_chunks (tenant_id, result_set_id, chunk, x, y, width, height, "
        f"cell_count, vertex_count, object_key) VALUES {values}",
    )


def dataset_of(c: Counting, who: str = "owner") -> Any:
    return c.at(who, "GET", f"/api/review-tasks/{c.task}/dataset")


def files_of(answer: Any) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    with zipfile.ZipFile(io.BytesIO(good(answer).content)) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        [slide] = manifest["slides"]
        return manifest, json.loads(archive.read(slide["file"]["path"]))["features"]


def test_a_submitted_count_becomes_a_dataset_with_the_same_numbers(
    api: ApiAs, database: str
) -> None:
    c = counting(api, database, "together")
    with_chunks(database, c.made)
    assert refused(dataset_of(c))[0] == 409
    good(c.edit("ann"), 201)
    good(c.edit("ben", kind="merge", hides=[1, 2], state="negative"), 201)
    whole = good(c.get("ann", "/table")).json()["whole"]
    good(c.submit("ann"))
    task = f"/api/review-tasks/{c.task}"
    manifest, features = files_of(c.at("owner", "GET", f"{task}/training-dataset"))
    named = Counter(item["properties"]["classification"]["name"] for item in features)
    assert named == {"Positive": whole["positive"], "Negative": whole["negative"]}
    assert manifest["unsure_left_out"] == whole["undefined"]
    assert {item["name"] for item in manifest["classes"]} == {"Positive", "Negative"}
    origins = Counter(item["properties"]["parfocal"]["origin"] for item in features)
    assert (origins["human"], origins["ai-edited"]) == (1, 1)
    summary = good(dataset_of(c)).json()
    assert sum(summary["classes"].values()) == whole["positive"] + whole["negative"]
    frozen = good(c.at("owner", "POST", f"{task}/dataset-versions", json={}), 201).json()
    assert frozen["counts"]["classes"] == summary["classes"]
    good(c.reopen("owner", "ann"))
    assert refused(dataset_of(c))[0] == 409


def test_own_counts_enter_a_dataset_only_together_and_a_tie_is_left_out(
    api: ApiAs, database: str
) -> None:
    c = counting(api, database, "own")
    with_chunks(database, c.made)
    good(c.mark("ann", {1: "positive", 2: "positive"}))
    good(c.mark("ben", {1: "positive", 2: "negative"}))
    good(c.submit("ann"))
    assert refused(dataset_of(c))[0] == 409
    good(c.submit("ben"))
    task = f"/api/review-tasks/{c.task}"
    _, features = files_of(c.at("owner", "GET", f"{task}/training-dataset"))
    names = {
        item["properties"]["name"].split("-")[-1]: item["properties"]["classification"]["name"]
        for item in features
    }
    assert names.get("C1") == "Positive", sorted(names)
    assert "C2" not in names


def test_a_shared_link_shows_a_count_without_names_once_all_have_submitted(
    api: ApiAs, database: str
) -> None:
    c = counting(api, database, "own")
    made = good(c.at("owner", "POST", f"/api/review-tasks/{c.task}/evaluation/links"), 201).json()

    def shown() -> dict[str, Any]:
        answer = good(c.at("stranger", "GET", f"/api/shared-reports/{made['token']}")).json()
        assert answer["evaluation"] is None
        return answer["count"]

    good(c.submit("ann"))
    assert (shown()["slides_ready"], shown()["rows"]) == (0, [])
    good(c.submit("ben"))
    found = shown()
    whole = good(c.get("ann", "/table")).json()["whole"]
    assert [row["person"] for row in found["rows"]] == ["A", "B"]
    assert {(row["positive"], row["negative"], row["undefined"]) for row in found["rows"]} == {
        (whole["positive"], whole["negative"], whole["undefined"])
    }
    assert c.id_of("ann") not in str(found)


def test_patches_of_a_count_hold_the_cells_and_classes_of_its_dataset(
    api: ApiAs, database: str, tmp_path: Path
) -> None:
    c = counting(api, database, "together")
    with_chunks(database, c.made)
    with_original(database, c.made)
    task = f"/api/review-tasks/{c.task}"
    wanted = {"format": "coco", "tile_size": 2048}
    assert refused(c.at("owner", "POST", f"{task}/patch-exports", json=wanted)) == (
        409,
        "nothing-signed-off",
    )
    good(c.edit("ann"), 201)
    good(c.edit("ben", kind="merge", hides=[1, 2], state="negative"), 201)
    good(c.submit("ann"))
    manifest, features = files_of(c.at("owner", "GET", f"{task}/training-dataset"))
    started = good(c.at("owner", "POST", f"{task}/patch-exports", json=wanted), 202).json()
    cutting = patch_export_workflow(lambda: Resources(storage=TEST_STORAGE, work_dir=tmp_path))
    run_orders(database, c.made.workspace.tenant_id, cutting)
    answer = good(c.at("owner", "GET", f"{task}/patch-exports/{started['job_id']}"))
    with zipfile.ZipFile(io.BytesIO(answer.content)) as archive:
        cut = json.loads(archive.read("manifest.json"))
        coco = json.loads(archive.read("annotations.json"))
    assert (cut["skipped"], cut["classes"]) == ([], manifest["classes"])
    names = {item["id"]: item["name"] for item in coco["categories"]}
    expected = {
        item["properties"]["parfocal"]["id"]: item["properties"]["classification"]["name"]
        for item in features
    }
    assert {item["parfocal_id"]: names[item["category_id"]] for item in coco["annotations"]} == (
        expected
    )
    assert set(expected.values()) == {"Positive", "Negative"}


def test_an_open_own_count_keeps_the_patches_of_the_slide_hidden(api: ApiAs, database: str) -> None:
    c = counting(api, database, "together")
    good(c.submit("ann"))
    me = str(c.made.workspace.people["owner"].user_id)
    add_task(api, c.made, "own", reviewer_ids=[me, c.id_of("ann")])
    task = f"/api/review-tasks/{c.task}"
    assert refused(c.at("owner", "POST", f"{task}/patch-exports", json={})) == HIDDEN
    text = paper_text(c)
    assert "once you have submitted your own count" in text
    assert "%" not in text


def paper_text(c: Counting) -> str:
    pdf = good(c.at("owner", "GET", f"/api/review-tasks/{c.task}/evaluation/exports/report.pdf"))
    assert pdf.headers["content-disposition"].endswith('_count_report.pdf"')
    pages = PdfReader(io.BytesIO(pdf.content)).pages
    return " ".join(" ".join((page.extract_text() or "").split()) for page in pages)


def shown(share: float) -> str:
    return f"{100 * share:.1f}%"


def test_the_pdf_of_a_shared_count_has_the_numbers_of_the_results_page(
    api: ApiAs, database: str
) -> None:
    c = counting(api, database, "together")
    assert "Not submitted yet" in paper_text(c)
    good(c.submit("ann"))
    table = good(c.get("ann", "/table")).json()
    whole = table["whole"]
    text = paper_text(c)
    row = (
        f"{shown(whole['positive_share'])} (few cells) "
        f"{shown(whole['share_low'])} to {shown(whole['share_high'])} "
        f"{whole['positive']} {whole['negative']} {whole['undefined']} "
        f"{table['rules']['cutoffs'][0]:.2f} ± {table['rules']['undefined']:.2f} Submitted"
    )
    assert row in text, text
    assert "All slides submitted" in text
    preview = good(c.at("owner", "GET", f"/api/review-tasks/{c.task}/evaluation/preview")).json()
    assert preview["file_name"].endswith("_count_report.pdf")
    assert preview["pages"][0].startswith("<svg")
    good(c.reopen("owner", "ann"))
    good(c.submit("ann", "The stain failed"))
    assert "Not countable. The stain failed" in paper_text(c)


def test_the_pdf_of_own_counts_has_the_agreement_and_waits_for_everyone(
    api: ApiAs, database: str
) -> None:
    c = counting(api, database, "own")
    good(c.submit("ann"))
    text = paper_text(c)
    assert "once everyone on the slide has submitted" in text
    assert "%" not in text
    good(c.mark("ben", {3: "positive", 5: "negative", 12: "left-out"}))
    good(c.submit("ben"))
    found = good(c.get("owner", "/agreement")).json()
    text = paper_text(c)
    for person in found["people"]:
        numbers = f"{person['positive']} {person['negative']} {person['undefined']} 0.20 ±"
        assert numbers in text, text
        assert shown(person["positive_share"]) in text
    assert f"Mean share: {shown(found['mean_share'])}" in text
    [pair] = found["pairs"]
    for part in (pair["doubtful"], pair["all"]):
        row = f"{part['cells']} {shown(part['same_share'])} {part['kappa']:.2f} "
        assert f"{row}{part['kappa_cells']}" in text, text


def test_only_people_who_see_the_whole_task_get_the_pdf_of_a_count(
    api: ApiAs, database: str
) -> None:
    c = counting(api, database, "own")
    path = f"/api/review-tasks/{c.task}/evaluation"
    for end in ("exports/report.pdf", "preview"):
        assert c.at("ann", "GET", f"{path}/{end}").status_code == 403
        assert c.at("stranger", "GET", f"{path}/{end}").status_code in (403, 404)
    assert refused(c.at("owner", "GET", f"{path}/exports/objects.csv")) == (
        409,
        "not-a-review-task",
    )
