import asyncio
import time
import uuid
from collections.abc import Iterator

import pytest
from cryptography.exceptions import InvalidTag
from db_support import APP_URL, migrated_database, with_database
from test_identifiers import keys_of, master_key
from test_startup import REQUIRED
from workspace_support import make_tenant

from parfocal_api.auth import SessionCipher
from parfocal_api.identifiers import open_field, seal_field
from parfocal_api.key_rotation import (
    KeyringStatus,
    RetireRefusedError,
    check_retire,
    describe,
    main,
    run,
)
from parfocal_common.envelope import MasterKeyring, UnknownMasterKeyError


@pytest.fixture
def drill() -> Iterator[str]:
    with migrated_database() as name:
        yield name


def rotate(database: str, keyring: MasterKeyring, action: str) -> KeyringStatus:
    return asyncio.run(run(with_database(APP_URL, database), keyring, action))


@pytest.mark.db
def test_the_master_key_rotation_drill_keeps_every_tenant_readable(drill: str) -> None:
    old, new = master_key(), master_key()
    before = MasterKeyring.from_setting(f"m1:{old}")
    during = MasterKeyring.from_setting(f"m2:{new},m1:{old}")
    after = MasterKeyring.from_setting(f"m2:{new}")
    first, second = make_tenant(drill), make_tenant(drill)
    row_a, row_b = uuid.uuid4(), uuid.uuid4()
    first_sealed = seal_field(
        keys_of(drill, first, keyring=before, ensure=True), "secrets", row_a, "token", "first"
    )
    second_sealed = seal_field(
        keys_of(drill, second, keyring=before, ensure=True), "secrets", row_b, "token", "second"
    )

    status = rotate(drill, during, "status")
    assert status.wrapped_by == {"m1": 4}
    with pytest.raises(RetireRefusedError, match="still wrapped by m1"):
        check_retire(status, "m1")

    started = time.perf_counter()
    rotated = rotate(drill, during, "rewrap")
    print(f"rewrapped in {(time.perf_counter() - started) * 1000:.0f} ms")
    assert "m1" not in rotated.wrapped_by
    check_retire(rotated, "m1")
    assert describe(rotated)[:2] == ["current m2", "listed m2, m1"]

    assert (
        open_field(keys_of(drill, first, keyring=after), "secrets", row_a, "token", first_sealed)
        == "first"
    )
    assert (
        open_field(keys_of(drill, second, keyring=after), "secrets", row_b, "token", second_sealed)
        == "second"
    )
    with pytest.raises(UnknownMasterKeyError):
        keys_of(drill, first, keyring=before)


@pytest.mark.db
def test_the_rotation_command_refuses_to_retire_then_rewraps(
    drill: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    old, new = master_key(), master_key()
    tenant = make_tenant(drill)
    keys_of(drill, tenant, keyring=MasterKeyring.from_setting(f"m1:{old}"), ensure=True)
    for name, value in REQUIRED.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setenv("DATABASE_URL", with_database(APP_URL, drill))
    monkeypatch.setenv("MASTER_KEYS", f"m2:{new},m1:{old}")
    with pytest.raises(SystemExit, match="Keep m1: 2 tenant keys are still wrapped by m1"):
        main(["check-retire", "m1"])
    main(["rewrap"])
    main(["check-retire", "m1"])
    printed = capsys.readouterr().out.splitlines()
    assert printed[-1] == "m1 wraps nothing and can be removed from MASTER_KEYS"
    assert "wrapped by m2: 2" in printed


@pytest.mark.db
def test_dropping_the_old_key_before_the_rewrap_locks_the_tenant_out(database: str) -> None:
    old, new = master_key(), master_key()
    before = MasterKeyring.from_setting(f"m1:{old}")
    tenant = make_tenant(database)
    row_id = uuid.uuid4()
    sealed = seal_field(
        keys_of(database, tenant, keyring=before, ensure=True), "secrets", row_id, "token", "secret"
    )
    with pytest.raises(UnknownMasterKeyError):
        keys_of(database, tenant, keyring=MasterKeyring.from_setting(f"m2:{new}"))
    assert (
        open_field(keys_of(database, tenant, keyring=before), "secrets", row_id, "token", sealed)
        == "secret"
    )


def status(wrapped_by: dict[str, int], listed: tuple[str, ...] = ("m2", "m1")) -> KeyringStatus:
    return KeyringStatus(current=listed[0], listed=listed, wrapped_by=wrapped_by)


def test_retiring_is_refused_for_the_current_key() -> None:
    with pytest.raises(RetireRefusedError, match="current master key"):
        check_retire(status({"m2": 3}), "m2")


def test_retiring_is_refused_for_a_key_not_listed() -> None:
    with pytest.raises(RetireRefusedError, match="not in MASTER_KEYS"):
        check_retire(status({"m2": 3}), "m0")


def test_retiring_is_refused_while_keys_hang_on_an_unlisted_master() -> None:
    with pytest.raises(RetireRefusedError, match="not listed"):
        check_retire(status({"m0": 1, "m2": 3}), "m1")


def test_retiring_a_key_that_wraps_nothing_is_allowed() -> None:
    check_retire(status({"m2": 3}), "m1")


def test_a_new_session_key_cannot_open_sessions_sealed_with_the_old_one() -> None:
    sealed = SessionCipher(master_key()).seal({"refresh_token": "made-up"})
    with pytest.raises(InvalidTag):
        SessionCipher(master_key()).open(sealed)
