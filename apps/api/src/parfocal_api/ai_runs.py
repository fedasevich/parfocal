import csv
import io
import uuid
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Any

from fastapi import APIRouter, Query
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import ColumnElement, Uuid, and_, cast, func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.ai_run_names import (
    RenamingRunNotAllowedError,
    RunName,
    among,
    names_of,
    save_name,
)
from parfocal_api.blinding import ai_hidden, claim_hidden, sees_whole, user_of
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.csv_safe import cell_safe
from parfocal_api.model_catalogue import BY_NAME
from parfocal_api.model_runs import actions_for, may_control
from parfocal_api.permissions import Grant, Permission, grant_of, require
from parfocal_api.principals import Principal, database_scope
from parfocal_api.problems import NotFoundError
from parfocal_api.project_access import readable_slide
from parfocal_api.projects import require_open_project
from parfocal_api.slide_embeddings import VIEW_EMBEDDING_KIND
from parfocal_api.tables import (
    ResultSource,
    folders,
    gpu_usage,
    job_steps,
    jobs,
    lab_models,
    model_runs,
    projects,
    result_set_classes,
    result_sets,
    review_assignments,
    review_task_slides,
    review_tasks,
    slides,
    users,
)
from parfocal_common.gpu_rates import SECONDS_PER_HOUR
from parfocal_common.jobs import JobControl, JobStatus
from parfocal_common.tumor_maps import KIND as TUMOR_MAP_KIND
from parfocal_common.tumor_maps import MODEL as TUMOR_MODEL
from parfocal_common.tumor_maps import MODEL_VERSION as TUMOR_VERSION

MAX_ROWS = 50_000
MAX_PAGE = 100
IMPORTED = "imported"
VIEW_EMBEDDING_MODEL = "view-embeddings"
VIEW_EMBEDDING_TITLE = "Similar slides index"
JOB_STATUSES = frozenset(status.value for status in JobStatus)
LAUNCH_SPACE = uuid.UUID("6f1d2c8a-4b7e-4f3a-9c55-0d6a1e2b7c90")


class RunSource(StrEnum):
    PARFOCAL = "parfocal"
    LAB = "lab"
    IMPORTED = "imported"


class LaunchKind(StrEnum):
    MODEL_RUN = "model-run"
    TUMOR_MAP = "tumor-map"
    VIEW_EMBEDDING = "view-embedding"
    IMPORTED = "imported"


class LaunchStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    PAUSED = "paused"
    FAILED = "failed"
    CANCELLED = "cancelled"
    DONE = "done"
    IMPORTED = "imported"


class AiRunSlide(BaseModel):
    run_id: uuid.UUID | None
    slide_id: uuid.UUID
    name: str | None
    folder: str | None
    blinded: bool
    position: int
    status: str
    error_code: str | None
    pause_reason: str | None
    cells: int | None
    regions: int | None
    finished_at: datetime | None
    gpu: str | None
    gpu_seconds: float
    tiles: int | None
    cost_dollars: float | None
    result_set_id: uuid.UUID | None
    actions: list[JobControl]


class AiRunTask(BaseModel):
    id: uuid.UUID
    name: str


class AiRunClass(BaseModel):
    name: str
    count: int


class AiLaunch(BaseModel):
    id: uuid.UUID
    name: str | None
    may_rename: bool
    kind: LaunchKind
    source: RunSource
    project_id: uuid.UUID
    project_name: str
    model: str
    model_title: str
    model_version: str | None
    gpus: list[str]
    status: LaunchStatus
    done: int
    failed: int
    running: int
    started_at: datetime
    started_by_user_id: uuid.UUID | None
    started_by_name: str | None
    on_upload: bool
    finished_at: datetime | None
    gpu_seconds: float
    tiles: int | None
    cost_dollars: float | None
    external_estimate_dollars: float | None
    cells: int
    regions: int
    file_name: str | None
    result_set_ids: list[uuid.UUID]
    classes: list[AiRunClass]
    tasks: list[AiRunTask]
    slides: list[AiRunSlide]


class AiRunPerson(BaseModel):
    id: uuid.UUID
    name: str


