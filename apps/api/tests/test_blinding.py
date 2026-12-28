import asyncio
import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

import pytest
from db_support import ApiAs
from sqlalchemy.ext.asyncio import AsyncConnection
from submit_support import submitted as finished_submit
from test_annotations import make_class, make_slide
from test_audit import in_scope
from workspace_support import join_project, make_project, make_workspace, owner

from parfocal_api.blinding import reviewer_sight, sees_reviewer
from parfocal_api.principals import MemberPrincipal, database_scope
from parfocal_api.tables import Role

pytestmark = pytest.mark.db

SQUARE = {"type": "Polygon", "coordinates": [[[0, 0], [9, 0], [9, 9], [0, 9], [0, 0]]]}
ROLES = ("owner", "admin", "viewer", "first", "third")


@dataclass(frozen=True)
class Study:
    people: dict[str, MemberPrincipal]
    project: uuid.UUID
    slide: uuid.UUID
    result_set: uuid.UUID
    task: uuid.UUID
    hidden: bool
    added: uuid.UUID

    @property
    def base(self) -> str:
        return f"/api/review-tasks/{self.task}/slides/{self.slide}"

    def user(self, who: str) -> str:
        return str(self.people[who].user_id)


def ok(response: Any) -> Any:
    assert 200 <= response.status_code < 300, response.text
    return response


def make_result_set(database: str, tenant: uuid.UUID, project: uuid.UUID, slide: uuid.UUID) -> str:
    result_set = owner(
        database,
        "INSERT INTO result_sets (tenant_id, project_id, slide_id, name, source) "
        f"VALUES ('{tenant}', '{project}', '{slide}', 'HoVer-NeXt', 'import') RETURNING id",
    )[0][0]
    for number in (1, 2):
        owner(
            database,
            "INSERT INTO result_objects (tenant_id, result_set_id, kind, number, geometry, score) "
            f"VALUES ('{tenant}', '{result_set}', 'region', {number}, "
            f"ST_GeomFromText('POLYGON((0 0,{number}00 0,{number}00 50,0 50,0 0))', 0), 200)",
        )
    owner(
        database,
        "UPDATE result_sets SET status = 'ready', region_count = 2, cell_count = 5 "
        f"WHERE id = '{result_set}'",
    )
    return str(result_set)


SURE: dict[str, dict[str, str]] = {
    "agree": {"value": "agree"},
    "yes-no": {"answer": "yes"},
    "blind": {"answer": "class"},
}


def study(api: ApiAs, database: str, *, blinded: bool, hidden: bool, style: str = "agree") -> Study:
    workspace = make_workspace(
        database,
        {
            "owner": Role.RESEARCHER,
            "admin": Role.RESEARCHER,
            "viewer": Role.RESEARCHER,
            "first": Role.REVIEWER,
            "second": Role.REVIEWER,
            "third": Role.REVIEWER,
        },
        admins={"admin"},
    )
    people, tenant = workspace.people, workspace.tenant_id
    project = make_project(database, tenant)
    join_project(database, project, people["owner"], "owner")
    join_project(database, project, people["viewer"], "viewer")
    for label in ("first", "second", "third"):
        join_project(database, project, people[label], "reviewer")
    slide = make_slide(database, tenant, project)
    tumor = make_class(database, tenant, project)
    result_set = make_result_set(database, tenant, project, slide)
    owner(
        database,
        "INSERT INTO slide_counters (tenant_id, slide_id, letter, last) "
        f"VALUES ('{tenant}', '{slide}', 'T', 2), ('{tenant}', '{slide}', 'C', 5)",
    )
    task = ok(
        api(people["owner"]).post(
            f"/api/projects/{project}/review-tasks",
            json={
                "name": "Blinding task",
                "slide_ids": [str(slide)],
                "result_sets": [{"slide_id": str(slide), "result_set_id": result_set}],
                "reviewer_ids": [str(people["first"].user_id), str(people["second"].user_id)],
                "split": "everyone",
                "scope": {"kind": "all-regions"},
                "blinded": blinded,
                "ai_hidden_first_read": hidden,
                "decision": {"style": style},
            },
        )
    ).json()["id"]
    base = f"/api/review-tasks/{task}/slides/{slide}"
    second = people["second"]
    ok(api(second).put(f"{base}/opinion", json={"answers": {"comment": "Second's view"}}))
    added = ok(api(second).post(f"{base}/added", json={"kind": "region", "geometry": SQUARE}))
    if hidden:
        ok(api(second).post(f"{base}/first-read"))
    named = {"answer_class_id": str(tumor)} if style == "blind" else {}
    ok(api(second).put(f"{base}/decisions/T1", json={**SURE[style], **named}))
    ok(api(second).put(f"{base}/edits/T2", json={"deleted": True}))
    ok(finished_submit(api(second), f"{base}"))
    return Study(
        people,
        project,
        slide,
        uuid.UUID(result_set),
        uuid.UUID(task),
        hidden,
        uuid.UUID(added.json()["id"]),
    )


