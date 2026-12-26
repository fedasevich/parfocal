import pytest
from db_support import api_settings
from fastapi import routing
from fastapi.testclient import TestClient
from sqlalchemy.pool import QueuePool

from parfocal_api.app import create_app, prepared_app


def test_a_prepared_app_builds_no_route_for_its_first_requests(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = create_app(api_settings("unused"), prepared=prepared_app())
    built: list[object] = []

    def record(*found: object, **_: object) -> None:
        built.append(found)

    monkeypatch.setattr(routing, "_populate_api_route_state", record)
    client = TestClient(app)
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/tenant/members").status_code == 401
    assert client.get("/api/nothing").status_code == 404
    assert built == []


def test_a_prepared_app_holds_no_settings_or_secrets_before_it_is_connected() -> None:
    app = prepared_app()
    assert not hasattr(app, "settings")
    assert not hasattr(app, "keyring")
    assert not hasattr(app.state, "engine")
    assert not hasattr(app.state, "auth")


def test_a_prepared_app_serves_the_same_api() -> None:
    settings = api_settings("unused")
    assert create_app(settings, prepared=prepared_app()).openapi() == create_app(settings).openapi()


@pytest.mark.db
def test_the_app_opens_the_connections_it_is_told_to_while_it_starts(database: str) -> None:
    app = create_app(api_settings(database))
    app.state.connections_ahead = 4
    with TestClient(app) as client:
        pool = app.state.engine.sync_engine.pool
        assert isinstance(pool, QueuePool)
        for _ in range(200):
            if pool.checkedin() >= 4:
                break
            assert client.get("/api/status").status_code == 200
        assert pool.checkedin() >= 4
