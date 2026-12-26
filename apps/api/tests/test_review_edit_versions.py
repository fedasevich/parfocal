import threading
from typing import Any

import pytest
from db_support import ApiAs
from edit_support import Latest, family
from test_results_reread import held
from test_reviewed_layer import BOTH, LEFT, RIGHT, SQUARE, Review, review

pytestmark = pytest.mark.db

PARTS = [{"geometry": LEFT}, {"geometry": RIGHT}]


def put(api: ApiAs, r: Review, name: str, who: str = "first", **body: Any) -> Any:
    return api(r.people[who]).put(f"{r.base}/edits/{name}", json=body)


def clear(api: ApiAs, r: Review, name: str, version: int | None = None, **more: Any) -> Any:
    params = more if version is None else {"version": version, **more}
    return api(r.people["first"]).delete(f"{r.base}/edits/{name}", params=params)


def layer(api: ApiAs, r: Review, who: str = "first") -> Any:
    return api(r.people[who]).get(f"{r.base}/layer").json()


def outdated(response: Any) -> Any:
    assert (response.status_code, response.json()["code"]) == (409, "review-edit-changed"), (
        response.text
    )
    return response.json()["current"]


def test_a_second_tab_cannot_overwrite_the_first(api: ApiAs, database: str) -> None:
    r = review(api, database)
    tumor = str(r.tumor)
    first = put(api, r, "T1", geometry=LEFT, version=0)
    assert first.json()["versions"] == {"T1": 1}, first.text
    current = outdated(put(api, r, "T1", class_id=tumor, version=0))
    assert (current["object"], current["versions"]) == ("T1", {"T1": 1})
    assert (current["edit"]["geometry"], current["edit"]["class_id"]) == (LEFT, None)
    assert [edit["geometry"] for edit in layer(api, r)["edits"]] == [LEFT]
    mine = put(api, r, "T1", class_id=tumor, version=1)
    assert mine.json()["versions"] == {"T1": 2}, mine.text
    assert put(api, r, "T2", deleted=True, version=0).status_code == 200


