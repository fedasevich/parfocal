import asyncio
import base64
import logging
import re
import secrets
from typing import Annotated, Literal

from cryptography.exceptions import InvalidTag
from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StringConstraints
from sqlalchemy import delete

from parfocal_api.audit import Actor, AuditAction, AuditTarget, record
from parfocal_api.auth import (
    AUTH_SCOPE,
    SESSION_COOKIE,
    AuthState,
    LoginFailedError,
    auth_state,
    authenticate,
    clear_cookie,
    code_challenge,
    digest,
    now,
    open_session,
    renew_sign_in_time,
    safe_return_path,
    session_of_any,
    set_cookie,
    signed_in_through_app,
)
from parfocal_api.oidc import IdentityError
from parfocal_api.principals import Principal, ServicePrincipal
from parfocal_api.problems import (
    FieldError,
    ForbiddenError,
    NotFoundError,
    ProblemError,
    TooManyRequestsError,
    problem_response,
)
from parfocal_api.rate_limits import counted_wait
from parfocal_api.sessions_api import revoke_all
from parfocal_api.tables import ActorKind, sessions
from parfocal_api.zitadel_login import (
    AccountExistsError,
    CheckedSession,
    LoginClientError,
    PasswordRejectedError,
    UserNotFoundError,
    WrongCodeError,
    WrongPasswordError,
    ZitadelLogin,
)
from parfocal_common.db import scoped_transaction

logger = logging.getLogger("parfocal.api.auth")

SIGN_UP_COOKIE = "__Host-parfocal_signup"
SIGN_UP_MINUTES = 30
RESEND_SECONDS = 60
MIN_PASSWORD_LENGTH = 12
ATTEMPTS_PER_MINUTE = 10
NEW_USER_WAITS = (0.1, 0.2, 0.4, 0.8, 1.6)
SETUP_AFTER_SIGN_UP = "/setup?step=role"
USER_ID = r"^[A-Za-z0-9_-]*$"
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

Text = Annotated[str, StringConstraints(max_length=320)]


class AccountTakenError(ProblemError):
    status = 409
    code = "account-exists"
    title = "This email already has an account. Sign in instead"


class InvalidCodeError(ProblemError):
    status = 401
    code = "invalid-code"
    title = "That code is wrong or has expired"


class SignUpExpiredError(ProblemError):
    status = 400
    code = "sign-up-expired"
    title = "This sign-up has expired. Start again"


class InvalidCredentialsError(ProblemError):
    status = 401
    code = "invalid-credentials"
    title = "The email or password is wrong"


class EmailUnverifiedError(ProblemError):
    status = 403
    code = "email-unverified"
    title = "Confirm your email first. Sign up again with this email for a new code"


class IdentityUnavailableError(ProblemError):
    status = 502
    code = "identity-unavailable"
    title = "Signing in is not working right now, try again soon"


class PasswordSignInAvailability(BaseModel):
    available: bool


class NewAccount(BaseModel):
    name: Text
    email: Text
    password: Text
    role: Literal["run", "review"]
    accepted_terms: bool


class EmailConfirmation(BaseModel):
    email: Text
    code: Annotated[str, StringConstraints(max_length=32)]


class EmailCodeResend(BaseModel):
    email: Text


class PasswordResetRequest(BaseModel):
    email: Text


class PasswordReset(BaseModel):
    email: Text | None = None
    user_id: Annotated[str, StringConstraints(max_length=64, pattern=USER_ID)] | None = None
    code: Annotated[str, StringConstraints(max_length=32)]
    password: Text
    return_to: Text | None = None


class PasswordSignIn(BaseModel):
    email: Text
    password: Text
    keep_signed_in: bool = False
    return_to: Text | None = None


class AccountCodeSent(BaseModel):
    email: str
    expires_minutes: int
    resend_seconds: int


class SignInLanding(BaseModel):
    return_to: str


