import asyncio
import importlib
import logging
import os
import socket
import time
import uuid
from collections.abc import AsyncGenerator, Awaitable, Callable, Mapping, Sequence
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum
from functools import partial
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    ColumnElement,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    Integer,
    SmallInteger,
    String,
    Table,
    Uuid,
    case,
    column,
    func,
    insert,
    select,
    table,
    text,
    update,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from parfocal_common.data_classes import OPERATIONAL
from parfocal_common.db import (
    DatabaseScope,
    metadata,
    require_row_security,
    run_after_commit,
    scoped_transaction,
    tenant_foreign_key,
    tenant_unique,
)
from parfocal_common.residency import UNPINNED, Placement
from parfocal_common.stage_throughput import RunLabels, StageSample, record_throughput

logger = logging.getLogger("parfocal.jobs")

PLATFORM = DatabaseScope(platform=True)


class JobStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    PAUSED = "paused"
    CANCELLING = "cancelling"
    CANCELLED = "cancelled"
    DONE = "done"
    FAILED = "failed"


class StepStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    DONE = "done"
    FAILED = "failed"


class JobControl(StrEnum):
    CANCEL = "cancel"
    RESUME = "resume"
    RETRY = "retry"


LIVE = frozenset({JobStatus.RUNNING, JobStatus.CANCELLING})
MAX_TRIES = 3
TOO_MANY_CLAIMS = "too-many-claims"
CRASH_BACKOFF_SECONDS = 30.0
RENEW_AGAIN_SECONDS = 5.0
ALLOWED_FROM: Mapping[JobControl, frozenset[JobStatus]] = {
    JobControl.CANCEL: frozenset({JobStatus.QUEUED, JobStatus.RUNNING, JobStatus.PAUSED}),
    JobControl.RESUME: frozenset({JobStatus.PAUSED, JobStatus.CANCELLED}),
    JobControl.RETRY: frozenset({JobStatus.FAILED}),
}
JOB_STATUS_CHECK = "status IN ({})".format(", ".join(f"'{status}'" for status in JobStatus))
RUN_CANCELLED = "run-cancelled"
SEALED_COUNTS = """
  cell_count = (
    SELECT coalesce(sum(cell_count), 0) FROM result_chunks
    WHERE result_chunks.result_set_id = result_sets.id
  ),
  region_count = (
    SELECT count(*) FROM result_objects
    WHERE result_objects.result_set_id = result_sets.id AND result_objects.kind = 'region'
  ),
  zone_count = (
    SELECT count(*) FROM result_objects
    WHERE result_objects.result_set_id = result_sets.id AND result_objects.kind = 'zone'
  )
"""
RUN_MODEL_STAGE = "model-running"
RUN_OBJECTS_LOST = "run-objects-lost"
RUN_FOUND_NOTHING = "run-found-nothing"
RUN_FOUND_NO_TISSUE = "run-found-no-tissue"
MODEL_UNITS = f"""
  FROM job_units JOIN job_steps
    ON job_steps.job_id = job_units.job_id AND job_steps.ordinal = job_units.ordinal
  WHERE job_units.job_id = result_sets.job_id AND job_steps.name = '{RUN_MODEL_STAGE}'
"""
MODEL_FOUND = f"(SELECT coalesce(sum((job_units.result->>'objects')::bigint), 0) {MODEL_UNITS})"
STORED_NOTHING = f"""
  NOT EXISTS (SELECT 1 FROM result_chunks WHERE result_chunks.result_set_id = result_sets.id)
  AND NOT EXISTS (SELECT 1 FROM result_objects WHERE result_objects.result_set_id = result_sets.id)
  AND EXISTS (
    SELECT 1 FROM job_steps
    WHERE job_steps.job_id = result_sets.job_id AND job_steps.name = '{RUN_MODEL_STAGE}'
  )
"""
SEALED_STATE = f"""
  status = CASE WHEN {STORED_NOTHING} AND {MODEL_FOUND} > 0 THEN 'failed' ELSE 'ready' END,
  error_code = CASE
    WHEN NOT ({STORED_NOTHING}) THEN NULL
    WHEN {MODEL_FOUND} > 0 THEN '{RUN_OBJECTS_LOST}'
    WHEN EXISTS (SELECT 1 {MODEL_UNITS}) THEN '{RUN_FOUND_NOTHING}'
    ELSE '{RUN_FOUND_NO_TISSUE}'
  END
"""
OPEN_RUN_SETS = """
  result_sets.job_id = jobs.id AND result_sets.source = 'run'
  AND result_sets.status = 'importing' AND result_sets.deleted_at IS NULL
"""
SEAL_DONE_RUN_SETS = text(
    f"""
    UPDATE result_sets SET {SEALED_STATE}, {SEALED_COUNTS}
    FROM jobs
    WHERE jobs.id = :job_id AND jobs.status = 'done' AND {OPEN_RUN_SETS}
    """
)
CLOSE_ENDED_RUN_SETS = text(
    f"""
    UPDATE result_sets SET
      status = CASE jobs.status WHEN 'failed' THEN 'failed' ELSE 'importing' END,
      error_code = CASE jobs.status
        WHEN 'failed' THEN left(coalesce(jobs.error_code, 'unknown'), 60)
        WHEN 'cancelled' THEN '{RUN_CANCELLED}'
      END
    FROM jobs
    WHERE jobs.id = :job_id AND jobs.status IN ('failed', 'cancelled', 'queued')
      AND {OPEN_RUN_SETS}
    """
)


