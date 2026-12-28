import asyncio
import logging
import time
import uuid
from collections.abc import AsyncGenerator, Awaitable, Callable, Hashable
from contextlib import AbstractAsyncContextManager, asynccontextmanager, suppress
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from weakref import WeakKeyDictionary, WeakSet

from sqlalchemy import (
    DateTime,
    ForeignKeyConstraint,
    MetaData,
    UniqueConstraint,
    Uuid,
    event,
    func,
    text,
)
from sqlalchemy.exc import DBAPIError, DisconnectionError
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from parfocal_common.data_classes import OPERATIONAL
from parfocal_common.db_timing import (
    MAY_HAVE_WRITTEN,
    time_queries,
    timed_statement,
    timed_transaction,
)

logger = logging.getLogger("parfocal.db")

TENANT_SETTING = "app.tenant_id"
PLATFORM_SETTING = "app.platform"
AUTH_SETTING = "app.auth"
USER_SETTING = "app.user_id"
CURRENT_TENANT = f"NULLIF(current_setting('{TENANT_SETTING}', true), '')::uuid"
PLATFORM_OPERATOR = f"COALESCE(current_setting('{PLATFORM_SETTING}', true), '') = 'on'"
AUTH_SERVICE = f"COALESCE(current_setting('{AUTH_SETTING}', true), '') = 'on'"
CURRENT_USER = f"NULLIF(current_setting('{USER_SETTING}', true), '')::uuid"

NAMING_CONVENTION = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

metadata = MetaData(naming_convention=NAMING_CONVENTION)


def tenant_foreign_key(
    column: str, parent: str, ondelete: str | None = None, name: str | None = None
) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        [column, "tenant_id"],
        [f"{parent}.id", f"{parent}.tenant_id"],
        ondelete=ondelete,
        name=name,
    )


def tenant_unique(*columns: str) -> UniqueConstraint:
    return UniqueConstraint(*(columns or ("id",)), "tenant_id")


class Base(DeclarativeBase):
    metadata = metadata


class TenantOwned:
    tenant_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False, index=True, info=OPERATIONAL)


class Timestamped:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), info=OPERATIONAL
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), info=OPERATIONAL
    )


class SoftDeletable:
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, info=OPERATIONAL
    )


@dataclass(frozen=True)
class DatabaseScope:
    tenant_id: uuid.UUID | None = None
    user_id: uuid.UUID | None = None
    platform: bool = False
    auth: bool = False

    def parameters(self) -> dict[str, str]:
        return {
            "tenant": str(self.tenant_id or ""),
            "user": str(self.user_id or ""),
            "platform": "on" if self.platform else "",
            "auth": "on" if self.auth else "",
        }


SET_SCOPE = text(
    f"SELECT set_config('{TENANT_SETTING}', :tenant, true), "
    f"set_config('{USER_SETTING}', :user, true), "
    f"set_config('{PLATFORM_SETTING}', :platform, true), "
    f"set_config('{AUTH_SETTING}', :auth, true)"
)


ROLE_BYPASSES_ROW_SECURITY = text(
    "SELECT current_user, EXISTS ("
    "SELECT 1 FROM pg_roles "
    "WHERE (rolsuper OR rolbypassrls) AND pg_has_role(current_user, oid, 'member'))"
)


class UnsafeDatabaseRoleError(RuntimeError):
    def __init__(self, role: str) -> None:
        super().__init__(
            f"The database role {role} can bypass row-level security, "
            "so it would read and change every workspace's rows"
        )


def async_database_url(url: str) -> str:
    return url.replace("postgresql://", "postgresql+asyncpg://", 1)


POOL_SIZE = 10
POOL_OVERFLOW = 6
POOL_TIMEOUT_SECONDS = 20
PING_AFTER_IDLE_SECONDS = 30.0
LAST_USED = "parfocal_last_used"


def mark_used(_: Any, record: Any, *__: Any) -> None:
    record.info[LAST_USED] = time.monotonic()


def ping_when_idle(engine: AsyncEngine) -> Callable[..., None]:
    def ping(dbapi_connection: Any, record: Any, _: Any) -> None:
        last_used = record.info.get(LAST_USED)
        if last_used is not None and time.monotonic() - last_used < PING_AFTER_IDLE_SECONDS:
            return
        try:
            engine.dialect.do_ping(dbapi_connection)
        except Exception as error:
            raise DisconnectionError from error
        record.info[LAST_USED] = time.monotonic()

    return ping


def create_engine(url: str) -> AsyncEngine:
    engine = create_async_engine(
        async_database_url(url),
        pool_size=POOL_SIZE,
        max_overflow=POOL_OVERFLOW,
        pool_timeout=POOL_TIMEOUT_SECONDS,
    )
    pool = engine.sync_engine.pool
    event.listen(pool, "connect", mark_used)
    event.listen(pool, "checkin", mark_used)
    event.listen(pool, "checkout", ping_when_idle(engine))
    time_queries(engine.sync_engine)
    return engine