def login_of(auth: AuthState) -> ZitadelLogin:
    if auth.login is None:
        raise NotFoundError
    return auth.login


def account_issues(account: NewAccount) -> list[FieldError]:
    issues: list[FieldError] = []
    if not account.name.strip():
        issues.append(
            FieldError(location=["body", "name"], message="Enter your name", code="required")
        )
    if not EMAIL_PATTERN.match(account.email.strip()):
        issues.append(
            FieldError(
                location=["body", "email"],
                message="Enter an email like name@institution.org",
                code="invalid-email",
            )
        )
    if len(account.password) < MIN_PASSWORD_LENGTH:
        issues.append(
            FieldError(
                location=["body", "password"],
                message=f"Use at least {MIN_PASSWORD_LENGTH} characters",
                code="too-short",
            )
        )
    if not account.accepted_terms:
        issues.append(
            FieldError(
                location=["body", "accepted_terms"],
                message="Agree to the terms to create an account",
                code="terms-required",
            )
        )
    return issues


def rejected_password() -> JSONResponse:
    return problem_response(
        422,
        "invalid-account",
        "Check the highlighted details",
        errors=[
            FieldError(
                location=["body", "password"],
                message="Use upper and lower case letters, a number and a symbol",
                code="weak-password",
            )
        ],
    )


async def throttle(auth: AuthState, purpose: str, email: str) -> None:
    key = f"{purpose}:{digest(email.strip().lower()).hex()}"
    async with scoped_transaction(auth.engine, AUTH_SCOPE) as connection:
        wait = await counted_wait(connection, {key: ATTEMPTS_PER_MINUTE})
    if wait is not None:
        raise TooManyRequestsError(wait)


def code_sent(email: str) -> AccountCodeSent:
    return AccountCodeSent(
        email=email, expires_minutes=SIGN_UP_MINUTES, resend_seconds=RESEND_SECONDS
    )


def remember_sign_up(
    auth: AuthState, response: Response, user_id: str, email: str, session: CheckedSession
) -> None:
    sealed = auth.cipher.seal(
        {
            "user_id": user_id,
            "email": email.lower(),
            "session_id": session.session_id,
            "session_token": session.session_token,
        }
    )
    value = base64.urlsafe_b64encode(sealed).decode()
    set_cookie(response, SIGN_UP_COOKIE, value, SIGN_UP_MINUTES * 60, "strict")


def pending_sign_up(request: Request, auth: AuthState, email: str) -> dict[str, str]:
    value = request.cookies.get(SIGN_UP_COOKIE)
    if not value:
        raise SignUpExpiredError
    try:
        pending = auth.cipher.open(base64.urlsafe_b64decode(value))
    except (InvalidTag, ValueError) as error:
        raise SignUpExpiredError from error
    if pending.get("email") != email.strip().lower():
        raise SignUpExpiredError
    return {name: str(item) for name, item in pending.items()}


async def end_quietly(login: ZitadelLogin, session: CheckedSession) -> None:
    try:
        await login.end_session(session)
    except LoginClientError:
        logger.warning("the identity provider session stayed open after sign-in")


async def finish_login(
    request: Request,
    auth: AuthState,
    login: ZitadelLogin,
    session: CheckedSession,
    response: Response,
) -> None:
    expected_state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    nonce = secrets.token_urlsafe(24)
    try:
        url = await auth.identity.authorization_url(expected_state, nonce, code_challenge(verifier))
        auth_request = await login.start_auth_request(url)
        callback = await login.finalize(auth_request, session)
        if not secrets.compare_digest(callback["state"], expected_state):
            raise LoginFailedError
        tokens = await auth.identity.exchange(callback["code"], verifier)
        claims = await auth.identity.verify_id_token(tokens.id_token, nonce)
    except (IdentityError, LoginClientError) as error:
        raise LoginFailedError from error
    await end_quietly(login, session)
    await open_session(request, auth, response, tokens, claims, app_sign_in=True)