class AiRunOptions(BaseModel):
    models: list[str]
    gpus: list[str]
    people: list[AiRunPerson]
    folders: list[str]


class AiRunTotals(BaseModel):
    launches: int
    slides: int
    gpu_seconds: float
    cost_dollars: float | None
    external_estimate_dollars: float | None


class AiRunsPage(BaseModel):
    launches: list[AiLaunch]
    totals: AiRunTotals
    options: AiRunOptions
    next_offset: int | None
    visible_projects_only: bool


class AiRunNaming(BaseModel):
    name: RunName | None


@dataclass
class Filters:
    project_ids: list[uuid.UUID] | None = None
    models: list[str] | None = None
    statuses: list[LaunchStatus] | None = None
    started_by: list[uuid.UUID] | None = None
    sources: list[RunSource] | None = None
    gpus: list[str] | None = None
    folder: str | None = None
    slide_id: uuid.UUID | None = None
    since: datetime | None = None
    until: datetime | None = None
    q: str | None = None
    launch_id: uuid.UUID | None = None


@dataclass
class Row:
    key: tuple[Any, ...]
    kind: LaunchKind
    source: RunSource
    project_id: uuid.UUID
    project_name: str
    model: str
    model_version: str | None
    run_id: uuid.UUID | None
    slide_id: uuid.UUID
    slide_name: str
    folder: str | None
    status: str
    error_code: str | None
    pause_reason: str | None
    created_at: datetime
    finished_at: datetime | None
    started_by_user_id: uuid.UUID | None
    started_by_name: str | None
    gpu: str | None
    gpu_seconds: float
    gpu_cost: float | None
    tiles: int | None
    cells: int | None
    regions: int | None
    result_set_id: uuid.UUID | None
    lab_estimate: float | None
    file_name: str | None = None
    tasks: list[AiRunTask] = field(default_factory=list)


router = APIRouter(prefix="/api", tags=["ai-runs"])


def usage_of(job_column: Any) -> tuple[Any, Any, Any]:
    seconds = (
        select(func.coalesce(func.sum(gpu_usage.c.seconds), 0.0))
        .where(gpu_usage.c.job_id == job_column)
        .scalar_subquery()
    )
    cost = (
        select(func.sum(gpu_usage.c.seconds * gpu_usage.c.usd_per_hour) / SECONDS_PER_HOUR)
        .where(gpu_usage.c.job_id == job_column)
        .scalar_subquery()
    )
    gpu = (
        select(func.max(gpu_usage.c.gpu)).where(gpu_usage.c.job_id == job_column).scalar_subquery()
    )
    return seconds.label("gpu_seconds"), cost.label("gpu_cost"), gpu.label("gpu")


def tiles_of(job_column: Any) -> Any:
    return (
        select(func.max(job_steps.c.units_total))
        .where(job_steps.c.job_id == job_column)
        .scalar_subquery()
        .label("tiles")
    )


def visible_slide(principal: Principal, project: Any, slide: Any) -> ColumnElement[bool]:
    return and_(readable_slide(principal, project, slide), ~ai_hidden(principal, project, slide))


def period(column: Any, filters: Filters) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = []
    if filters.since is not None:
        conditions.append(column >= filters.since)
    if filters.until is not None:
        conditions.append(column < filters.until)
    return conditions


def model_title(name: str) -> str:
    if name == VIEW_EMBEDDING_MODEL:
        return VIEW_EMBEDDING_TITLE
    model = BY_NAME.get(name)
    return model.title if model is not None else name