def others_work(s: Study) -> dict[str, str]:
    reviewer = f"reviewer_id={s.user('second')}"
    routes = {
        "listDecisions": f"{s.base}/decisions?{reviewer}",
        "getReviewedLayer": f"{s.base}/layer?{reviewer}",
        "getOpinion": f"{s.base}/opinion?{reviewer}",
        "exportReviewedLayer": f"{s.base}/export?{reviewer}",
        "getAnnotation": f"/api/slides/{s.slide}/annotations/{s.added}",
        "listAnnotationHistory": f"/api/slides/{s.slide}/annotations/{s.added}/history",
    }
    if s.hidden:
        routes["getFirstRead"] = f"{s.base}/first-read?{reviewer}"
    return routes


BY_ID = {"getAnnotation", "listAnnotationHistory"}


def expected_for(seen: str, s: Study) -> dict[str, int]:
    match seen:
        case "visible":
            return dict.fromkeys(others_work(s), 200)
        case "blind":
            return {name: 404 if name in BY_ID else 403 for name in others_work(s)}
        case _:
            return dict.fromkeys(others_work(s), 404)


def what_they_see(api: ApiAs, s: Study, who: str) -> dict[str, int]:
    found: dict[str, int] = {}
    for name, path in others_work(s).items():
        response = api(s.people[who]).get(path)
        if response.status_code == 403:
            assert response.json()["code"] == "other-reviewer", (name, response.text)
        found[name] = response.status_code
    return found


FIXED = {"owner": "visible", "viewer": "visible", "admin": "absent", "third": "absent"}

BLINDING = {
    "blinded": (
        {"blinded": True, "hidden": False},
        {"before-submit": "blind", "after-submit": "visible"},
    ),
    "not-blinded": (
        {"blinded": False, "hidden": False},
        {"before-submit": "visible", "after-submit": "visible"},
    ),
    "blinded-first-read": (
        {"blinded": True, "hidden": True},
        {"before-first-read": "blind", "before-submit": "blind", "after-submit": "visible"},
    ),
    "not-blinded-first-read": (
        {"blinded": False, "hidden": True},
        {"before-first-read": "blind", "before-submit": "visible", "after-submit": "visible"},
    ),
}


def step_to(api: ApiAs, s: Study, phase: str) -> None:
    first = s.people["first"]
    if phase == "before-submit" and s.hidden:
        ok(api(first).post(f"{s.base}/first-read"))
    if phase == "after-submit":
        ok(finished_submit(api(first), f"{s.base}"))


@pytest.mark.parametrize("kind", sorted(BLINDING))
def test_each_role_sees_other_reviewers_work_before_and_after_submit(
    api: ApiAs, database: str, kind: str
) -> None:
    settings, phases = BLINDING[kind]
    s = study(api, database, blinded=settings["blinded"], hidden=settings["hidden"])
    for phase, first_sees in phases.items():
        step_to(api, s, phase)
        for who in ROLES:
            seen = first_sees if who == "first" else FIXED[who]
            assert what_they_see(api, s, who) == expected_for(seen, s), (kind, phase, who)


def ai_view(api: ApiAs, s: Study, who: str) -> dict[str, object]:
    client = api(s.people[who])
    one = client.get(f"/api/result-sets/{s.result_set}")
    on_slide = client.get(f"/api/slides/{s.slide}/result-sets")
    areas = client.get(f"/api/slides/{s.slide}/areas")
    in_project = client.get(f"/api/projects/{s.project}/result-sets")
    client = api(s.people[who])
    export = client.get(f"{s.base}/export")
    layer = client.get(f"{s.base}/layer")
    crop = client.get(f"/api/slides/{s.slide}/cell-crops/1")
    return {
        "getCellCrop": crop.json().get("code", crop.status_code),
        "getResultSet": one.json().get("code", one.status_code),
        "listSlideResultSets": len(on_slide.json())
        if on_slide.is_success
        else on_slide.status_code,
        "listSlideAreas": len(areas.json()) if areas.is_success else areas.status_code,
        "listProjectResultSets": (
            len(in_project.json()) if in_project.is_success else in_project.status_code
        ),
        "exportReviewedLayer": export.json().get("code", export.status_code),
        "getReviewedLayer": (
            layer.json()["summary"]["regions"] if layer.is_success else layer.status_code
        ),
    }