router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/password-sign-in", operation_id="getPasswordSignIn")
async def get_password_sign_in(request: Request) -> PasswordSignInAvailability:
    return PasswordSignInAvailability(available=auth_state(request).login is not None)


async def new_user_session(login: ZitadelLogin, user_id: str, password: str) -> CheckedSession:
    for wait in NEW_USER_WAITS:
        try:
            return await login.check_password(user_id, password)
        except UserNotFoundError:
            await asyncio.sleep(wait)
    return await login.check_password(user_id, password)


@router.post("/sign-up", operation_id="createAccount", response_model=AccountCodeSent)
async def create_account(
    account: NewAccount, request: Request, response: Response
) -> AccountCodeSent | JSONResponse:
    auth = auth_state(request)
    login = login_of(auth)
    issues = account_issues(account)
    if issues:
        return problem_response(
            422, "invalid-account", "Check the highlighted details", errors=issues
        )
    email = account.email.strip()
    await throttle(auth, "sign-up", email)
    try:
        found = await login.find_user(email)
        if found is not None:
            if found.verified:
                raise AccountTakenError
            try:
                session = await login.check_password(found.user_id, account.password)
            except WrongPasswordError as error:
                raise AccountTakenError from error
            await login.resend_code(found.user_id)
            user_id = found.user_id
        else:
            user_id = await login.create_user(account.name, email, account.password)
            session = await new_user_session(login, user_id, account.password)
    except AccountExistsError as error:
        raise AccountTakenError from error
    except PasswordRejectedError:
        return rejected_password()
    except (LoginClientError, WrongPasswordError) as error:
        raise IdentityUnavailableError from error
    remember_sign_up(auth, response, user_id, email, session)
    return code_sent(email)


@router.post("/sign-up/confirm", operation_id="confirmEmail")
async def confirm_email(
    confirmation: EmailConfirmation, request: Request, response: Response
) -> SignInLanding:
    auth = auth_state(request)
    login = login_of(auth)
    pending = pending_sign_up(request, auth, confirmation.email)
    await throttle(auth, "confirm", confirmation.email)
    try:
        await login.verify_email(pending["user_id"], confirmation.code.strip())
    except WrongCodeError as error:
        raise InvalidCodeError from error
    except LoginClientError as error:
        raise IdentityUnavailableError from error
    session = CheckedSession(pending["session_id"], pending["session_token"])
    await finish_login(request, auth, login, session, response)
    clear_cookie(response, SIGN_UP_COOKIE)
    return SignInLanding(return_to=SETUP_AFTER_SIGN_UP)


@router.post("/sign-up/resend", operation_id="resendEmailCode")
async def resend_email_code(resend: EmailCodeResend, request: Request) -> AccountCodeSent:
    auth = auth_state(request)
    login = login_of(auth)
    pending = pending_sign_up(request, auth, resend.email)
    await throttle(auth, "resend", resend.email)
    try:
        await login.resend_code(pending["user_id"])
    except LoginClientError as error:
        raise IdentityUnavailableError from error
    return code_sent(resend.email.strip())


@router.post("/sign-in", operation_id="signInWithPassword")
async def sign_in_with_password(
    attempt: PasswordSignIn, request: Request, response: Response
) -> SignInLanding:
    auth = auth_state(request)
    login = login_of(auth)
    email = attempt.email.strip()
    await throttle(auth, "sign-in", email)
    try:
        found = await login.find_user(email)
        if found is None:
            raise InvalidCredentialsError
        session = await login.check_password(found.user_id, attempt.password)
    except WrongPasswordError as error:
        raise InvalidCredentialsError from error
    except LoginClientError as error:
        raise IdentityUnavailableError from error
    if not found.verified:
        raise EmailUnverifiedError
    await finish_login(request, auth, login, session, response)
    return SignInLanding(return_to=safe_return_path(attempt.return_to or "/"))