async def model_run_rows(
    connection: AsyncConnection, principal: Principal, filters: Filters
) -> list[Row]:
    seconds, cost, gpu = usage_of(model_runs.c.job_id)
    starter = users.alias("starter")
    query = (
        select(
            model_runs.c.job_id,
            model_runs.c.batch_id,
            model_runs.c.project_id,
            model_runs.c.slide_id,
            model_runs.c.detector,
            model_runs.c.detector_version,
            model_runs.c.created_at,
            model_runs.c.started_by_user_id,
            starter.c.display_name.label("starter_name"),
            jobs.c.status,
            jobs.c.error_code,
            jobs.c.pause_reason,
            jobs.c.finished_at,
            projects.c.name.label("project_name"),
            slides.c.label.label("slide_name"),
            folders.c.name.label("folder"),
            result_sets.c.id.label("result_set_id"),
            result_sets.c.cell_count,
            result_sets.c.region_count,
            lab_models.c.id.label("lab_id"),
            lab_models.c.estimate_usd_per_slide,
            seconds,
            cost,
            gpu,
            tiles_of(model_runs.c.job_id),
        )
        .join(jobs, jobs.c.id == model_runs.c.job_id)
        .join(projects, projects.c.id == model_runs.c.project_id)
        .join(slides, slides.c.id == model_runs.c.slide_id)
        .outerjoin(folders, folders.c.id == slides.c.folder_id)
        .outerjoin(starter, starter.c.id == model_runs.c.started_by_user_id)
        .outerjoin(
            result_sets,
            (result_sets.c.job_id == model_runs.c.job_id) & result_sets.c.deleted_at.is_(None),
        )
        .outerjoin(
            lab_models,
            (lab_models.c.name == model_runs.c.detector)
            & (lab_models.c.version == model_runs.c.detector_version),
        )
        .where(
            visible_slide(principal, model_runs.c.project_id, model_runs.c.slide_id),
            *period(model_runs.c.created_at, filters),
            *([model_runs.c.batch_id == filters.launch_id] if filters.launch_id else []),
        )
        .order_by(model_runs.c.created_at.desc())
        .limit(MAX_ROWS)
    )
    rows = await connection.execute(query)
    return [
        Row(
            key=(LaunchKind.MODEL_RUN, row.batch_id),
            kind=LaunchKind.MODEL_RUN,
            source=RunSource.LAB if row.lab_id is not None else RunSource.PARFOCAL,
            project_id=row.project_id,
            project_name=row.project_name,
            model=row.detector,
            model_version=row.detector_version,
            run_id=row.job_id,
            slide_id=row.slide_id,
            slide_name=row.slide_name,
            folder=row.folder,
            status=row.status,
            error_code=row.error_code,
            pause_reason=row.pause_reason,
            created_at=row.created_at,
            finished_at=row.finished_at,
            started_by_user_id=row.started_by_user_id,
            started_by_name=row.starter_name,
            gpu=row.gpu if row.lab_id is None else None,
            gpu_seconds=float(row.gpu_seconds),
            gpu_cost=None if row.lab_id is not None or row.gpu_cost is None else row.gpu_cost,
            tiles=row.tiles,
            cells=row.cell_count,
            regions=row.region_count,
            result_set_id=row.result_set_id,
            lab_estimate=row.estimate_usd_per_slide,
        )
        for row in rows
    ]


