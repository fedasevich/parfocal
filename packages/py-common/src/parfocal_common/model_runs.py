import logging
import uuid
from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    Column,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    SmallInteger,
    String,
    Table,
    Uuid,
    insert,
    select,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine
from sqlalchemy.sql.elements import ColumnElement

from parfocal_common.data_classes import OPERATIONAL, PERSONAL
from parfocal_common.db import DatabaseScope, metadata, scoped_transaction, tenant_foreign_key
from parfocal_common.jobs import (
    RUN_MODEL_STAGE,
    SEALED_COUNTS,
    Claimed,
    Step,
    StepFunction,
    StepRun,
    Workflow,
    claim,
    enqueue,
    jobs,
    run_job,
    timestamp,
)
from parfocal_common.residency import UNPINNED, Placement
from parfocal_common.stage_throughput import RunLabels, this_machine
from parfocal_common.warm_gate import Pools

KIND = "model-run"
STAGES = (
    "tiles-read",
    "tissue-found",
    "model-running",
    "objects-placed",
    "ids-given",
    "result-set-added",
)
MODEL_STAGE = RUN_MODEL_STAGE
LAB_MODEL_INPUT = "lab_model"
LAB_POOL_FUNCTION = "lab_model"
LAB_POOL_KIND = "lab-model"
INSTANSEG_DETECTOR = "instanseg"
INSTANSEG_VERSION = "v0.1.1"
NUCLEI_DETECTORS = frozenset({"pathosam-hovernext", INSTANSEG_DETECTOR})
NUCLEI_POOL_FUNCTION = "detector_best"
NUCLEI_POOL_KIND = "detect"

logger = logging.getLogger("parfocal.model_runs")
LEASE_SECONDS = 60.0
TEST_TIME_VIEWS = (1, 8)


def run_prefix(tenant_id: uuid.UUID, slide_id: uuid.UUID, job_id: uuid.UUID) -> str:
    return f"t/{tenant_id}/s/{slide_id}/runs/{job_id}/"


def tile_key(prefix: str, index: int) -> str:
    return f"{prefix}tiles/tile-{index:06}.pfc"


class RunScopeKind(StrEnum):
    VIEW = "view"
    SELECTION = "selection"
    SLIDE = "slide"


class Ordering(StrEnum):
    RASTER = "raster"
    TUMOR_FIRST = "tumor-first"


class ModelTier(StrEnum):
    BEST = "best"
    GOOD = "good"
    FAST = "fast"


def one_of(column: str, values: tuple[object, ...]) -> CheckConstraint:
    allowed = ", ".join(f"'{value}'" if isinstance(value, str) else str(value) for value in values)
    return CheckConstraint(f"{column} IN ({allowed})", name=column)


