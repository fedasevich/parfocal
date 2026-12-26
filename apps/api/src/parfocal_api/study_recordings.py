import asyncio
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

import httpx2
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from parfocal_api.problems import ProblemError
from parfocal_api.tables import study_trace_parts
from parfocal_common.db import tenant_transaction
from parfocal_common.object_store import ObjectStore, StorageError

RECORDINGS_ROOT = "study-recordings/"
SESSION_FOLDER = "session-"
GZIP_TYPE = "application/gzip"
READS_AT_ONCE = 8
PAGE_PARTS = 64
PAGE_BYTES = 8 * 1024 * 1024
PICTURES_SUFFIX = ".pictures.json.gz"


class StudyStorageUnavailableError(ProblemError):
    status = 503
    code = "study-storage-unavailable"
    title = "Study recordings cannot be stored or read right now, try again shortly"


@dataclass(frozen=True)
class Cleared:
    rows: int = 0
    objects: int = 0

    def __add__(self, other: Cleared) -> Cleared:
        return Cleared(self.rows + other.rows, self.objects + other.objects)


def workspace_recordings(tenant_id: uuid.UUID) -> str:
    return f"{RECORDINGS_ROOT}{tenant_id}/"


def session_recordings(tenant_id: uuid.UUID, session_key: str) -> str:
    return f"{workspace_recordings(tenant_id)}{SESSION_FOLDER}{session_key}/"


def recording_key(
    tenant_id: uuid.UUID, session_key: str, seq: int, *, pictures: bool = False
) -> str:
    suffix = PICTURES_SUFFIX if pictures else ".json.gz"
    return f"{session_recordings(tenant_id, session_key)}{seq:020d}{suffix}"


def session_of(tenant_id: uuid.UUID, object_key: str) -> str:
    folder = object_key.removeprefix(workspace_recordings(tenant_id)).split("/", 1)[0]
    return folder.removeprefix(SESSION_FOLDER)


def lock_name(tenant_id: uuid.UUID, session_key: str) -> Any:
    return func.hashtextextended(f"study-recording:{tenant_id}:{session_key}", 0)


async def lock_session(connection: AsyncConnection, tenant_id: uuid.UUID, session_key: str) -> None:
    await connection.execute(select(func.pg_advisory_xact_lock(lock_name(tenant_id, session_key))))


async def lock_session_for_reading(
    connection: AsyncConnection, tenant_id: uuid.UUID, session_key: str
) -> None:
    await connection.execute(
        select(func.pg_advisory_xact_lock_shared(lock_name(tenant_id, session_key)))
    )


async def save_part(
    connection: AsyncConnection,
    store: ObjectStore,
    tenant_id: uuid.UUID,
    session_key: str,
    seq: int,
    body: bytes,
    *,
    uploader_hash: bytes | None = None,
    pictures: bool = False,
) -> None:
    await lock_session(connection, tenant_id, session_key)
    known = await connection.scalar(
        select(study_trace_parts.c.id).where(
            study_trace_parts.c.session_key == session_key, study_trace_parts.c.seq == seq
        )
    )
    if known is not None:
        return
    object_key = recording_key(tenant_id, session_key, seq, pictures=pictures)
    try:
        await store.put_object(object_key, body, GZIP_TYPE)
    except (StorageError, httpx2.HTTPError) as error:
        raise StudyStorageUnavailableError from error
    await connection.execute(
        insert(study_trace_parts)
        .values(
            tenant_id=tenant_id,
            session_key=session_key,
            seq=seq,
            object_key=object_key,
            size=len(body),
            uploader_hash=uploader_hash,
        )
        .on_conflict_do_nothing(constraint="uq_study_trace_parts_tenant_id_session_key_seq")
    )


async def part_body(store: ObjectStore, row: Any) -> bytes:
    if row.object_key is None:
        return bytes(row.body)
    return await store.get_stored_bytes(row.object_key)


@dataclass(frozen=True)
class PartsPage:
    parts: list[tuple[int, bytes]]
    following: int | None


