import json
import secrets
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any, cast
from urllib.parse import parse_qs, urlencode, urlparse

import httpx2
import pytest
from db_support import OWNER_URL, api_settings, query, with_database
from fastapi import FastAPI
from fastapi.testclient import TestClient
from idp_support import (
    CLIENT_ID,
    CLIENT_SECRET,
    ISSUER,
    ORIGIN,
    FakeIdp,
    Grant,
    signed_in_browser,
)
from pydantic import SecretStr

from parfocal_api import password_login
from parfocal_api.app import create_app
from parfocal_api.auth import SESSION_COOKIE, SignedInAt
from parfocal_api.oidc import OidcClient
from parfocal_api.password_login import SIGN_UP_COOKIE

pytestmark = pytest.mark.db

LOGIN_CLIENT = "login-client-user"
LOGIN_TOKEN = "login-client-token"
PASSWORD = "Correct-Horse-9-battery"
CODE = "482913"
NEW_PASSWORD = "Another-Horse-7-staple"


@dataclass
class ZitadelUser:
    email: str
    password: str
    verified: bool = False


@dataclass
class FakeZitadel:
    idp: FakeIdp = field(default_factory=FakeIdp)
    users: dict[str, ZitadelUser] = field(default_factory=dict[str, ZitadelUser])
    sessions: dict[str, tuple[str, str]] = field(default_factory=dict[str, tuple[str, str]])
    auth_requests: dict[str, str] = field(default_factory=dict[str, str])
    codes_sent: list[str] = field(default_factory=list[str])
    resets_sent: list[str] = field(default_factory=list[str])
    reset_templates: list[str] = field(default_factory=list[str])
    unseen_checks: int = 0
    ended: int = 0

    def add_user(self, email: str, password: str, *, verified: bool) -> str:
        user_id = f"user-{secrets.token_hex(4)}"
        self.users[user_id] = ZitadelUser(email, password, verified)
        return user_id

    def handle(self, request: httpx2.Request) -> httpx2.Response:
        path = request.url.path
        if path == "/authorize" and request.method == "GET":
            return self.authorize(request)
        if not path.startswith("/v2/"):
            return self.idp.handle(request)
        if request.headers.get("authorization") != f"Bearer {LOGIN_TOKEN}":
            return httpx2.Response(401, json={"code": 16, "message": "unauthenticated"})
        body: dict[str, Any] = json.loads(request.content or b"{}")
        parts = path.strip("/").split("/")
        match parts:
            case ["v2", "users"]:
                return self.search(body)
            case ["v2", "users", "human"]:
                return self.create(body)
            case ["v2", "users", user_id, "email", "resend"]:
                self.codes_sent.append(user_id)
                return httpx2.Response(200, json={})
            case ["v2", "users", user_id, "email", "verify"]:
                if body.get("verificationCode") != CODE:
                    return httpx2.Response(400, json={"code": 3, "message": "code invalid"})
                self.users[user_id].verified = True
                return httpx2.Response(200, json={})
            case ["v2", "users", user_id, "password_reset"]:
                self.resets_sent.append(user_id)
                self.reset_templates.append(body["sendLink"]["urlTemplate"])
                return httpx2.Response(200, json={})
            case ["v2", "users", user_id, "password"]:
                return self.set_password(user_id, body)
            case ["v2", "users", user_id] if request.method == "GET":
                return self.read(user_id)
            case ["v2", "sessions"]:
                return self.check(body)
            case ["v2", "sessions", session_id] if request.method == "DELETE":
                return self.end(session_id, body)
            case ["v2", "oidc", "auth_requests", request_id]:
                return self.finalize(request_id, body)
            case _:
                return httpx2.Response(404, json={})

    def read(self, user_id: str) -> httpx2.Response:
        user = self.users.get(user_id)
        if user is None:
            return httpx2.Response(404, json={"code": 5, "message": "not found"})
        return httpx2.Response(
            200,
            json={
                "user": {
                    "userId": user_id,
                    "human": {"email": {"email": user.email, "isVerified": user.verified}},
                }
            },
        )

    def set_password(self, user_id: str, body: dict[str, Any]) -> httpx2.Response:
        if user_id not in self.resets_sent or body["verificationCode"] != CODE:
            return httpx2.Response(400, json={"code": 3, "message": "Code is invalid"})
        password = body["newPassword"]["password"]
        if password.isalnum():
            return httpx2.Response(400, json={"code": 3, "message": "Password must contain symbol"})
        self.users[user_id].password = password
        return httpx2.Response(200, json={})

    def authorize(self, request: httpx2.Request) -> httpx2.Response:
        if request.headers.get("x-zitadel-login-client") != LOGIN_CLIENT:
            return httpx2.Response(200, text="hosted login page")
        request_id = f"V2_{secrets.token_hex(4)}"
        self.auth_requests[request_id] = str(request.url)
        return httpx2.Response(
            302, headers={"location": f"{ISSUER}/ui/v2/login/login?authRequest={request_id}"}
        )

    def search(self, body: dict[str, Any]) -> httpx2.Response:
        wanted = body["queries"][0]["emailQuery"]["emailAddress"].lower()
        result = [
            {
                "userId": user_id,
                "human": {"email": {"email": user.email, "isVerified": user.verified}},
            }
            for user_id, user in self.users.items()
            if user.email.lower() == wanted
        ]
        return httpx2.Response(200, json={"result": result})

    def create(self, body: dict[str, Any]) -> httpx2.Response:
        email = body["email"]["email"]
        if any(user.email.lower() == email.lower() for user in self.users.values()):
            return httpx2.Response(409, json={"code": 6, "message": "User already exists"})
        password = body["password"]["password"]
        if password.isalnum():
            return httpx2.Response(400, json={"code": 3, "message": "Password must contain symbol"})
        user_id = self.add_user(email, password, verified=False)
        self.codes_sent.append(user_id)
        return httpx2.Response(201, json={"userId": user_id})

    def check(self, body: dict[str, Any]) -> httpx2.Response:
        user_id = body["checks"]["user"]["userId"]
        if self.unseen_checks > 0:
            self.unseen_checks -= 1
            return httpx2.Response(404, json={"code": 5, "message": "User could not be found"})
        user = self.users.get(user_id)
        if user is None or body["checks"]["password"]["password"] != user.password:
            return httpx2.Response(400, json={"code": 3, "message": "Password invalid"})
        session_id = secrets.token_hex(6)
        token = secrets.token_urlsafe(12)
        self.sessions[session_id] = (token, user_id)
        return httpx2.Response(201, json={"sessionId": session_id, "sessionToken": token})

    def end(self, session_id: str, body: dict[str, Any]) -> httpx2.Response:
        session = self.sessions.get(session_id)
        if session is None:
            return httpx2.Response(404, json={"code": 5, "message": "not found"})
        if session[0] != body.get("sessionToken"):
            return httpx2.Response(403, json={"code": 7, "message": "token invalid"})
        del self.sessions[session_id]
        self.ended += 1
        return httpx2.Response(200, json={})

    def finalize(self, request_id: str, body: dict[str, Any]) -> httpx2.Response:
        url = self.auth_requests.pop(request_id, None)
        session = self.sessions.get(body["session"]["sessionId"])
        if url is None or session is None or session[0] != body["session"]["sessionToken"]:
            return httpx2.Response(400, json={"code": 3, "message": "not finalizable"})
        query = {name: values[0] for name, values in parse_qs(urlparse(url).query).items()}
        code = secrets.token_urlsafe(16)
        self.idp.codes[code] = Grant(query["nonce"], query["code_challenge"], session[1])
        callback = f"{query['redirect_uri']}?{urlencode({'code': code, 'state': query['state']})}"
        return httpx2.Response(200, json={"callbackUrl": callback})