async def other_job_rows(
    connection: AsyncConnection, principal: Principal, filters: Filters
) -> list[Row]:
    seconds, cost, gpu = usage_of(jobs.c.id)
    slide_id = cast(jobs.c.input["slide_id"].astext, Uuid[uuid.UUID]())
    result_set_id = cast(jobs.c.input["result_set_id"].astext, Uuid[uuid.UUID]())
    has_run = select(model_runs.c.job_id).where(model_runs.c.job_id == jobs.c.id).exists()
    query = (
        select(
            jobs.c.id,
            jobs.c.kind,
            jobs.c.project_id,
            jobs.c.status,
            jobs.c.error_code,
            jobs.c.pause_reason,
            jobs.c.created_at,
            jobs.c.finished_at,
            jobs.c.input["model"].astext.label("model"),
            slide_id.label("slide_id"),
            projects.c.name.label("project_name"),
            slides.c.label.label("slide_name"),
            folders.c.name.label("folder"),
            result_sets.c.id.label("result_set_id"),
            result_sets.c.region_count,
            seconds,
            cost,
            gpu,
            tiles_of(jobs.c.id),
        )
        .join(projects, projects.c.id == jobs.c.project_id)
        .join(slides, slides.c.id == slide_id)
        .outerjoin(folders, folders.c.id == slides.c.folder_id)
        .outerjoin(
            result_sets,
            (result_sets.c.id == result_set_id) & result_sets.c.deleted_at.is_(None),
        )
        .where(
            jobs.c.kind.in_([TUMOR_MAP_KIND, VIEW_EMBEDDING_KIND]),
            ~has_run,
            visible_slide(principal, jobs.c.project_id, slide_id),
            *period(jobs.c.created_at, filters),
        )
        .order_by(jobs.c.created_at.desc())
        .limit(MAX_ROWS)
    )
    found: list[Row] = []
    for row in await connection.execute(query):
        tumor = row.kind == TUMOR_MAP_KIND
        kind = LaunchKind.TUMOR_MAP if tumor else LaunchKind.VIEW_EMBEDDING
        found.append(
            Row(
                key=(kind, row.project_id, row.created_at.date()),
                kind=kind,
                source=RunSource.PARFOCAL,
                project_id=row.project_id,
                project_name=row.project_name,
                model=(row.model or TUMOR_MODEL) if tumor else VIEW_EMBEDDING_MODEL,
                model_version=TUMOR_VERSION if tumor else None,
                run_id=row.id,
                slide_id=row.slide_id,
                slide_name=row.slide_name,
                folder=row.folder,
                status=row.status,
                error_code=row.error_code,
                pause_reason=row.pause_reason,
                created_at=row.created_at,
                finished_at=row.finished_at,
                started_by_user_id=None,
                started_by_name=None,
                gpu=row.gpu,
                gpu_seconds=float(row.gpu_seconds),
                gpu_cost=row.gpu_cost,
                tiles=row.tiles,
                cells=None,
                regions=row.region_count,
                result_set_id=row.result_set_id,
                lab_estimate=None,
            )
        )
    return found


async def imported_rows(
    connection: AsyncConnection, principal: Principal, filters: Filters
) -> list[Row]:
    creator = users.alias("creator")
    query = (
        select(
            result_sets.c.id,
            result_sets.c.project_id,
            result_sets.c.slide_id,
            result_sets.c.name,
            result_sets.c.original_name,
            result_sets.c.model_version,
            result_sets.c.created_at,
            result_sets.c.created_by_user_id,
            result_sets.c.cell_count,
            result_sets.c.region_count,
            result_sets.c.status,
            result_sets.c.error_code,
            creator.c.display_name.label("creator_name"),
            projects.c.name.label("project_name"),
            slides.c.label.label("slide_name"),
            folders.c.name.label("folder"),
        )
        .join(projects, projects.c.id == result_sets.c.project_id)
        .join(slides, slides.c.id == result_sets.c.slide_id)
        .outerjoin(folders, folders.c.id == slides.c.folder_id)
        .outerjoin(creator, creator.c.id == result_sets.c.created_by_user_id)
        .where(
            result_sets.c.source == ResultSource.IMPORT.value,
            result_sets.c.deleted_at.is_(None),
            visible_slide(principal, result_sets.c.project_id, result_sets.c.slide_id),
            *period(result_sets.c.created_at, filters),
        )
        .order_by(result_sets.c.created_at.desc())
        .limit(MAX_ROWS)
    )
    rows = (await connection.execute(query)).all()
    return [
        Row(
            key=(
                LaunchKind.IMPORTED,
                row.project_id,
                row.original_name or row.name,
                row.created_at.replace(second=0, microsecond=0),
            ),
            kind=LaunchKind.IMPORTED,
            source=RunSource.IMPORTED,
            project_id=row.project_id,
            project_name=row.project_name,
            model=row.name,
            model_version=row.model_version,
            run_id=None,
            slide_id=row.slide_id,
            slide_name=row.slide_name,
            folder=row.folder,
            status=IMPORTED if row.status == "ready" else row.status,
            error_code=row.error_code,
            pause_reason=None,
            created_at=row.created_at,
            finished_at=row.created_at,
            started_by_user_id=row.created_by_user_id,
            started_by_name=row.creator_name,
            gpu=None,
            gpu_seconds=0.0,
            gpu_cost=None,
            tiles=None,
            cells=row.cell_count,
            regions=row.region_count,
            result_set_id=row.id,
            lab_estimate=None,
            file_name=row.name,
        )
        for row in rows
    ]


