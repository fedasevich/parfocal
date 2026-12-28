import json
import math
import statistics
import uuid
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Annotated, Any, Literal, Self

from fastapi import APIRouter, Depends, Header, Query
from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StrictInt,
    StringConstraints,
    TypeAdapter,
    model_validator,
)
from sqlalchemy import ColumnElement, Integer, Numeric, cast, false, func, select, text, update
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.concurrency import run_in_threadpool

from parfocal_api.ai_run_names import RunName, save_name
from parfocal_api.annotations import MultiPolygonGeometry, PolygonGeometry, checked
from parfocal_api.audit import (
    AuditAction,
    AuditTarget,
    Entry,
    actor_of,
    record,
    record_entries,
)
from parfocal_api.blinding import ai_hidden, ai_hidden_on
from parfocal_api.context import CurrentPrincipal, Store, TenantConnection
from parfocal_api.gpu_warm import gpu_pools_of
from parfocal_api.hidden_models import hidden_names, refuse_hidden
from parfocal_api.lab_models import LabModelChangedError, check_lab_run, saved_lab_model
from parfocal_api.model_catalogue import (
    BY_NAME,
    CATALOGUE,
    LAST_SAMPLES,
    PARFOCAL_SERVER,
    CatalogueModel,
    ModelHost,
    ModelMakes,
    ModelName,
    ModelVersion,
    QueuedRun,
    latest_version,
    queue_minutes,
    throughput,
)
from parfocal_api.model_outputs import OutputEvidence, outputs_of
from parfocal_api.model_run_errors import (
    ModelNotFoundError,
    ModelOfflineError,
    ModelRunNotCancellableError,
    ModelRunNotFoundError,
    ModelRunNotResumableError,
    ModelRunNotRetryableError,
    RunningModelsNotAllowedError,
    SelectionInvalidError,
    SlideNotInProjectError,
    SlideNotInTaskError,
    TaskArchivedError,
    TaskNotInProjectError,
    TumorMapScopeError,
    TumorMapTyperError,
)
from parfocal_api.model_tiers import TierPick, mapped
from parfocal_api.permissions import Grant, Permission, require
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.problems import ConflictError
from parfocal_api.project_access import project_grant, readable_slide, require_slide_reading
from parfocal_api.projects import ProjectArchivedError, visible
from parfocal_api.result_sets import (
    NewResultSet,
    ResultSetDraft,
    created_details,
    insert_result_set,
    insert_result_sets,
)
from parfocal_api.run_area import on_tumor_map, tumor_maps_for
from parfocal_api.run_keys import batch_for, started_before
from parfocal_api.shared_reads import shared_reads
from parfocal_api.tables import (
    ResultSource,
    ResultStatus,
    gpu_usage,
    job_steps,
    job_units,
    jobs,
    model_runs,
    projects,
    result_set_classes,
    result_sets,
    review_task_slides,
    review_tasks,
    slides,
    stage_throughput,
)
from parfocal_api.worker_serving import Serving, WorkerProbe, probe_of, serving_of
from parfocal_common.db import run_after_commit
from parfocal_common.gpu_rates import SECONDS_PER_HOUR
from parfocal_common.ingest import folder_of
from parfocal_common.jobs import ALLOWED_FROM, JobControl, JobStatus, StepStatus, enqueue_many, move
from parfocal_common.model_runs import KIND as MODEL_RUN
from parfocal_common.model_runs import (
    NUCLEI_DETECTORS,
    PLAN,
    ModelTier,
    Ordering,
    QueuedModelRun,
    RunScopeKind,
    RunSettings,
    plan_input,
    record_model_runs,
    wake_lab_model_pool,
    wake_nuclei_pool,
)
from parfocal_common.object_ids import Letter, ObjectIdError, parse
from parfocal_common.outline_types import TYPER_CLASSES
from parfocal_common.region_maps import COLON_TYPER, REGION_MAPS, region_map_of
from parfocal_common.tumor_maps import KIND as TUMOR_MAP
from parfocal_common.tumor_maps import MODEL as TUMOR_MODEL
from parfocal_common.tumor_maps import MODEL_VERSION as TUMOR_VERSION
from parfocal_common.tumor_maps import PLAN as TUMOR_PLAN
from parfocal_common.tumor_maps import TUMOR_CLASS as TUMOR_REGION
from parfocal_common.tumor_maps import TumorMapInput, wake_tumor_map_pool
from parfocal_common.warm_gate import Pools

MAX_SLIDES = 200
MAX_OBJECTS = 10_000
MAX_PIXELS = 10_000_000
MAX_LISTED = 200
SELECTABLE = frozenset({Letter.REGION, Letter.CELL, Letter.ROI, Letter.ZONE})
MAP_MODELS = frozenset({TUMOR_MODEL, *REGION_MAPS})
SERVED_DETECTORS = NUCLEI_DETECTORS | MAP_MODELS | {COLON_TYPER}

type PixelOffset = Annotated[StrictInt, Field(ge=0, le=MAX_PIXELS)]
type PixelLength = Annotated[StrictInt, Field(ge=1, le=MAX_PIXELS)]
type SelectionGeometry = Annotated[
    PolygonGeometry | MultiPolygonGeometry, Field(discriminator="type")
]
type ObjectReference = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)
]