@dataclass
class Visitor:
    client: TestClient
    zitadel: FakeZitadel

    def sign_up(self, email: str = "new.person@example.test", **changes: object) -> httpx2.Response:
        body = {
            "name": "New Person",
            "email": email,
            "password": PASSWORD,
            "role": "run",
            "accepted_terms": True,
        } | changes
        return self.client.post("/api/auth/sign-up", json=body)

    def confirm(self, email: str = "new.person@example.test", code: str = CODE) -> httpx2.Response:
        return self.client.post("/api/auth/sign-up/confirm", json={"email": email, "code": code})

    def request_reset(self, email: str = "known@example.test") -> httpx2.Response:
        return self.client.post("/api/auth/password-reset", json={"email": email})

    def reset(
        self, email: str = "known@example.test", code: str = CODE, password: str = NEW_PASSWORD
    ) -> httpx2.Response:
        return self.client.post(
            "/api/auth/password-reset/confirm",
            json={"email": email, "code": code, "password": password, "return_to": "/cases"},
        )

    def reset_by_id(
        self, user_id: str, code: str = CODE, password: str = NEW_PASSWORD
    ) -> httpx2.Response:
        return self.client.post(
            "/api/auth/password-reset/confirm",
            json={"user_id": user_id, "code": code, "password": password, "return_to": "/cases"},
        )

    def sign_in(self, email: str, password: str = PASSWORD) -> httpx2.Response:
        return self.client.post(
            "/api/auth/sign-in",
            json={
                "email": email,
                "password": password,
                "keep_signed_in": False,
                "return_to": "/cases",
            },
        )


