import uuid
from typing import Any

import pytest
from db_support import ApiAs
from order_support import run_orders
from test_annotate_sign_off import on_slide, post, two_slides
from test_query_counts import queries
from test_review_order import ordered
from test_review_tasks import Study, study
from workspace_support import owner

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

PEOPLE = ("owner", "admin", "viewer", "first", "second", "third", "outsider")
ALL_CHECKED = {"preset": "check-whole-slide-run"}
SQUARE = {"type": "Polygon", "coordinates": [[[0, 0], [9, 0], [9, 9], [0, 9], [0, 0]]]}
POINT = {"type": "Point", "coordinates": [1, 2]}


def annotate_task(api: ApiAs, s: Study, slides: int, **extra: Any) -> str:
    response = api(s.people["owner"]).post(
        s.tasks,
        json={
            "name": f"Annotate {slides}",
            "kind": "annotate",
            "slide_ids": [str(slide) for slide in s.slides[:slides]],
            "result_sets": [
                {"slide_id": str(slide), "result_set_id": str(s.sets[slide])}
                for slide in s.slides[:slides]
            ],
            "reviewer_ids": [s.user("first"), s.user("second")],
            "split": "everyone",
        }
        | extra,
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def release(database: str, task: str, user: str, slides: list[uuid.UUID]) -> None:
    named = ", ".join(f"'{slide}'" for slide in slides)
    owner(
        database,
        "UPDATE review_assignments SET released_at = now() "
        f"WHERE task_id = '{task}' AND user_id = '{user}' AND slide_id IN ({named})",
    )


def sign_off(database: str, task: str, slide: uuid.UUID, user: str) -> None:
    owner(
        database,
        "UPDATE review_task_slides SET signed_off_at = now(), "
        f"signed_off_by_user_id = '{user}' WHERE task_id = '{task}' AND slide_id = '{slide}'",
    )


def problem_of(response: Any) -> dict[str, Any]:
    body = response.json()
    return {key: body.get(key) for key in ("status", "code", "title", "detail")}


def same_as_one_by_one(
    api: ApiAs, principal: Any, task: str, slides: list[uuid.UUID]
) -> dict[str, int]:
    caller = api(principal)
    singles = {
        str(slide): caller.get(f"/api/review-tasks/{task}/slides/{slide}/check-status")
        for slide in slides
    }
    listed = caller.get(f"/api/review-tasks/{task}/check-statuses")
    shown = {slide: single for slide, single in singles.items() if single.status_code != 404}
    if not shown:
        assert listed.status_code == 404, listed.text
        assert all(problem_of(listed) == problem_of(one) for one in singles.values())
        return dict.fromkeys(singles, 404)
    if listed.status_code != 200:
        assert all(problem_of(listed) == problem_of(one) for one in shown.values()), listed.text
    else:
        entries = {entry["slide_id"]: entry for entry in listed.json()}
        assert list(entries) == list(shown)
        for slide, single in shown.items():
            if single.status_code == 200:
                assert entries[slide] == {
                    "slide_id": slide,
                    "status": single.json(),
                    "refused": None,
                }
            else:
                refused = {key: single.json()[key] for key in ("status", "code", "title")}
                assert entries[slide] == {"slide_id": slide, "status": None, "refused": refused}
    for slide in set(singles) - set(shown):
        assert slide not in listed.text
    return {slide: single.status_code for slide, single in singles.items()}


def test_every_person_hears_for_the_task_what_each_slide_says(api: ApiAs, database: str) -> None:
    s = study(database)
    elsewhere = study(database)
    task = annotate_task(api, s, 4, **ALL_CHECKED)
    run_orders(database, s.tenant_id)
    other = annotate_task(api, s, 3, name="Other")
    release(database, task, s.user("second"), s.slides[1:4])
    release(database, other, s.user("second"), [s.slides[0], s.slides[1]])
    base = f"/api/review-tasks/{task}/slides"
    for slide, who in ((0, "first"), (0, "second"), (1, "first")):
        checked = api(s.people[who]).post(f"{base}/{s.slides[slide]}/check")
        assert checked.status_code == 200, checked.text
    thread = api(s.people["first"]).post(
        f"{base}/{s.slides[1]}/threads",
        json={"title": "Margin", "body": "Look.", "anchor": {"kind": "point", "geometry": POINT}},
    )
    assert thread.status_code == 201, thread.text
    drawn = api(s.people["first"]).post(
        f"{base}/{s.slides[2]}/shared-layer/objects",
        json={"kind": "region", "geometry": SQUARE},
    )
    assert drawn.status_code == 201, drawn.text
    sign_off(database, task, s.slides[3], s.user("owner"))
    found = {who: same_as_one_by_one(api, s.people[who], task, s.slides) for who in PEOPLE} | {
        "elsewhere": same_as_one_by_one(api, elsewhere.people["owner"], task, s.slides)
    }
    seen = {who: sum(code == 200 for code in codes.values()) for who, codes in found.items()}
    assert seen == {
        "owner": 4,
        "admin": 0,
        "viewer": 4,
        "first": 4,
        "second": 2,
        "third": 0,
        "outsider": 0,
        "elsewhere": 0,
    }
    assert (
        api(s.people["owner"]).get(f"/api/review-tasks/{uuid.uuid4()}/check-statuses").status_code
        == 404
    )


def test_a_slide_whose_order_is_not_ready_is_refused_like_on_its_own(
    api: ApiAs, database: str
) -> None:
    o = ordered(database, api)
    task = two_slides(api, o, preset="check-sample")
    sign_off(database, task, o.slides[1], str(o.people["owner"].user_id))
    for who in o.people:
        found = same_as_one_by_one(api, o.people[who], task, o.slides)
        if who != "third":
            assert list(found.values()) == [409, 200], who
    run_orders(database, o.tenant)
    assert post(api, o, "first", f"{on_slide(o, task, 0)}/check").status_code == 200
    for who in o.people:
        found = same_as_one_by_one(api, o.people[who], task, o.slides)
        if who != "third":
            assert list(found.values()) == [200, 200], who
    status = api(o.people["owner"]).get(f"/api/review-tasks/{task}/check-statuses").json()
    assert status[0]["status"]["check_progress"]["scope"] > 0
    assert status[0]["status"]["unchecked_objects"] > 0


def test_a_review_task_is_refused_like_its_slides(api: ApiAs, database: str) -> None:
    o = ordered(database, api)
    for who in o.people:
        same_as_one_by_one(api, o.people[who], str(o.task), o.slides[:1])


@pytest.mark.parametrize("options", [{"preset": "mixed"}, ALL_CHECKED], ids=["warn", "all-checked"])
def test_the_statements_do_not_grow_with_the_slides(
    api: ApiAs, database: str, options: dict[str, str]
) -> None:
    s = study(database)
    small, large = (annotate_task(api, s, slides, **options) for slides in (1, 4))
    run_orders(database, s.tenant_id)
    for who in ("owner", "first"):
        counted = [
            queries(api, s, who, f"/api/review-tasks/{task}/check-statuses")
            for task in (small, large)
        ]
        print(f"{who}: {counted}")
        assert counted[0] == counted[1]
        assert counted[1] <= 14