async def blinded_slides(
    connection: AsyncConnection, principal: Principal, project_ids: Iterable[uuid.UUID]
) -> set[tuple[uuid.UUID, uuid.UUID]]:
    user = user_of(principal)
    if user is None:
        return set()
    partial = [
        project for project in project_ids if not await sees_whole(connection, principal, project)
    ]
    if not partial:
        return set()
    rows = await connection.execute(
        select(review_tasks.c.project_id, review_assignments.c.slide_id)
        .join(review_tasks, review_tasks.c.id == review_assignments.c.task_id)
        .where(
            review_assignments.c.user_id == user,
            review_tasks.c.project_id.in_(partial),
            review_tasks.c.archived_at.is_(None),
            review_tasks.c.blinded.is_(True),
            review_assignments.c.submitted_at.is_(None),
        )
    )
    return {(row.project_id, row.slide_id) for row in rows}


async def tasks_using(
    connection: AsyncConnection, principal: Principal, result_set_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[AiRunTask]]:
    if not result_set_ids:
        return {}
    rows = await connection.execute(
        select(review_task_slides.c.result_set_id, review_tasks.c.id, review_tasks.c.name)
        .join(review_tasks, review_tasks.c.id == review_task_slides.c.task_id)
        .where(
            among(review_task_slides.c.result_set_id, result_set_ids),
            review_tasks.c.archived_at.is_(None),
            readable_slide(
                principal, review_task_slides.c.project_id, review_task_slides.c.slide_id
            ),
        )
        .distinct()
    )
    found: dict[uuid.UUID, list[AiRunTask]] = defaultdict(list)
    for row in rows:
        found[row.result_set_id].append(AiRunTask(id=row.id, name=row.name))
    return found


async def classes_of(
    connection: AsyncConnection, principal: Principal, result_set_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[AiRunClass]]:
    if not result_set_ids:
        return {}
    rows = await connection.execute(
        select(
            result_set_classes.c.result_set_id,
            result_set_classes.c.source_name,
            result_set_classes.c.object_count,
        )
        .join(result_sets, result_sets.c.id == result_set_classes.c.result_set_id)
        .where(
            among(result_set_classes.c.result_set_id, result_set_ids),
            ~claim_hidden(user_of(principal), result_sets.c.project_id, result_sets.c.slide_id),
        )
    )
    found: dict[uuid.UUID, list[AiRunClass]] = defaultdict(list)
    for row in rows:
        found[row.result_set_id].append(AiRunClass(name=row.source_name, count=row.object_count))
    return found


def launch_status(statuses: list[str]) -> LaunchStatus:
    present = set(statuses)
    for status, launch in (
        (JobStatus.RUNNING, LaunchStatus.RUNNING),
        (JobStatus.CANCELLING, LaunchStatus.RUNNING),
        (JobStatus.QUEUED, LaunchStatus.QUEUED),
        (JobStatus.PAUSED, LaunchStatus.PAUSED),
        (JobStatus.FAILED, LaunchStatus.FAILED),
    ):
        if status.value in present:
            return launch
    if present == {IMPORTED}:
        return LaunchStatus.IMPORTED
    if present and present <= {JobStatus.CANCELLED.value}:
        return LaunchStatus.CANCELLED
    if IMPORTED in present or "importing" in present:
        return LaunchStatus.IMPORTED
    return LaunchStatus.DONE


def summed(values: Iterable[float | None]) -> float | None:
    known = [value for value in values if value is not None]
    return round(sum(known), 4) if known and sum(known) > 0 else None


