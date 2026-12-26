import asyncio
import json
import uuid
from typing import Any

import httpx2
import pytest
from db_support import APP_URL, ApiAs, with_database
from workspace_support import Workspace, make_workspace, owner

from parfocal_api.account_deletions import delete_waiting_accounts
from parfocal_api.principals import MemberPrincipal, PlatformOperator
from parfocal_api.tables import Role
from parfocal_api.zitadel_directory import ZitadelDirectory
from parfocal_common.db import create_engine

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

OPERATOR = PlatformOperator("operator-1")


class FakeZitadel:
    def __init__(self) -> None:
        self.accounts: dict[str, str] = {}
        self.down = False
        self.refuses = False
        self.calls: list[tuple[str, str]] = []

    def handle(self, request: httpx2.Request) -> httpx2.Response:
        subject = request.url.path.rsplit("/", 1)[-1]
        self.calls.append((request.method, subject))
        if self.down:
            raise httpx2.ConnectError("Zitadel is away")
        if subject not in self.accounts:
            return httpx2.Response(404, json={"message": "User could not be found"})
        if request.method == "GET":
            return httpx2.Response(
                200, json={"user": {"userId": subject, self.accounts[subject]: {}}}
            )
        if self.refuses:
            return httpx2.Response(403, json={"message": "No matching permissions found"})
        del self.accounts[subject]
        return httpx2.Response(200, json={})

    def directory(self) -> ZitadelDirectory:
        transport = httpx2.MockTransport(self.handle)
        return ZitadelDirectory(
            "https://zitadel.test", "token", httpx2.AsyncClient(transport=transport)
        )


@pytest.fixture
def zitadel(api: ApiAs, monkeypatch: pytest.MonkeyPatch) -> FakeZitadel:
    fake = FakeZitadel()
    monkeypatch.setattr(api.app.state, "account_directory", fake.directory())
    return fake


def workspace(database: str, zitadel: FakeZitadel) -> tuple[Workspace, MemberPrincipal]:
    w = make_workspace(
        database, {"admin": Role.RESEARCHER, "leaver": Role.REVIEWER}, admins={"admin"}
    )
    leaver = w.people["leaver"]
    zitadel.accounts[leaver.subject] = "human"
    return w, leaver


def erase(api: ApiAs, person: MemberPrincipal, **body: Any) -> Any:
    return api(OPERATOR).post(
        f"/api/platform/users/{person.user_id}/erase", json={"confirm": True} | body
    )


def waiting(api: ApiAs, subject: str) -> list[dict[str, Any]]:
    listed = api(OPERATOR).get("/api/platform/account-deletions")
    assert listed.status_code == 200, listed.text
    return [item for item in listed.json() if item["subject"] == subject]


def sweep(database: str, directory: ZitadelDirectory | None, subject: str) -> int:
    async def go() -> int:
        engine = create_engine(with_database(APP_URL, database))
        try:
            return await delete_waiting_accounts(engine, directory, [subject])
        finally:
            await engine.dispose()

    return asyncio.run(go())


def test_erasing_a_person_deletes_their_account_after_the_commit(
    api: ApiAs, database: str, zitadel: FakeZitadel
) -> None:
    w, leaver = workspace(database, zitadel)
    linked = f"sso-{leaver.user_id}"
    zitadel.accounts[linked] = "human"
    owner(
        database,
        "INSERT INTO linked_subjects (subject, user_id, sso_tenant_id) "
        f"VALUES ('{linked}', '{leaver.user_id}', '{w.tenant_id}')",
    )
    response = erase(api, leaver)
    assert response.status_code == 200, response.text
    assert response.json()["account"] == "waiting"
    assert zitadel.accounts == {}
    assert waiting(api, leaver.subject) == waiting(api, linked) == []
    again = erase(api, leaver)
    assert (again.status_code, again.json()["account"]) == (200, "none")


