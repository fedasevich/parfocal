import uuid
from typing import Any

import pytest
from db_support import ApiAs
from test_my_work import task
from test_review_tasks import Study, study
from workspace_support import owner

from parfocal_api.personal_data import EXPORTED_ELSEWHERE, NOT_EXPORTED, person_columns
from parfocal_api.principals import MemberPrincipal, PlatformOperator
from parfocal_common.data_classes import PERSONAL
from parfocal_common.db import metadata

OPERATOR = PlatformOperator("erasure-operator")


def judge(database: str, s: Study, task_id: str, who: str, number: int) -> None:
    owner(
        database,
        "INSERT INTO review_decisions (tenant_id, project_id, task_id, slide_id, user_id, "
        "kind, number, "
        f"value, style, answer) VALUES ('{s.tenant_id}', '{s.project}', '{task_id}', "
        f"'{s.slides[0]}', '{s.people[who].user_id}', 'region', {number}, 'agree', 'agree', "
        "'agree')",
    )


def export(api: ApiAs, who: MemberPrincipal) -> dict[str, Any]:
    response = api(who).get("/api/me/personal-data")
    assert response.status_code == 200, response.text
    return response.json()


def test_every_personal_column_is_exported_or_has_a_reason() -> None:
    tables = {
        table.name
        for table in metadata.sorted_tables
        if any(column.info is PERSONAL for column in table.c)
    }
    handled = set(person_columns()) | {"invitations"} | set(EXPORTED_ELSEWHERE) | set(NOT_EXPORTED)
    assert tables - handled == set()
    assert {"review_decisions", "opinions", "review_edits", "annotations"} <= set(person_columns())


@pytest.mark.db
def test_a_person_exports_their_own_data_and_nobody_elses(api: ApiAs, database: str) -> None:
    s = study(database)
    round_one = task(
        api, s, name="Round 1", folder_ids=[], reviewer_ids=[s.user("first"), s.user("second")]
    )
    judge(database, s, round_one["id"], "first", 1)
    judge(database, s, round_one["id"], "second", 2)
    data = export(api, s.people["first"])
    assert data["profile"]["id"] == s.user("first")
    [workspace] = data["workspaces"]
    assert workspace["tenant_id"] == str(s.tenant_id)
    records = workspace["records"]
    assert [row["number"] for row in records["review_decisions"]] == [1]
    assert {row["user_id"] for row in records["review_assignments"]} == {s.user("first")}
    assert [row["role"] for row in records["project_members"]] == ["reviewer"]
    assert records["memberships"][0]["role"] == "reviewer"
    assert "review_tasks" not in records
    assert (
        export(api, s.people["owner"])["workspaces"][0]["records"]["review_tasks"][0]["name"]
        == "Round 1"
    )
    assert owner(
        database,
        "SELECT count(*) FROM audit_events "
        f"WHERE tenant_id = '{s.tenant_id}' AND action = 'person.data-exported'",
    ) == [(2,)]


@pytest.mark.db
def test_an_erased_person_keeps_their_work_under_a_former_member(api: ApiAs, database: str) -> None:
    s = study(database)
    round_one = task(api, s, name="Round 1", folder_ids=[], reviewer_ids=[s.user("first")])
    judge(database, s, round_one["id"], "first", 1)
    first = s.people["first"]
    owner(
        database,
        "INSERT INTO sessions (id_hash, subject, tokens, access_expires_at, expires_at) "
        f"VALUES (decode(md5(random()::text), 'hex'), '{first.subject}', '\\x00', "
        "now() + interval '1 hour', now() + interval '1 day')",
    )
    owner(database, f"INSERT INTO audit_people (subject) VALUES ('{first.subject}')")
    owner(
        database,
        "INSERT INTO linked_subjects (subject, user_id, sso_tenant_id) "
        f"SELECT 'sso-{first.user_id}', '{first.user_id}', tenant_id FROM memberships "
        f"WHERE user_id = '{first.user_id}' LIMIT 1",
    )
    erased = api(OPERATOR).post(f"/api/platform/users/{first.user_id}/erase")
    assert erased.status_code == 200, erased.text
    assert erased.json() == {
        "user_id": str(first.user_id),
        "sessions_ended": 1,
        "memberships_removed": 0,
        "memberships_kept": 1,
    }
    [(name, initials, email, subject)] = owner(
        database,
        f"SELECT display_name, initials, email, subject FROM users WHERE id = '{first.user_id}'",
    )
    assert (name, initials, email) == ("Former member", "FM", None)
    assert str(subject).startswith("erased:")
    assert owner(
        database, f"SELECT count(*) FROM linked_subjects WHERE user_id = '{first.user_id}'"
    ) == [(0,)]
    assert owner(
        database, f"SELECT count(*) FROM audit_people WHERE subject = '{first.subject}'"
    ) == [(0,)]
    assert owner(
        database, f"SELECT count(*) FROM review_decisions WHERE user_id = '{first.user_id}'"
    ) == [(1,)]
    third = s.people["third"]
    assert (
        api(OPERATOR)
        .post(f"/api/platform/users/{third.user_id}/erase")
        .json()["memberships_removed"]
        == 1
    )
    missing = api(OPERATOR).post(f"/api/platform/users/{uuid.uuid4()}/erase")
    assert (missing.status_code, missing.json()["code"]) == (404, "person-not-found")
    assert (
        api(s.people["admin"]).post(f"/api/platform/users/{third.user_id}/erase").status_code == 403
    )