def launch_of(
    rows: list[Row],
    blinded: set[tuple[uuid.UUID, uuid.UUID]],
    controls: set[uuid.UUID],
    tasks: dict[uuid.UUID, list[AiRunTask]],
    classes: dict[uuid.UUID, list[AiRunClass]],
) -> AiLaunch:
    rows = sorted(rows, key=lambda row: (row.created_at, row.slide_name))
    first = rows[0]
    result_set_ids = [row.result_set_id for row in rows if row.result_set_id is not None]
    counted: dict[str, int] = defaultdict(int)
    for result_set_id in result_set_ids:
        for item in classes.get(result_set_id, []):
            counted[item.name] += item.count
    seen_tasks: dict[uuid.UUID, AiRunTask] = {}
    for result_set_id in result_set_ids:
        for task in tasks.get(result_set_id, []):
            seen_tasks[task.id] = task
    statuses = [row.status for row in rows]
    finished = [row.finished_at for row in rows if row.finished_at is not None]
    lab = first.source is RunSource.LAB
    tiles = [row.tiles for row in rows if row.tiles is not None]
    slides_out: list[AiRunSlide] = []
    for position, row in enumerate(rows, start=1):
        hidden = (row.project_id, row.slide_id) in blinded
        status = row.status
        slides_out.append(
            AiRunSlide(
                run_id=row.run_id,
                slide_id=row.slide_id,
                name=None if hidden else row.slide_name,
                folder=None if hidden else row.folder,
                blinded=hidden,
                position=position,
                status=status,
                error_code=row.error_code,
                pause_reason=row.pause_reason,
                cells=row.cells,
                regions=row.regions,
                finished_at=row.finished_at,
                gpu=row.gpu,
                gpu_seconds=round(row.gpu_seconds, 1),
                tiles=row.tiles,
                cost_dollars=summed([row.gpu_cost]),
                result_set_id=row.result_set_id,
                actions=actions_for(JobStatus(status), row.project_id in controls)
                if row.run_id is not None and status in JOB_STATUSES
                else [],
            )
        )
    return AiLaunch(
        id=launch_id(first.key),
        name=None,
        may_rename=False,
        kind=first.kind,
        source=first.source,
        project_id=first.project_id,
        project_name=first.project_name,
        model=first.model,
        model_title=first.file_name or model_title(first.model),
        model_version=first.model_version,
        gpus=sorted({row.gpu for row in rows if row.gpu}),
        status=launch_status(statuses),
        done=sum(1 for status in statuses if status in (JobStatus.DONE.value, IMPORTED)),
        failed=statuses.count(JobStatus.FAILED.value),
        running=sum(
            1 for status in statuses if status in (JobStatus.RUNNING.value, JobStatus.QUEUED.value)
        ),
        started_at=first.created_at,
        started_by_user_id=first.started_by_user_id,
        started_by_name=first.started_by_name,
        on_upload=first.kind is LaunchKind.VIEW_EMBEDDING,
        finished_at=max(finished) if finished else None,
        gpu_seconds=round(sum(row.gpu_seconds for row in rows), 1),
        tiles=sum(tiles) if tiles else None,
        cost_dollars=None if lab else summed(row.gpu_cost for row in rows),
        external_estimate_dollars=round(first.lab_estimate * len(rows), 2)
        if lab and first.lab_estimate is not None
        else None,
        cells=sum(row.cells or 0 for row in rows),
        regions=sum(row.regions or 0 for row in rows),
        file_name=first.file_name,
        result_set_ids=result_set_ids,
        classes=[
            AiRunClass(name=name, count=count)
            for name, count in sorted(counted.items(), key=lambda item: -item[1])
        ],
        tasks=list(seen_tasks.values()),
        slides=slides_out,
    )


def launch_id(key: tuple[Any, ...]) -> uuid.UUID:
    if key[0] is LaunchKind.MODEL_RUN:
        return key[1]
    return uuid.uuid5(LAUNCH_SPACE, "|".join(str(part) for part in key))


def matches(launch: AiLaunch, filters: Filters) -> bool:
    checks = [
        not filters.project_ids or launch.project_id in filters.project_ids,
        not filters.models or launch.model in filters.models,
        not filters.statuses or launch.status in filters.statuses,
        not filters.started_by or launch.started_by_user_id in filters.started_by,
        not filters.sources or launch.source in filters.sources,
        not filters.gpus or any(gpu in filters.gpus for gpu in launch.gpus),
        not filters.folder or any(slide.folder == filters.folder for slide in launch.slides),
        filters.launch_id is None or launch.id == filters.launch_id,
        filters.slide_id is None or any(s.slide_id == filters.slide_id for s in launch.slides),
    ]
    if filters.q:
        needle = filters.q.lower()
        haystack = [
            launch.name or "",
            launch.model,
            launch.model_title,
            launch.project_name,
            *(slide.name or "" for slide in launch.slides),
        ]
        checks.append(any(needle in text.lower() for text in haystack))
    return all(checks)


