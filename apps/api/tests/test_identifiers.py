import asyncio
import base64
import os
import uuid
from collections.abc import Awaitable, Callable
from typing import Any

import pytest
from db_support import APP_URL, with_database
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine
from workspace_support import make_tenant as workspace_tenant

from parfocal_api.identifiers import (
    TenantKeys,
    blind,
    ensure_keys,
    load_keys,
    open_field,
    rewrap_keys,
    rotate_data_key,
    seal_field,
    shred_keys,
)
from parfocal_common.db import DatabaseScope, async_database_url, scoped_transaction
from parfocal_common.envelope import (
    DataKeyUnavailableError,
    InvalidCiphertextError,
    MasterKeyring,
    UnknownMasterKeyError,
)

pytestmark = pytest.mark.db


def master_key() -> str:
    return base64.urlsafe_b64encode(os.urandom(32)).decode()


KEYRING = MasterKeyring.from_setting(f"m1:{master_key()}")


def run[T](
    database: str, scope: DatabaseScope, work: Callable[[AsyncConnection], Awaitable[T]]
) -> T:
    async def go() -> T:
        engine = create_async_engine(async_database_url(with_database(APP_URL, database)))
        try:
            async with scoped_transaction(engine, scope) as connection:
                return await work(connection)
        finally:
            await engine.dispose()

    return asyncio.run(go())


def in_tenant(
    database: str, tenant_id: uuid.UUID, work: Callable[[AsyncConnection], Awaitable[Any]]
) -> Any:
    return run(database, DatabaseScope(tenant_id=tenant_id), work)


def keys_of(
    database: str, tenant_id: uuid.UUID, keyring: MasterKeyring = KEYRING, *, ensure: bool = False
) -> TenantKeys:
    async def work(connection: AsyncConnection) -> TenantKeys:
        if ensure:
            return await ensure_keys(connection, keyring, tenant_id)
        return await load_keys(connection, keyring, tenant_id)

    return in_tenant(database, tenant_id, work)


def test_sealed_fields_bind_to_their_row_and_workspace(database: str) -> None:
    mine, theirs = workspace_tenant(database), workspace_tenant(database)
    my_keys = keys_of(database, mine, ensure=True)
    their_keys = keys_of(database, theirs, ensure=True)
    row_a, row_b = uuid.uuid4(), uuid.uuid4()
    sealed = seal_field(my_keys, "secrets", row_a, "token", "secret-value")
    assert sealed is not None
    assert open_field(my_keys, "secrets", row_a, "token", sealed) == "secret-value"
    with pytest.raises(InvalidCiphertextError):
        open_field(my_keys, "secrets", row_b, "token", sealed)
    assert blind(my_keys, "pseudonym", "same") != blind(their_keys, "pseudonym", "same")


def test_shredding_the_keys_makes_the_workspace_unreadable(database: str) -> None:
    tenant = workspace_tenant(database)
    keys = keys_of(database, tenant, ensure=True)
    row_id = uuid.uuid4()
    sealed = seal_field(keys, "secrets", row_id, "token", "secret-value")

    async def shred(connection: AsyncConnection) -> int:
        return await shred_keys(connection, tenant)

    assert run(database, DatabaseScope(tenant_id=tenant), shred) == 0
    assert open_field(keys_of(database, tenant), "secrets", row_id, "token", sealed) == (
        "secret-value"
    )
    assert run(database, DatabaseScope(platform=True), shred) == 2
    with pytest.raises(DataKeyUnavailableError):
        keys_of(database, tenant)


def test_a_new_data_key_writes_new_values_and_reads_old_ones(database: str) -> None:
    tenant = workspace_tenant(database)
    first_keys = keys_of(database, tenant, ensure=True)
    row_a, row_b = uuid.uuid4(), uuid.uuid4()
    first = seal_field(first_keys, "secrets", row_a, "token", "first-secret")

    async def rotate(connection: AsyncConnection) -> int:
        return await rotate_data_key(connection, KEYRING, tenant)

    assert in_tenant(database, tenant, rotate) == 2
    rotated = keys_of(database, tenant)
    second = seal_field(rotated, "secrets", row_b, "token", "second-secret")
    assert first is not None
    assert second is not None
    assert (first[2], second[2]) == (1, 2)
    assert open_field(rotated, "secrets", row_a, "token", first) == "first-secret"
    assert open_field(rotated, "secrets", row_b, "token", second) == "second-secret"


def test_rotating_the_master_key_rewraps_without_touching_data(database: str) -> None:
    tenant = workspace_tenant(database)
    old = master_key()
    first = MasterKeyring.from_setting(f"old:{old}")
    keys = keys_of(database, tenant, keyring=first, ensure=True)
    row_id = uuid.uuid4()
    sealed = seal_field(keys, "secrets", row_id, "token", "secret-value")
    new = master_key()
    during = MasterKeyring.from_setting(f"new:{new},old:{old}")

    async def rewrap(connection: AsyncConnection) -> int:
        return await rewrap_keys(connection, during, tenant)

    assert run(database, DatabaseScope(platform=True), rewrap) == 2
    assert run(database, DatabaseScope(platform=True), rewrap) == 0
    after = MasterKeyring.from_setting(f"new:{new}")
    after_keys = keys_of(database, tenant, keyring=after)
    assert open_field(after_keys, "secrets", row_id, "token", sealed) == "secret-value"
    with pytest.raises(UnknownMasterKeyError):
        keys_of(database, tenant, keyring=first)