model_runs = Table(
    "model_runs",
    metadata,
    Column("job_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("project_id", Uuid[uuid.UUID](), nullable=False, info=OPERATIONAL),
    Column("slide_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("task_id", Uuid[uuid.UUID](), nullable=True, index=True, info=OPERATIONAL),
    Column("batch_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("scope_kind", String(10), nullable=False, info=OPERATIONAL),
    Column("scope", JSONB(none_as_null=True), nullable=True, info=OPERATIONAL),
    Column("detector", String(80), nullable=False, info=OPERATIONAL),
    Column("detector_version", String(40), nullable=False, info=OPERATIONAL),
    Column("typer", String(80), nullable=True, info=OPERATIONAL),
    Column("typer_version", String(40), nullable=True, info=OPERATIONAL),
    Column("test_time_views", SmallInteger, nullable=False, info=OPERATIONAL),
    Column("ordering", String(12), nullable=False, info=OPERATIONAL),
    Column("tier", String(10), nullable=True, info=OPERATIONAL),
    Column(
        "started_by_user_id",
        Uuid[uuid.UUID](),
        ForeignKey("users.id"),
        nullable=True,
        info=PERSONAL,
    ),
    timestamp("created_at", nullable=False),
    tenant_foreign_key("job_id", "jobs"),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
    ForeignKeyConstraint(
        ["slide_id", "project_id", "tenant_id"],
        ["slides.id", "slides.project_id", "slides.tenant_id"],
    ),
    ForeignKeyConstraint(
        ["task_id", "project_id", "tenant_id"],
        ["review_tasks.id", "review_tasks.project_id", "review_tasks.tenant_id"],
    ),
    one_of("scope_kind", tuple(RunScopeKind)),
    one_of("ordering", tuple(Ordering)),
    one_of("tier", tuple(ModelTier)),
    one_of("test_time_views", TEST_TIME_VIEWS),
    CheckConstraint("(scope_kind = 'slide') = (scope IS NULL)", name="scope"),
    CheckConstraint("(typer IS NULL) = (typer_version IS NULL)", name="typer_version"),
    CheckConstraint("test_time_views = 1 OR typer IS NOT NULL", name="views_need_typer"),
    Index("ix_model_runs_project_id_created_at", "project_id", "created_at"),
)


@dataclass(frozen=True)
class RunSettings:
    scope_kind: RunScopeKind
    scope: Mapping[str, Any] | None
    detector: str
    detector_version: str
    typer: str | None = None
    typer_version: str | None = None
    test_time_views: int = 1
    ordering: Ordering = Ordering.RASTER
    tier: ModelTier | None = None


@dataclass(frozen=True)
class ClaimedRun:
    job: Claimed
    workflow: Workflow
    slide_id: uuid.UUID
    task_id: uuid.UUID | None
    settings: RunSettings


@dataclass(frozen=True)
class Area:
    x: int
    y: int
    width: int
    height: int
    objects: int
    typed: int | None = None


async def mark_area(step: StepRun, connection: AsyncConnection, unit: int, area: Area) -> None:
    found = {name: value for name, value in asdict(area).items() if value is not None}
    await step.mark_unit(connection, unit, found)


def labels_of(claimed: ClaimedRun, tier: str | None, machine: str | None) -> RunLabels:
    return RunLabels(
        model=claimed.settings.detector,
        model_version=claimed.settings.detector_version,
        tier=tier or claimed.settings.tier,
        machine=machine or this_machine(),
    )


async def run_model_run(
    engine: AsyncEngine,
    claimed: ClaimedRun,
    worker: str,
    *,
    tier: str | None = None,
    machine: str | None = None,
) -> None:
    async def told(job: Claimed) -> None:
        await tell_starter(engine, job)

    await run_job(
        engine,
        claimed.job,
        claimed.workflow,
        worker,
        labels_of(claimed, tier, machine),
        on_settled=told,
    )


RUN_NOTICE = text(
    """
    INSERT INTO notifications (
      tenant_id, user_id, kind, target_type, target_id, payload,
      in_app, realtime, email_status, project_id
    )
    SELECT
      r.tenant_id, r.started_by_user_id, 'model-run-finished', 'job', r.job_id,
      CASE WHEN j.status = 'done' THEN jsonb_build_object(
        'status', 'done',
        'title', 'Model run finished',
        'detail', (CASE r.detector WHEN 'pathosam-hovernext' THEN 'PathoSAM + HoVer-NeXt'
          WHEN 'instanseg' THEN 'InstanSeg' ELSE r.detector END)
          || ' ' || r.detector_version || ' finished on its slide.',
        'action', 'Open the run'
      ) ELSE jsonb_build_object(
        'status', 'failed',
        'reason', coalesce(j.error_code, 'unknown'),
        'title', 'Model run failed',
        'detail', (CASE r.detector WHEN 'pathosam-hovernext' THEN 'PathoSAM + HoVer-NeXt'
          WHEN 'instanseg' THEN 'InstanSeg' ELSE r.detector END)
          || ' ' || r.detector_version || ' stopped with the code '
          || coalesce(j.error_code, 'unknown') || '.',
        'action', 'See why'
      ) END,
      coalesce(p.in_app, true),
      coalesce(p.realtime, true),
      CASE WHEN coalesce(p.email, false) THEN 'pending' ELSE 'none' END,
      r.project_id
    FROM model_runs r
    JOIN jobs j ON j.id = r.job_id
    JOIN projects pr ON pr.id = r.project_id AND pr.deleted_at IS NULL
    LEFT JOIN notification_preferences p
      ON p.tenant_id = r.tenant_id
     AND p.user_id = r.started_by_user_id
     AND p.kind = 'model-run-finished'
    WHERE r.job_id = :job_id
      AND r.started_by_user_id IS NOT NULL
      AND j.status IN ('done', 'failed')
      AND (coalesce(p.in_app, true) OR coalesce(p.email, false) OR coalesce(p.realtime, true))
    """
)


async def tell_starter(engine: AsyncEngine, job: Claimed) -> None:
    async with scoped_transaction(engine, DatabaseScope(tenant_id=job.tenant_id)) as connection:
        await connection.execute(RUN_NOTICE, {"job_id": job.job_id})


SEAL_RESULT = text(
    f"""
    UPDATE result_sets SET status = 'ready', error_code = NULL, {SEALED_COUNTS}
    WHERE job_id = :job_id AND status = 'importing' AND deleted_at IS NULL
    RETURNING id
    """
)


PIN_CLASS = text(
    "INSERT INTO result_set_classes "
    "(tenant_id, project_id, result_set_id, position, source_name, class_id, object_count) "
    "SELECT result_sets.tenant_id, result_sets.project_id, result_sets.id, :position, :name, "
    "coalesce("
    "(SELECT class_id FROM class_mappings WHERE class_mappings.project_id = result_sets.project_id "
    "AND class_mappings.source_name = :key), "
    "(SELECT id FROM project_classes WHERE project_classes.project_id = result_sets.project_id "
    "AND lower(project_classes.name) = :key ORDER BY project_classes.key LIMIT 1)), :objects "
    "FROM result_sets WHERE result_sets.id = :result_set_id "
    "ON CONFLICT (result_set_id, position) DO UPDATE SET object_count = EXCLUDED.object_count"
)


class RunsInTheModelWorkerError(RuntimeError):
    pass


async def runs_in_the_model_worker(step: StepRun) -> Mapping[str, Any]:
    raise RunsInTheModelWorkerError(step.job_id)


PLAN = Workflow(
    kind=KIND,
    steps=[Step(name, runs_in_the_model_worker) for name in STAGES],
    lease_seconds=LEASE_SECONDS,
)


def workflow(stages: Mapping[str, StepFunction], lease_seconds: float = LEASE_SECONDS) -> Workflow:
    if set(stages) != set(STAGES):
        raise ValueError(f"A model run has the stages {', '.join(STAGES)}")
    return Workflow(KIND, [Step(name, stages[name]) for name in STAGES], lease_seconds)


def plan_input(slide_id: uuid.UUID, lab_model: bool) -> dict[str, Any]:
    job_input: dict[str, Any] = {"slide_id": str(slide_id)}
    if lab_model:
        job_input[LAB_MODEL_INPUT] = True
    return job_input


@dataclass(frozen=True)
class QueuedModelRun:
    job_id: uuid.UUID
    slide_id: uuid.UUID
    settings: RunSettings


async def record_model_runs(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    runs: Sequence[QueuedModelRun],
    *,
    batch_id: uuid.UUID,
    task_id: uuid.UUID | None = None,
    started_by: uuid.UUID | None = None,
) -> None:
    await connection.execute(
        insert(model_runs).values(
            [
                {
                    **asdict(run.settings),
                    "scope": (dict(run.settings.scope) if run.settings.scope is not None else None),
                    "job_id": run.job_id,
                    "tenant_id": tenant_id,
                    "project_id": project_id,
                    "slide_id": run.slide_id,
                    "task_id": task_id,
                    "batch_id": batch_id,
                    "started_by_user_id": started_by,
                }
                for run in runs
            ]
        )
    )


async def enqueue_model_run(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
    settings: RunSettings,
    *,
    batch_id: uuid.UUID,
    task_id: uuid.UUID | None = None,
    started_by: uuid.UUID | None = None,
    lab_model: bool = False,
) -> uuid.UUID:
    job_id = await enqueue(connection, PLAN, tenant_id, project_id, plan_input(slide_id, lab_model))
    await record_model_run(
        connection,
        job_id,
        tenant_id,
        project_id,
        slide_id,
        settings,
        batch_id=batch_id,
        task_id=task_id,
        started_by=started_by,
    )
    return job_id


async def record_model_run(
    connection: AsyncConnection,
    job_id: uuid.UUID,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
    settings: RunSettings,
    *,
    batch_id: uuid.UUID,
    task_id: uuid.UUID | None = None,
    started_by: uuid.UUID | None = None,
) -> None:
    await record_model_runs(
        connection,
        tenant_id,
        project_id,
        [QueuedModelRun(job_id, slide_id, settings)],
        batch_id=batch_id,
        task_id=task_id,
        started_by=started_by,
    )


def settings_of(row: Any) -> RunSettings:
    return RunSettings(
        scope_kind=RunScopeKind(row.scope_kind),
        scope=row.scope,
        detector=row.detector,
        detector_version=row.detector_version,
        typer=row.typer,
        typer_version=row.typer_version,
        test_time_views=row.test_time_views,
        ordering=Ordering(row.ordering),
        tier=ModelTier(row.tier) if row.tier is not None else None,
    )


class Detectors(StrEnum):
    ANY = "any"
    LAB = "lab"
    PARFOCAL = "parfocal"


def detectors_of(chosen: Detectors) -> ColumnElement[bool] | None:
    if chosen is Detectors.ANY:
        return None
    marked = jobs.c.input.has_key(LAB_MODEL_INPUT)
    return marked if chosen is Detectors.LAB else ~marked


async def claim_model_run(
    engine: AsyncEngine,
    worker: str,
    plan: Workflow = PLAN,
    tenant_id: uuid.UUID | None = None,
    *,
    placement: Placement = UNPINNED,
    detectors: Detectors = Detectors.ANY,
) -> ClaimedRun | None:
    claimed = await claim(
        engine,
        worker,
        {KIND: plan},
        tenant_id,
        placement=placement,
        only=detectors_of(detectors),
    )
    if claimed is None:
        return None
    job, chosen = claimed
    async with scoped_transaction(engine, DatabaseScope(tenant_id=job.tenant_id)) as connection:
        row = (
            await connection.execute(select(model_runs).where(model_runs.c.job_id == job.job_id))
        ).one()
    return ClaimedRun(job, chosen, row.slide_id, row.task_id, settings_of(row))


def lab_drain_call() -> dict[str, object]:
    return {"kind": LAB_POOL_KIND}


def wake_lab_model_pool(pools: Pools) -> bool:
    try:
        pools.spawn(LAB_POOL_FUNCTION, lab_drain_call())
    except Exception as error:
        logger.warning("lab model pool spawn failed: %s", type(error).__name__)
        return False
    return True


def nuclei_drain_call() -> dict[str, object]:
    return {"kind": NUCLEI_POOL_KIND}


def wake_nuclei_pool(pools: Pools) -> bool:
    try:
        pools.spawn(NUCLEI_POOL_FUNCTION, nuclei_drain_call())
    except Exception as error:
        logger.warning("nuclei pool spawn failed: %s", type(error).__name__)
        return False
    return True