def started_by_them(launch: AiLaunch, principal: Principal) -> bool:
    user = user_of(principal)
    return user is not None and launch.started_by_user_id == user


async def launches_for(
    connection: AsyncConnection, principal: Principal, filters: Filters
) -> tuple[list[AiLaunch], AiRunOptions]:
    rows = await model_run_rows(connection, principal, filters)
    if filters.launch_id is None or not rows:
        rows += await other_job_rows(connection, principal, filters)
        rows += await imported_rows(connection, principal, filters)
    grouped: dict[tuple[Any, ...], list[Row]] = defaultdict(list)
    for row in rows:
        grouped[row.key].append(row)
    project_ids = {row.project_id for row in rows}
    blinded = await blinded_slides(connection, principal, project_ids)
    archived = set(
        await connection.scalars(
            select(projects.c.id).where(
                projects.c.id.in_(list(project_ids)), projects.c.archived_at.is_not(None)
            )
        )
    )
    controls = {
        project
        for project in project_ids
        if project not in archived and await may_control(connection, principal, project)
    }
    result_set_ids = [row.result_set_id for row in rows if row.result_set_id is not None]
    tasks = await tasks_using(connection, principal, result_set_ids)
    classes = await classes_of(connection, principal, result_set_ids)
    every = [launch_of(group, blinded, controls, tasks, classes) for group in grouped.values()]
    names = await names_of(connection, [launch.id for launch in every])
    runs_models = grant_of(principal, Permission.RUN_MODELS) is Grant.ALL
    for launch in every:
        launch.name = names.get(launch.id)
        launch.may_rename = (
            runs_models
            and launch.project_id not in archived
            and (launch.project_id in controls or started_by_them(launch, principal))
        )
    every.sort(key=lambda launch: launch.started_at, reverse=True)
    people = {
        launch.started_by_user_id: launch.started_by_name
        for launch in every
        if launch.started_by_user_id is not None and launch.started_by_name
    }
    options = AiRunOptions(
        models=sorted({launch.model for launch in every if launch.kind is not LaunchKind.IMPORTED}),
        gpus=sorted({gpu for launch in every for gpu in launch.gpus}),
        people=[
            AiRunPerson(id=key, name=name)
            for key, name in sorted(people.items(), key=lambda item: item[1])
        ],
        folders=sorted({s.folder for launch in every for s in launch.slides if s.folder}),
    )
    return [launch for launch in every if matches(launch, filters)], options


def totals_of(launches: list[AiLaunch]) -> AiRunTotals:
    return AiRunTotals(
        launches=len(launches),
        slides=sum(len(launch.slides) for launch in launches),
        gpu_seconds=round(sum(launch.gpu_seconds for launch in launches), 1),
        cost_dollars=summed(launch.cost_dollars for launch in launches),
        external_estimate_dollars=summed(launch.external_estimate_dollars for launch in launches),
    )


def filters_of(
    project_id: list[uuid.UUID] | None,
    model: list[str] | None,
    status: list[LaunchStatus] | None,
    started_by: list[uuid.UUID] | None,
    source: list[RunSource] | None,
    gpu: list[str] | None,
    folder: str | None,
    slide_id: uuid.UUID | None,
    since: datetime | None,
    until: datetime | None,
    q: str | None,
) -> Filters:
    return Filters(
        project_id, model, status, started_by, source, gpu, folder, slide_id, since, until, q
    )


ProjectIds = Annotated[list[uuid.UUID] | None, Query()]
Texts = Annotated[list[str] | None, Query()]
Statuses = Annotated[list[LaunchStatus] | None, Query()]
People = Annotated[list[uuid.UUID] | None, Query()]
Sources = Annotated[list[RunSource] | None, Query()]