def fake_identity(zitadel: FakeZitadel) -> OidcClient:
    return OidcClient(
        issuer=ISSUER,
        client_id=CLIENT_ID,
        client_secret=CLIENT_SECRET,
        redirect_uri=f"{ORIGIN}/api/auth/callback",
        http=httpx2.AsyncClient(transport=httpx2.MockTransport(zitadel.handle)),
    )


def visiting(
    database: str, zitadel: FakeZitadel | None = None, **changes: object
) -> Iterator[Visitor]:
    query(with_database(OWNER_URL, database), "DELETE FROM rate_counters")
    zitadel = zitadel or FakeZitadel()
    settings = api_settings(database).model_copy(update=changes)
    app = create_app(settings, identity=fake_identity(zitadel))
    with TestClient(
        app, base_url="https://testserver", follow_redirects=False, headers={"origin": ORIGIN}
    ) as client:
        yield Visitor(client, zitadel)


@pytest.fixture
def visitor(database: str) -> Iterator[Visitor]:
    yield from visiting(
        database,
        zitadel_login_client_id=LOGIN_CLIENT,
        zitadel_login_token=SecretStr(LOGIN_TOKEN),
    )


@pytest.fixture
def hosted_only(database: str) -> Iterator[Visitor]:
    yield from visiting(database)


def signed_in_subject(visitor: Visitor) -> str:
    session = visitor.client.get("/api/auth/session")
    assert session.status_code == 200, session.text
    return str(session.json()["subject"])


def test_password_sign_in_is_off_without_a_login_client(hosted_only: Visitor) -> None:
    assert hosted_only.client.get("/api/auth/password-sign-in").json() == {"available": False}
    assert hosted_only.sign_up().status_code == 404
    assert hosted_only.sign_in("someone@example.test").status_code == 404


def test_sign_up_sends_a_code_and_confirming_it_signs_in(visitor: Visitor) -> None:
    assert visitor.client.get("/api/auth/password-sign-in").json() == {"available": True}
    sent = visitor.sign_up()
    assert sent.status_code == 200, sent.text
    assert sent.json() == {
        "email": "new.person@example.test",
        "expires_minutes": 30,
        "resend_seconds": 60,
    }
    assert SIGN_UP_COOKIE in sent.cookies
    [user_id] = visitor.zitadel.users
    assert visitor.zitadel.codes_sent == [user_id]
    assert visitor.client.get("/api/auth/session").status_code == 401
    landed = visitor.confirm()
    assert landed.status_code == 200, landed.text
    assert landed.json() == {"return_to": "/setup?step=role"}
    assert "samesite=strict" in landed.headers["set-cookie"].lower()
    assert SESSION_COOKIE in visitor.client.cookies
    assert visitor.zitadel.users[user_id].verified
    assert signed_in_subject(visitor) == user_id


def test_sign_up_waits_until_zitadel_can_find_the_new_user(visitor: Visitor) -> None:
    visitor.zitadel.unseen_checks = 2
    sent = visitor.sign_up()
    assert sent.status_code == 200, sent.text
    assert visitor.zitadel.unseen_checks == 0
    assert len(visitor.zitadel.sessions) == 1