SHOWN = {
    "getCellCrop": "cell-crop-missing",
    "getResultSet": 200,
    "listSlideResultSets": 1,
    "listSlideAreas": 2,
    "listProjectResultSets": 1,
    "exportReviewedLayer": 200,
    "getReviewedLayer": 2,
}
HIDDEN = {
    "getCellCrop": "ai-hidden",
    "getResultSet": "ai-hidden",
    "listSlideResultSets": 0,
    "listSlideAreas": 0,
    "listProjectResultSets": 0,
    "exportReviewedLayer": "ai-hidden",
    "getReviewedLayer": None,
}
OUT_OF_PROJECT = {
    "getCellCrop": "not-found",
    "getResultSet": "not-found",
    "listSlideResultSets": 404,
    "listSlideAreas": 404,
    "listProjectResultSets": 404,
    "exportReviewedLayer": "not-found",
    "getReviewedLayer": 404,
}
NOT_ASSIGNED = {**OUT_OF_PROJECT, "listProjectResultSets": 0}
AI_FOR_OTHERS = {
    "owner": SHOWN,
    "viewer": SHOWN,
    "admin": OUT_OF_PROJECT,
    "third": NOT_ASSIGNED,
}


@pytest.mark.parametrize("hidden", [True, False])
def test_the_ai_is_hidden_until_the_first_read_and_shown_after(
    api: ApiAs, database: str, hidden: bool
) -> None:
    s = study(api, database, blinded=True, hidden=hidden)
    phases = (("before-first-read", HIDDEN if hidden else SHOWN), ("before-submit", SHOWN))
    for phase, first_sees in phases:
        step_to(api, s, phase)
        assert ai_view(api, s, "first") == first_sees, phase
        assert ai_view(api, s, "second") == SHOWN, phase
        for who, sees in AI_FOR_OTHERS.items():
            assert ai_view(api, s, who) == sees, (phase, who)


def test_judging_the_ai_waits_for_the_first_read(api: ApiAs, database: str) -> None:
    s = study(api, database, blinded=True, hidden=True)
    first = s.people["first"]
    refused = [
        api(first).put(f"{s.base}/decisions/T1", json={"value": "agree"}),
        api(first).delete(f"{s.base}/decisions/T1"),
        api(first).put(f"{s.base}/edits/T1", json={"deleted": True}),
        api(first).delete(f"{s.base}/edits/T1"),
        api(first).put(f"{s.base}/decisions/T9", json={"value": "agree"}),
    ]
    assert [(r.status_code, r.json()["code"]) for r in refused] == [(409, "first-read-open")] * 5
    early = api(first).post(f"{s.base}/submit")
    assert (early.status_code, early.json()["code"]) == (409, "first-read-needed")
    ok(api(first).post(f"{s.base}/added", json={"kind": "cell", "geometry": SQUARE}))
    ok(api(first).put(f"{s.base}/opinion", json={"answers": {"comment": "Blind"}}))
    ok(api(first).post(f"{s.base}/first-read"))
    ok(
        api(first).put(
            f"{s.base}/decisions/T1", json={"value": "disagree", "reasons": ["artefact"]}
        )
    )
    unknown = api(first).put(f"{s.base}/decisions/T9", json={"value": "agree"})
    assert (unknown.status_code, unknown.json()["code"]) == (404, "unknown-object")
    ok(finished_submit(api(first), f"{s.base}"))


def stored_first_read(database: str, s: Study, who: str) -> tuple[object, ...]:
    return owner(
        database,
        "SELECT first_read_at, first_read::text FROM review_assignments "
        f"WHERE task_id = '{s.task}' AND user_id = '{s.user(who)}'",
    )[0]


