import hashlib
import hmac
import uuid
from dataclasses import dataclass

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.tables import KeyPurpose, tenant_keys
from parfocal_common.envelope import (
    DataKey,
    DataKeyUnavailableError,
    MasterKeyring,
    WrappedKey,
    decrypt,
    encrypt,
    new_data_key,
)
from parfocal_common.sealed_fields import field_context

INDEX_BYTES = 16
FIRST_VERSION = 1


@dataclass(frozen=True)
class TenantKeys:
    tenant_id: uuid.UUID
    data: dict[int, bytes]
    index: bytes

    @property
    def current(self) -> DataKey:
        version = max(self.data)
        return DataKey(version, self.data[version])


async def store_key(
    connection: AsyncConnection,
    keyring: MasterKeyring,
    tenant_id: uuid.UUID,
    purpose: KeyPurpose,
    key: DataKey,
) -> None:
    wrapped = keyring.wrap(f"{tenant_id}:{purpose}", key)
    await connection.execute(
        upsert(tenant_keys)
        .values(
            tenant_id=tenant_id,
            purpose=purpose,
            version=key.version,
            master_id=wrapped.master_id,
            wrapped_key=wrapped.blob,
        )
        .on_conflict_do_nothing()
    )


async def load_keys(
    connection: AsyncConnection, keyring: MasterKeyring, tenant_id: uuid.UUID
) -> TenantKeys:
    rows = (
        await connection.execute(select(tenant_keys).where(tenant_keys.c.tenant_id == tenant_id))
    ).all()
    unwrapped: dict[KeyPurpose, dict[int, bytes]] = {purpose: {} for purpose in KeyPurpose}
    for row in rows:
        purpose = KeyPurpose(row.purpose)
        key = keyring.unwrap(
            f"{tenant_id}:{purpose}", row.version, WrappedKey(row.master_id, row.wrapped_key)
        )
        unwrapped[purpose][row.version] = key.key
    if not unwrapped[KeyPurpose.DATA] or not unwrapped[KeyPurpose.INDEX]:
        raise DataKeyUnavailableError(FIRST_VERSION)
    return TenantKeys(tenant_id, unwrapped[KeyPurpose.DATA], unwrapped[KeyPurpose.INDEX][1])


async def ensure_keys(
    connection: AsyncConnection, keyring: MasterKeyring, tenant_id: uuid.UUID
) -> TenantKeys:
    for purpose in KeyPurpose:
        exists = await connection.scalar(
            select(func.count())
            .select_from(tenant_keys)
            .where(tenant_keys.c.tenant_id == tenant_id, tenant_keys.c.purpose == purpose)
        )
        if not exists:
            await store_key(connection, keyring, tenant_id, purpose, new_data_key(FIRST_VERSION))
    return await load_keys(connection, keyring, tenant_id)


async def rotate_data_key(
    connection: AsyncConnection, keyring: MasterKeyring, tenant_id: uuid.UUID
) -> int:
    keys = await ensure_keys(connection, keyring, tenant_id)
    version = keys.current.version + 1
    await store_key(connection, keyring, tenant_id, KeyPurpose.DATA, new_data_key(version))
    return version


async def rewrap_keys(
    connection: AsyncConnection, keyring: MasterKeyring, tenant_id: uuid.UUID | None = None
) -> int:
    statement = select(tenant_keys).where(tenant_keys.c.master_id != keyring.current)
    if tenant_id is not None:
        statement = statement.where(tenant_keys.c.tenant_id == tenant_id)
    rows = (await connection.execute(statement)).all()
    for row in rows:
        owner = f"{row.tenant_id}:{row.purpose}"
        wrapped = keyring.rewrap(owner, row.version, WrappedKey(row.master_id, row.wrapped_key))
        await connection.execute(
            update(tenant_keys)
            .where(
                tenant_keys.c.tenant_id == row.tenant_id,
                tenant_keys.c.purpose == row.purpose,
                tenant_keys.c.version == row.version,
            )
            .values(master_id=wrapped.master_id, wrapped_key=wrapped.blob)
        )
    return len(rows)


async def shred_keys(connection: AsyncConnection, tenant_id: uuid.UUID) -> int:
    removed = await connection.execute(
        delete(tenant_keys)
        .where(tenant_keys.c.tenant_id == tenant_id)
        .returning(tenant_keys.c.version)
    )
    return len(removed.all())


def blind(keys: TenantKeys, field: str, value: str) -> bytes:
    message = f"{field}\0{value}".encode()
    return hmac.new(keys.index, message, hashlib.sha256).digest()[:INDEX_BYTES]


def context(keys: TenantKeys, table: str, row_id: uuid.UUID, field: str) -> bytes:
    return field_context(table, keys.tenant_id, row_id, field)


def seal_field(
    keys: TenantKeys, table: str, row_id: uuid.UUID, field: str, value: str | None
) -> bytes | None:
    if value is None:
        return None
    return encrypt(keys.current, value, context(keys, table, row_id, field))


def open_field(
    keys: TenantKeys, table: str, row_id: uuid.UUID, field: str, value: bytes | None
) -> str | None:
    if value is None:
        return None
    return decrypt(keys.data, value, context(keys, table, row_id, field))
