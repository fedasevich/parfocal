import annotationlib
import asyncio
import importlib
import inspect
import uuid
from pathlib import Path
from typing import Any, cast

import modal
import pytest
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncConnection

import parfocal_common.jobs
from parfocal_api.showcase_results import folder_of
from parfocal_api.showcase_stains import STAIN_EXAMPLE
from parfocal_api.showcase_workspaces import STAINED_SLIDE
from parfocal_common.db import POOL_OVERFLOW, POOL_SIZE
from parfocal_common.jobs import WAKE_AFTER_COMMIT, enqueue, load_workflow, no_job_wake
from parfocal_common.repository import repository_root
from parfocal_common.residency import Region, home_of
from parfocal_deploy import modal_app
from parfocal_deploy.image_locks import APP_LOCK, committed, pinned
from parfocal_deploy.modal_app import (
    APP_NAME,
    BACKFILL_FUNCTION,
    CROPS_BACKFILL_FUNCTION,
    DATABASE_CONNECTION_BUDGET,
    ERASURE_SECRET,
    EVENTS_FUNCTION,
    EVENTS_LINGER_MINUTES,
    EVENTS_OPTIONS,
    EVENTS_PERIOD_MINUTES,
    EVENTS_SPAWN_GAP_SECONDS,
    FUNCTION_SECRETS,
    FUNCTIONS,
    INGEST_DRAINED_KINDS,
    INGEST_FUNCTION,
    INGEST_IDLE_EXIT_SECONDS,
    INGEST_OPTIONS,
    INGEST_SPAWN_GAP_SECONDS,
    LEVELS_BACKFILL_FUNCTION,
    MAX_DEPLOYED_CRONS,
    PARSE_SANDBOX_OPTIONS,
    PRELOAD_VARIABLE,
    SECRETS,
    SEED_DATA,
    SEED_FUNCTION,
    SEED_OPTIONS,
    SEED_ROOT,
    SEED_SECRET,
    TOUR_SECRET,
    WEB_CONCURRENCY,
    WEB_ENDPOINT,
    WEB_FUNCTION,
    WEB_OPTIONS,
    WEB_PLACEMENT,
    WEB_PRELOAD,
    WEB_REGION,
    WEB_ROUTING_REGION,
    WORKER_REGION,
    EventSpawner,
    IngestSpawner,
    app,
)
from parfocal_deploy.parse_sandbox import PARSE_SANDBOX_REGION
from parfocal_ingest.__main__ import DEFAULT_WORKFLOWS
from parfocal_ingest.settings import (
    INGEST_MEMORY_LIMIT_MIB,
    INGEST_MEMORY_MIB,
    PARSE_MEMORY_MIB,
    PARSE_SECONDS,
)
from parfocal_ml.gpu_pool import GPU_POOL_REGION, POOLS, function_options


def test_the_app_registers_the_web_and_ingest_functions() -> None:
    assert app.name == APP_NAME
    assert sorted(FUNCTIONS) == sorted(
        [
            WEB_FUNCTION,
            INGEST_FUNCTION,
            EVENTS_FUNCTION,
            BACKFILL_FUNCTION,
            CROPS_BACKFILL_FUNCTION,
            LEVELS_BACKFILL_FUNCTION,
            SEED_FUNCTION,
        ]
    )
    assert all(function.app is app for function in FUNCTIONS.values())


def test_ingest_memory_comes_from_the_ingest_settings() -> None:
    assert INGEST_OPTIONS["memory"] == (INGEST_MEMORY_MIB, INGEST_MEMORY_LIMIT_MIB)
    assert INGEST_MEMORY_MIB == 2048


def test_nothing_is_kept_warm_and_every_function_is_bounded() -> None:
    for options in (WEB_OPTIONS, INGEST_OPTIONS, EVENTS_OPTIONS, SEED_OPTIONS):
        assert options["min_containers"] == 0
        assert "buffer_containers" not in options
        assert options["max_containers"] <= 4
    assert all(pool.min_containers == 0 for pool in POOLS)