def test_the_blind_first_read_is_kept_after_the_ai_is_shown(api: ApiAs, database: str) -> None:
    s = study(api, database, blinded=True, hidden=True)
    first = s.people["first"]
    ok(api(first).put(f"{s.base}/opinion", json={"answers": {"comment": "Blind"}}))
    drawn = ok(api(first).post(f"{s.base}/added", json={"kind": "region", "geometry": SQUARE}))
    recorded = ok(api(first).post(f"{s.base}/first-read")).json()
    assert (recorded["answers"], [item["code"] for item in recorded["added"]]) == (
        {"comment": "Blind"},
        [drawn.json()["code"]],
    )
    kept = stored_first_read(database, s, "first")
    ok(api(first).put(f"{s.base}/opinion", json={"answers": {"acceptable": 5, "comment": None}}))
    gone = api(first).delete(
        f"/api/slides/{s.slide}/annotations/{drawn.json()['id']}", params={"version": 1}
    )
    assert gone.status_code == 204
    ok(api(first).put(f"{s.base}/decisions/T1", json={"value": "agree"}))
    ok(finished_submit(api(first), f"{s.base}"))
    ok(api(first).post(f"{s.base}/reopen"))
    ok(finished_submit(api(first), f"{s.base}"))
    assert stored_first_read(database, s, "first") == kept
    later = ok(api(first).get(f"{s.base}/first-read")).json()
    assert later == recorded
    by_owner = ok(api(s.people["owner"]).get(f"{s.base}/first-read?reviewer_id={s.user('first')}"))
    assert by_owner.json() == recorded
    assert ok(api(first).get(f"{s.base}/opinion")).json()["answers"] == {"acceptable": 5}
    again = api(first).post(f"{s.base}/first-read")
    assert (again.status_code, again.json()["code"]) == (409, "first-read-recorded")
    with pytest.raises(Exception, match="kept as it was recorded"):
        owner(
            database,
            "UPDATE review_assignments SET first_read = '{}'::jsonb "
            f"WHERE task_id = '{s.task}' AND user_id = '{s.user('first')}'",
        )
    with pytest.raises(Exception, match="kept as it was recorded"):
        owner(
            database,
            "UPDATE review_assignments SET first_read_at = now() "
            f"WHERE task_id = '{s.task}' AND user_id = '{s.user('first')}'",
        )
    audit = owner(
        database,
        "SELECT details FROM audit_events "
        f"WHERE target_id = '{s.task}' AND action = 'task.first-read-submitted' ORDER BY seq",
    )
    assert len(audit) == 2
    assert "Blind" not in str(audit)


FIRST_READ_FORM = {
    "questions": [
        {
            "kind": "choice",
            "key": "blind_call",
            "label": "What do you see without the AI?",
            "options": ["Tumour", "No tumour"],
            "asked": "first-read",
        },
        {"kind": "scale", "key": "acceptable", "label": "Is the AI acceptable?", "asked": "aided"},
        {"kind": "text", "key": "comment", "label": "Comment"},
    ]
}


def task_on_form(api: ApiAs, s: Study, form: Mapping[str, Any], *, hidden: bool) -> str:
    owner_api = api(s.people["owner"])
    version = ok(owner_api.put(f"/api/projects/{s.project}/opinion-form", json=form)).json()
    task = ok(
        owner_api.post(
            f"/api/projects/{s.project}/review-tasks",
            json={
                "name": "Form task",
                "slide_ids": [str(s.slide)],
                "result_sets": [{"slide_id": str(s.slide), "result_set_id": str(s.result_set)}],
                "reviewer_ids": [s.user("first")],
                "split": "everyone",
                "scope": {"kind": "all-regions"},
                "ai_hidden_first_read": hidden,
                "opinion_form_version": version["version"],
            },
        )
    ).json()["id"]
    return f"/api/review-tasks/{task}/slides/{s.slide}"


def refused_code(response: Any) -> tuple[int, str]:
    return response.status_code, response.json()["code"]