def whole_number(value: object) -> object:
    if type(value) is not int:
        raise ValueError("Give a whole number")
    return value


type TestTimeViews = Annotated[Literal[1, 8], BeforeValidator(whole_number)]


class Closed(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ModelReference(Closed):
    name: ModelName
    version: ModelVersion


class ModelChoice(Closed):
    name: ModelName
    version: ModelVersion | None = None


class RunParameters(Closed):
    detector: ModelReference
    typer: ModelReference | None = None
    test_time_views: TestTimeViews = 1
    ordering: Ordering = Ordering.RASTER
    tier: ModelTier | None = None


class RunChoices(Closed):
    detector: ModelChoice | None = None
    tier: TierPick | None = None
    typer: ModelChoice | None = None
    test_time_views: TestTimeViews = 1
    ordering: Ordering = Ordering.RASTER

    @model_validator(mode="after")
    def one_detector(self) -> Self:
        if (self.detector is None) == (self.tier is None):
            raise ValueError("Give either a detector or a tier")
        return self

    @model_validator(mode="after")
    def views_need_a_typer(self) -> Self:
        if self.test_time_views != 1 and self.typer is None:
            raise ValueError("Test-time augmentation needs a typer")
        return self


class SlideScope(Closed):
    kind: Literal["slide"]


class ViewScope(Closed):
    kind: Literal["view"]
    x: PixelOffset
    y: PixelOffset
    width: PixelLength
    height: PixelLength


def selected_objects(texts: Sequence[str]) -> list[str]:
    chosen: dict[str, None] = {}
    for item in texts:
        try:
            object_id = parse(item)
        except ObjectIdError as error:
            raise ValueError(str(error)) from error
        if object_id.letter not in SELECTABLE:
            raise ValueError(f"{item!r} is not a region, cell, region of interest or zone")
        chosen[object_id.text(ascii=True)] = None
    return list(chosen)


class TumorAreas(Closed):
    result_set_id: uuid.UUID | None = None


class SelectionScope(Closed):
    kind: Literal["selection"]
    geometry: SelectionGeometry | None = None
    objects: (
        Annotated[list[ObjectReference], Field(min_length=1, max_length=MAX_OBJECTS)] | None
    ) = None
    tumor_areas: TumorAreas | None = None

    @model_validator(mode="after")
    def one_selection(self) -> Self:
        given = [self.geometry, self.objects, self.tumor_areas]
        if sum(item is not None for item in given) != 1:
            raise ValueError(
                "A selection is a geometry, a list of objects or the tumor areas of a tumor map"
            )
        if self.geometry is not None:
            checked(self.geometry)
        if self.objects is not None:
            self.objects = selected_objects(self.objects)
        return self


type RunScope = Annotated[SlideScope | ViewScope | SelectionScope, Field(discriminator="kind")]

SCOPES: TypeAdapter[SlideScope | ViewScope | SelectionScope] = TypeAdapter(RunScope)


class ModelRunDraft(Closed):
    slide_ids: Annotated[list[uuid.UUID], Field(min_length=1, max_length=MAX_SLIDES)]
    task_id: uuid.UUID | None = None
    name: RunName | None = None
    scope: RunScope
    parameters: RunChoices

    def each_tumor_map(self) -> bool:
        return (
            isinstance(self.scope, SelectionScope)
            and self.scope.tumor_areas is not None
            and self.scope.tumor_areas.result_set_id is None
        )

    @model_validator(mode="after")
    def slides_fit_the_scope(self) -> Self:
        if len(set(self.slide_ids)) != len(self.slide_ids):
            raise ValueError("A slide is listed more than once")
        if self.scope.kind != "slide" and len(self.slide_ids) != 1 and not self.each_tumor_map():
            raise ValueError("A view or a selection belongs to exactly one slide")
        return self


class RunStage(BaseModel):
    name: str
    status: StepStatus
    runs: int
    units_done: int
    units_total: int | None
    started_at: datetime | None
    finished_at: datetime | None
    waiting_reason: str | None = None
    objects: int | None = None
    typed: int | None = None
    untyped_reason: str | None = None
    kept_cells: int | None = None
    dropped_cells: int | None = None


class ModelRun(BaseModel):
    id: uuid.UUID
    batch_id: uuid.UUID
    project_id: uuid.UUID
    slide_id: uuid.UUID
    task_id: uuid.UUID | None
    status: JobStatus
    error_code: str | None
    pause_reason: str | None
    scope: RunScope
    parameters: RunParameters
    result_set_id: uuid.UUID | None
    started_by_user_id: uuid.UUID | None
    attempts: int
    created_at: datetime
    finished_at: datetime | None
    gpu_seconds: float = Field(ge=0)
    cost_dollars: float | None = Field(default=None, ge=0)
    stages: list[RunStage]
    actions: list[JobControl]


class ProjectModel(BaseModel):
    id: str
    name: str
    version: str
    title: str
    description: str
    makes: list[ModelMakes]
    minutes_per_slide: int
    measured: bool
    host: ModelHost
    server: str
    runs_ahead: int
    queue_minutes: int
    start_minutes: int
    seconds_per_mm2: float | None = None
    latency_ms: int | None
    serving: Serving = Serving.READY
    outputs: list[OutputEvidence]
    licence: str | None = None
    tissue: str | None = None


REFUSALS: dict[JobControl, type[ConflictError]] = {
    JobControl.CANCEL: ModelRunNotCancellableError,
    JobControl.RESUME: ModelRunNotResumableError,
    JobControl.RETRY: ModelRunNotRetryableError,
}
ACTIONS = {
    JobControl.CANCEL: AuditAction.MODEL_RUN_CANCELLED,
    JobControl.RESUME: AuditAction.MODEL_RUN_RESUMED,
    JobControl.RETRY: AuditAction.MODEL_RUN_RETRIED,
}

router = APIRouter(prefix="/api/projects", tags=["model-runs"])


def resolved(choice: ModelChoice) -> ModelReference:
    latest = latest_version(choice.name)
    if latest is None:
        raise ModelNotFoundError(f"{choice.name!r} is not a Parfocal model")
    return ModelReference(name=choice.name, version=choice.version or latest)


async def detector_of(
    connection: AsyncConnection,
    principal: Principal,
    choices: RunChoices,
    project_id: uuid.UUID,
) -> ModelReference:
    if choices.tier is not None:
        model = await mapped(connection, choices.tier)
        return ModelReference(name=model.name, version=model.version)
    assert choices.detector is not None
    if latest_version(choices.detector.name) is None:
        lab = await check_lab_run(
            connection, principal, project_id, choices.detector.name, choices.detector.version
        )
        if lab is None:
            raise ModelNotFoundError(
                f"{choices.detector.name!r} is neither a Parfocal model nor a connected lab model"
            )
        return ModelReference(name=lab.name, version=lab.version)
    return resolved(choices.detector)


async def parameters_from(
    connection: AsyncConnection,
    principal: Principal,
    choices: RunChoices,
    project_id: uuid.UUID,
) -> RunParameters:
    return RunParameters(
        detector=await detector_of(connection, principal, choices, project_id),
        typer=resolved(choices.typer) if choices.typer is not None else None,
        test_time_views=choices.test_time_views,
        ordering=choices.ordering,
        tier=choices.tier.tier if choices.tier is not None else None,
    )


def settings_from(draft: ModelRunDraft, parameters: RunParameters) -> RunSettings:
    scope = draft.scope.model_dump(mode="json", exclude={"kind"}, exclude_none=True)
    return RunSettings(
        scope_kind=RunScopeKind(draft.scope.kind),
        scope=None if draft.scope.kind == "slide" else scope,
        detector=parameters.detector.name,
        detector_version=parameters.detector.version,
        typer=parameters.typer.name if parameters.typer else None,
        typer_version=parameters.typer.version if parameters.typer else None,
        test_time_views=parameters.test_time_views,
        ordering=parameters.ordering,
        tier=parameters.tier,
    )


def parameters_of(row: Any) -> RunParameters:
    typer = (
        ModelReference(name=row.typer, version=row.typer_version) if row.typer is not None else None
    )
    return RunParameters(
        detector=ModelReference(name=row.detector, version=row.detector_version),
        typer=typer,
        test_time_views=row.test_time_views,
        ordering=Ordering(row.ordering),
        tier=ModelTier(row.tier) if row.tier is not None else None,
    )


def scope_of(row: Any) -> SlideScope | ViewScope | SelectionScope:
    return SCOPES.validate_python({"kind": row.scope_kind, **(row.scope or {})})


def actions_for(status: JobStatus, controls: bool) -> list[JobControl]:
    if not controls:
        return []
    return [control for control in JobControl if status in ALLOWED_FROM[control]]


async def may_control(
    connection: AsyncConnection, principal: Principal, project_id: uuid.UUID
) -> bool:
    return (
        await project_grant(connection, principal, project_id, Permission.RUN_MODELS) is Grant.ALL
    )


async def require_controlling(
    connection: AsyncConnection, principal: Principal, project_id: uuid.UUID, archived: bool
) -> None:
    if not await may_control(connection, principal, project_id):
        raise RunningModelsNotAllowedError
    if archived:
        raise ProjectArchivedError


async def stages_of(
    connection: AsyncConnection, job_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[RunStage]]:
    units = (
        select(func.count())
        .where(job_units.c.job_id == job_steps.c.job_id, job_units.c.ordinal == job_steps.c.ordinal)
        .scalar_subquery()
    )
    placed = (
        select(func.sum(cast(job_units.c.result["objects"].astext, Integer)))
        .where(job_units.c.job_id == job_steps.c.job_id, job_units.c.ordinal == job_steps.c.ordinal)
        .scalar_subquery()
    )
    typed = (
        select(func.sum(cast(job_units.c.result["typed"].astext, Integer)))
        .where(job_units.c.job_id == job_steps.c.job_id, job_units.c.ordinal == job_steps.c.ordinal)
        .scalar_subquery()
    )
    rows = await connection.execute(
        select(
            job_steps,
            units.label("units_done"),
            placed.label("objects"),
            typed.label("typed"),
            job_steps.c.result["untyped"].astext.label("untyped_reason"),
            cast(job_steps.c.result["kept_cells"].astext, Integer).label("kept_cells"),
            cast(job_steps.c.result["dropped_cells"].astext, Integer).label("dropped_cells"),
        )
        .where(job_steps.c.job_id.in_(list(job_ids)))
        .order_by(job_steps.c.job_id, job_steps.c.ordinal)
    )
    stages: dict[uuid.UUID, list[RunStage]] = {job_id: [] for job_id in job_ids}
    for row in rows:
        stages[row.job_id].append(
            RunStage(
                name=row.name,
                status=StepStatus(row.status),
                runs=row.runs,
                units_done=row.units_done,
                units_total=row.units_total,
                started_at=row.started_at,
                finished_at=row.finished_at,
                objects=None if row.objects is None else int(row.objects),
                typed=None if row.typed is None else int(row.typed),
                untyped_reason=row.untyped_reason,
                kept_cells=row.kept_cells,
                dropped_cells=row.dropped_cells,
            )
        )
    return stages


def gpu_seconds_of() -> Any:
    return (
        select(func.coalesce(func.sum(gpu_usage.c.seconds), 0.0))
        .where(gpu_usage.c.job_id == model_runs.c.job_id)
        .correlate(model_runs)
        .scalar_subquery()
    )


def gpu_cost_of() -> Any:
    return (
        select(func.sum(gpu_usage.c.seconds * gpu_usage.c.usd_per_hour) / SECONDS_PER_HOUR)
        .where(gpu_usage.c.job_id == model_runs.c.job_id)
        .correlate(model_runs)
        .scalar_subquery()
    )


def dollars_of(cost: Any) -> float | None:
    return round(float(cost), 4) if cost is not None and cost > 0 else None


def run_query() -> Any:
    return (
        select(
            model_runs,
            jobs.c.status,
            jobs.c.error_code,
            jobs.c.pause_reason,
            jobs.c.claims,
            jobs.c.finished_at,
            result_sets.c.id.label("result_set_id"),
            gpu_seconds_of().label("gpu_seconds"),
            gpu_cost_of().label("gpu_cost"),
        )
        .join(jobs, jobs.c.id == model_runs.c.job_id)
        .outerjoin(
            result_sets,
            (result_sets.c.job_id == model_runs.c.job_id) & result_sets.c.deleted_at.is_(None),
        )
    )


def mark_waiting(stages: list[RunStage], reason: str | None) -> list[RunStage]:
    if reason is None:
        return stages
    waiting = next((item for item in stages if item.status is StepStatus.PENDING), None)
    return [
        item.model_copy(update={"waiting_reason": reason}) if item is waiting else item
        for item in stages
    ]


async def runs_of(
    connection: AsyncConnection, rows: Sequence[Any], controls: bool
) -> list[ModelRun]:
    stages = await stages_of(connection, [row.job_id for row in rows])
    return [
        ModelRun(
            id=row.job_id,
            batch_id=row.batch_id,
            project_id=row.project_id,
            slide_id=row.slide_id,
            task_id=row.task_id,
            status=JobStatus(row.status),
            error_code=row.error_code,
            pause_reason=row.pause_reason,
            scope=scope_of(row),
            parameters=parameters_of(row),
            result_set_id=row.result_set_id,
            started_by_user_id=row.started_by_user_id,
            attempts=row.claims,
            created_at=row.created_at,
            finished_at=row.finished_at,
            gpu_seconds=round(float(row.gpu_seconds), 1),
            cost_dollars=dollars_of(row.gpu_cost),
            stages=mark_waiting(stages[row.job_id], row.pause_reason),
            actions=actions_for(JobStatus(row.status), controls),
        )
        for row in rows
    ]


async def readable_run(
    connection: AsyncConnection, principal: Principal, project_id: uuid.UUID, job_id: uuid.UUID
) -> Any:
    row = (
        await connection.execute(
            run_query()
            .add_columns(projects.c.archived_at)
            .join(projects, projects.c.id == model_runs.c.project_id)
            .where(model_runs.c.job_id == job_id, model_runs.c.project_id == project_id)
        )
    ).one_or_none()
    if row is None:
        raise ModelRunNotFoundError
    await require_slide_reading(
        connection, principal, project_id, row.slide_id, ModelRunNotFoundError.title
    )
    if await ai_hidden_on(connection, principal, project_id, row.slide_id):
        raise ModelRunNotFoundError
    return row


async def require_run_reading(
    connection: AsyncConnection, principal: Principal, project_id: uuid.UUID, job_id: uuid.UUID
) -> None:
    await readable_run(connection, principal, project_id, job_id)


async def check_slides(
    connection: AsyncConnection, project_id: uuid.UUID, draft: ModelRunDraft
) -> None:
    found = set(
        await connection.scalars(
            select(slides.c.id).where(
                slides.c.project_id == project_id,
                slides.c.id.in_(draft.slide_ids),
                slides.c.deleted_at.is_(None),
            )
        )
    )
    if found != set(draft.slide_ids):
        raise SlideNotInProjectError
    if draft.task_id is None:
        return
    task = (
        await connection.execute(
            select(review_tasks.c.archived_at).where(
                review_tasks.c.id == draft.task_id, review_tasks.c.project_id == project_id
            )
        )
    ).one_or_none()
    if task is None:
        raise TaskNotInProjectError
    if task.archived_at is not None:
        raise TaskArchivedError
    in_task = set(
        await connection.scalars(
            select(review_task_slides.c.slide_id).where(
                review_task_slides.c.task_id == draft.task_id,
                review_task_slides.c.slide_id.in_(draft.slide_ids),
            )
        )
    )
    if in_task != set(draft.slide_ids):
        raise SlideNotInTaskError


async def check_selection(connection: AsyncConnection, scope: SelectionScope) -> None:
    if scope.geometry is None:
        return
    shape = json.dumps(scope.geometry.model_dump(mode="json"))
    valid = await connection.scalar(select(func.ST_IsValid(func.ST_GeomFromGeoJSON(shape))))
    if not valid:
        raise SelectionInvalidError


def result_set_draft(parameters: RunParameters) -> ResultSetDraft:
    detector = parameters.detector
    known = BY_NAME.get(detector.name)
    title = known.title if known is not None else detector.name
    classes: list[str] = list(TYPER_CLASSES) if detector.name in NUCLEI_DETECTORS else []
    return ResultSetDraft(
        name=f"{title} {detector.version}"[:120], model_version=detector.version, classes=classes
    )


def tumor_map_draft(model: str = TUMOR_MODEL) -> ResultSetDraft:
    entry = BY_NAME[model]
    name = f"{entry.title} {entry.version} map"
    region = region_map_of(model)
    classes = list(region.classes) if region is not None else [TUMOR_REGION]
    return ResultSetDraft(name=name, model_version=entry.version, classes=classes)


async def slide_folder_in(
    connection: AsyncConnection, project_id: uuid.UUID, slide_id: uuid.UUID
) -> str | None:
    found = (
        await connection.execute(
            select(slides.c.original_key).where(
                slides.c.id == slide_id,
                slides.c.project_id == project_id,
                slides.c.deleted_at.is_(None),
            )
        )
    ).one_or_none()
    if found is None:
        raise SlideNotInProjectError
    return None if found.original_key is None else folder_of(found.original_key)


async def slide_folders_in(
    connection: AsyncConnection, project_id: uuid.UUID, slide_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, str | None]:
    rows = await connection.execute(
        select(slides.c.id, slides.c.original_key).where(
            slides.c.id.in_(slide_ids),
            slides.c.project_id == project_id,
            slides.c.deleted_at.is_(None),
        )
    )
    found = {
        row.id: None if row.original_key is None else folder_of(row.original_key) for row in rows
    }
    if len(found) != len(slide_ids):
        raise SlideNotInProjectError
    return found


def check_tumor_run(draft: ModelRunDraft, parameters: RunParameters) -> None:
    name = parameters.detector.name
    version = TUMOR_VERSION if name == TUMOR_MODEL else REGION_MAPS[name].version
    if parameters.detector.version != version:
        raise ModelNotFoundError(f"{name} runs only {version}")
    if draft.scope.kind != "slide":
        raise TumorMapScopeError
    if parameters.typer is not None:
        raise TumorMapTyperError


def wake_pool_for(detector: str) -> Callable[[Pools], bool]:
    if detector in MAP_MODELS:
        return wake_tumor_map_pool
    return wake_nuclei_pool if latest_version(detector) is not None else wake_lab_model_pool


async def wake_pool_after_commit(connection: AsyncConnection, detector: str, pools: Pools) -> None:
    wake = wake_pool_for(detector)
    await run_after_commit(connection, wake, lambda: run_in_threadpool(wake, pools))


async def runs_by_jobs(connection: AsyncConnection, job_ids: list[uuid.UUID]) -> list[ModelRun]:
    rows = (
        await connection.execute(
            run_query()
            .where(model_runs.c.job_id.in_(job_ids))
            .order_by(model_runs.c.created_at, model_runs.c.job_id)
        )
    ).all()
    by_id = {row.job_id: row for row in rows}
    return await runs_of(connection, [by_id[job_id] for job_id in job_ids], True)


def started_by(principal: Principal) -> uuid.UUID | None:
    return principal.user_id if isinstance(principal, MemberPrincipal) else None


@router.post(
    "/{project_id}/model-runs",
    status_code=201,
    operation_id="startModelRuns",
    **require(Permission.RUN_MODELS, write=True),
)
async def start_model_runs(
    project_id: uuid.UUID,
    draft: ModelRunDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    probe: Annotated[WorkerProbe, Depends(probe_of)],
    pools: Annotated[Pools, Depends(gpu_pools_of)],
    store: Store,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> list[ModelRun]:
    project = await visible(connection, principal, project_id)
    await require_controlling(connection, principal, project_id, project.archived_at is not None)
    batch_id = batch_for(principal, project_id, idempotency_key)
    if earlier := await started_before(connection, batch_id, idempotency_key):
        return await runs_by_jobs(connection, earlier)
    await check_slides(connection, project_id, draft)
    if isinstance(draft.scope, SelectionScope):
        await check_selection(connection, draft.scope)
    parameters = await parameters_from(connection, principal, draft.parameters, project_id)
    await refuse_hidden(
        connection,
        {parameters.detector.name} | ({parameters.typer.name} if parameters.typer else set()),
    )
    for chosen in (parameters.detector, parameters.typer):
        if chosen is not None and serving_of(probe, chosen.name) is Serving.OFFLINE:
            raise ModelOfflineError(f"{chosen.name} has no worker answering right now")
    tumor = parameters.detector.name in MAP_MODELS
    if tumor:
        check_tumor_run(draft, parameters)
    settings = settings_from(draft, parameters)
    areas = draft.scope.tumor_areas if isinstance(draft.scope, SelectionScope) else None
    tumor_maps = await tumor_maps_for(
        connection, store, project.tenant_id, areas, draft.slide_ids, parameters.detector.name
    )
    actor = actor_of(principal)
    lab_model = latest_version(parameters.detector.name) is None
    result_draft = (
        tumor_map_draft(parameters.detector.name) if tumor else result_set_draft(parameters)
    )
    set_ids = [uuid.uuid4() for _ in draft.slide_ids]
    if tumor:
        folders = await slide_folders_in(connection, project_id, draft.slide_ids)
        job_ids = await enqueue_many(
            connection,
            TUMOR_PLAN,
            project.tenant_id,
            project_id,
            [
                TumorMapInput(
                    slide_id, set_id, folders[slide_id], parameters.detector.name
                ).described()
                for slide_id, set_id in zip(draft.slide_ids, set_ids, strict=True)
            ],
        )
    else:
        job_ids = await enqueue_many(
            connection,
            PLAN,
            project.tenant_id,
            project_id,
            [plan_input(slide_id, lab_model) for slide_id in draft.slide_ids],
        )
    await record_model_runs(
        connection,
        project.tenant_id,
        project_id,
        [
            QueuedModelRun(
                job_id,
                slide_id,
                settings if tumor_maps is None else on_tumor_map(settings, tumor_maps[slide_id]),
            )
            for job_id, slide_id in zip(job_ids, draft.slide_ids, strict=True)
        ],
        batch_id=batch_id,
        task_id=draft.task_id,
        started_by=started_by(principal),
    )
    new_sets = [
        NewResultSet(set_id, slide_id, job_id)
        for set_id, slide_id, job_id in zip(set_ids, draft.slide_ids, job_ids, strict=True)
    ]
    await insert_result_sets(
        connection,
        project.tenant_id,
        project_id,
        result_draft,
        ResultSource.RUN,
        started_by(principal),
        new_sets,
    )
    await record_entries(
        connection,
        actor,
        project.tenant_id,
        [
            entry
            for made in new_sets
            for entry in (
                Entry(
                    AuditAction.RESULT_SET_CREATED,
                    AuditTarget.RESULT_SET,
                    made.id,
                    created_details(made.slide_id, ResultSource.RUN, result_draft),
                ),
                Entry(
                    AuditAction.MODEL_RUN_STARTED,
                    AuditTarget.MODEL_RUN,
                    made.job_id,
                    {
                        "project_id": str(project_id),
                        "slide_id": str(made.slide_id),
                        "result_set_id": str(made.id),
                        "batch_id": str(batch_id),
                        "task_id": str(draft.task_id) if draft.task_id else None,
                        "scope": draft.scope.kind,
                        "detector": f"{settings.detector}@{settings.detector_version}",
                        "typer": (
                            f"{settings.typer}@{settings.typer_version}" if settings.typer else None
                        ),
                        "test_time_views": settings.test_time_views,
                        "ordering": settings.ordering.value,
                        "tier": settings.tier.value if settings.tier else None,
                    },
                ),
            )
        ],
    )
    if draft.name is not None:
        await save_name(connection, principal, project.tenant_id, project_id, batch_id, draft.name)
    await wake_pool_after_commit(connection, parameters.detector.name, pools)
    return await runs_by_jobs(connection, job_ids)


@router.get(
    "/{project_id}/model-runs",
    operation_id="listModelRuns",
    **require(Permission.SEE_SLIDES),
)
async def list_model_runs(
    project_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    status: Annotated[list[JobStatus] | None, Query()] = None,
    slide_id: uuid.UUID | None = None,
    batch_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LISTED)] = 50,
) -> list[ModelRun]:
    project = await visible(connection, principal, project_id)
    filters: list[ColumnElement[bool]] = [
        model_runs.c.project_id == project_id,
        readable_slide(principal, model_runs.c.project_id, model_runs.c.slide_id),
        ~ai_hidden(principal, model_runs.c.project_id, model_runs.c.slide_id),
    ]
    if status:
        filters.append(jobs.c.status.in_(status))
    if slide_id is not None:
        filters.append(model_runs.c.slide_id == slide_id)
    if batch_id is not None:
        filters.append(model_runs.c.batch_id == batch_id)
    if task_id is not None:
        filters.append(model_runs.c.task_id == task_id)
    rows = (
        await connection.execute(
            run_query()
            .where(*filters)
            .order_by(model_runs.c.created_at.desc(), model_runs.c.job_id)
            .limit(limit)
        )
    ).all()
    controls = project.archived_at is None and await may_control(connection, principal, project_id)
    return await runs_of(connection, rows, controls)


