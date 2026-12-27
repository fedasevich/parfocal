import asyncio
import os
from collections.abc import Iterator, Mapping, Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx2
import modal
import pytest

from parfocal_api.showcase_workspaces import FORMAT_GALLERY
from parfocal_common.object_store import ListedObject, ObjectStore, StorageError, StorageLocation
from parfocal_deploy import reset as reset_module
from parfocal_deploy.deploy import MIGRATE
from parfocal_deploy.environments import Environment, environment
from parfocal_deploy.modal_app import APP_NAME, SEED_FUNCTION
from parfocal_deploy.reset import (
    BUCKET_LOCKED,
    DELETE_CONCURRENCY,
    KEPT_TABLES,
    LOCK_AGE,
    RESET_SETTINGS,
    empty_tenant_objects,
    metadata,
    past_the_lock,
    remove_unlocked,
    truncate_statement,
)
from parfocal_deploy.tools import Tools
from parfocal_ingest.identify import Format

RESET_STORAGE = StorageLocation(
    endpoint=os.environ.get("PARFOCAL_TEST_STORAGE_URL", "http://127.0.0.1:9000"),
    region="auto",
    bucket="parfocal-reset-test",
    access_key_id="parfocal",
    secret_access_key="parfocal-local-secret",
)
KEPT_KEYS = (
    "fixtures/CMU-1-Small-Region.svs",
    "fixtures/manifest.json",
    "fixture-slides/CMU-1-Small-Region-svs/original.svs",
    "fixture-slides/CMU-1-Small-Region-svs/levels.json",
    "samples/camelyon16/tumor/tumor_001.tif",
    "tenants/t/not-a-tenant.txt",
)
TENANT_KEYS = (
    "t/one/slides/two/original.svs",
    "t/three/results/four.geojson",
    "study-recordings/one/session-a/1.json.gz",
)
UNSEEDED_FORMATS: set[Format] = set()


async def stored_keys_after_reset() -> tuple[int, list[str]]:
    async with httpx2.AsyncClient(timeout=30) as http:
        store = ObjectStore(RESET_STORAGE, http)
        await store.create_bucket()
        for key in await store.list_keys(""):
            await store.delete_object(key)
        for key in KEPT_KEYS + TENANT_KEYS:
            await store.put_object(key, b"x", "application/octet-stream")
        removed = await empty_tenant_objects(RESET_STORAGE, datetime.now(UTC) + LOCK_AGE)
        return removed, sorted(await store.list_keys(""))


@pytest.mark.db
def test_the_reset_removes_tenant_objects_and_leaves_fixtures_untouched() -> None:
    removed, left = asyncio.run(stored_keys_after_reset())
    assert removed == len(TENANT_KEYS)
    assert left == sorted(KEPT_KEYS)


class LockedStore:
    def __init__(self, locked: set[str], refused: dict[str, str]) -> None:
        self.locked, self.refused, self.removed = locked, refused, list[str]()

    async def delete_object(self, key: str) -> None:
        if key in self.locked:
            raise StorageError(409, BUCKET_LOCKED)
        if key in self.refused:
            raise StorageError(403, self.refused[key])
        self.removed.append(key)


def test_the_reset_leaves_objects_the_bucket_lock_keeps_and_removes_the_rest() -> None:
    store = LockedStore({"t/one/new.svs"}, {})
    removed = asyncio.run(remove_unlocked(store, ["t/one/new.svs", "t/one/old.svs", "t/two/x"]))
    assert removed == 2
    assert store.removed == ["t/one/old.svs", "t/two/x"]


class SlowLockedStore:
    def __init__(self) -> None:
        self.in_flight = 0
        self.most_in_flight = 0

    async def delete_object(self, key: str) -> None:
        self.in_flight += 1
        self.most_in_flight = max(self.most_in_flight, self.in_flight)
        await asyncio.sleep(0.01)
        self.in_flight -= 1
        if key.endswith("locked"):
            raise StorageError(409, BUCKET_LOCKED)


def test_the_reset_sends_tenant_deletes_side_by_side_within_the_limit() -> None:
    store = SlowLockedStore()
    keys = [f"t/one/{index}{'locked' if index % 3 else ''}" for index in range(200)]
    removed = asyncio.run(remove_unlocked(store, keys))
    assert removed == len([key for key in keys if not key.endswith("locked")])
    assert store.most_in_flight == DELETE_CONCURRENCY


def test_the_reset_stops_on_any_other_refusal() -> None:
    store = LockedStore(set(), {"t/one/a": "AccessDenied"})
    with pytest.raises(StorageError, match="AccessDenied"):
        asyncio.run(remove_unlocked(store, ["t/one/a"]))