def test_only_the_web_function_is_placed_near_the_database_and_enters_at_dublin() -> None:
    assert (WEB_REGION, WEB_ROUTING_REGION) == ("eu", "eu-west")
    assert WEB_PLACEMENT == {"target_location": "frankfurt", "preferred_distance": "short"}
    assert WEB_OPTIONS["region"] == WEB_REGION
    assert WEB_OPTIONS["routing_region"] == WEB_ROUTING_REGION
    assert "cloud" not in WEB_OPTIONS
    for options in (INGEST_OPTIONS, EVENTS_OPTIONS):
        assert "routing_region" not in options


def test_ingest_and_events_run_in_the_eu_beside_the_database() -> None:
    assert WORKER_REGION == "eu"
    for options in (INGEST_OPTIONS, EVENTS_OPTIONS):
        assert options["region"] == WORKER_REGION


def test_every_function_the_app_registers_is_pinned_to_an_eu_region() -> None:
    options = {
        WEB_FUNCTION: WEB_OPTIONS,
        INGEST_FUNCTION: INGEST_OPTIONS,
        EVENTS_FUNCTION: EVENTS_OPTIONS,
        SEED_FUNCTION: SEED_OPTIONS,
    }
    for name in FUNCTIONS:
        region = options[name]["region"] if name in options else WORKER_REGION
        assert home_of(region) is Region.EU
    assert set(options) <= set(FUNCTIONS)


def test_the_backfills_and_the_parse_sandbox_run_in_the_worker_region() -> None:
    assert PARSE_SANDBOX_REGION == WORKER_REGION
    assert PARSE_SANDBOX_OPTIONS["region"] == WORKER_REGION
    assert (
        "region"
        in inspect.signature(
            modal.Sandbox.create, annotation_format=annotationlib.Format.STRING
        ).parameters
    )
    source = Path(modal_app.__file__).read_text()
    assert source.count("region=WORKER_REGION") == 3


def test_every_gpu_pool_follows_the_one_gpu_region_setting() -> None:
    assert POOLS
    for pool in POOLS:
        assert pool.region == GPU_POOL_REGION
        assert function_options(pool).get("region") == GPU_POOL_REGION
        if pool.region is not None:
            assert home_of(pool.region) is not None


def test_only_the_web_function_restores_from_a_memory_snapshot() -> None:
    assert WEB_OPTIONS["enable_memory_snapshot"] is True
    assert "enable_memory_snapshot" not in INGEST_OPTIONS
    assert "enable_memory_snapshot" not in EVENTS_OPTIONS


def test_the_web_container_imports_the_api_before_its_snapshot() -> None:
    loaded: list[str] = []
    modal_app.preload({PRELOAD_VARIABLE: WEB_FUNCTION}, loaded.append)
    assert loaded == list(WEB_PRELOAD)
    assert "parfocal_api.app" in WEB_PRELOAD
    for module in WEB_PRELOAD:
        importlib.import_module(module)


