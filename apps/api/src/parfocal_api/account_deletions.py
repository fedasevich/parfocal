import argparse
import asyncio
import logging
import uuid
from collections.abc import Sequence
from datetime import datetime
from typing import Annotated, Any

import httpx2
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy import delete, exists, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from parfocal_api.audit import AuditAction, AuditTarget, record
from parfocal_api.context import PlatformConnection
from parfocal_api.problems import NotFoundError
from parfocal_api.retention import SYSTEM
from parfocal_api.settings import ApiSettings
from parfocal_api.tables import account_deletions, linked_subjects, memberships, users
from parfocal_api.zitadel_directory import DirectoryError, NotAPersonError, ZitadelDirectory
from parfocal_common.db import create_engine, require_row_security, scoped_transaction
from parfocal_common.jobs import PLATFORM
from parfocal_common.settings import load_settings

LASTING_AFTER = 3
TIMEOUT_SECONDS = 15
NO_TOKEN = "no-deletion-token"
IN_USE = "account-in-use-again"
NOT_A_PERSON = "not-a-person"
ZITADEL_FAILED = "zitadel-failed"

logger = logging.getLogger("parfocal.api.accounts")
router = APIRouter(prefix="/api/platform/account-deletions", tags=["platform"])


class AccountDeletion(BaseModel):
    id: uuid.UUID
    subject: str
    requested_at: datetime
    attempts: int
    last_attempt_at: datetime | None
    last_error: str | None
    lasting_failure: bool


def directory_for(settings: ApiSettings, http: httpx2.AsyncClient) -> ZitadelDirectory | None:
    if settings.zitadel_account_token is None:
        return None
    return ZitadelDirectory(
        str(settings.zitadel_issuer), settings.zitadel_account_token.get_secret_value(), http
    )


def account_directory(request: Request) -> ZitadelDirectory | None:
    found: ZitadelDirectory | None = request.app.state.account_directory
    return found


AccountDirectory = Annotated[ZitadelDirectory | None, Depends(account_directory)]


async def ask_for_deletion(connection: AsyncConnection, subjects: Sequence[str]) -> None:
    await connection.execute(
        upsert(account_deletions)
        .values([{"subject": subject} for subject in subjects])
        .on_conflict_do_nothing(index_elements=[account_deletions.c.subject])
    )


async def used_again(connection: AsyncConnection, subject: str) -> bool:
    return bool(
        await connection.scalar(
            select(
                exists().where(
                    memberships.c.user_id == users.c.id,
                    memberships.c.deactivated_at.is_(None),
                    or_(
                        users.c.subject == subject,
                        users.c.id.in_(
                            select(linked_subjects.c.user_id).where(
                                linked_subjects.c.subject == subject
                            )
                        ),
                    ),
                )
            )
        )
    )


async def failure_of(
    connection: AsyncConnection, directory: ZitadelDirectory | None, subject: str
) -> str | None:
    if directory is None:
        return NO_TOKEN
    if await used_again(connection, subject):
        return IN_USE
    try:
        await directory.remove_person(subject)
    except NotAPersonError:
        return NOT_A_PERSON
    except DirectoryError:
        logger.warning("Zitadel did not delete an account", exc_info=True)
        return ZITADEL_FAILED
    return None


async def try_deletion(
    engine: AsyncEngine, directory: ZitadelDirectory | None, deletion_id: uuid.UUID
) -> bool:
    async with scoped_transaction(engine, PLATFORM) as connection:
        row = (
            await connection.execute(
                select(account_deletions)
                .where(account_deletions.c.id == deletion_id)
                .with_for_update(skip_locked=True)
            )
        ).one_or_none()
        if row is None:
            return False
        failure = await failure_of(connection, directory, row.subject)
        if failure is None:
            await connection.execute(
                delete(account_deletions).where(account_deletions.c.id == deletion_id)
            )
            await record(
                connection,
                SYSTEM,
                AuditAction.ACCOUNT_DELETED,
                AuditTarget.PERSON,
                deletion_id,
                details={"attempts": row.attempts + 1},
            )
            return True
        await connection.execute(
            update(account_deletions)
            .where(account_deletions.c.id == deletion_id)
            .values(attempts=row.attempts + 1, last_attempt_at=func.now(), last_error=failure)
        )
    if row.attempts + 1 >= LASTING_AFTER:
        logger.error(
            "a sign-in account is still not deleted",
            extra={"deletion_id": str(deletion_id), "attempts": row.attempts + 1, "code": failure},
        )
    return False


async def delete_waiting_accounts(
    engine: AsyncEngine,
    directory: ZitadelDirectory | None,
    subjects: Sequence[str] | None = None,
) -> int:
    waiting = select(account_deletions.c.id).order_by(account_deletions.c.requested_at)
    if subjects is not None:
        waiting = waiting.where(account_deletions.c.subject.in_(subjects))
    async with scoped_transaction(engine, PLATFORM) as connection:
        ids = list(await connection.scalars(waiting))
    return sum([await try_deletion(engine, directory, one) for one in ids])


def shown(row: Any) -> AccountDeletion:
    return AccountDeletion(
        id=row.id,
        subject=row.subject,
        requested_at=row.requested_at,
        attempts=row.attempts,
        last_attempt_at=row.last_attempt_at,
        last_error=row.last_error,
        lasting_failure=row.attempts >= LASTING_AFTER,
    )


async def listed(connection: AsyncConnection) -> list[AccountDeletion]:
    rows = await connection.execute(
        select(account_deletions).order_by(account_deletions.c.requested_at)
    )
    return [shown(row) for row in rows]


@router.get("", operation_id="listAccountDeletions")
async def list_account_deletions(connection: PlatformConnection) -> list[AccountDeletion]:
    return await listed(connection)


@router.post("/{deletion_id}/retry", operation_id="retryAccountDeletion")
async def retry_account_deletion(
    deletion_id: uuid.UUID,
    request: Request,
    connection: PlatformConnection,
    directory: AccountDirectory,
) -> list[AccountDeletion]:
    known = await connection.scalar(
        select(account_deletions.c.id).where(account_deletions.c.id == deletion_id)
    )
    if known is None:
        raise NotFoundError("Account deletion not found")
    await try_deletion(request.app.state.auth.engine, directory, deletion_id)
    return await listed(connection)


async def run_once(settings: ApiSettings, action: str = "run") -> list[AccountDeletion]:
    engine = create_engine(str(settings.database_url))
    try:
        await require_row_security(engine)
        if action == "run":
            async with httpx2.AsyncClient(timeout=TIMEOUT_SECONDS) as http:
                await delete_waiting_accounts(engine, directory_for(settings, http))
        async with scoped_transaction(engine, PLATFORM) as connection:
            return await listed(connection)
    finally:
        await engine.dispose()


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        description="Sign-in accounts of erased people that still wait for their deletion"
    )
    parser.add_argument("action", choices=["list", "run"])
    arguments = parser.parse_args(argv)
    waiting = asyncio.run(run_once(load_settings(ApiSettings), arguments.action))
    for item in waiting:
        print(item.id, item.subject, item.attempts, item.last_error or "not tried yet")


if __name__ == "__main__":
    main()