def test_a_first_read_asks_only_its_questions_and_the_aided_read_the_rest(
    api: ApiAs, database: str
) -> None:
    s = study(api, database, blinded=True, hidden=True)
    base = task_on_form(api, s, FIRST_READ_FORM, hidden=True)
    first = api(s.people["first"])
    assert ok(first.get(f"{base}/opinion")).json()["read"] == "first-read"
    early = first.put(f"{base}/opinion", json={"answers": {"acceptable": 4}})
    assert refused_code(early) == (400, "question-not-in-this-read")
    ok(first.put(f"{base}/opinion", json={"answers": {"blind_call": "Tumour", "comment": "Blind"}}))
    recorded = ok(first.post(f"{base}/first-read")).json()
    assert recorded["answers"] == {"blind_call": "Tumour", "comment": "Blind"}
    assert ok(first.get(f"{base}/opinion")).json()["read"] == "aided"
    late = first.put(f"{base}/opinion", json={"answers": {"blind_call": "No tumour"}})
    assert refused_code(late) == (400, "question-not-in-this-read")
    ok(first.put(f"{base}/opinion", json={"answers": {"acceptable": 4, "comment": "Seen"}}))
    assert ok(first.get(f"{base}/opinion")).json()["answers"] == {
        "blind_call": "Tumour",
        "acceptable": 4,
        "comment": "Seen",
    }
    assert ok(first.get(f"{base}/first-read")).json() == recorded


def test_a_task_without_a_first_read_asks_every_question(api: ApiAs, database: str) -> None:
    s = study(api, database, blinded=True, hidden=True)
    base = task_on_form(api, s, FIRST_READ_FORM, hidden=False)
    first = api(s.people["first"])
    answers = {"blind_call": "No tumour", "acceptable": 3, "comment": "One read"}
    saved = ok(first.put(f"{base}/opinion", json={"answers": answers})).json()
    assert (saved["read"], saved["answers"]) == ("single", answers)


def test_a_form_stored_before_the_setting_asks_everything_in_both_reads(
    api: ApiAs, database: str
) -> None:
    s = study(api, database, blinded=True, hidden=True)
    owner(
        database,
        "UPDATE opinion_forms SET questions = "
        "(SELECT jsonb_agg(question - 'asked') FROM jsonb_array_elements(questions) question) "
        f"WHERE project_id = '{s.project}' AND version = 1",
    )
    first = api(s.people["first"])
    ok(first.put(f"{s.base}/opinion", json={"answers": {"acceptable": 2}}))
    assert ok(first.post(f"{s.base}/first-read")).json()["answers"] == {"acceptable": 2}
    ok(first.put(f"{s.base}/opinion", json={"answers": {"acceptable": 5}}))


def test_a_first_read_is_refused_where_it_does_not_apply(api: ApiAs, database: str) -> None:
    shown = study(api, database, blinded=True, hidden=False)
    plain = api(shown.people["first"]).post(f"{shown.base}/first-read")
    assert (plain.status_code, plain.json()["code"]) == (409, "no-first-read")
    assert plain.json()["title"] == "This task shows the AI from the start, so it has no first read"
    s = study(api, database, blinded=True, hidden=True)
    for who, status, code in (
        ("third", 404, "not-found"),
        ("viewer", 403, "not-assigned"),
        ("owner", 403, "not-assigned"),
        ("admin", 404, "not-found"),
    ):
        refused = api(s.people[who]).post(f"{s.base}/first-read")
        assert (refused.status_code, refused.json()["code"]) == (status, code), who
    missing = api(s.people["owner"]).get(f"{s.base}/first-read?reviewer_id={s.user('first')}")
    assert (missing.status_code, missing.json()["code"]) == (404, "first-read-missing")


def test_the_first_read_switch_locks_once_reviewers_start(api: ApiAs, database: str) -> None:
    s = study(api, database, blinded=True, hidden=False)
    task = f"/api/review-tasks/{s.task}"
    locked = api(s.people["owner"]).patch(task, json={"ai_hidden_first_read": True})
    assert (locked.status_code, locked.json()["code"]) == (409, "task-started")
    renamed = ok(api(s.people["owner"]).patch(task, json={"name": "Renamed", "blinded": False}))
    assert (renamed.json()["blinded"], renamed.json()["ai_hidden_first_read"]) == (False, False)
    same = ok(api(s.people["owner"]).patch(task, json={"ai_hidden_first_read": False}))
    assert same.json()["ai_hidden_first_read"] is False


