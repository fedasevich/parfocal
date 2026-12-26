import asyncio
import hashlib
import os
import uuid
from collections.abc import Generator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from functools import cache
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from storage_support import (
    TEST_MAX_BYTES,
    TEST_PAGE_SIZE,
    TEST_PART_BYTES,
    TEST_STORAGE,
    discard_tenant_objects,
)

from parfocal_api.app import ParfocalApi, create_app
from parfocal_api.auth import authenticate, signed_in_at
from parfocal_api.principals import Principal
from parfocal_api.problems import UnauthenticatedError
from parfocal_api.settings import ApiSettings
from parfocal_common.db import async_database_url

OWNER_URL = os.environ.get(
    "PARFOCAL_TEST_OWNER_URL", "postgresql://parfocal@localhost:5432/parfocal"
)
APP_URL = os.environ.get(
    "PARFOCAL_TEST_APP_URL", "postgresql://parfocal_app@localhost:6432/parfocal"
)
TEST_MASTER_KEYS = "test:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE"
TEMPLATE_PREFIX = "parfocal_template_"
TEMPLATE_LOCK = 507_318_264
KEPT_TEMPLATES = 4
ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


def with_database(url: str, name: str) -> str:
    return f"{url.rsplit('/', 1)[0]}/{name}"


async def run_sql(url: str, statement: str) -> list[tuple[object, ...]]:
    engine = create_async_engine(async_database_url(url), isolation_level="AUTOCOMMIT")
    try:
        async with engine.connect() as connection:
            result = await connection.execute(text(statement))
            return [tuple(row) for row in result.all()] if result.returns_rows else []
    finally:
        await engine.dispose()


def query(url: str, statement: str) -> list[tuple[object, ...]]:
    return asyncio.run(run_sql(url, statement))


def alembic_config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.attributes["url"] = url
    return config


@contextmanager
def fresh_database() -> Generator[str]:
    name = f"parfocal_test_{uuid.uuid4().hex[:12]}"
    query(OWNER_URL, f"CREATE DATABASE {name}")
    try:
        yield name
    finally:
        query(OWNER_URL, f"DROP DATABASE {name} WITH (FORCE)")


@cache
def template_name() -> str:
    digest = hashlib.sha256()
    folder = ALEMBIC_INI.parent / "migrations"
    for path in sorted(
        [*folder.glob("*.py"), *folder.glob("*.sql"), *folder.glob("versions/*.py")]
    ):
        digest.update(path.name.encode() + path.read_bytes())
    return f"{TEMPLATE_PREFIX}{digest.hexdigest()[:16]}"


async def create_from_template(name: str) -> None:
    template = template_name()
    engine = create_async_engine(async_database_url(OWNER_URL), isolation_level="AUTOCOMMIT")
    try:
        async with engine.connect() as connection:
            await connection.execute(text(f"SELECT pg_advisory_lock({TEMPLATE_LOCK})"))
            found = await connection.scalars(
                text(
                    "SELECT datname FROM pg_database "
                    f"WHERE starts_with(datname, '{TEMPLATE_PREFIX}') ORDER BY oid"
                )
            )
            templates = found.all()
            if template not in templates:
                for old in templates[: max(0, len(templates) - KEPT_TEMPLATES + 1)]:
                    await connection.execute(text(f"DROP DATABASE {old} WITH (FORCE)"))
                draft = f"{name}_draft"
                await connection.execute(text(f"CREATE DATABASE {draft}"))
                owner = with_database(OWNER_URL, draft)
                await asyncio.to_thread(command.upgrade, alembic_config(owner), "head")
                await connection.execute(text(f"ALTER DATABASE {draft} RENAME TO {template}"))
            await connection.execute(text(f"CREATE DATABASE {name} TEMPLATE {template}"))
    finally:
        await engine.dispose()


def api_settings(database: str) -> ApiSettings:
    return ApiSettings.model_validate(
        {
            "app_env": "test",
            "database_url": with_database(APP_URL, database),
            "public_origin": "http://localhost:5173",
            "session_key": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            "master_keys": TEST_MASTER_KEYS,
            "zitadel_issuer": "https://issuer.invalid",
            "zitadel_client_id": "test",
            "zitadel_client_secret": "test",
            "tile_token_key": "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
            "room_token_key": "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
            "storage_endpoint": TEST_STORAGE.endpoint,
            "storage_region": TEST_STORAGE.region,
            "storage_bucket": TEST_STORAGE.bucket,
            "storage_access_key_id": TEST_STORAGE.access_key_id,
            "storage_secret_access_key": TEST_STORAGE.secret_access_key,
            "upload_max_bytes": TEST_MAX_BYTES,
            "upload_part_bytes": TEST_PART_BYTES,
            "upload_list_page_size": TEST_PAGE_SIZE,
        }
    )


class Acting:
    def __init__(self) -> None:
        self.principal: Principal | None = None
        self.signed_in_ago: timedelta | None = timedelta(0)

    async def signed_in_at(self) -> datetime | None:
        if self.signed_in_ago is None:
            return None
        return datetime.now(UTC) - self.signed_in_ago

    async def current(self) -> Principal:
        if self.principal is None:
            raise UnauthenticatedError
        return self.principal


class ApiAs:
    def __init__(self, app: ParfocalApi, client: TestClient) -> None:
        self.app = app
        self.client = client
        self.acting = Acting()
        app.dependency_overrides[authenticate] = self.acting.current
        app.dependency_overrides[signed_in_at] = self.acting.signed_in_at

    @property
    def principal(self) -> Principal | None:
        return self.acting.principal

    @principal.setter
    def principal(self, principal: Principal | None) -> None:
        self.acting.principal = principal

    def __call__(self, principal: Principal) -> TestClient:
        self.acting.principal = principal
        return self.client


@contextmanager
def migrated_database() -> Generator[str]:
    name = f"parfocal_test_{uuid.uuid4().hex[:12]}"
    asyncio.run(create_from_template(name))
    try:
        yield name
    finally:
        try:
            tenants = query(with_database(OWNER_URL, name), "SELECT id::text FROM tenants")
            discard_tenant_objects([str(tenant_id) for (tenant_id,) in tenants])
        finally:
            query(OWNER_URL, f"DROP DATABASE {name} WITH (FORCE)")


@contextmanager
def api_as(database: str) -> Generator[ApiAs]:
    app = create_app(api_settings(database))
    with TestClient(app) as client:
        yield ApiAs(app, client)