async def page_of_parts(
    connection: AsyncConnection,
    session_key: str,
    first: int,
    most: int,
    pictures: bool | None,
) -> tuple[list[int], int | None]:
    named = func.coalesce(study_trace_parts.c.object_key, "").like(f"%{PICTURES_SUFFIX}")
    query = (
        select(study_trace_parts.c.seq, study_trace_parts.c.size)
        .where(study_trace_parts.c.session_key == session_key, study_trace_parts.c.seq >= first)
        .order_by(study_trace_parts.c.seq)
        .limit(most + 1)
    )
    if pictures is not None:
        query = query.where(named if pictures else ~named)
    chosen: list[int] = []
    size = 0
    for row in await connection.execute(query):
        size += row.size
        if len(chosen) == most or (chosen and size > PAGE_BYTES):
            return chosen, row.seq
        chosen.append(row.seq)
    return chosen, None


async def read_parts(
    connection: AsyncConnection,
    store: ObjectStore,
    tenant_id: uuid.UUID,
    session_key: str,
    *,
    first: int = 0,
    most: int = PAGE_PARTS,
    pictures: bool | None = None,
) -> PartsPage:
    await lock_session_for_reading(connection, tenant_id, session_key)
    chosen, following = await page_of_parts(connection, session_key, first, most, pictures)
    rows = await connection.execute(
        select(study_trace_parts.c.seq, study_trace_parts.c.body, study_trace_parts.c.object_key)
        .where(study_trace_parts.c.session_key == session_key, study_trace_parts.c.seq.in_(chosen))
        .order_by(study_trace_parts.c.seq)
    )
    gate = asyncio.Semaphore(READS_AT_ONCE)

    async def read(row: Any) -> tuple[int, bytes]:
        async with gate:
            return row.seq, await part_body(store, row)

    try:
        parts = list(await asyncio.gather(*(read(row) for row in rows)))
    except (StorageError, httpx2.HTTPError) as error:
        raise StudyStorageUnavailableError from error
    return PartsPage(parts, following)


async def drop_unlisted(
    connection: AsyncConnection, store: ObjectStore, tenant_id: uuid.UUID, session_key: str
) -> int:
    await lock_session(connection, tenant_id, session_key)
    listed = set(
        await connection.scalars(
            select(study_trace_parts.c.object_key).where(
                study_trace_parts.c.session_key == session_key,
                study_trace_parts.c.object_key.is_not(None),
            )
        )
    )
    stored = await store.list_keys(session_recordings(tenant_id, session_key))
    unlisted = [key for key in stored if key not in listed]
    for key in unlisted:
        await store.delete_object(key)
    return len(unlisted)


async def clear_session(
    engine: AsyncEngine, store: ObjectStore, tenant_id: uuid.UUID, session_key: str
) -> Cleared:
    async with tenant_transaction(engine, tenant_id) as connection:
        await lock_session(connection, tenant_id, session_key)
        removed = await connection.execute(
            delete(study_trace_parts).where(study_trace_parts.c.session_key == session_key)
        )
        rows = removed.rowcount
    async with tenant_transaction(engine, tenant_id) as connection:
        return Cleared(rows, await drop_unlisted(connection, store, tenant_id, session_key))


async def stored_sessions(store: ObjectStore, tenant_id: uuid.UUID) -> set[str]:
    keys = await store.list_keys(workspace_recordings(tenant_id))
    return {session_of(tenant_id, key) for key in keys}


async def clear_workspace(engine: AsyncEngine, store: ObjectStore, tenant_id: uuid.UUID) -> Cleared:
    async with tenant_transaction(engine, tenant_id) as connection:
        recorded: Sequence[str] = (
            await connection.scalars(select(study_trace_parts.c.session_key).distinct())
        ).all()
    cleared = Cleared()
    for session_key in sorted({*recorded, *await stored_sessions(store, tenant_id)}):
        cleared += await clear_session(engine, store, tenant_id, session_key)
    return cleared


async def sweep_workspace(
    engine: AsyncEngine, store: ObjectStore, tenant_id: uuid.UUID, stored: Sequence[str]
) -> int:
    async with tenant_transaction(engine, tenant_id) as connection:
        listed = set(
            await connection.scalars(
                select(study_trace_parts.c.object_key).where(
                    study_trace_parts.c.object_key.is_not(None)
                )
            )
        )
    orphaned = {session_of(tenant_id, key) for key in stored if key not in listed}
    removed = 0
    for session_key in sorted(orphaned):
        async with tenant_transaction(engine, tenant_id) as connection:
            removed += await drop_unlisted(connection, store, tenant_id, session_key)
    return removed