def timestamp(name: str, *, nullable: bool = True) -> Column[Any]:
    return Column(
        name,
        DateTime(timezone=True),
        nullable=nullable,
        server_default=None if nullable else func.now(),
        info=OPERATIONAL,
    )


jobs = Table(
    "jobs",
    metadata,
    Column(
        "id",
        Uuid[uuid.UUID](),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
        info=OPERATIONAL,
    ),
    Column(
        "tenant_id",
        Uuid[uuid.UUID](),
        ForeignKey("tenants.id"),
        nullable=False,
        index=True,
        info=OPERATIONAL,
    ),
    Column("project_id", Uuid[uuid.UUID](), nullable=True, info=OPERATIONAL),
    Column("kind", String(40), nullable=False, info=OPERATIONAL),
    Column("status", String(10), nullable=False, server_default="queued", info=OPERATIONAL),
    Column("input", JSONB, nullable=False, server_default="{}", info=OPERATIONAL),
    Column("claimed_by", String(80), nullable=True, info=OPERATIONAL),
    Column("claims", Integer, nullable=False, server_default="0", info=OPERATIONAL),
    Column("tries", Integer, nullable=False, server_default="0", info=OPERATIONAL),
    Column("lease_until", DateTime(timezone=True), nullable=True, info=OPERATIONAL),
    Column("error_code", String(60), nullable=True, info=OPERATIONAL),
    Column("pause_reason", String(60), nullable=True, info=OPERATIONAL),
    timestamp("created_at", nullable=False),
    timestamp("finished_at"),
    ForeignKeyConstraint(["project_id", "tenant_id"], ["projects.id", "projects.tenant_id"]),
    tenant_unique(),
    CheckConstraint(JOB_STATUS_CHECK, name="status"),
    CheckConstraint("(status = 'paused') = (pause_reason IS NOT NULL)", name="pause_reason"),
    Index(
        "ix_jobs_claimable",
        "created_at",
        postgresql_where=text("status IN ('queued', 'running')"),
    ),
)