@router.get(
    "/{project_id}/model-runs/{run_id}",
    operation_id="getModelRun",
    **require(Permission.SEE_SLIDES),
)
async def get_model_run(
    project_id: uuid.UUID,
    run_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> ModelRun:
    row = await readable_run(connection, principal, project_id, run_id)
    controls = row.archived_at is None and await may_control(connection, principal, project_id)
    return (await runs_of(connection, [row], controls))[0]


async def check_lab_still_connected(
    connection: AsyncConnection, detector: str, version: str
) -> None:
    if latest_version(detector) is not None:
        return
    if await saved_lab_model(connection, detector, version) is None:
        raise LabModelChangedError


async def reopen_failed_set(connection: AsyncConnection, principal: Principal, row: Any) -> None:
    failed = (
        await connection.execute(
            select(result_sets.c.id, result_sets.c.name, result_sets.c.model_version).where(
                result_sets.c.job_id == row.job_id,
                result_sets.c.status == ResultStatus.FAILED,
                result_sets.c.deleted_at.is_(None),
            )
        )
    ).one_or_none()
    if failed is None:
        return
    classes = await connection.scalars(
        select(result_set_classes.c.source_name)
        .where(result_set_classes.c.result_set_id == failed.id)
        .order_by(result_set_classes.c.position)
    )
    await connection.execute(
        update(result_sets).where(result_sets.c.id == failed.id).values(deleted_at=func.now())
    )
    await record(
        connection,
        actor_of(principal),
        AuditAction.RESULT_SET_DELETED,
        AuditTarget.RESULT_SET,
        failed.id,
        tenant_id=row.tenant_id,
        details={"slide_id": str(row.slide_id), "run_id": str(row.job_id), "reopened": True},
    )
    reopened = await insert_result_set(
        connection,
        row.tenant_id,
        SimpleNamespace(id=row.slide_id, project_id=row.project_id),
        ResultSetDraft(name=failed.name, model_version=failed.model_version, classes=list(classes)),
        ResultSource.RUN,
        actor_of(principal),
        started_by(principal),
        row.job_id,
    )
    if row.detector in MAP_MODELS:
        await connection.execute(
            update(jobs)
            .where(jobs.c.id == row.job_id)
            .values(
                input=jobs.c.input.op("||")(func.jsonb_build_object("result_set_id", str(reopened)))
            )
        )


async def control_run(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    run_id: uuid.UUID,
    control: JobControl,
    pools: Pools | None = None,
) -> ModelRun:
    row = await readable_run(connection, principal, project_id, run_id)
    await require_controlling(connection, principal, project_id, row.archived_at is not None)
    if control is not JobControl.CANCEL:
        await check_lab_still_connected(connection, row.detector, row.detector_version)
    moved = await move(connection, run_id, control)
    if moved is None:
        raise ModelRunNotFoundError
    if moved.after is None:
        raise REFUSALS[control](f"The run is {moved.before}")
    if control is not JobControl.CANCEL:
        await reopen_failed_set(connection, principal, row)
    await record(
        connection,
        actor_of(principal),
        ACTIONS[control],
        AuditTarget.MODEL_RUN,
        run_id,
        tenant_id=row.tenant_id,
        details={
            "project_id": str(project_id),
            "slide_id": str(row.slide_id),
            "from": moved.before.value,
            "to": moved.after.value,
        },
    )
    if pools is not None:
        await wake_pool_after_commit(connection, row.detector, pools)
    fresh = (await connection.execute(run_query().where(model_runs.c.job_id == run_id))).one()
    return (await runs_of(connection, [fresh], True))[0]


@router.post(
    "/{project_id}/model-runs/{run_id}/cancel",
    operation_id="cancelModelRun",
    **require(Permission.RUN_MODELS, write=True),
)
async def cancel_model_run(
    project_id: uuid.UUID,
    run_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> ModelRun:
    return await control_run(connection, principal, project_id, run_id, JobControl.CANCEL)


@router.post(
    "/{project_id}/model-runs/{run_id}/resume",
    operation_id="resumeModelRun",
    **require(Permission.RUN_MODELS, write=True),
)
async def resume_model_run(
    project_id: uuid.UUID,
    run_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    pools: Annotated[Pools, Depends(gpu_pools_of)],
) -> ModelRun:
    return await control_run(connection, principal, project_id, run_id, JobControl.RESUME, pools)


@router.post(
    "/{project_id}/model-runs/{run_id}/retry",
    operation_id="retryModelRun",
    **require(Permission.RUN_MODELS, write=True),
)
async def retry_model_run(
    project_id: uuid.UUID,
    run_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    pools: Annotated[Pools, Depends(gpu_pools_of)],
) -> ModelRun:
    return await control_run(connection, principal, project_id, run_id, JobControl.RETRY, pools)


class ModelRunMove(BaseModel):
    model_config = ConfigDict(extra="forbid")

    server: Literal["Parfocal GPU"]


class LabModelCannotMoveError(ConflictError):
    code = "lab-model-cannot-move"
    title = "A lab model runs only on its own server, so its run cannot move to the Parfocal GPU"


class ModelRunNotMovableError(ConflictError):
    code = "model-run-not-movable"
    title = "Only a paused run can move to the Parfocal GPU"


@router.post(
    "/{project_id}/model-runs/{run_id}/move",
    operation_id="moveModelRun",
    **require(Permission.RUN_MODELS, write=True),
)
async def move_model_run(
    project_id: uuid.UUID,
    run_id: uuid.UUID,
    change: ModelRunMove,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    pools: Annotated[Pools, Depends(gpu_pools_of)],
) -> ModelRun:
    row = await readable_run(connection, principal, project_id, run_id)
    await require_controlling(connection, principal, project_id, row.archived_at is not None)
    if latest_version(row.detector) is None:
        raise LabModelCannotMoveError
    if JobStatus(row.status) is not JobStatus.PAUSED:
        raise ModelRunNotMovableError(f"The run is {row.status}")
    return await control_run(connection, principal, project_id, run_id, JobControl.RESUME, pools)


def first_start() -> Any:
    return (
        select(func.min(job_steps.c.started_at))
        .where(job_steps.c.job_id == jobs.c.id)
        .scalar_subquery()
    )


def samples_of(model: CatalogueModel) -> ColumnElement[bool]:
    if model.name == TUMOR_MODEL:
        return stage_throughput.c.kind == TUMOR_MAP
    if model.name in REGION_MAPS:
        return false()
    whole_slides = select(model_runs.c.job_id).where(model_runs.c.scope_kind == RunScopeKind.SLIDE)
    return (
        (stage_throughput.c.kind == MODEL_RUN)
        & (stage_throughput.c.model == model.name)
        & (stage_throughput.c.model_version == model.version)
        & stage_throughput.c.job_id.in_(whole_slides)
    )


async def measured_seconds(connection: AsyncConnection, model: CatalogueModel) -> list[float]:
    seconds = func.sum(stage_throughput.c.seconds)
    rows = await connection.scalars(
        select(seconds)
        .select_from(stage_throughput.join(jobs, jobs.c.id == stage_throughput.c.job_id))
        .where(jobs.c.status == JobStatus.DONE, samples_of(model))
        .group_by(stage_throughput.c.job_id)
        .order_by(func.max(stage_throughput.c.finished_at).desc())
        .limit(LAST_SAMPLES)
    )
    return [float(value) for value in rows if value > 0]


async def measured_start_minutes(connection: AsyncConnection) -> int:
    wait = first_start() - jobs.c.created_at
    waited: ColumnElement[Any] = func.extract("epoch", wait).cast(Numeric)
    rows = await connection.scalars(
        select(waited)
        .select_from(jobs.join(model_runs, model_runs.c.job_id == jobs.c.id))
        .where(
            jobs.c.status == JobStatus.DONE,
            model_runs.c.detector.in_(NUCLEI_DETECTORS),
            waited.is_not(None),
        )
        .order_by(jobs.c.created_at.desc())
        .limit(LAST_SAMPLES)
    )
    seconds = [float(value) for value in rows if value >= 0]
    return math.ceil(statistics.median(seconds) / 60) if seconds else 0


async def runs_ahead(connection: AsyncConnection) -> list[QueuedRun]:
    started = first_start()
    rows = await connection.execute(
        select(model_runs.c.detector, jobs.c.status, started.label("started_at"))
        .join(jobs, jobs.c.id == model_runs.c.job_id)
        .where(jobs.c.status.in_([JobStatus.QUEUED, JobStatus.RUNNING]))
    )
    return [
        QueuedRun(row.detector, row.started_at if row.status == JobStatus.RUNNING else None)
        for row in rows
    ]


SHARED_QUEUE_MINUTES = text("SELECT parfocal_shared_queue_minutes(CAST(:minutes AS jsonb))")


async def shared_queue_minutes(connection: AsyncConnection, minutes: Mapping[str, int]) -> float:
    value = await connection.scalar(SHARED_QUEUE_MINUTES, {"minutes": json.dumps(dict(minutes))})
    return float(value or 0.0)


@router.get(
    "/{project_id}/models",
    operation_id="listProjectModels",
    **require(Permission.SEE_SLIDES),
)
async def list_project_models(
    project_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    probe: Annotated[WorkerProbe, Depends(probe_of)],
) -> list[ProjectModel]:
    await visible(connection, principal, project_id)
    async with shared_reads(connection) as reads:
        measured = {m.name: reads.start(measured_seconds(reads.connection, m)) for m in CATALOGUE}
        waiting = reads.start(runs_ahead(reads.connection))
        started = reads.start(measured_start_minutes(reads.connection))
        kept_back = reads.start(hidden_names(reads.connection))
    rates = {
        model.name: throughput(measured[model.name].result(), model.nominal_minutes)
        for model in CATALOGUE
    }
    minutes = {name: rate.minutes_per_slide for name, rate in rates.items()}
    shared = await shared_queue_minutes(connection, minutes)
    ahead, start, hidden = waiting.result(), started.result(), kept_back.result()
    now = datetime.now(UTC)
    return [
        ProjectModel(
            id=model.name,
            name=model.name,
            version=model.version,
            title=model.title,
            description=model.description,
            makes=list(model.makes),
            minutes_per_slide=rates[model.name].minutes_per_slide,
            measured=rates[model.name].measured,
            host=ModelHost.PARFOCAL,
            server=PARFOCAL_SERVER,
            runs_ahead=len(ahead),
            queue_minutes=queue_minutes(ahead, minutes, minutes[model.name], now, shared),
            start_minutes=start if model.name in NUCLEI_DETECTORS else 0,
            seconds_per_mm2=model.projected_seconds_per_mm2,
            latency_ms=None,
            serving=serving_of(probe, model.name)
            if model.name in SERVED_DETECTORS
            else Serving.NOT_SERVED,
            outputs=outputs_of(model.name),
            licence=model.licence,
            tissue=model.tissue,
        )
        for model in CATALOGUE
        if model.name not in hidden
    ]
