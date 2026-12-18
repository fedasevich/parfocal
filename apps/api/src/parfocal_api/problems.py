import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from starlette.exceptions import HTTPException

from parfocal_common.clients import ErrorReporter

PROBLEM_MEDIA_TYPE = "application/problem+json"
PROBLEM_BASE = "https://parfocal.eu/problems/"

logger = logging.getLogger("parfocal.api")


class FieldError(BaseModel):
    location: list[str | int]
    message: str
    code: str


class Problem(BaseModel):
    type: str
    title: str
    status: int
    code: str
    detail: str | None = None
    errors: list[FieldError] | None = None
    current: dict[str, Any] | None = None


class ProblemError(Exception):
    status = 500
    code = "internal"
    title = "Something went wrong"

    def __init__(self, detail: str | None = None) -> None:
        super().__init__(detail or self.title)
        self.detail = detail
        self.headers: dict[str, str] = {}
        self.current: dict[str, Any] | None = None


class BadRequestError(ProblemError):
    status = 400
    code = "bad-request"
    title = "The request is not valid"


class UnauthenticatedError(ProblemError):
    status = 401
    code = "unauthenticated"
    title = "Sign in to continue"


class ForbiddenError(ProblemError):
    status = 403
    code = "forbidden"
    title = "You do not have access to this"


class TenantSuspendedError(ForbiddenError):
    code = "tenant-suspended"
    title = "This workspace is suspended"


class NotFoundError(ProblemError):
    status = 404
    code = "not-found"
    title = "Not found"


class ConflictError(ProblemError):
    status = 409
    code = "conflict"
    title = "This changed since you loaded it"


class TooManyRequestsError(ProblemError):
    status = 429
    code = "rate-limited"
    title = "Too many requests, try again shortly"

    def __init__(self, retry_after: int) -> None:
        super().__init__()
        self.headers = {"Retry-After": str(retry_after)}


class DatabaseBusyError(ProblemError):
    status = 503
    code = "database-busy"
    title = "The database is busy, try again shortly"
    retry_after_seconds = 2


OUT_OF_RESOURCES_STATES = ("53", "57P03")
OUT_OF_MEMORY_WORDS = ("Cannot allocate memory", "could not fork", "out of memory")


def causes_of(error: BaseException) -> list[BaseException]:
    chain: list[BaseException] = []
    current: BaseException | None = error
    while current is not None and current not in chain:
        chain.append(current)
        current = current.__cause__ or current.__context__
    return chain


def is_database_busy(error: BaseException) -> bool:
    for cause in causes_of(error):
        if isinstance(cause, PoolTimeoutError):
            return True
        state = str(getattr(cause, "sqlstate", "") or "")
        if state.startswith(OUT_OF_RESOURCES_STATES):
            return True
        if state and any(word in str(cause) for word in OUT_OF_MEMORY_WORDS):
            return True
    return False


STATUS_CODES: dict[int, type[ProblemError]] = {
    problem.status: problem
    for problem in (
        BadRequestError,
        UnauthenticatedError,
        ForbiddenError,
        NotFoundError,
        ConflictError,
        TooManyRequestsError,
    )
}

PROBLEM_RESPONSES: dict[int | str, dict[str, Any]] = {
    status: {"model": Problem, "content": {PROBLEM_MEDIA_TYPE: {}}, "description": problem.title}
    for status, problem in {**STATUS_CODES, 422: BadRequestError, 500: ProblemError}.items()
}


def problem_response(
    status: int,
    code: str,
    title: str,
    detail: str | None = None,
    errors: list[FieldError] | None = None,
    current: dict[str, Any] | None = None,
) -> JSONResponse:
    problem = Problem(
        type=f"{PROBLEM_BASE}{code}",
        title=title,
        status=status,
        code=code,
        detail=detail,
        errors=errors,
        current=current,
    )
    return JSONResponse(
        problem.model_dump(exclude_none=True), status_code=status, media_type=PROBLEM_MEDIA_TYPE
    )


def field_errors(error: RequestValidationError) -> list[FieldError]:
    return [
        FieldError(
            location=[part for part in item.get("loc", ()) if isinstance(part, str | int)],
            message=str(item.get("msg", "")),
            code=str(item.get("type", "invalid")),
        )
        for item in error.errors()
    ]


def install_problem_handlers(app: FastAPI, errors: ErrorReporter) -> None:
    async def known_problem(_: Request, problem: Exception) -> JSONResponse:
        assert isinstance(problem, ProblemError)
        response = problem_response(
            problem.status, problem.code, problem.title, problem.detail, current=problem.current
        )
        response.headers.update(problem.headers)
        return response

    async def validation(_: Request, error: Exception) -> JSONResponse:
        assert isinstance(error, RequestValidationError)
        return problem_response(
            422, "validation", "Some fields are not valid", errors=field_errors(error)
        )

    async def http_error(_: Request, error: Exception) -> JSONResponse:
        assert isinstance(error, HTTPException)
        known = STATUS_CODES.get(error.status_code)
        if known is not None:
            return problem_response(known.status, known.code, known.title)
        return problem_response(error.status_code, f"http-{error.status_code}", "Request failed")

    async def unexpected(_: Request, error: Exception) -> JSONResponse:
        if is_database_busy(error):
            logger.warning("database busy: %s", type(error).__name__)
            response = problem_response(
                DatabaseBusyError.status, DatabaseBusyError.code, DatabaseBusyError.title
            )
            response.headers["Retry-After"] = str(DatabaseBusyError.retry_after_seconds)
            return response
        errors.capture(error)
        return problem_response(ProblemError.status, ProblemError.code, ProblemError.title)

    app.add_exception_handler(ProblemError, known_problem)
    app.add_exception_handler(RequestValidationError, validation)
    app.add_exception_handler(HTTPException, http_error)
    app.add_exception_handler(Exception, unexpected)