job_steps = Table(
    "job_steps",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("job_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("ordinal", SmallInteger, primary_key=True, info=OPERATIONAL),
    Column("name", String(40), nullable=False, info=OPERATIONAL),
    Column("status", String(10), nullable=False, server_default="pending", info=OPERATIONAL),
    Column("runs", Integer, nullable=False, server_default="0", info=OPERATIONAL),
    Column("units_total", Integer, nullable=True, info=OPERATIONAL),
    Column("result", JSONB, nullable=True, info=OPERATIONAL),
    timestamp("started_at"),
    timestamp("finished_at"),
    tenant_foreign_key("job_id", "jobs", ondelete="CASCADE"),
    CheckConstraint("status IN ('pending', 'running', 'done', 'failed')", name="status"),
    CheckConstraint("units_total IS NULL OR units_total >= 0", name="units_total"),
    tenant_unique("job_id", "ordinal"),
)

job_units = Table(
    "job_units",
    metadata,
    Column("tenant_id", Uuid[uuid.UUID](), nullable=False, index=True, info=OPERATIONAL),
    Column("job_id", Uuid[uuid.UUID](), primary_key=True, info=OPERATIONAL),
    Column("ordinal", SmallInteger, primary_key=True, info=OPERATIONAL),
    Column("unit", Integer, primary_key=True, info=OPERATIONAL),
    Column("worker", String(80), nullable=False, info=OPERATIONAL),
    timestamp("done_at", nullable=False),
    Column("seq", BigInteger, Identity(always=True), nullable=False, info=OPERATIONAL),
    Column("result", JSONB(none_as_null=True), nullable=True, info=OPERATIONAL),
    ForeignKeyConstraint(
        ["job_id", "ordinal", "tenant_id"],
        ["job_steps.job_id", "job_steps.ordinal", "job_steps.tenant_id"],
        ondelete="CASCADE",
    ),
    Index("ix_job_units_job_id_seq", "job_id", "seq"),
)


tenant_regions = table("tenants", column("id"), column("region"))


async def holds(connection: AsyncConnection, job_id: uuid.UUID, worker: str) -> bool:
    status = await connection.scalar(
        select(jobs.c.status).where(jobs.c.id == job_id, jobs.c.claimed_by == worker)
    )
    return status == JobStatus.RUNNING


@dataclass(frozen=True)
class StepRun:
    engine: AsyncEngine
    job_id: uuid.UUID
    tenant_id: uuid.UUID
    project_id: uuid.UUID | None
    ordinal: int
    worker: str
    input: Mapping[str, Any]

    @property
    def scope(self) -> DatabaseScope:
        return DatabaseScope(tenant_id=self.tenant_id)

    @asynccontextmanager
    async def transaction(self) -> AsyncGenerator[AsyncConnection]:
        async with scoped_transaction(self.engine, self.scope) as connection:
            yield connection

    async def done_units(self) -> frozenset[int]:
        async with self.transaction() as connection:
            rows = await connection.scalars(
                select(job_units.c.unit).where(
                    job_units.c.job_id == self.job_id, job_units.c.ordinal == self.ordinal
                )
            )
            return frozenset(rows.all())

    async def mark_unit(
        self, connection: AsyncConnection, unit: int, result: Mapping[str, Any] | None = None
    ) -> None:
        await connection.execute(
            insert(job_units).values(
                tenant_id=self.tenant_id,
                job_id=self.job_id,
                ordinal=self.ordinal,
                unit=unit,
                worker=self.worker,
                result=dict(result) if result is not None else None,
            )
        )

    async def set_total(self, total: int) -> None:
        async with self.transaction() as connection:
            await connection.execute(
                update(job_steps)
                .where(job_steps.c.job_id == self.job_id, job_steps.c.ordinal == self.ordinal)
                .values(units_total=total)
            )

    async def should_stop(self) -> bool:
        async with self.transaction() as connection:
            return not await holds(connection, self.job_id, self.worker)


type StepFunction = Callable[[StepRun], Awaitable[Mapping[str, Any] | None]]


@dataclass(frozen=True)
class Step:
    name: str
    run: StepFunction


@dataclass(frozen=True)
class Workflow:
    kind: str
    steps: Sequence[Step]
    lease_seconds: float = 60.0
    background: bool = False


@dataclass(frozen=True)
class Claimed:
    job_id: uuid.UUID
    tenant_id: uuid.UUID
    project_id: uuid.UUID | None
    kind: str
    input: Mapping[str, Any] = field(default_factory=dict[str, Any])


class StepFailedError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class StepPausedError(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class JobStoppedError(Exception):
    pass


@dataclass(frozen=True)
class Move:
    before: JobStatus
    after: JobStatus | None


JobWaker = Callable[[str], Awaitable[None]]


async def no_job_wake(kind: str) -> None:
    return None


JOB_WAKERS: list[JobWaker] = [no_job_wake]


def set_job_waker(waker: JobWaker) -> None:
    JOB_WAKERS[0] = waker


WAKE_AFTER_COMMIT = "after-commit"


async def wake_worker_after_commit() -> None:
    await wake_worker(WAKE_AFTER_COMMIT)


async def wake_worker(kind: str) -> None:
    try:
        await JOB_WAKERS[0](kind)
    except Exception:
        logger.warning("job worker could not be started", exc_info=True)


async def enqueue(
    connection: AsyncConnection,
    workflow: Workflow,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID | None = None,
    job_input: Mapping[str, Any] | None = None,
) -> uuid.UUID:
    job_id = await connection.scalar(
        insert(jobs)
        .values(
            tenant_id=tenant_id,
            project_id=project_id,
            kind=workflow.kind,
            input=dict(job_input or {}),
        )
        .returning(jobs.c.id)
    )
    assert isinstance(job_id, uuid.UUID)
    await connection.execute(
        insert(job_steps),
        [
            {"tenant_id": tenant_id, "job_id": job_id, "ordinal": ordinal, "name": step.name}
            for ordinal, step in enumerate(workflow.steps)
        ],
    )
    await run_after_commit(
        connection, (wake_worker, workflow.kind), partial(wake_worker, workflow.kind)
    )
    return job_id


async def enqueue_many(
    connection: AsyncConnection,
    workflow: Workflow,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID,
    job_inputs: Sequence[Mapping[str, Any]],
) -> list[uuid.UUID]:
    job_ids = [uuid.uuid4() for _ in job_inputs]
    await connection.execute(
        insert(jobs).values(
            [
                {
                    "id": job_id,
                    "tenant_id": tenant_id,
                    "project_id": project_id,
                    "kind": workflow.kind,
                    "input": dict(job_input),
                }
                for job_id, job_input in zip(job_ids, job_inputs, strict=True)
            ]
        )
    )
    await connection.execute(
        insert(job_steps),
        [
            {"tenant_id": tenant_id, "job_id": job_id, "ordinal": ordinal, "name": step.name}
            for job_id in job_ids
            for ordinal, step in enumerate(workflow.steps)
        ],
    )
    await run_after_commit(
        connection, (wake_worker, workflow.kind), partial(wake_worker, workflow.kind)
    )
    return job_ids


def worker_name() -> str:
    host = os.environ.get("MODAL_TASK_ID") or socket.gethostname()
    return f"{host[:50]}:{os.getpid()}:{uuid.uuid4().hex[:8]}"


def lease(seconds: float) -> Any:
    return func.clock_timestamp() + func.make_interval(0, 0, 0, 0, 0, 0, seconds)


def jobs_for(
    kinds: Mapping[str, Workflow],
    tenant_id: uuid.UUID | None = None,
    *,
    placement: Placement = UNPINNED,
    only: ColumnElement[bool] | None = None,
) -> ColumnElement[bool]:
    mine = jobs.c.kind.in_(list(kinds))
    if only is not None:
        mine = mine & only
    if tenant_id is not None:
        mine = mine & (jobs.c.tenant_id == tenant_id)
    if placement.enforced:
        mine = mine & jobs.c.tenant_id.in_(
            select(tenant_regions.c.id).where(
                tenant_regions.c.region.in_(sorted(placement.tenant_regions()))
            )
        )
    return mine


def claimable_now() -> ColumnElement[bool]:
    return (jobs.c.status == JobStatus.QUEUED) | (
        (jobs.c.status == JobStatus.RUNNING) & (jobs.c.lease_until < func.clock_timestamp())
    )


async def any_waiting(engine: AsyncEngine, mine: ColumnElement[bool]) -> bool:
    async with scoped_transaction(engine, PLATFORM) as connection:
        found = await connection.scalar(select(jobs.c.id).where(mine, claimable_now()).limit(1))
    return found is not None


async def held_leases(
    engine: AsyncEngine, mine: ColumnElement[bool]
) -> dict[uuid.UUID, datetime | None]:
    async with scoped_transaction(engine, PLATFORM) as connection:
        rows = await connection.execute(
            select(jobs.c.id, jobs.c.lease_until).where(
                mine, jobs.c.status == JobStatus.RUNNING, jobs.c.lease_until.is_not(None)
            )
        )
        return {row.id: row.lease_until for row in rows}


@dataclass
class Shift:
    engine: AsyncEngine
    mine: ColumnElement[bool]
    idle_exit_seconds: float | None = None
    stop_after_seconds: float | None = None
    clock: Callable[[], float] = time.monotonic
    idle: float = field(default=0.0, init=False)
    left_waiting: bool = field(default=False, init=False)
    seen: dict[uuid.UUID, datetime | None] | None = field(default=None, init=False)
    started: float = field(init=False)

    def __post_init__(self) -> None:
        self.started = self.clock()

    def worked(self) -> None:
        self.idle = 0.0
        self.seen = None

    def rested(self, seconds: float) -> None:
        self.idle += seconds

    async def goes_on(self) -> bool:
        if (
            self.stop_after_seconds is not None
            and self.clock() - self.started >= self.stop_after_seconds
        ):
            self.left_waiting = await any_waiting(self.engine, self.mine)
            return False
        if self.idle_exit_seconds is None or self.idle < self.idle_exit_seconds:
            return True
        return await self.lease_may_lapse()

    async def lease_may_lapse(self) -> bool:
        held = await held_leases(self.engine, self.mine)
        if self.seen is None:
            self.seen = held
        return any(job in held and held[job] == until for job, until in self.seen.items())


async def claim(
    engine: AsyncEngine,
    worker: str,
    kinds: Mapping[str, Workflow],
    tenant_id: uuid.UUID | None = None,
    *,
    placement: Placement = UNPINNED,
    only: ColumnElement[bool] | None = None,
) -> tuple[Claimed, Workflow] | None:
    mine = jobs_for(kinds, tenant_id, placement=placement, only=only)
    async with scoped_transaction(engine, PLATFORM) as connection:
        cancelled = await connection.execute(
            update(jobs)
            .where(
                mine,
                jobs.c.status == JobStatus.CANCELLING,
                jobs.c.lease_until < func.clock_timestamp(),
            )
            .values(status=JobStatus.CANCELLED, lease_until=None, finished_at=func.now())
            .returning(jobs.c.id, jobs.c.tenant_id)
        )
        ended = [(found.id, found.tenant_id) for found in cancelled]
        abandoned = await fail_abandoned(connection, mine)
        claimable = (
            select(jobs.c.id)
            .where(mine, claimable_now())
            .order_by(waiting_order(kinds), jobs.c.created_at)
            .with_for_update(skip_locked=True)
            .limit(1)
            .scalar_subquery()
        )
        row = (
            await connection.execute(
                update(jobs)
                .where(jobs.c.id == claimable)
                .values(
                    status=JobStatus.RUNNING,
                    claimed_by=worker,
                    claims=jobs.c.claims + 1,
                    tries=jobs.c.tries + 1,
                    lease_until=lease(kinds_lease(kinds)),
                )
                .returning(
                    jobs.c.id, jobs.c.tenant_id, jobs.c.project_id, jobs.c.kind, jobs.c.input
                )
            )
        ).one_or_none()
    await fail_running_steps(engine, abandoned)
    await close_ended(engine, [*ended, *abandoned])
    if row is None:
        return None
    workflow = kinds[row.kind]
    return Claimed(row.id, row.tenant_id, row.project_id, row.kind, row.input), workflow


async def fail_abandoned(
    connection: AsyncConnection, mine: ColumnElement[bool]
) -> list[tuple[uuid.UUID, uuid.UUID]]:
    rows = await connection.execute(
        update(jobs)
        .where(
            mine,
            jobs.c.status == JobStatus.RUNNING,
            jobs.c.lease_until < func.clock_timestamp(),
            jobs.c.tries >= MAX_TRIES,
        )
        .values(
            status=JobStatus.FAILED,
            error_code=TOO_MANY_CLAIMS,
            lease_until=None,
            finished_at=func.now(),
        )
        .returning(jobs.c.id, jobs.c.tenant_id)
    )
    return [(row.id, row.tenant_id) for row in rows]


async def fail_running_steps(
    engine: AsyncEngine, abandoned: Sequence[tuple[uuid.UUID, uuid.UUID]]
) -> None:
    for job_id, tenant_id in abandoned:
        async with scoped_transaction(engine, DatabaseScope(tenant_id=tenant_id)) as connection:
            await connection.execute(
                update(job_steps)
                .where(job_steps.c.job_id == job_id, job_steps.c.status == StepStatus.RUNNING)
                .values(status=StepStatus.FAILED, finished_at=func.now())
            )


async def close_run_sets(connection: AsyncConnection, job_id: uuid.UUID) -> None:
    await connection.execute(SEAL_DONE_RUN_SETS, {"job_id": job_id})
    await connection.execute(CLOSE_ENDED_RUN_SETS, {"job_id": job_id})


async def close_ended(engine: AsyncEngine, ended: Sequence[tuple[uuid.UUID, uuid.UUID]]) -> None:
    for job_id, tenant_id in ended:
        async with scoped_transaction(engine, DatabaseScope(tenant_id=tenant_id)) as connection:
            await close_run_sets(connection, job_id)


def waiting_order(kinds: Mapping[str, Workflow]) -> Any:
    background = [kind for kind, workflow in kinds.items() if workflow.background]
    if not background:
        return jobs.c.created_at
    return case((jobs.c.kind.in_(background), 1), else_=0)


def kinds_lease(kinds: Mapping[str, Workflow]) -> float:
    return max(workflow.lease_seconds for workflow in kinds.values())


async def renew_once(engine: AsyncEngine, job: Claimed, worker: str, seconds: float) -> None:
    async with scoped_transaction(engine, DatabaseScope(tenant_id=job.tenant_id)) as connection:
        await connection.execute(
            update(jobs)
            .where(
                jobs.c.id == job.job_id,
                jobs.c.claimed_by == worker,
                jobs.c.status.in_(list(LIVE)),
            )
            .values(lease_until=lease(seconds))
        )


async def renew(engine: AsyncEngine, job: Claimed, worker: str, seconds: float) -> None:
    wait = seconds / 3
    while True:
        await asyncio.sleep(wait)
        try:
            await renew_once(engine, job, worker, seconds)
            wait = seconds / 3
        except Exception as error:
            wait = min(RENEW_AGAIN_SECONDS, seconds / 12)
            logger.warning(
                "lease could not be renewed",
                extra={"job_id": str(job.job_id), "event": type(error).__name__},
            )


def settled(current: JobStatus, wanted: JobStatus) -> JobStatus:
    if current is JobStatus.CANCELLING and wanted is not JobStatus.DONE:
        return JobStatus.CANCELLED
    return wanted


async def finish(
    engine: AsyncEngine,
    job: Claimed,
    worker: str,
    status: JobStatus,
    *,
    error_code: str | None = None,
    pause_reason: str | None = None,
    step: tuple[int, StepStatus] | None = None,
) -> JobStatus | None:
    async with scoped_transaction(engine, DatabaseScope(tenant_id=job.tenant_id)) as connection:
        current = await connection.scalar(
            select(jobs.c.status)
            .where(jobs.c.id == job.job_id, jobs.c.claimed_by == worker)
            .with_for_update()
        )
        if current not in LIVE:
            return None
        final = settled(JobStatus(current), status)
        if step is not None:
            ordinal, step_status = step
            await connection.execute(
                update(job_steps)
                .where(job_steps.c.job_id == job.job_id, job_steps.c.ordinal == ordinal)
                .values(
                    status=step_status,
                    finished_at=None if step_status is StepStatus.PENDING else func.now(),
                )
            )
        await connection.execute(
            update(jobs)
            .where(jobs.c.id == job.job_id)
            .values(
                status=final,
                error_code=error_code if final is JobStatus.FAILED else None,
                pause_reason=pause_reason if final is JobStatus.PAUSED else None,
                lease_until=None,
                finished_at=None if final is JobStatus.PAUSED else func.now(),
            )
        )
        await close_run_sets(connection, job.job_id)
        return final


def moved_to(control: JobControl, before: JobStatus, leased: bool) -> JobStatus:
    if control is not JobControl.CANCEL:
        return JobStatus.QUEUED
    if before is JobStatus.RUNNING and leased:
        return JobStatus.CANCELLING
    return JobStatus.CANCELLED


async def move(connection: AsyncConnection, job_id: uuid.UUID, control: JobControl) -> Move | None:
    row = (
        await connection.execute(
            select(
                jobs.c.status,
                func.coalesce(jobs.c.lease_until > func.clock_timestamp(), False).label("leased"),
            )
            .where(jobs.c.id == job_id)
            .with_for_update()
        )
    ).one_or_none()
    if row is None:
        return None
    before = JobStatus(row.status)
    if before not in ALLOWED_FROM[control]:
        return Move(before, None)
    after = moved_to(control, before, bool(row.leased))
    if after is JobStatus.CANCELLING:
        await connection.execute(
            update(jobs).where(jobs.c.id == job_id).values(status=JobStatus.CANCELLING)
        )
        return Move(before, after)
    await connection.execute(
        update(job_steps)
        .where(
            job_steps.c.job_id == job_id,
            job_steps.c.status.in_([StepStatus.RUNNING, StepStatus.FAILED]),
        )
        .values(status=StepStatus.PENDING, finished_at=None)
    )
    await connection.execute(
        update(jobs)
        .where(jobs.c.id == job_id)
        .values(
            status=after,
            error_code=None,
            pause_reason=None,
            claimed_by=None,
            tries=0,
            lease_until=None,
            finished_at=func.now() if after is JobStatus.CANCELLED else None,
        )
    )
    await close_run_sets(connection, job_id)
    return Move(before, after)


async def owns_live(connection: AsyncConnection, job_id: uuid.UUID, worker: str) -> bool:
    status = await connection.scalar(
        select(jobs.c.status)
        .where(jobs.c.id == job_id, jobs.c.claimed_by == worker)
        .with_for_update()
    )
    return status in LIVE


async def still_held(engine: AsyncEngine, job: Claimed, worker: str) -> bool:
    async with scoped_transaction(engine, DatabaseScope(tenant_id=job.tenant_id)) as connection:
        return await holds(connection, job.job_id, worker)


async def sample_of(
    connection: AsyncConnection, job: Claimed, ordinal: int, worker: str
) -> StageSample:
    units = (
        select(func.count())
        .where(
            job_units.c.job_id == job_steps.c.job_id,
            job_units.c.ordinal == job_steps.c.ordinal,
            job_units.c.worker == worker,
            job_units.c.done_at >= job_steps.c.started_at,
        )
        .scalar_subquery()
    )
    row = (
        await connection.execute(
            select(
                job_steps.c.name,
                job_steps.c.runs,
                units.label("units"),
                func.extract("epoch", func.clock_timestamp() - job_steps.c.started_at).label(
                    "seconds"
                ),
            ).where(job_steps.c.job_id == job.job_id, job_steps.c.ordinal == ordinal)
        )
    ).one()
    return StageSample(
        tenant_id=job.tenant_id,
        job_id=job.job_id,
        ordinal=ordinal,
        run=row.runs,
        kind=job.kind,
        stage=row.name,
        worker=worker,
        units=row.units,
        seconds=float(row.seconds or 0.0),
    )


async def run_step(
    engine: AsyncEngine,
    job: Claimed,
    step: Step,
    ordinal: int,
    worker: str,
    labels: RunLabels | None = None,
) -> bool:
    scope = DatabaseScope(tenant_id=job.tenant_id)
    async with scoped_transaction(engine, scope) as connection:
        status = await connection.scalar(
            select(job_steps.c.status).where(
                job_steps.c.job_id == job.job_id, job_steps.c.ordinal == ordinal
            )
        )
        if status == StepStatus.DONE:
            logger.info("step skipped", extra={"job_id": str(job.job_id), "event": step.name})
            return True
        await connection.execute(
            update(job_steps)
            .where(job_steps.c.job_id == job.job_id, job_steps.c.ordinal == ordinal)
            .values(status=StepStatus.RUNNING, runs=job_steps.c.runs + 1, started_at=func.now())
        )
    run = StepRun(engine, job.job_id, job.tenant_id, job.project_id, ordinal, worker, job.input)
    try:
        result = await step.run(run)
    except StepFailedError as failure:
        await finish(
            engine,
            job,
            worker,
            JobStatus.FAILED,
            error_code=failure.code,
            step=(ordinal, StepStatus.FAILED),
        )
        return False
    except StepPausedError as pause:
        await finish(
            engine,
            job,
            worker,
            JobStatus.PAUSED,
            pause_reason=pause.reason,
            step=(ordinal, StepStatus.PENDING),
        )
        return False
    except JobStoppedError:
        await finish(engine, job, worker, JobStatus.CANCELLED, step=(ordinal, StepStatus.PENDING))
        return False
    async with scoped_transaction(engine, scope) as connection:
        if not await owns_live(connection, job.job_id, worker):
            return False
        sample = await sample_of(connection, job, ordinal, worker)
        await record_throughput(connection, sample, labels or RunLabels())
        await connection.execute(
            update(job_steps)
            .where(job_steps.c.job_id == job.job_id, job_steps.c.ordinal == ordinal)
            .values(
                status=StepStatus.DONE,
                result=dict(result) if result is not None else None,
                finished_at=func.now(),
            )
        )
    return True


JobFinished = Callable[[Claimed], Awaitable[None]]


async def tell_finished(on_finished: JobFinished, job: Claimed) -> None:
    try:
        await on_finished(job)
    except Exception as error:
        logger.warning(
            "job finished hook failed",
            extra={"job_id": str(job.job_id), "event": type(error).__name__},
        )


async def drive_job(
    engine: AsyncEngine,
    job: Claimed,
    workflow: Workflow,
    worker: str,
    labels: RunLabels | None,
) -> JobStatus | None:
    heartbeat = asyncio.create_task(renew(engine, job, worker, workflow.lease_seconds))
    try:
        for ordinal, step in enumerate(workflow.steps):
            if not await still_held(engine, job, worker):
                await finish(engine, job, worker, JobStatus.CANCELLED)
                return None
            if not await run_step(engine, job, step, ordinal, worker, labels):
                return None
        return await finish(engine, job, worker, JobStatus.DONE)
    finally:
        heartbeat.cancel()
        with suppress(asyncio.CancelledError):
            await heartbeat


async def run_job(
    engine: AsyncEngine,
    job: Claimed,
    workflow: Workflow,
    worker: str,
    labels: RunLabels | None = None,
    on_finished: JobFinished | None = None,
    on_settled: JobFinished | None = None,
) -> None:
    final = await drive_job(engine, job, workflow, worker, labels)
    if final is JobStatus.DONE and on_finished is not None:
        await tell_finished(on_finished, job)
    if on_settled is not None:
        await tell_finished(on_settled, job)


async def work(
    engine: AsyncEngine,
    workflows: Sequence[Workflow],
    worker: str,
    idle_exit_seconds: float | None = None,
    poll_seconds: float = 1.0,
    tenant_id: uuid.UUID | None = None,
    on_finished: JobFinished | None = None,
    on_settled: JobFinished | None = None,
    *,
    placement: Placement = UNPINNED,
    stop_after_seconds: float | None = None,
    on_left_waiting: Callable[[], None] | None = None,
) -> int:
    await require_row_security(engine)
    kinds = {workflow.kind: workflow for workflow in workflows}
    finished = 0
    mine = jobs_for(kinds, tenant_id, placement=placement)
    shift = Shift(engine, mine, idle_exit_seconds, stop_after_seconds)
    while await shift.goes_on():
        claimed = await claim(engine, worker, kinds, tenant_id, placement=placement)
        if claimed is None:
            await asyncio.sleep(poll_seconds)
            shift.rested(poll_seconds)
            continue
        job, workflow = claimed
        try:
            await run_job(
                engine, job, workflow, worker, on_finished=on_finished, on_settled=on_settled
            )
        except Exception:
            logger.exception("job crashed", extra={"job_id": str(job.job_id), "event": job.kind})
            await release_crashed(engine, job, worker)
        finished += 1
        shift.worked()
    if shift.left_waiting and on_left_waiting is not None:
        on_left_waiting()
    return finished


async def release_crashed(engine: AsyncEngine, job: Claimed, worker: str) -> None:
    async with scoped_transaction(engine, DatabaseScope(tenant_id=job.tenant_id)) as connection:
        await connection.execute(
            update(jobs)
            .where(
                jobs.c.id == job.job_id,
                jobs.c.claimed_by == worker,
                jobs.c.status.in_(list(LIVE)),
            )
            .values(claimed_by=None, lease_until=lease(CRASH_BACKOFF_SECONDS))
        )


def load_workflow(path: str) -> Workflow:
    module_name, _, attribute = path.partition(":")
    workflow = getattr(importlib.import_module(module_name), attribute)
    assert isinstance(workflow, Workflow)
    return workflow