def test_an_old_client_without_a_version_saves_first_edits_and_is_refused_later(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    assert put(api, r, "T1", geometry=LEFT).status_code == 200
    outdated(put(api, r, "T1", geometry=RIGHT))
    outdated(clear(api, r, "T1"))
    split = api(r.people["first"]).post(f"{r.base}/edits/T1/split", json={"parts": PARTS})
    outdated(split)
    merge = {"objects": ["T1", "T2"], "geometry": BOTH}
    outdated(api(r.people["first"]).post(f"{r.base}/merges", json=merge))
    assert [edit["geometry"] for edit in layer(api, r)["edits"]] == [LEFT]


def test_the_versions_count_on_after_an_undo_and_a_reload(api: ApiAs, database: str) -> None:
    r = review(api, database)
    put(api, r, "T1", geometry=LEFT, version=0)
    cleared = clear(api, r, "T1", 1)
    assert (cleared.status_code, cleared.json()) == (200, {"versions": {"T1": 2}})
    again = clear(api, r, "T1", 0)
    assert (again.status_code, again.json()) == (200, {"versions": {"T1": 2}})
    assert (layer(api, r)["edits"], layer(api, r)["versions"]) == ([], {"T1": 2})
    current = outdated(put(api, r, "T1", geometry=RIGHT, version=0))
    assert current["edit"] is None
    assert put(api, r, "T1", geometry=RIGHT, version=2).status_code == 200


def test_the_answers_alone_carry_one_tab_through_split_merge_and_undo(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    client = api(r.people["first"])
    known: dict[str, int] = {}

    def learn(response: Any) -> None:
        assert response.status_code in {200, 201}, response.text
        saved: Any = response.json()
        versions: dict[str, int] = (
            saved["versions"] if "versions" in saved else saved[0]["versions"]
        )
        known.update(versions)

    def edit(name: str, **body: Any) -> None:
        learn(put(api, r, name, version=family(known, name), **body))

    def undo(name: str) -> None:
        learn(clear(api, r, name, family(known, name)))

    def split(name: str) -> None:
        body = {"parts": PARTS, "version": family(known, name)}
        learn(client.post(f"{r.base}/edits/{name}/split", json=body))

    def merge(*names: str) -> None:
        versions = {name: family(known, name) for name in names}
        body = {"objects": names, "geometry": BOTH, "versions": versions}
        learn(client.post(f"{r.base}/merges", json=body))

    edit("T1", geometry=LEFT)
    edit("T1", geometry=SQUARE)
    split("T1")
    edit("T1a", class_id=str(r.tumor))
    split("T1b")
    edit("T1bb", deleted=True)
    merge("T1a", "T2")
    undo("T1a" if "T2" not in known else "T2")
    undo("T1b")
    undo("T1")
    edit("T2", deleted=True)
    merge_again = [edit["object"] for edit in layer(api, r)["edits"]]
    assert merge_again == ["T1", "T2"]
    undo("T1")
    undo("T2")
    assert layer(api, r)["edits"] == []
    assert layer(api, r)["versions"] == known


def test_undoing_a_split_sees_a_part_changed_in_another_tab(api: ApiAs, database: str) -> None:
    r = review(api, database)
    body = {"parts": PARTS, "version": 0}
    made = api(r.people["first"]).post(f"{r.base}/edits/T1/split", json=body)
    versions = made.json()[0]["versions"]
    assert versions == {"T1": 1, "T1a": 1, "T1b": 1}
    assert put(api, r, "T1a", deleted=True, version=1).status_code == 200
    current = outdated(clear(api, r, "T1", family(versions, "T1")))
    assert current["versions"] == {"T1": 1, "T1a": 2, "T1b": 1}
    assert clear(api, r, "T1", 4).status_code == 200


def test_a_conflict_shows_only_the_reviewers_own_edits(api: ApiAs, database: str) -> None:
    r = review(api, database)
    assert put(api, r, "T1", "second", geometry=RIGHT, version=0).status_code == 200
    assert put(api, r, "T1", "second", deleted=True, version=1).status_code == 200
    assert layer(api, r)["versions"] == {}
    assert put(api, r, "T1", geometry=LEFT, version=0).json()["versions"] == {"T1": 1}
    current = outdated(put(api, r, "T1", deleted=True, version=0))
    assert current["versions"] == {"T1": 1}
    assert (current["edit"]["geometry"], current["edit"]["deleted"]) == (LEFT, False)
    assert layer(api, r, "second")["versions"] == {"T1": 2}


def test_two_tabs_at_the_same_moment_save_one_edit(api: ApiAs, database: str) -> None:
    r = review(api, database)
    client = api(r.people["first"])
    start = threading.Barrier(2)
    codes: list[int] = []

    def tab(shape: dict[str, Any]) -> None:
        start.wait(timeout=20)
        body = {"geometry": shape, "version": 0}
        codes.append(client.put(f"{r.base}/edits/T1", json=body).status_code)

    tabs = [threading.Thread(target=tab, args=(shape,)) for shape in (LEFT, RIGHT)]
    for each in tabs:
        each.start()
    for each in tabs:
        each.join(timeout=30)
    assert sorted(codes) == [200, 409]
    assert layer(api, r)["versions"] == {"T1": 1}


def test_an_edit_waits_for_the_other_tab_that_is_still_saving(api: ApiAs, database: str) -> None:
    r = review(api, database)
    assert put(api, r, "T1", geometry=LEFT, version=0).status_code == 200
    first = r.people["first"].user_id
    mine = f"task_id = '{r.task}' AND slide_id = '{r.slide}' AND user_id = '{first}'"
    saving = (
        "INSERT INTO review_edit_versions (tenant_id, project_id, task_id, slide_id, user_id, "
        "kind, number, split, change) SELECT tenant_id, project_id, task_id, slide_id, user_id, "
        "kind, number, split, 'edited' FROM review_edits WHERE "
        f"{mine} AND EXISTS (SELECT 1 FROM review_assignments WHERE {mine} FOR NO KEY UPDATE)"
    )
    late = held(database, saving, lambda: put(api, r, "T1", geometry=RIGHT, version=1))
    assert outdated(late)["versions"] == {"T1": 2}


def test_the_latest_versions_are_always_accepted(api: ApiAs, database: str) -> None:
    r = review(api, database)
    client = Latest(api(r.people["first"]))
    for body in ({"geometry": LEFT}, {"class_id": str(r.tumor)}, {"deleted": True}):
        assert client.put(f"{r.base}/edits/C2", json=body).status_code == 200
    assert client.delete(f"{r.base}/edits/C2").status_code == 200


def wrong_class(api: ApiAs, r: Review, name: str) -> None:
    body = {"value": "disagree", "reasons": ["wrong_class"], "reason_class_id": str(r.tumor)}
    saved = api(r.people["first"]).put(f"{r.base}/decisions/{name}", json=body)
    assert saved.status_code == 200, saved.text


def test_an_outline_from_a_tab_that_does_not_know_the_decided_class_keeps_it(
    api: ApiAs, database: str
) -> None:
    r = review(api, database)
    tumor = str(r.tumor)
    wrong_class(api, r, "C2")
    drawn = put(api, r, "C2", geometry=LEFT, keep_class=True, version=0)
    assert (drawn.status_code, drawn.json()["class_id"]) == (200, tumor), drawn.text
    assert (drawn.json()["geometry"], drawn.json()["versions"]) == (LEFT, {"C2": 1})
    undone = clear(api, r, "C2", 1, keep_class=True)
    assert undone.json() == {"versions": {"C2": 2}}, undone.text
    [edit] = layer(api, r)["edits"]
    assert (edit["class_id"], edit["geometry"], edit["deleted"]) == (tumor, None, False)
    assert clear(api, r, "C2", 2).status_code == 200
    assert layer(api, r)["edits"] == []


def test_taking_back_an_outline_without_a_class_leaves_nothing(api: ApiAs, database: str) -> None:
    r = review(api, database)
    put(api, r, "C2", geometry=LEFT, keep_class=True, version=0)
    wrong_class(api, r, "C2")
    undecided = api(r.people["first"]).delete(f"{r.base}/decisions/C2")
    assert undecided.status_code == 204
    [edit] = layer(api, r)["edits"]
    assert (edit["class_id"], edit["geometry"]) == (None, LEFT)
    assert clear(api, r, "C2", 1, keep_class=True).json() == {"versions": {"C2": 2}}
    assert layer(api, r)["edits"] == []


def test_keeping_the_class_still_asks_about_another_tabs_edit(api: ApiAs, database: str) -> None:
    r = review(api, database)
    put(api, r, "T1", geometry=LEFT, keep_class=True, version=0)
    outdated(put(api, r, "T1", geometry=RIGHT, keep_class=True, version=0))
    outdated(clear(api, r, "T1", 0, keep_class=True))
    bodies: list[dict[str, Any]] = [
        {"class_id": str(r.tumor), "geometry": LEFT},
        {"deleted": True},
        {},
    ]
    for body in bodies:
        assert put(api, r, "T1", keep_class=True, version=1, **body).status_code == 422
