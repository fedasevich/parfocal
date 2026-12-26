import logging
from dataclasses import dataclass
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx2

from parfocal_api.settings import ApiSettings

logger = logging.getLogger("parfocal.api.auth")

LOGIN_CLIENT_HEADER = "x-zitadel-login-client"
SESSION_LIFETIME = "1800s"
PASSKEY_READY = "AUTH_FACTOR_STATE_READY"


class LoginClientError(Exception):
    pass


class AccountExistsError(LoginClientError):
    pass


class PasswordRejectedError(LoginClientError):
    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class WrongCodeError(LoginClientError):
    pass


class WrongPasswordError(LoginClientError):
    pass


class UserNotFoundError(WrongPasswordError):
    pass


@dataclass(frozen=True)
class FoundUser:
    user_id: str
    verified: bool


class PasskeyRejectedError(LoginClientError):
    pass


@dataclass(frozen=True)
class CheckedSession:
    session_id: str
    session_token: str


@dataclass(frozen=True)
class PasskeyRegistration:
    passkey_id: str
    options: dict[str, Any]


@dataclass(frozen=True)
class PasskeyChallenge:
    session: CheckedSession
    options: dict[str, Any]


@dataclass(frozen=True)
class SavedPasskey:
    passkey_id: str
    name: str


def split_name(name: str) -> tuple[str, str]:
    given, _, family = name.strip().rpartition(" ")
    if not given:
        return family, family
    return given.strip(), family


def zitadel_message(response: httpx2.Response) -> str:
    try:
        body: dict[str, Any] = response.json()
    except ValueError:
        return ""
    return str(body.get("message", ""))


def unanswered(step: str, error: httpx2.HTTPError) -> None:
    logger.warning("sign-in service gave no answer to %s: %s", step, type(error).__name__)


