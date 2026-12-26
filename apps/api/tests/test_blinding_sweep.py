import re
from collections.abc import Iterator

import pytest
from db_support import ApiAs
from submit_support import submitted as finished_submit
from test_blinding import SQUARE, Study, ok, study
from workspace_support import owner

from parfocal_api.openapi import openapi_schema

pytestmark = pytest.mark.db

SIGNED_ANEW_EACH_TIME = {"getTileAccess", "getRoomAccess", "exportMyPersonalData"}
PROGRESS_IS_NOT_BLINDED = {"getMyHome", "listReviewerWorkload"}
TIMESTAMP = re.compile(rb"\d{4}-\d\d-\d\dT[\d:.]+(Z|\+00:00)?")
SHARED_QUEUE = re.compile(rb'"queue_minutes":\d+')
ABOUT_A_PERSON = ("reviewer_id", "user_id")

Answers = dict[str, tuple[int, bytes]]


def questions(s: Study) -> Iterator[tuple[str, str]]:
    ids = {
        "task_id": s.task,
        "slide_id": s.slide,
        "project_id": s.project,
        "result_set_id": s.result_set,
        "annotation_id": s.added,
        "user_id": s.user("second"),
        "object_id": "T1",
        "kind": "region",
        "number": 1,
        "version": 1,
        "chunk": 0,
    }
    fixed = {"from": f"from=task&task_id={s.task}", "q": "q=second", "name": "name=Tumor"}
    for template, methods in openapi_schema()["paths"].items():
        named = set(re.findall(r"{(\w+)}", template))
        if "get" not in methods or not named <= set(ids):
            continue
        operation = methods["get"]["operationId"]
        if operation in SIGNED_ANEW_EACH_TIME:
            continue
        path = template.format(**{name: ids[name] for name in named})
        asked = {item["name"] for item in methods["get"].get("parameters", [])}
        base = [part for name, part in fixed.items() if name in asked - named]
        yield operation, f"{path}?{'&'.join(base)}"
        for name in ABOUT_A_PERSON:
            if name in asked - named:
                about = "&".join([*base, f"{name}={s.user('second')}"])
                yield f"{operation} by {name}", f"{path}?{about}"


def everything_shown_to(api: ApiAs, s: Study, who: str) -> Answers:
    answers: Answers = {}
    for name, path in questions(s):
        response = api(s.people[who]).get(path)
        answers[name] = (
            response.status_code,
            SHARED_QUEUE.sub(b"", TIMESTAMP.sub(b"", response.content)),
        )
    return answers


def changed(before: Answers, after: Answers) -> set[str]:
    return {name for name, answer in after.items() if answer != before[name]}


def second_reviewer_works_on(api: ApiAs, s: Study) -> None:
    second = api(s.people["second"])
    ok(second.post(f"{s.base}/reopen", json={"reason": "A second look"}))
    ok(
        second.put(
            f"{s.base}/decisions/T1",
            json={"value": "disagree", "reasons": ["not_class"], "note": "Not a tumor"},
        )
    )
    ok(second.put(f"{s.base}/opinion", json={"answers": {"comment": "Changed my mind"}}))
    ok(second.post(f"{s.base}/added", json={"kind": "region", "geometry": SQUARE}))
    for anchor in (
        {"kind": "point", "geometry": {"type": "Point", "coordinates": [4, 4]}},
        {"kind": "object", "object_id": "T1"},
    ):
        ok(
            second.post(
                f"{s.base}/threads",
                json={"title": "Look here", "body": "What is this?", "anchor": anchor},
            )
        )


@pytest.mark.parametrize("hidden", [False, True], ids=["blinded", "blinded-first-read"])
def test_nothing_a_blinded_reviewer_reads_changes_with_another_reviewers_work(
    api: ApiAs, database: str, hidden: bool
) -> None:
    s = study(api, database, blinded=True, hidden=hidden)
    before = everything_shown_to(api, s, "first")
    owner_before = everything_shown_to(api, s, "owner")
    assert sum(status == 200 for status, _ in before.values()) > 50
    second_reviewer_works_on(api, s)
    ok(finished_submit(api(s.people["second"]), s.base))
    assert changed(before, everything_shown_to(api, s, "first")) <= PROGRESS_IS_NOT_BLINDED
    assert len(changed(owner_before, everything_shown_to(api, s, "owner"))) > 5


def with_other_results(database: str, s: Study, changes: str) -> None:
    owner(
        database,
        "DO $$ BEGIN SET LOCAL session_replication_role = replica; "
        f"UPDATE result_objects SET {changes} WHERE result_set_id = '{s.result_set}'; END $$",
    )


def test_nothing_shown_before_the_first_read_depends_on_what_the_ai_found(
    api: ApiAs, database: str
) -> None:
    s = study(api, database, blinded=True, hidden=True)
    before = everything_shown_to(api, s, "first")
    owner_before = everything_shown_to(api, s, "owner")
    with_other_results(database, s, "geometry = ST_Translate(geometry, 3, 3), score = 7")
    assert changed(before, everything_shown_to(api, s, "first")) == set()
    assert changed(owner_before, everything_shown_to(api, s, "owner")) != set()


def test_a_reviewers_own_answers_do_not_name_a_confidence_the_task_hides(
    api: ApiAs, database: str
) -> None:
    s = study(api, database, blinded=True, hidden=False)
    first = api(s.people["first"])
    owner(database, f"UPDATE result_objects SET score = 201 WHERE result_set_id = '{s.result_set}'")

    def scores() -> list[object]:
        skipped = ok(first.put(f"{s.base}/skips/T2", json={})).json()
        listed = [
            *ok(first.get(f"{s.base}/decisions")).json(),
            *ok(first.get(f"{s.base}/skips")).json(),
        ]
        decided = ok(first.put(f"{s.base}/decisions/T1", json={"value": "agree"})).json()
        return [item["ai_score"] for item in (skipped, decided, *listed)]

    ok(first.put(f"{s.base}/decisions/T1", json={"value": "agree"}))
    assert 201 in scores()
    owner(
        database,
        'UPDATE review_tasks SET display = \'{"defaults": {"confidence": "hidden"}, '
        f'"locks": {{"confidence": "hidden"}}}}\' WHERE id = \'{s.task}\'',
    )
    assert set(scores()) == {None}
    ok(first.delete(f"{s.base}/skips/T2"))
    batch = {"decisions": [{"object": "T2", "answer": "agree"}]}
    batched = ok(first.post(f"{s.base}/decisions/batch", json=batch)).json()
    assert [item["ai_score"] for item in batched] == [None]
    for who in ("first", "second"):
        assert "ai_score" not in ok(api(s.people[who]).get("/api/me/personal-data")).text


def test_nothing_shown_depends_on_a_confidence_the_task_hides(api: ApiAs, database: str) -> None:
    s = study(api, database, blinded=True, hidden=False)
    owner(
        database,
        'UPDATE review_tasks SET display = \'{"defaults": {"confidence": "hidden"}, '
        f'"locks": {{"confidence": "hidden"}}}}\' WHERE id = \'{s.task}\'',
    )
    before = everything_shown_to(api, s, "first")
    owner_before = everything_shown_to(api, s, "owner")
    with_other_results(database, s, "score = 7")
    assert changed(before, everything_shown_to(api, s, "first")) == set()
    assert changed(owner_before, everything_shown_to(api, s, "owner")) != set()