async def open_connections(engine: AsyncEngine, count: int) -> None:
    opened = await asyncio.gather(
        *(engine.connect().start() for _ in range(count)), return_exceptions=True
    )
    for connection in opened:
        if isinstance(connection, AsyncConnection):
            await connection.close()


async def require_row_security(engine: AsyncEngine) -> None:
    async with engine.connect() as connection:
        role, bypasses = (await connection.execute(ROLE_BYPASSES_ROW_SECURITY)).one()
    if bypasses:
        raise UnsafeDatabaseRoleError(role)


def literal_setting(value: str) -> str:
    if value not in ("", "on"):
        value = str(uuid.UUID(value))
    return f"'{value}'"


def begin_in_scope(scope: DatabaseScope) -> str:
    settings = scope.parameters()
    values = ", ".join(
        f"set_config('{name}', {literal_setting(settings[key])}, true)"
        for key, name in (
            ("tenant", TENANT_SETTING),
            ("user", USER_SETTING),
            ("platform", PLATFORM_SETTING),
            ("auth", AUTH_SETTING),
        )
    )
    return f"BEGIN; SELECT {values}"


async def driver_statement(connection: AsyncConnection, statement: str) -> None:
    raw = await connection.get_raw_connection()
    adapted: Any = raw.dbapi_connection
    try:
        await adapted.driver_connection.execute(statement)
    except Exception as error:
        await connection.invalidate()
        try:
            adapted._handle_exception(error)
        except Exception as translated:
            raise DBAPIError.instance(
                statement, None, translated, connection.dialect.loaded_dbapi.Error
            ) from error
        raise


type AfterCommit = Callable[[], Awaitable[object]]

WAITING_FOR_COMMIT: WeakKeyDictionary[AsyncConnection, dict[Hashable, AfterCommit]] = (
    WeakKeyDictionary()
)


async def run_after_commit(
    connection: AsyncConnection, name: Hashable, action: AfterCommit
) -> None:
    waiting = WAITING_FOR_COMMIT.get(connection)
    if waiting is None:
        await action()
        return
    waiting.setdefault(name, action)


async def run_committed(action: AfterCommit) -> None:
    try:
        await action()
    except Exception:
        logger.warning("a step after a saved transaction failed", exc_info=True)


COMMITTING_READS: set[asyncio.Task[None]] = set()


async def commit_reads(connection: AsyncConnection) -> None:
    try:
        await driver_statement(connection, "COMMIT")
    except Exception:
        logger.warning("a transaction that only read could not be committed", exc_info=True)
    finally:
        await connection.close()


def commit_later(connection: AsyncConnection) -> None:
    task = asyncio.create_task(commit_reads(connection))
    COMMITTING_READS.add(task)
    task.add_done_callback(COMMITTING_READS.discard)


LET_GO: WeakSet[AsyncConnection] = WeakSet()


def only_read(connection: AsyncConnection) -> bool:
    return (
        not connection.invalidated
        and MAY_HAVE_WRITTEN not in connection.info
        and not WAITING_FOR_COMMIT.get(connection)
    )


def let_go_after_reading(connection: AsyncConnection) -> None:
    if connection in LET_GO or connection not in WAITING_FOR_COMMIT:
        return
    if only_read(connection):
        LET_GO.add(connection)
        commit_later(connection)


async def reads_committed() -> None:
    loop = asyncio.get_running_loop()
    here = [task for task in COMMITTING_READS if task.get_loop() is loop]
    await asyncio.gather(*here, return_exceptions=True)


@asynccontextmanager
async def scoped_transaction(
    engine: AsyncEngine, scope: DatabaseScope, *, answer_before_commit: bool = False
) -> AsyncGenerator[AsyncConnection]:
    waiting: dict[Hashable, AfterCommit] = {}
    with timed_transaction():
        connection = await engine.connect().start()
        try:
            await connection.execution_options(isolation_level="AUTOCOMMIT")
            connection.info.pop(MAY_HAVE_WRITTEN, None)
            with timed_statement():
                await driver_statement(connection, begin_in_scope(scope))
            WAITING_FOR_COMMIT[connection] = waiting
            try:
                yield connection
                if answer_before_commit:
                    let_go_after_reading(connection)
            except BaseException:
                if connection not in LET_GO and not connection.invalidated:
                    with suppress(DBAPIError):
                        await driver_statement(connection, "ROLLBACK")
                raise
            finally:
                WAITING_FOR_COMMIT.pop(connection, None)
            if connection not in LET_GO:
                await driver_statement(connection, "COMMIT")
        finally:
            if connection not in LET_GO:
                await asyncio.shield(connection.close())
    for action in waiting.values():
        await run_committed(action)


def tenant_transaction(
    engine: AsyncEngine, tenant_id: uuid.UUID
) -> AbstractAsyncContextManager[AsyncConnection]:
    return scoped_transaction(engine, DatabaseScope(tenant_id=tenant_id))