def test_nothing_is_erased_without_the_confirmation_that_it_cannot_be_undone(
    api: ApiAs, database: str, zitadel: FakeZitadel
) -> None:
    _, leaver = workspace(database, zitadel)
    refused = erase(api, leaver, confirm=False)
    assert (refused.status_code, refused.json()["code"]) == (409, "erasure-not-confirmed")
    assert "cannot be undone" in refused.json()["detail"].lower()
    assert zitadel.calls == []
    assert owner(database, f"SELECT subject FROM users WHERE id = '{leaver.user_id}'") == [
        (leaver.subject,)
    ]


def test_an_account_stays_until_the_last_workspace_erased_the_person(
    api: ApiAs, database: str, zitadel: FakeZitadel
) -> None:
    first, leaver = workspace(database, zitadel)
    second = make_workspace(database, {"admin": Role.RESEARCHER}, admins={"admin"})
    owner(
        database,
        "INSERT INTO memberships (tenant_id, user_id, role) "
        f"VALUES ('{second.tenant_id}', '{leaver.user_id}', 'reviewer')",
    )
    everywhere = erase(api, leaver)
    assert (everywhere.status_code, everywhere.json()["code"]) == (
        409,
        "person-in-several-workspaces",
    )
    asked = erase(api, leaver, confirm=False, tenant_id=str(first.tenant_id))
    assert "another workspace still has them" in asked.json()["detail"]
    one = erase(api, leaver, tenant_id=str(first.tenant_id))
    assert (one.status_code, one.json()["account"]) == (200, "kept"), one.text
    assert leaver.subject in zitadel.accounts
    assert zitadel.calls == []
    assert waiting(api, leaver.subject) == []
    assert owner(
        database,
        f"SELECT tenant_id FROM memberships WHERE user_id = '{leaver.user_id}' "
        "AND deactivated_at IS NULL",
    ) == [(second.tenant_id,)]
    assert owner(database, f"SELECT subject FROM users WHERE id = '{leaver.user_id}'") == [
        (leaver.subject,)
    ]
    last = erase(api, leaver, tenant_id=str(second.tenant_id))
    assert (last.status_code, last.json()["account"]) == (200, "waiting"), last.text
    assert leaver.subject not in zitadel.accounts
    outsider = erase(api, leaver, tenant_id=str(uuid.uuid4()))
    assert outsider.status_code == 404


def test_a_deletion_waits_while_zitadel_is_down_and_is_done_when_it_is_back(
    api: ApiAs, database: str, zitadel: FakeZitadel
) -> None:
    _, leaver = workspace(database, zitadel)
    zitadel.down = True
    assert erase(api, leaver).status_code == 200
    [item] = waiting(api, leaver.subject)
    assert (item["attempts"], item["last_error"], item["lasting_failure"]) == (
        1,
        "zitadel-failed",
        False,
    )
    for _ in range(2):
        assert sweep(database, zitadel.directory(), leaver.subject) == 0
    [item] = waiting(api, leaver.subject)
    assert (item["attempts"], item["lasting_failure"]) == (3, True)
    zitadel.down = False
    assert sweep(database, zitadel.directory(), leaver.subject) == 1
    assert leaver.subject not in zitadel.accounts
    assert waiting(api, leaver.subject) == []


def test_an_operator_retries_a_refused_deletion(
    api: ApiAs, database: str, zitadel: FakeZitadel
) -> None:
    _, leaver = workspace(database, zitadel)
    zitadel.refuses = True
    erase(api, leaver)
    [item] = waiting(api, leaver.subject)
    assert item["last_error"] == "zitadel-failed"
    zitadel.refuses = False
    path = f"/api/platform/account-deletions/{item['id']}/retry"
    retried = api(OPERATOR).post(path)
    assert retried.status_code == 200, retried.text
    assert waiting(api, leaver.subject) == []
    assert leaver.subject not in zitadel.accounts
    assert api(OPERATOR).post(path).status_code == 404