@dataclass(frozen=True)
class ZitadelLogin:
    base_url: str
    login_client_id: str
    token: str
    organization_id: str | None
    http: httpx2.AsyncClient
    rp_id: str = "localhost"
    app_origin: str = "http://localhost:5173"

    def headers(self) -> dict[str, str]:
        return {"authorization": f"Bearer {self.token}", "accept": "application/json"}

    async def call(self, method: str, path: str, body: dict[str, Any]) -> httpx2.Response:
        try:
            return await self.http.request(
                method, f"{self.base_url}{path}", json=body, headers=self.headers()
            )
        except httpx2.HTTPError as error:
            unanswered("/".join(path.split("/")[:3]), error)
            raise LoginClientError from error

    async def ok(self, method: str, path: str, body: dict[str, Any]) -> dict[str, Any]:
        response = await self.call(method, path, body)
        if response.status_code >= 300:
            raise LoginClientError(f"{path} answered {response.status_code}")
        payload: dict[str, Any] = response.json()
        return payload

    async def find_user(self, email: str) -> FoundUser | None:
        payload = await self.ok(
            "POST",
            "/v2/users",
            {
                "query": {"limit": 2},
                "queries": [
                    {
                        "emailQuery": {
                            "emailAddress": email,
                            "method": "TEXT_QUERY_METHOD_EQUALS_IGNORE_CASE",
                        }
                    }
                ],
            },
        )
        found = [user for user in payload.get("result", []) if "human" in user]
        if len(found) != 1:
            return None
        email_state = found[0]["human"].get("email", {})
        return FoundUser(str(found[0]["userId"]), bool(email_state.get("isVerified", False)))

    async def create_user(self, name: str, email: str, password: str) -> str:
        given, family = split_name(name)
        body: dict[str, Any] = {
            "profile": {"givenName": given, "familyName": family, "displayName": name.strip()},
            "email": {"email": email, "sendCode": {}},
            "password": {"password": password, "changeRequired": False},
        }
        if self.organization_id:
            body["organization"] = {"orgId": self.organization_id}
        response = await self.call("POST", "/v2/users/human", body)
        if response.status_code == 409:
            raise AccountExistsError
        if response.status_code == 400:
            raise PasswordRejectedError(zitadel_message(response))
        if response.status_code >= 300:
            raise LoginClientError(f"creating a user answered {response.status_code}")
        return str(response.json()["userId"])

    async def resend_code(self, user_id: str) -> None:
        await self.ok("POST", f"/v2/users/{user_id}/email/resend", {"sendCode": {}})

    async def verify_email(self, user_id: str, code: str) -> None:
        response = await self.call(
            "POST", f"/v2/users/{user_id}/email/verify", {"verificationCode": code}
        )
        if 400 <= response.status_code < 500:
            raise WrongCodeError
        if response.status_code >= 300:
            raise LoginClientError(f"verifying an email answered {response.status_code}")

    async def request_password_reset(self, user_id: str) -> None:
        query = "scene=reset&user_id={{.UserID}}&code={{.Code}}"
        template = f"{self.app_origin}/sign-in?{query}"
        await self.ok(
            "POST", f"/v2/users/{user_id}/password_reset", {"sendLink": {"urlTemplate": template}}
        )

    async def user_by_id(self, user_id: str) -> FoundUser | None:
        response = await self.call("GET", f"/v2/users/{user_id}", {})
        if response.status_code == 404:
            return None
        if response.status_code >= 300:
            raise LoginClientError(f"reading a user answered {response.status_code}")
        user: dict[str, Any] = response.json().get("user", {})
        if "human" not in user:
            return None
        email_state = user["human"].get("email", {})
        return FoundUser(str(user["userId"]), bool(email_state.get("isVerified", False)))

    async def set_password(self, user_id: str, code: str, password: str) -> None:
        response = await self.call(
            "POST",
            f"/v2/users/{user_id}/password",
            {
                "newPassword": {"password": password, "changeRequired": False},
                "verificationCode": code,
            },
        )
        if response.status_code == 400 and "code" not in zitadel_message(response).lower():
            raise PasswordRejectedError(zitadel_message(response))
        if 400 <= response.status_code < 500:
            raise WrongCodeError
        if response.status_code >= 300:
            raise LoginClientError(f"setting a password answered {response.status_code}")

    async def remove_passkey(self, user_id: str, passkey_id: str) -> None:
        response = await self.call("DELETE", f"/v2/users/{user_id}/passkeys/{passkey_id}", {})
        if response.status_code == 404:
            raise PasskeyRejectedError
        if response.status_code >= 300:
            raise LoginClientError(f"removing a passkey answered {response.status_code}")

    async def check_password(self, user_id: str, password: str) -> CheckedSession:
        response = await self.call(
            "POST",
            "/v2/sessions",
            {
                "checks": {"user": {"userId": user_id}, "password": {"password": password}},
                "lifetime": SESSION_LIFETIME,
            },
        )
        if response.status_code == 404:
            raise UserNotFoundError
        if 400 <= response.status_code < 500:
            raise WrongPasswordError
        if response.status_code >= 300:
            raise LoginClientError(f"creating a session answered {response.status_code}")
        payload = response.json()
        return CheckedSession(str(payload["sessionId"]), str(payload["sessionToken"]))

    async def end_session(self, session: CheckedSession) -> None:
        response = await self.call(
            "DELETE", f"/v2/sessions/{session.session_id}", {"sessionToken": session.session_token}
        )
        if response.status_code >= 300 and response.status_code != 404:
            raise LoginClientError(f"ending a session answered {response.status_code}")

    async def start_passkey_registration(self, user_id: str) -> PasskeyRegistration:
        link = await self.ok(
            "POST", f"/v2/users/{user_id}/passkeys/registration_link", {"returnCode": {}}
        )
        payload = await self.ok(
            "POST",
            f"/v2/users/{user_id}/passkeys",
            {
                "code": link["code"],
                "domain": self.rp_id,
                "authenticator": "PASSKEY_AUTHENTICATOR_UNSPECIFIED",
            },
        )
        return PasskeyRegistration(
            str(payload["passkeyId"]),
            dict(payload["publicKeyCredentialCreationOptions"]["publicKey"]),
        )

    async def finish_passkey_registration(
        self, user_id: str, passkey_id: str, credential: dict[str, Any], name: str
    ) -> None:
        response = await self.call(
            "POST",
            f"/v2/users/{user_id}/passkeys/{passkey_id}",
            {"publicKeyCredential": credential, "passkeyName": name},
        )
        if 400 <= response.status_code < 500:
            raise PasskeyRejectedError
        if response.status_code >= 300:
            raise LoginClientError(f"saving a passkey answered {response.status_code}")

    async def passkeys(self, user_id: str) -> list[SavedPasskey]:
        payload = await self.ok("POST", f"/v2/users/{user_id}/passkeys/_search", {})
        return [
            SavedPasskey(str(item["id"]), str(item.get("name", "")))
            for item in payload.get("result", [])
            if item.get("state") == PASSKEY_READY
        ]

    async def passkey_challenge(self, user_id: str) -> PasskeyChallenge:
        response = await self.call(
            "POST",
            "/v2/sessions",
            {
                "checks": {"user": {"userId": user_id}},
                "challenges": {
                    "webAuthN": {
                        "domain": self.rp_id,
                        "userVerificationRequirement": "USER_VERIFICATION_REQUIREMENT_REQUIRED",
                    }
                },
                "lifetime": SESSION_LIFETIME,
            },
        )
        if response.status_code >= 300:
            raise LoginClientError(f"a passkey challenge answered {response.status_code}")
        payload = response.json()
        options = payload["challenges"]["webAuthN"]["publicKeyCredentialRequestOptions"]
        return PasskeyChallenge(
            CheckedSession(str(payload["sessionId"]), str(payload["sessionToken"])),
            dict(options["publicKey"]),
        )

    async def check_passkey(self, session_id: str, assertion: dict[str, Any]) -> CheckedSession:
        response = await self.call(
            "PATCH",
            f"/v2/sessions/{session_id}",
            {"checks": {"webAuthN": {"credentialAssertionData": assertion}}},
        )
        if 400 <= response.status_code < 500:
            raise PasskeyRejectedError
        if response.status_code >= 300:
            raise LoginClientError(f"checking a passkey answered {response.status_code}")
        return CheckedSession(session_id, str(response.json()["sessionToken"]))

    async def start_auth_request(self, authorization_url: str) -> str:
        try:
            response = await self.http.get(
                authorization_url,
                headers={LOGIN_CLIENT_HEADER: self.login_client_id},
                follow_redirects=False,
            )
        except httpx2.HTTPError as error:
            unanswered("authorize", error)
            raise LoginClientError from error
        location = response.headers.get("location", "")
        found = parse_qs(urlparse(location).query).get("authRequest")
        if response.status_code not in (302, 303) or not found:
            raise LoginClientError(f"the authorize call answered {response.status_code}")
        return found[0]

    async def finalize(self, auth_request_id: str, session: CheckedSession) -> dict[str, str]:
        payload = await self.ok(
            "POST",
            f"/v2/oidc/auth_requests/{auth_request_id}",
            {
                "session": {
                    "sessionId": session.session_id,
                    "sessionToken": session.session_token,
                }
            },
        )
        query = parse_qs(urlparse(str(payload.get("callbackUrl", ""))).query)
        if "code" not in query or "state" not in query:
            raise LoginClientError("the callback carried no code")
        return {"code": query["code"][0], "state": query["state"][0]}


def login_client(settings: ApiSettings, http: httpx2.AsyncClient) -> ZitadelLogin | None:
    if not settings.zitadel_login_client_id or settings.zitadel_login_token is None:
        return None
    return ZitadelLogin(
        base_url=str(settings.zitadel_issuer).rstrip("/"),
        login_client_id=settings.zitadel_login_client_id,
        token=settings.zitadel_login_token.get_secret_value(),
        organization_id=settings.zitadel_organization_id,
        http=http,
        rp_id=settings.public_origin.host or "localhost",
        app_origin=str(settings.public_origin).rstrip("/"),
    )