def test_the_web_container_builds_its_routes_before_its_snapshot_and_serves_them(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import parfocal_api.app

    order: list[str] = []

    def prepare() -> str:
        order.append("routes")
        return "ready"

    ready = modal_app.preload({PRELOAD_VARIABLE: WEB_FUNCTION}, order.append, prepare)
    assert order == [*WEB_PRELOAD, "routes"]
    given: list[object] = []

    def create_app(prepared: object) -> FastAPI:
        given.append(prepared)
        return FastAPI()

    monkeypatch.setattr(modal_app, "PREPARED", ready)
    monkeypatch.setattr(parfocal_api.app, "create_app", create_app)
    monkeypatch.setattr(parfocal_common.jobs, "JOB_WAKERS", [no_job_wake])
    app = modal_app.serve()
    assert given == ["ready"]
    assert 0 < app.state.connections_ahead <= POOL_SIZE


def test_the_snapshot_holds_the_database_driver_and_http_stack_the_app_loads_at_startup() -> None:
    for module in ("sqlalchemy.dialects.postgresql.asyncpg", "asyncpg", "httpcore2", "truststore"):
        assert module in WEB_PRELOAD


def test_the_served_api_logs_how_long_startup_took(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    import parfocal_api.app

    monkeypatch.setattr(parfocal_api.app, "create_app", FastAPI)
    monkeypatch.setattr(parfocal_common.jobs, "JOB_WAKERS", [no_job_wake])
    caplog.set_level("INFO", logger=modal_app.STARTUP_LOGGER)
    app = modal_app.serve()

    async def start_and_stop() -> None:
        async with app.router.lifespan_context(app):
            pass

    asyncio.run(start_and_stop())
    created, ready = caplog.records
    assert created.getMessage() == "web app created"
    assert created.__dict__["create_app_ms"] <= created.__dict__["serve_ms"]
    assert ready.getMessage() == "web ready"
    assert ready.__dict__["lifespan_ms"] >= 0
    from parfocal_common.scrubbing import ALLOWED_FIELDS

    assert {"serve_ms", "create_app_ms", "lifespan_ms"} <= ALLOWED_FIELDS


def test_other_containers_and_local_runs_skip_the_api_preload() -> None:
    loaded: list[str] = []
    modal_app.preload({}, loaded.append)
    modal_app.preload({PRELOAD_VARIABLE: INGEST_FUNCTION}, loaded.append)
    assert loaded == []


def test_the_parse_sandbox_blocks_the_network_and_carries_no_secret() -> None:
    accepted = inspect.signature(
        modal.Sandbox.create, annotation_format=annotationlib.Format.STRING
    ).parameters
    assert set(PARSE_SANDBOX_OPTIONS) <= set(accepted)
    assert PARSE_SANDBOX_OPTIONS["block_network"] is True
    assert "secrets" not in PARSE_SANDBOX_OPTIONS
    assert PARSE_SANDBOX_OPTIONS["memory"] == (PARSE_MEMORY_MIB, PARSE_MEMORY_MIB)
    assert PARSE_SANDBOX_OPTIONS["timeout"] >= 3 * PARSE_SECONDS
    assert PARSE_SANDBOX_OPTIONS["idle_timeout"] < PARSE_SECONDS
    assert "block_network" in inspect.signature(modal.App.function).parameters


def test_secrets_are_attached_per_function_and_not_to_the_app(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    built: list[dict[str, object]] = []
    real_app = modal.App

    def recording_app(*_arguments: object, **options: object) -> modal.App:
        built.append(options)
        return real_app(APP_NAME)

    assert sorted(FUNCTION_SECRETS) == sorted(FUNCTIONS)
    assert FUNCTION_SECRETS[WEB_FUNCTION] == (*SECRETS, TOUR_SECRET)
    assert FUNCTION_SECRETS[SEED_FUNCTION] == (*SECRETS, SEED_SECRET)
    assert FUNCTION_SECRETS[EVENTS_FUNCTION] == (*SECRETS, ERASURE_SECRET)
    assert all(
        FUNCTION_SECRETS[name] == SECRETS
        for name in FUNCTIONS
        if name not in {WEB_FUNCTION, SEED_FUNCTION, EVENTS_FUNCTION}
    )
    monkeypatch.setattr(modal, "App", recording_app)
    try:
        importlib.reload(modal_app)
    finally:
        monkeypatch.undo()
        importlib.reload(modal_app)
    assert built
    assert all("secrets" not in options for options in built)


def test_the_app_deploys_one_six_hourly_schedule_that_also_drains_the_jobs() -> None:
    scheduled = [
        options
        for options in (WEB_OPTIONS, INGEST_OPTIONS, EVENTS_OPTIONS)
        if "schedule" in options
    ]
    assert scheduled == [EVENTS_OPTIONS]
    assert len(scheduled) <= MAX_DEPLOYED_CRONS == 5
    assert EVENTS_PERIOD_MINUTES == 360
    assert isinstance(EVENTS_OPTIONS["schedule"], modal.Period)
    assert "schedule" not in INGEST_OPTIONS
    assert EVENTS_SPAWN_GAP_SECONDS < EVENTS_LINGER_MINUTES * 60
    assert EVENTS_OPTIONS["max_containers"] == 1
    assert INGEST_OPTIONS["min_containers"] == 0


def test_the_ingest_spawner_knows_exactly_the_kinds_the_worker_drains() -> None:
    drained = {load_workflow(path).kind for path in DEFAULT_WORKFLOWS}
    assert drained == INGEST_DRAINED_KINDS


def test_a_queued_job_spawns_the_worker_once_within_the_gap() -> None:
    spawned: list[int] = []
    now = [100.0]

    async def spawn() -> None:
        spawned.append(1)

    spawner = IngestSpawner(spawn, lambda: now[0])
    asyncio.run(spawner("review-order"))
    asyncio.run(spawner("ingest"))
    assert spawned == [1]
    now[0] += INGEST_SPAWN_GAP_SECONDS
    asyncio.run(spawner("review-order"))
    assert spawned == [1, 1]
    assert INGEST_SPAWN_GAP_SECONDS < INGEST_IDLE_EXIT_SECONDS


def test_a_wake_after_commit_spawns_even_inside_the_gap() -> None:
    spawned: list[int] = []

    async def spawn() -> None:
        spawned.append(1)

    spawner = IngestSpawner(spawn, lambda: 100.0)
    asyncio.run(spawner("cell-crops"))
    asyncio.run(spawner(WAKE_AFTER_COMMIT))
    assert spawned == [1, 1]


class QueuingConnection:
    async def scalar(self, statement: Any) -> uuid.UUID:
        return uuid.uuid4()

    async def execute(self, statement: Any, rows: Any = None) -> None:
        return None


def test_the_served_api_spawns_the_worker_once_for_two_jobs_queued_within_the_gap(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import parfocal_api.app
    from parfocal_api.review_order_job import REVIEW_ORDER

    spawned: list[int] = []

    async def spawn() -> None:
        spawned.append(1)

    monkeypatch.setattr(parfocal_api.app, "create_app", FastAPI)
    monkeypatch.setattr(modal_app, "spawn_ingest", lambda: IngestSpawner(spawn, lambda: 0.0))
    monkeypatch.setattr(parfocal_common.jobs, "JOB_WAKERS", [no_job_wake])
    modal_app.serve()
    connection = cast("AsyncConnection", QueuingConnection())
    asyncio.run(enqueue(connection, REVIEW_ORDER, uuid.uuid4()))
    asyncio.run(enqueue(connection, REVIEW_ORDER, uuid.uuid4()))
    assert spawned == [1]


def test_a_job_the_worker_does_not_drain_spawns_nothing() -> None:
    spawned: list[int] = []

    async def spawn() -> None:
        spawned.append(1)

    spawner = IngestSpawner(spawn, lambda: 0.0)
    asyncio.run(spawner("model-run"))
    asyncio.run(spawner("retention"))
    assert spawned == []


def test_a_failed_ingest_spawn_is_tried_again_at_the_next_job() -> None:
    attempts: list[int] = []

    async def spawn() -> None:
        attempts.append(1)
        if len(attempts) == 1:
            raise RuntimeError("modal is down")

    spawner = IngestSpawner(spawn, lambda: 0.0)
    with pytest.raises(RuntimeError):
        asyncio.run(spawner("ingest"))
    asyncio.run(spawner("ingest"))
    assert len(attempts) == 2


def test_the_image_installs_the_app_lock_and_no_workspace_package() -> None:
    found = pinned(committed(APP_LOCK))
    assert {"fastapi", "asyncpg", "openslide-python", "typst"} <= set(found)
    assert not any(name.startswith("parfocal-") for name in found)


def test_the_web_function_refuses_requests_without_the_proxy_token() -> None:
    assert WEB_ENDPOINT == {"requires_proxy_auth": True}


def test_one_web_container_serves_parallel_requests_within_its_database_pool(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    applied: list[dict[str, int]] = []
    real_concurrent = modal.concurrent

    def recording_concurrent(**options: int) -> object:
        applied.append(options)
        return real_concurrent(**options)

    monkeypatch.setattr(modal, "concurrent", recording_concurrent)
    try:
        importlib.reload(modal_app)
    finally:
        monkeypatch.undo()
        importlib.reload(modal_app)
    assert applied == [WEB_CONCURRENCY]
    assert WEB_CONCURRENCY["target_inputs"] <= WEB_CONCURRENCY["max_inputs"]
    assert WEB_CONCURRENCY["max_inputs"] > 1
    assert 2 * WEB_CONCURRENCY["max_inputs"] <= POOL_SIZE + POOL_OVERFLOW
    assert WEB_OPTIONS["max_containers"] * (POOL_SIZE + POOL_OVERFLOW) <= DATABASE_CONNECTION_BUDGET


def test_the_web_function_asks_modal_for_a_place_near_the_database(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    asked: list[dict[str, str]] = []
    real_localized = modal.experimental.localized

    def recording_localized(**options: str) -> object:
        asked.append(options)
        return real_localized(**options)

    monkeypatch.setattr(modal.experimental, "localized", recording_localized)
    try:
        importlib.reload(modal_app)
    finally:
        monkeypatch.undo()
        importlib.reload(modal_app)
    assert asked == [WEB_PLACEMENT]


def test_the_app_module_loads_from_the_shallow_path_modal_copies_it_to(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(modal, "is_local", lambda: False)
    source = Path(modal_app.__file__).read_text()
    namespace = {"__file__": "/root/parfocal_deploy/modal_app.py", "__name__": "in_container"}
    exec(compile(source, "/root/parfocal_deploy/modal_app.py", "exec"), namespace)
    assert namespace["APP_NAME"] == APP_NAME


def test_no_deployed_module_climbs_a_fixed_number_of_folders_at_import() -> None:
    root = repository_root(__file__, depth=3)
    deployed = [
        root / "packages/py-common",
        root / "apps/api",
        root / "workers/ingest",
        root / "workers/deploy",
        root / "workers/ml",
    ]
    assert all((project / "src").is_dir() for project in deployed)
    offenders = [
        str(path.relative_to(root))
        for project in deployed
        for path in (project / "src").rglob("*.py")
        if ".parents[" in path.read_text()
    ]
    assert offenders == []


def test_the_served_api_warms_the_deployed_embedder_through_modal(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import parfocal_api.app
    from parfocal_common.warm_gate import EMBEDDER_FUNCTION, GPU_POOL_APP, ModalPools, WarmGate

    monkeypatch.setattr(parfocal_api.app, "create_app", FastAPI)
    monkeypatch.setattr(parfocal_common.jobs, "JOB_WAKERS", [no_job_wake])
    served = modal_app.serve()
    gate = served.state.warm_gate
    assert isinstance(gate, WarmGate)
    assert isinstance(gate.pools, ModalPools)
    assert (gate.pools.app_name, gate.function_name) == (GPU_POOL_APP, EMBEDDER_FUNCTION)
    assert gate.pools.environment is None
    assert served.state.gpu_pools is gate.pools


def test_the_spawner_starts_a_lingering_sweep_and_not_a_second_one_within_the_gap() -> None:
    spawned: list[int] = []
    now = [100.0]

    async def spawn(linger: int) -> None:
        spawned.append(linger)

    spawner = EventSpawner(spawn, lambda: now[0])
    asyncio.run(spawner())
    asyncio.run(spawner())
    assert spawned == [EVENTS_LINGER_MINUTES]
    now[0] += EVENTS_SPAWN_GAP_SECONDS
    asyncio.run(spawner())
    assert spawned == [EVENTS_LINGER_MINUTES] * 2


def test_a_failed_spawn_is_tried_again_at_the_next_event() -> None:
    attempts: list[int] = []

    async def spawn(linger: int) -> None:
        attempts.append(linger)
        if len(attempts) == 1:
            raise RuntimeError("modal is down")

    spawner = EventSpawner(spawn, lambda: 0.0)
    with pytest.raises(RuntimeError):
        asyncio.run(spawner())
    asyncio.run(spawner())
    assert len(attempts) == 2


def test_the_hourly_event_run_also_sweeps_the_remote_tile_caches(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import parfocal_api.event_delivery

    calls: list[str] = []
    monkeypatch.setattr(
        parfocal_api.event_delivery, "main", lambda argv: calls.append(f"events {argv[-1]}")
    )
    monkeypatch.setattr(modal_app, "drain_ingest", lambda: calls.append("ingest"))
    monkeypatch.setattr(modal_app, "wake_waiting_pools", lambda: calls.append("pools"))
    monkeypatch.setattr(modal_app, "abort_stale_uploads", lambda: calls.append("uploads"))
    monkeypatch.setattr(modal_app, "sweep_remote_caches", lambda: calls.append("caches"))
    monkeypatch.setattr(modal_app, "back_up_study", lambda: calls.append("study"))
    monkeypatch.setattr(modal_app, "run_scheduled_sweeps", lambda: calls.append("sweeps"))
    monkeypatch.setattr(modal_app, "delete_erased_accounts", lambda: calls.append("accounts"))
    monkeypatch.setattr(modal_app, "sweep_deleted_files", lambda: calls.append("erasure"))
    modal_app.run_events()
    modal_app.run_events(EVENTS_LINGER_MINUTES)
    assert calls == [
        "ingest",
        "pools",
        "events 0",
        "uploads",
        "caches",
        "study",
        "sweeps",
        "accounts",
        "erasure",
        f"events {EVENTS_LINGER_MINUTES}",
    ]


def test_a_scheduled_part_that_fails_does_not_stop_the_later_ones(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import parfocal_api.event_delivery

    calls: list[str] = []

    def broken() -> None:
        raise RuntimeError("storage is down")

    monkeypatch.setattr(parfocal_api.event_delivery, "main", lambda argv: calls.append("events"))
    monkeypatch.setattr(modal_app, "drain_ingest", broken)
    for name in (
        "wake_waiting_pools",
        "abort_stale_uploads",
        "sweep_remote_caches",
        "back_up_study",
        "run_scheduled_sweeps",
        "delete_erased_accounts",
        "sweep_deleted_files",
    ):
        monkeypatch.setattr(modal_app, name, lambda name=name: calls.append(name))
    with pytest.raises(modal_app.ScheduledPartsFailedError, match="ingest"):
        modal_app.run_events()
    assert calls == [
        "wake_waiting_pools",
        "events",
        "abort_stale_uploads",
        "sweep_remote_caches",
        "back_up_study",
        "run_scheduled_sweeps",
        "delete_erased_accounts",
        "sweep_deleted_files",
    ]


@pytest.mark.parametrize("left", [True, False])
def test_an_ingest_container_out_of_time_starts_the_next_one(
    monkeypatch: pytest.MonkeyPatch, left: bool
) -> None:
    import sys

    import parfocal_ingest.__main__

    spawned: list[str] = []

    async def drained() -> bool:
        return left

    monkeypatch.setattr(sys, "argv", ["modal"])
    monkeypatch.setenv("INGEST_PARSE_LAUNCHER", "kept")
    monkeypatch.setattr(parfocal_ingest.__main__, "main", drained)
    monkeypatch.setattr(modal_app, "drain_ingest", lambda: spawned.append("ingest"))
    modal_app.run_ingest()
    assert spawned == (["ingest"] if left else [])
    assert sys.argv[-2:] == ["--claim-for", str(modal_app.INGEST_CLAIM_SECONDS)]


def test_the_longest_link_fetch_ends_before_modal_stops_the_container() -> None:
    from parfocal_common.settings import StorageSettings

    longest = StorageSettings.model_fields["link_fetch_seconds"].default
    assert modal_app.INGEST_CLAIM_SECONDS + longest < modal_app.INGEST_OPTIONS["timeout"]


def test_the_study_backup_runs_once_with_its_own_settings(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import parfocal_api.study_backup

    runs: list[str] = []

    async def run(settings: object, action: str, today: object) -> dict[str, int]:
        runs.append(action)
        return {}

    monkeypatch.setattr(parfocal_api.study_backup, "load_settings", lambda kind: object())
    monkeypatch.setattr(parfocal_api.study_backup, "run", run)
    modal_app.back_up_study()
    assert runs == ["backup"]


def test_the_cache_sweep_runs_one_pass_with_the_api_settings(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import parfocal_api.remote_cache_sweep
    import parfocal_common.settings
    from parfocal_api.settings import ApiSettings

    settings = object()
    passes: list[object] = []

    async def run_once(given: object) -> int:
        passes.append(given)
        return 0

    def load(kind: type) -> object:
        assert kind is ApiSettings
        return settings

    monkeypatch.setattr(parfocal_common.settings, "load_settings", load)
    monkeypatch.setattr(parfocal_api.remote_cache_sweep, "run_once", run_once)
    modal_app.sweep_remote_caches()
    assert passes == [settings]


def test_the_scheduled_sweeps_run_one_pass_with_the_api_settings(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import parfocal_api.scheduled_sweeps
    import parfocal_common.settings
    from parfocal_api.settings import ApiSettings

    settings = object()
    passes: list[object] = []

    async def run_once(given: object) -> dict[str, int]:
        passes.append(given)
        return {}

    def load(kind: type) -> object:
        assert kind is ApiSettings
        return settings

    monkeypatch.setattr(parfocal_common.settings, "load_settings", load)
    monkeypatch.setattr(parfocal_api.scheduled_sweeps, "run_once", run_once)
    modal_app.run_scheduled_sweeps()
    assert passes == [settings]


def test_the_web_image_carries_the_release_the_checkout_describes() -> None:
    from parfocal_deploy.modal_app import release_of

    assert release_of(lambda: "v0.29.2-4-gabc123\n") == "v0.29.2-4-gabc123"
    assert release_of(lambda: " \n") is None


def test_the_seed_runs_on_demand_in_the_eu_beside_the_database() -> None:
    assert SEED_OPTIONS["region"] == WORKER_REGION
    assert "schedule" not in SEED_OPTIONS
    assert SEED_OPTIONS["max_containers"] == 1
    assert "gpu" not in SEED_OPTIONS


def test_the_seed_image_carries_the_fixture_data_the_seed_reads() -> None:
    root = repository_root(__file__, depth=3)
    assert all((root / relative).exists() for relative in SEED_DATA)
    example = folder_of(STAINED_SLIDE.file, STAIN_EXAMPLE).relative_to(root)
    assert str(example) in SEED_DATA
    assert SEED_ROOT == "/repo"


def test_the_seed_function_streams_every_line_the_seed_prints(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    script = (
        "import os, sys; print(os.environ['SEED_OWNER_EMAIL']); "
        "print('seed: x took 1 s', file=sys.stderr)"
    )
    monkeypatch.setattr(modal_app, "SEED_ARGUMENTS", ("-c", script))
    lines = list(modal_app.run_seed({"SEED_OWNER_EMAIL": "owner@example.test"}))
    assert sorted(lines) == sorted(["owner@example.test", "seed: x took 1 s"])


def test_a_failed_seed_fails_the_function(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(modal_app, "SEED_ARGUMENTS", ("-c", "print('half'); raise SystemExit(3)"))
    with pytest.raises(modal_app.SeedFailedError, match="3"):
        list(modal_app.run_seed({}))