def test_an_account_that_is_already_gone_counts_as_deleted(
    api: ApiAs, database: str, zitadel: FakeZitadel
) -> None:
    _, leaver = workspace(database, zitadel)
    del zitadel.accounts[leaver.subject]
    assert erase(api, leaver).status_code == 200
    assert waiting(api, leaver.subject) == []
    assert ("DELETE", leaver.subject) not in zitadel.calls


def test_a_machine_user_is_never_deleted(api: ApiAs, database: str, zitadel: FakeZitadel) -> None:
    _, leaver = workspace(database, zitadel)
    zitadel.accounts[leaver.subject] = "machine"
    erase(api, leaver)
    [item] = waiting(api, leaver.subject)
    assert item["last_error"] == "not-a-person"
    assert leaver.subject in zitadel.accounts
    assert ("DELETE", leaver.subject) not in zitadel.calls


def test_an_account_that_joined_again_is_not_deleted(
    api: ApiAs, database: str, zitadel: FakeZitadel
) -> None:
    w, leaver = workspace(database, zitadel)
    zitadel.down = True
    erase(api, leaver)
    zitadel.down = False
    owner(
        database,
        "WITH back AS (INSERT INTO users (subject, display_name, initials, avatar_colour) "
        f"VALUES ('{leaver.subject}', 'Back Again', 'BA', 1) RETURNING id) "
        "INSERT INTO memberships (tenant_id, user_id, role) "
        f"SELECT '{w.tenant_id}', id, 'reviewer' FROM back",
    )
    assert sweep(database, zitadel.directory(), leaver.subject) == 0
    [item] = waiting(api, leaver.subject)
    assert item["last_error"] == "account-in-use-again"
    assert leaver.subject in zitadel.accounts


def test_without_a_token_the_deletion_waits_and_says_why(
    api: ApiAs, database: str, zitadel: FakeZitadel, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, leaver = workspace(database, zitadel)
    monkeypatch.setattr(api.app.state, "account_directory", None)
    erase(api, leaver)
    [item] = waiting(api, leaver.subject)
    assert item["last_error"] == "no-deletion-token"


def test_the_last_operator_is_never_erased(api: ApiAs, database: str, zitadel: FakeZitadel) -> None:
    _, leaver = workspace(database, zitadel)
    before = [row[0] for row in owner(database, "SELECT subject FROM platform_operators")]
    owner(database, "DELETE FROM platform_operators")
    owner(database, f"INSERT INTO platform_operators (subject) VALUES ('{leaver.subject}')")
    try:
        me = PlatformOperator(leaver.subject)
        path = f"/api/platform/users/{leaver.user_id}/erase"
        refused = api(me).post(path, json={"confirm": True})
        assert (refused.status_code, refused.json()["code"]) == (409, "last-operator")
        assert zitadel.calls == []
        owner(database, "INSERT INTO platform_operators (subject) VALUES ('second-operator')")
        unconfirmed = api(me).post(path, json={})
        assert unconfirmed.json()["code"] == "erasure-not-confirmed"
        assert leaver.subject in zitadel.accounts
        assert api(me).post(path, json={"confirm": True}).status_code == 200
        assert leaver.subject not in zitadel.accounts
        assert owner(database, "SELECT subject FROM platform_operators") == [("second-operator",)]
    finally:
        owner(database, "DELETE FROM platform_operators")
        for subject in before:
            owner(database, f"INSERT INTO platform_operators (subject) VALUES ('{subject}')")


def test_only_an_operator_sees_the_waiting_deletions(
    api: ApiAs, database: str, zitadel: FakeZitadel
) -> None:
    w, _ = workspace(database, zitadel)
    client = api(w.people["admin"])
    assert client.get("/api/platform/account-deletions").status_code == 403
    assert json.dumps(zitadel.calls) == "[]"