def test_sign_up_gives_up_when_zitadel_never_finds_the_new_user(
    visitor: Visitor, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(password_login, "NEW_USER_WAITS", (0.0, 0.0))
    visitor.zitadel.unseen_checks = 100
    sent = visitor.sign_up()
    assert sent.status_code == 502
    assert sent.json()["code"] == "identity-unavailable"


def test_a_wrong_code_is_refused_and_a_new_one_can_be_sent(visitor: Visitor) -> None:
    visitor.sign_up()
    wrong = visitor.confirm(code="000000")
    assert wrong.status_code == 401
    assert wrong.json()["code"] == "invalid-code"
    resent = visitor.client.post(
        "/api/auth/sign-up/resend", json={"email": "new.person@example.test"}
    )
    assert resent.status_code == 200, resent.text
    [user_id] = visitor.zitadel.users
    assert visitor.zitadel.codes_sent == [user_id, user_id]
    assert visitor.confirm().status_code == 200


def test_confirming_needs_the_same_browser_and_email(visitor: Visitor) -> None:
    visitor.sign_up()
    other = visitor.confirm(email="someone.else@example.test")
    assert other.json()["code"] == "sign-up-expired"
    visitor.client.cookies.delete(SIGN_UP_COOKIE)
    assert visitor.confirm().json()["code"] == "sign-up-expired"


def test_an_existing_account_is_told_to_sign_in(visitor: Visitor) -> None:
    visitor.zitadel.add_user("taken@example.test", PASSWORD, verified=True)
    taken = visitor.sign_up(email="Taken@example.test")
    assert taken.status_code == 409
    assert taken.json()["code"] == "account-exists"


def test_an_unfinished_sign_up_with_the_same_password_gets_a_new_code(visitor: Visitor) -> None:
    user_id = visitor.zitadel.add_user("halfway@example.test", PASSWORD, verified=False)
    again = visitor.sign_up(email="halfway@example.test")
    assert again.status_code == 200, again.text
    assert visitor.zitadel.codes_sent == [user_id]
    assert len(visitor.zitadel.users) == 1
    stranger = visitor.sign_up(email="halfway@example.test", password="Another-pass-123")
    assert stranger.status_code == 409


def test_sign_up_fields_are_checked(visitor: Visitor) -> None:
    refused = visitor.sign_up(
        name=" ", email="not-an-email", password="short", accepted_terms=False
    )
    assert refused.status_code == 422
    codes = {tuple(issue["location"]): issue["code"] for issue in refused.json()["errors"]}
    assert codes == {
        ("body", "name"): "required",
        ("body", "email"): "invalid-email",
        ("body", "password"): "too-short",
        ("body", "accepted_terms"): "terms-required",
    }
    assert visitor.zitadel.users == {}


def test_a_password_the_identity_provider_refuses_lands_on_the_password_field(
    visitor: Visitor,
) -> None:
    refused = visitor.sign_up(password="lettersanddigits12")
    assert refused.status_code == 422
    [issue] = refused.json()["errors"]
    assert issue["location"] == ["body", "password"]
    assert issue["code"] == "weak-password"


def test_sign_in_with_a_password_opens_a_session(visitor: Visitor) -> None:
    user_id = visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    landed = visitor.sign_in("known@example.test")
    assert landed.status_code == 200, landed.text
    assert landed.json() == {"return_to": "/cases"}
    assert signed_in_subject(visitor) == user_id


def test_sign_in_ends_the_identity_provider_session_it_made(visitor: Visitor) -> None:
    visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    assert visitor.sign_in("known@example.test").status_code == 200
    assert visitor.zitadel.sessions == {}
    assert visitor.zitadel.ended == 1


def test_signing_out_of_an_app_sign_in_stays_in_the_app(visitor: Visitor) -> None:
    visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    assert visitor.sign_in("known@example.test").status_code == 200
    left = visitor.client.get("/api/auth/logout")
    assert left.status_code == 302
    assert left.headers["location"] == f"{ORIGIN}/sign-in"
    assert len(visitor.zitadel.idp.revoked) == 1
    assert visitor.client.get("/api/auth/session").status_code == 401


def signed_in_at(visitor: Visitor) -> float | None:
    app = cast("FastAPI", visitor.client.app)
    if not any(getattr(route, "path", "") == "/api/test/signed-in-at" for route in app.routes):

        @app.get("/api/test/signed-in-at")
        async def read_signed_in_at(at: SignedInAt) -> float | None:
            return None if at is None else at.timestamp()

    return cast("float | None", visitor.client.get("/api/test/signed-in-at").json())


def test_the_password_renews_the_sign_in_time_in_the_same_session(
    visitor: Visitor, monkeypatch: pytest.MonkeyPatch
) -> None:
    user_id = visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    assert visitor.sign_in("known@example.test").status_code == 200
    cookie = visitor.client.cookies.get(SESSION_COOKIE)
    later = datetime.now(UTC) + timedelta(minutes=20)
    monkeypatch.setattr(password_login, "now", lambda: later)
    confirmed = visitor.client.post("/api/auth/fresh-sign-in", json={"password": PASSWORD})
    assert confirmed.status_code == 204, confirmed.text
    assert visitor.client.cookies.get(SESSION_COOKIE) == cookie
    assert signed_in_at(visitor) == int(later.timestamp())
    assert signed_in_subject(visitor) == user_id
    assert visitor.zitadel.sessions == {}


def test_a_wrong_password_leaves_the_sign_in_time(visitor: Visitor) -> None:
    visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    assert visitor.sign_in("known@example.test").status_code == 200
    before = signed_in_at(visitor)
    refused = visitor.client.post("/api/auth/fresh-sign-in", json={"password": PASSWORD[::-1]})
    assert refused.status_code == 401
    assert refused.json()["code"] == "invalid-credentials"
    assert signed_in_at(visitor) == before


def test_the_sign_in_step_needs_a_session(visitor: Visitor) -> None:
    refused = visitor.client.post("/api/auth/fresh-sign-in", json={"password": PASSWORD})
    assert refused.status_code == 401


def test_a_hosted_sign_in_confirms_through_the_organisation(database: str) -> None:
    with signed_in_browser(
        database, zitadel_login_client_id=LOGIN_CLIENT, zitadel_login_token=SecretStr(LOGIN_TOKEN)
    ) as browser:
        assert browser.login().status_code == 200
        refused = browser.client.post("/api/auth/fresh-sign-in", json={"password": PASSWORD})
        assert refused.status_code == 409
        assert refused.json()["code"] == "sign-in-with-organisation"


def test_a_wrong_password_and_an_unknown_email_look_the_same(visitor: Visitor) -> None:
    visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    wrong = visitor.sign_in("known@example.test", "Not-the-password-1")
    unknown = visitor.sign_in("nobody@example.test")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    assert wrong.json()["code"] == "invalid-credentials"
    assert SESSION_COOKIE not in visitor.client.cookies


def test_an_unverified_email_cannot_sign_in(visitor: Visitor) -> None:
    visitor.zitadel.add_user("halfway@example.test", PASSWORD, verified=False)
    refused = visitor.sign_in("halfway@example.test")
    assert refused.status_code == 403
    assert refused.json()["code"] == "email-unverified"
    assert SESSION_COOKIE not in visitor.client.cookies


def test_sign_in_never_returns_to_another_site(visitor: Visitor) -> None:
    visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    landed = visitor.client.post(
        "/api/auth/sign-in",
        json={"email": "known@example.test", "password": PASSWORD, "return_to": "//evil.test/"},
    )
    assert landed.json() == {"return_to": "/"}


def test_a_forgotten_password_is_reset_with_the_emailed_code_and_signs_in(
    visitor: Visitor,
) -> None:
    user_id = visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    requested = visitor.request_reset("Known@example.test")
    assert requested.status_code == 200, requested.text
    assert requested.json()["email"] == "Known@example.test"
    assert visitor.zitadel.resets_sent == [user_id]
    landed = visitor.reset()
    assert landed.status_code == 200, landed.text
    assert landed.json() == {"return_to": "/cases"}
    assert signed_in_subject(visitor) == user_id
    assert visitor.zitadel.users[user_id].password == NEW_PASSWORD
    visitor.client.cookies.clear()
    assert visitor.sign_in("known@example.test", PASSWORD).status_code == 401
    assert visitor.sign_in("known@example.test", NEW_PASSWORD).status_code == 200


def test_asking_for_a_reset_does_not_reveal_whether_the_email_has_an_account(
    visitor: Visitor,
) -> None:
    known = visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    unknown = visitor.request_reset("nobody@example.test")
    assert unknown.status_code == 200
    assert visitor.zitadel.resets_sent == []
    assert visitor.request_reset().json()["email"] == "known@example.test"
    assert visitor.zitadel.resets_sent == [known]


def test_a_wrong_reset_code_is_refused_and_changes_nothing(visitor: Visitor) -> None:
    user_id = visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    visitor.request_reset()
    refused = visitor.reset(code="000000")
    assert refused.status_code == 401
    assert refused.json()["code"] == "invalid-code"
    assert visitor.zitadel.users[user_id].password == PASSWORD
    assert SESSION_COOKIE not in visitor.client.cookies


def test_a_reset_code_for_an_unknown_email_looks_like_a_wrong_code(visitor: Visitor) -> None:
    refused = visitor.reset(email="nobody@example.test")
    assert refused.status_code == 401
    assert refused.json()["code"] == "invalid-code"


def test_a_new_password_that_is_too_weak_is_named_on_the_password_field(
    visitor: Visitor,
) -> None:
    user_id = visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    visitor.request_reset()
    short = visitor.reset(password="short")
    assert short.status_code == 422
    assert short.json()["errors"][0]["location"] == ["body", "password"]
    plain = visitor.reset(password="OnlyLettersAndDigits123")
    assert plain.status_code == 422
    assert plain.json()["errors"][0]["code"] == "weak-password"
    assert visitor.zitadel.users[user_id].password == PASSWORD


def test_resetting_a_password_needs_the_login_client(hosted_only: Visitor) -> None:
    assert hosted_only.request_reset().status_code == 404
    assert hosted_only.reset().status_code == 404


def test_the_reset_link_template_points_at_the_app_with_the_code_and_user(
    visitor: Visitor,
) -> None:
    visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    visitor.request_reset()
    assert visitor.zitadel.reset_templates == [
        f"{ORIGIN}/sign-in?scene=reset&user_id={{{{.UserID}}}}&code={{{{.Code}}}}"
    ]


def test_a_password_is_reset_from_the_link_with_the_user_id_and_no_email(
    visitor: Visitor,
) -> None:
    user_id = visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    visitor.request_reset()
    landed = visitor.reset_by_id(user_id)
    assert landed.status_code == 200
    assert landed.json()["return_to"] == "/cases"
    assert visitor.zitadel.users[user_id].password == NEW_PASSWORD


def test_a_reset_link_for_an_unknown_user_or_wrong_code_is_refused(visitor: Visitor) -> None:
    user_id = visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    visitor.request_reset()
    assert visitor.reset_by_id("user-missing").json()["code"] == "invalid-code"
    assert visitor.reset_by_id(user_id, code="000000").json()["code"] == "invalid-code"
    assert visitor.zitadel.users[user_id].password == PASSWORD


def test_a_reset_ends_every_session_the_person_had(visitor: Visitor) -> None:
    visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    assert visitor.sign_in("known@example.test").status_code == 200
    earlier = visitor.client.cookies.get(SESSION_COOKIE)
    assert earlier
    visitor.client.cookies.clear()
    visitor.request_reset()
    assert visitor.reset().status_code == 200
    assert visitor.client.get("/api/auth/session").status_code == 200
    visitor.client.cookies.clear()
    old = visitor.client.get("/api/auth/session", headers={"cookie": f"{SESSION_COOKIE}={earlier}"})
    assert old.status_code == 401


def test_guesses_of_a_reset_code_are_counted_per_account_whatever_email_comes_with_them(
    visitor: Visitor, monkeypatch: pytest.MonkeyPatch
) -> None:
    user_id = visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    counted: list[str] = []

    async def counting(_: object, purpose: str, key: str) -> None:
        counted.append(f"{purpose}:{key}")

    monkeypatch.setattr(password_login, "throttle", counting)
    for number in range(3):
        guess = {
            "user_id": user_id,
            "email": f"cover-{number}@example.test",
            "code": "000000",
            "password": NEW_PASSWORD,
        }
        refused = visitor.client.post("/api/auth/password-reset/confirm", json=guess)
        assert refused.json()["code"] == "invalid-code"
    assert counted == [f"reset-confirm:{user_id}"] * 3


@pytest.mark.parametrize("spelling", ["{}?a", "./{}", "{}#a", " {}", "../users/{}"])
def test_a_user_id_has_one_spelling(visitor: Visitor, spelling: str) -> None:
    user_id = visitor.zitadel.add_user("known@example.test", PASSWORD, verified=True)
    assert visitor.reset_by_id(spelling.format(user_id)).status_code == 422