def test_a_fresh_task_can_switch_the_first_read_on(api: ApiAs, database: str) -> None:
    s = study(api, database, blinded=True, hidden=False)
    other = ok(
        api(s.people["owner"]).post(
            f"/api/projects/{s.project}/review-tasks",
            json={
                "name": "Second task",
                "slide_ids": [str(s.slide)],
                "result_sets": [{"slide_id": str(s.slide), "result_set_id": str(s.result_set)}],
                "reviewer_ids": [s.user("first")],
                "split": "everyone",
                "scope": {"kind": "all-regions"},
            },
        )
    ).json()
    switched = ok(
        api(s.people["owner"]).patch(
            f"/api/review-tasks/{other['id']}", json={"ai_hidden_first_read": True}
        )
    )
    assert switched.json()["ai_hidden_first_read"] is True
    first = s.people["first"]
    assert ai_view(api, s, "first") == HIDDEN
    held = api(first).put(f"{s.base}/decisions/T1", json={"value": "agree"})
    assert (held.status_code, held.json()["code"]) == (409, "first-read-open")
    ok(api(first).post(f"/api/review-tasks/{other['id']}/slides/{s.slide}/first-read"))
    assert ai_view(api, s, "first") == SHOWN
    ok(api(first).put(f"{s.base}/decisions/T1", json={"value": "agree"}))


def roster_seen(api: ApiAs, s: Study, who: str) -> dict[str, Any]:
    caller = api(s.people[who])
    states = ok(caller.get(f"/api/review-tasks/{s.task}/states")).json()
    detail = ok(caller.get(f"/api/review-tasks/{s.task}")).json()
    listed = ok(caller.get(f"/api/projects/{s.project}/review-tasks")).json()
    slide = detail["slides"][0]
    return {
        "state_reviewers": sorted(r["user_id"] for r in states["slides"][0]["reviewers"]),
        "slide_state": states["slides"][0]["state"],
        "whole": states["whole"],
        "detail_reviewers": sorted(slide["reviewer_ids"]),
        "decision_count": slide["decision_count"],
        "listed_count": listed[0]["reviewer_count"],
        "detail_count": detail["reviewer_count"],
    }


def test_a_blinded_reviewer_sees_only_their_own_row_until_they_submit(
    api: ApiAs, database: str
) -> None:
    s = study(api, database, blinded=True, hidden=False)
    mine = s.user("first")
    both = sorted([mine, s.user("second")])
    before = roster_seen(api, s, "first")
    assert before["state_reviewers"] == [mine]
    assert before["detail_reviewers"] == [mine]
    assert before["decision_count"] == 0
    assert before["listed_count"] == before["detail_count"] == 1
    assert before["slide_state"] == "assigned"
    ok(finished_submit(api(s.people["first"]), f"{s.base}"))
    after = roster_seen(api, s, "first")
    assert after["state_reviewers"] == both
    assert (before["whole"], after["whole"]) == (False, False)
    assert after["detail_reviewers"] == both
    assert after["decision_count"] >= 1
    assert after["listed_count"] == after["detail_count"] == 2
    whole = roster_seen(api, s, "owner")
    assert whole["state_reviewers"] == both
    assert whole["whole"] is True
    assert whole["listed_count"] == 2


def test_an_unblinded_reviewer_sees_every_assigned_reviewer(api: ApiAs, database: str) -> None:
    s = study(api, database, blinded=False, hidden=False)
    seen = roster_seen(api, s, "first")
    assert seen["state_reviewers"] == sorted([s.user("first"), s.user("second")])
    assert seen["listed_count"] == 2


def sights(database: str, s: Study, who: str) -> dict[tuple[str, str], tuple[bool, bool]]:
    person = s.people[who]
    slides = {"in the task": s.slide, "elsewhere": uuid.uuid4()}
    readers: dict[str, uuid.UUID | None] = {name: one.user_id for name, one in s.people.items()}
    readers["nobody"] = None

    async def ask(connection: AsyncConnection) -> dict[tuple[str, str], tuple[bool, bool]]:
        sees = await reviewer_sight(connection, person, s.project, s.task)
        return {
            (place, name): (
                await sees_reviewer(connection, person, s.project, s.task, slide, reader),
                sees(slide, reader),
            )
            for place, slide in slides.items()
            for name, reader in readers.items()
        }

    return asyncio.run(in_scope(database, database_scope(person), ask))


@pytest.mark.parametrize("hidden", [False, True])
@pytest.mark.parametrize("blinded", [False, True])
def test_asking_once_for_a_task_gives_the_same_sight_as_asking_for_each_reviewer(
    api: ApiAs, database: str, blinded: bool, hidden: bool
) -> None:
    s = study(api, database, blinded=blinded, hidden=hidden)
    answers: set[bool] = set()
    for phase in ("start", "before-submit", "after-submit"):
        step_to(api, s, phase)
        for who in s.people:
            for asked, (alone, together) in sights(database, s, who).items():
                assert alone == together, (phase, who, asked)
                answers.add(alone)
    assert answers == {False, True}