def test_the_reset_publishes_fixtures_first_and_starts_the_ingest_worker_after_the_seed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    steps: list[str] = []
    monkeypatch.setattr(reset_module.neon, "ensure_branch", lambda *_: "branch")
    monkeypatch.setattr(reset_module.neon, "first_database", lambda *_: "database")
    monkeypatch.setattr(reset_module.neon, "owner_uri", lambda *_, **__: "postgres://direct")

    async def emptied(_: StorageLocation) -> int:
        steps.append("empty objects")
        return 0

    def ran(argv: Sequence[str], _: str | None, extra: Mapping[str, str] | None) -> None:
        steps.append(argv[-1])
        assert extra is not None
        if argv[-1] != "head":
            assert extra["STORAGE_BUCKET"] == environment("production").slide_bucket
            assert extra["APP_ENV"] == "prod"

    def statement(_: str, sql: str) -> list[Any]:
        steps.append("truncate" if "TRUNCATE" in sql else sql)
        return []

    monkeypatch.setattr(reset_module, "empty_tenant_objects", emptied)
    tools = Tools(run=ran, read=lambda _: "", sql=statement, neon=None, fetch=lambda _: (200, {}))  # type: ignore[arg-type]
    settings: dict[str, str] = dict.fromkeys(RESET_SETTINGS, "x")

    def drained(target: Environment) -> None:
        steps.append(f"start ingest in {target.modal_environment}")

    seeded_with: list[Mapping[str, str]] = []

    def seeded(target: Environment, passed: Mapping[str, str]) -> None:
        steps.append(f"seed in {target.modal_environment}")
        seeded_with.append(passed)

    settings["PUBLIC_ORIGIN"] = "https://app.parfocal.eu"
    reset_module.reset(environment("production"), tools, settings, drained, seeded)
    assert steps == [
        MIGRATE[-1],
        "parfocal_ingest.fixture_slides",
        "truncate",
        "empty objects",
        "seed in main",
        "start ingest in main",
    ]
    [passed] = seeded_with
    assert passed["DATABASE_URL"].endswith("//direct")
    assert passed["STORAGE_BUCKET"] == environment("production").slide_bucket
    assert passed["APP_ENV"] == "prod"
    assert passed["SEED_OWNER_EMAIL"] == "x"
    assert passed["PUBLIC_ORIGIN"] == "https://app.parfocal.eu"


class RemoteSeed:
    def __init__(self, lines: Sequence[str]) -> None:
        self.lines = lines
        self.called: list[dict[str, str]] = []

    def remote_gen(self, settings: dict[str, str]) -> Iterator[str]:
        self.called.append(settings)
        yield from self.lines


def test_the_reset_seeds_through_the_eu_function_and_streams_its_lines(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    remote = RemoteSeed(["seed: cvut-a projects took 12 s", "seeded 3 ČVUT workspaces"])
    found: list[tuple[str, str, str]] = []

    def from_name(app: str, name: str, environment_name: str) -> RemoteSeed:
        found.append((app, name, environment_name))
        return remote

    monkeypatch.setattr(modal.Function, "from_name", from_name)
    reset_module.seed_in_eu(environment("production"), {"DATABASE_URL": "postgres://direct"})
    assert found == [(APP_NAME, SEED_FUNCTION, "main")]
    assert remote.called == [{"DATABASE_URL": "postgres://direct"}]
    assert capsys.readouterr().err.splitlines() == list(remote.lines)


def test_the_truncate_keeps_migrations_and_operators() -> None:
    statement = truncate_statement()
    truncated = set(statement.removeprefix("TRUNCATE ").split(" RESTART")[0].split(", "))
    assert truncated == {table.name for table in metadata.sorted_tables} - KEPT_TABLES
    assert "slides" in truncated


def test_the_gallery_covers_every_ingest_format_but_the_unseeded() -> None:
    assert set(Format) - UNSEEDED_FORMATS <= {slide.format for slide in FORMAT_GALLERY}


def test_the_reset_skips_tenant_keys_younger_than_the_lock_and_deletes_the_older() -> None:
    now = datetime(2026, 11, 21, 12, tzinfo=UTC)
    objects = [
        ListedObject("t/a/new", 1, now - timedelta(days=1)),
        ListedObject("t/a/almost", 1, now - LOCK_AGE + timedelta(seconds=1)),
        ListedObject("t/a/exact", 1, now - LOCK_AGE),
        ListedObject("t/a/old", 1, now - timedelta(days=30)),
        ListedObject("t/a/unknown", 1, None),
    ]
    assert past_the_lock(objects, now) == ["t/a/exact", "t/a/old", "t/a/unknown"]