@router.get(
    "/ai-runs",
    operation_id="listAiRuns",
    **require(Permission.SEE_SLIDES, study_participants=False),
)
async def list_ai_runs(
    principal: CurrentPrincipal,
    connection: TenantConnection,
    project_id: ProjectIds = None,
    model: Texts = None,
    status: Statuses = None,
    started_by: People = None,
    source: Sources = None,
    gpu: Texts = None,
    folder: str | None = None,
    slide_id: uuid.UUID | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    q: str | None = None,
    launch_id: uuid.UUID | None = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = 25,
) -> AiRunsPage:
    filters = filters_of(
        project_id, model, status, started_by, source, gpu, folder, slide_id, since, until, q
    )
    filters.launch_id = launch_id
    launches, options = await launches_for(connection, principal, filters)
    page = launches[offset : offset + limit]
    following = offset + limit
    return AiRunsPage(
        launches=page,
        totals=totals_of(launches),
        options=options,
        next_offset=following if following < len(launches) else None,
        visible_projects_only=True,
    )


@router.put(
    "/ai-runs/{launch_id}/name",
    operation_id="renameAiRun",
    **require(Permission.RUN_MODELS, write=True, study_participants=False),
)
async def rename_ai_run(
    launch_id: uuid.UUID,
    naming: AiRunNaming,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> AiLaunch:
    found, _ = await launches_for(connection, principal, Filters(launch_id=launch_id))
    tenant_id = database_scope(principal).tenant_id
    if not found or tenant_id is None:
        raise NotFoundError("AI run not found")
    launch = found[0]
    if not launch.may_rename:
        await require_open_project(connection, launch.project_id)
        raise RenamingRunNotAllowedError
    await save_name(connection, principal, tenant_id, launch.project_id, launch.id, naming.name)
    return launch.model_copy(update={"name": naming.name})


CSV_HEADER = (
    "launch_id",
    "name",
    "project",
    "model",
    "version",
    "source",
    "slide",
    "folder",
    "status",
    "error",
    "started_at",
    "started_by",
    "finished_at",
    "gpu",
    "gpu_seconds",
    "tiles",
    "cells",
    "regions",
    "cost_usd",
)


def csv_of(launches: list[AiLaunch]) -> str:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(CSV_HEADER)
    for launch in launches:
        for slide in launch.slides:
            writer.writerow(
                (
                    launch.id,
                    cell_safe(launch.name or ""),
                    cell_safe(launch.project_name),
                    cell_safe(launch.model_title),
                    cell_safe(launch.model_version or ""),
                    launch.source.value,
                    cell_safe(slide.name or f"Slide {slide.position} of {len(launch.slides)}"),
                    cell_safe(slide.folder or ""),
                    slide.status,
                    slide.error_code or "",
                    launch.started_at.isoformat(),
                    "On upload" if launch.on_upload else cell_safe(launch.started_by_name or ""),
                    slide.finished_at.isoformat() if slide.finished_at else "",
                    slide.gpu or "",
                    slide.gpu_seconds,
                    "" if slide.tiles is None else slide.tiles,
                    "" if slide.cells is None else slide.cells,
                    "" if slide.regions is None else slide.regions,
                    "" if slide.cost_dollars is None else f"{slide.cost_dollars:.4f}",
                )
            )
    return out.getvalue()


@router.get(
    "/ai-runs/export",
    operation_id="exportAiRuns",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
    **require(Permission.SEE_SLIDES, study_participants=False),
)
async def export_ai_runs(
    principal: CurrentPrincipal,
    connection: TenantConnection,
    project_id: ProjectIds = None,
    model: Texts = None,
    status: Statuses = None,
    started_by: People = None,
    source: Sources = None,
    gpu: Texts = None,
    folder: str | None = None,
    slide_id: uuid.UUID | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    q: str | None = None,
) -> Response:
    filters = filters_of(
        project_id, model, status, started_by, source, gpu, folder, slide_id, since, until, q
    )
    launches, _ = await launches_for(connection, principal, filters)
    return Response(
        csv_of(launches),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="ai-runs.csv"'},
    )