class FreshSignIn(BaseModel):
    password: Annotated[str, StringConstraints(min_length=1, max_length=200)]


class OrganisationSignInNeededError(ProblemError):
    status = 409
    code = "sign-in-with-organisation"
    title = "Confirm it is you through your organisation's sign-in"


@router.post("/fresh-sign-in", operation_id="confirmFreshSignIn", status_code=204)
async def confirm_fresh_sign_in(
    attempt: FreshSignIn,
    request: Request,
    principal: Annotated[Principal, Depends(authenticate)],
) -> None:
    if isinstance(principal, ServicePrincipal):
        raise ForbiddenError
    auth = auth_state(request)
    login = login_of(auth)
    session_id = request.cookies.get(SESSION_COOKIE, "")
    if not await signed_in_through_app(auth, session_id):
        raise OrganisationSignInNeededError
    await throttle(auth, "fresh-sign-in", principal.subject)
    try:
        checked = await login.check_password(principal.subject, attempt.password)
    except (WrongPasswordError, UserNotFoundError) as error:
        raise InvalidCredentialsError from error
    except LoginClientError as error:
        raise IdentityUnavailableError from error
    await end_quietly(login, checked)
    if not await renew_sign_in_time(auth, session_id, now()):
        raise OrganisationSignInNeededError


@router.post("/password-reset", operation_id="requestPasswordReset")
async def request_password_reset(reset: PasswordResetRequest, request: Request) -> AccountCodeSent:
    auth = auth_state(request)
    login = login_of(auth)
    email = reset.email.strip()
    await throttle(auth, "reset", email)
    try:
        found = await login.find_user(email)
        if found is not None:
            await login.request_password_reset(found.user_id)
    except LoginClientError as error:
        raise IdentityUnavailableError from error
    return code_sent(email)


async def end_sessions_before_reset(auth: AuthState, subject: str) -> None:
    async with scoped_transaction(auth.engine, AUTH_SCOPE) as connection:
        ended = await connection.scalars(
            delete(sessions).where(session_of_any([subject])).returning(sessions.c.tokens)
        )
        sealed = list(ended.all())
        if sealed:
            await record(
                connection,
                Actor(ActorKind.USER, subject),
                AuditAction.SESSIONS_ENDED,
                AuditTarget.PERSON,
                person=subject,
                details={"count": len(sealed)},
            )
    await revoke_all(auth, sealed)


@router.post("/password-reset/confirm", operation_id="resetPassword", response_model=SignInLanding)
async def reset_password(
    reset: PasswordReset, request: Request, response: Response
) -> SignInLanding | JSONResponse:
    auth = auth_state(request)
    login = login_of(auth)
    email = (reset.email or "").strip()
    user_id = reset.user_id or ""
    await throttle(auth, "reset-confirm", user_id or email)
    if len(reset.password) < MIN_PASSWORD_LENGTH:
        return problem_response(
            422,
            "invalid-account",
            "Check the highlighted details",
            errors=[
                FieldError(
                    location=["body", "password"],
                    message=f"Use at least {MIN_PASSWORD_LENGTH} characters",
                    code="too-short",
                )
            ],
        )
    try:
        found = await login.user_by_id(user_id) if user_id else await login.find_user(email)
        if found is None:
            raise InvalidCodeError
        await login.set_password(found.user_id, reset.code.strip(), reset.password)
        session = await login.check_password(found.user_id, reset.password)
    except PasswordRejectedError:
        return rejected_password()
    except WrongCodeError as error:
        raise InvalidCodeError from error
    except (LoginClientError, WrongPasswordError) as error:
        raise IdentityUnavailableError from error
    if not found.verified:
        raise EmailUnverifiedError
    await end_sessions_before_reset(auth, found.user_id)
    await finish_login(request, auth, login, session, response)
    return SignInLanding(return_to=safe_return_path(reset.return_to or "/"))
