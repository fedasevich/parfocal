import csv
import io
import uuid
from typing import Annotated, Any, cast

from fastapi import APIRouter
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction
from parfocal_api.context import CurrentPrincipal, Store, TenantConnection
from parfocal_api.csv_safe import cell_safe
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal
from parfocal_api.problems import BadRequestError, ConflictError
from parfocal_api.result_pairing import (
    NotAResultUploadError,
    ResultAlreadyImportedError,
    ResultImportEndedError,
    ResultImportStartedError,
)
from parfocal_api.result_sets import require_uploading
from parfocal_api.tables import UploadStatus, jobs, project_classes, projects, uploads
from parfocal_api.taxonomy import (
    ClassMapping,
    MappingChange,
    UnknownClassError,
    remember_class_mappings,
)
from parfocal_api.uploads import (
    UploadId,
    UploadNotFoundError,
    UploadState,
    audit,
    created_by,
    state_of,
)
from parfocal_common.jobs import JobStatus
from parfocal_common.result_imports import (
    CHECK_PROBLEMS,
    CheckProblem,
    ScoreDefault,
    UploadKind,
    ValueScale,
    enqueue_result_import,
)

router = APIRouter(prefix="/api/uploads", tags=["uploads"])

REPORT_NAME = "import-problems.csv"


class HeatmapGuess(BaseModel):
    level: int | None
    downsample: float
    mpp: float | None
    tissue_share: float | None

    @classmethod
    def stored(cls, raw: Any) -> HeatmapGuess | None:
        if not isinstance(raw, dict):
            return None
        found = cast("dict[str, Any]", raw)
        return cls(
            level=found.get("level"),
            downsample=found["downsample"],
            mpp=found.get("mpp"),
            tissue_share=found.get("tissue_share"),
        )


class ValueScaleReading(BaseModel):
    scale: ValueScale
    example: float | None
    out_of_range: int
    places: list[str]


class ValueScaleQuestion(BaseModel):
    place: str
    value: float
    readings: list[ValueScaleReading]


class ImportProblem(BaseModel):
    code: str
    message: str
    count: int
    places: list[str]
    names: list[str]
    guess: HeatmapGuess | None
    guesses: list[HeatmapGuess]
    scale_question: ValueScaleQuestion | None


class ImportCheck(BaseModel):
    upload_id: uuid.UUID
    readable: int | None
    problems: list[ImportProblem]


class ImportChoices(BaseModel):
    score_default: ScoreDefault = ScoreDefault.NONE
    score_scale: ValueScale | None = None
    probability_scale: ValueScale | None = None
    unclassified_class_id: uuid.UUID | None = None
    heatmap_level: Annotated[int, Field(ge=0, le=40)] | None = None
    class_mappings: Annotated[list[ClassMapping], Field(max_length=200)] = Field(
        default_factory=list[ClassMapping]
    )


class UnknownHeatmapLevelError(BadRequestError):
    code = "unknown-heatmap-level"
    title = "This heatmap has no scale guess at that level"


class ValueScaleNeededError(BadRequestError):
    code = "value-scale-needed"
    title = "Some values are outside 0 to 1. Say if they are percent or run from 0 to 1"


class ValueScaleNotAskedError(BadRequestError):
    code = "value-scale-not-asked"
    title = "These values already run from 0 to 1, so they take no other reading"


class NothingToChooseError(ConflictError):
    code = "result-has-no-problems"
    title = "This result has no problems waiting for a choice"


async def own_upload(
    connection: AsyncConnection, principal: Principal, upload_id: uuid.UUID
) -> Any:
    row = (
        await connection.execute(
            select(uploads).where(uploads.c.id == upload_id, created_by(principal))
        )
    ).one_or_none()
    if row is None:
        raise UploadNotFoundError
    return row


async def own_result(
    connection: AsyncConnection, principal: Principal, upload_id: uuid.UUID
) -> Any:
    row = (
        await connection.execute(
            select(uploads, projects.c.archived_at)
            .join(projects, projects.c.id == uploads.c.project_id)
            .where(uploads.c.id == upload_id, created_by(principal))
            .with_for_update(of=uploads)
        )
    ).one_or_none()
    if row is None:
        raise UploadNotFoundError
    if row.kind != UploadKind.RESULT:
        raise NotAResultUploadError
    return row


def problems_of(row: Any) -> ImportCheck:
    stored = cast("dict[str, Any]", row.import_problems or {})
    found = cast("list[dict[str, Any]]", stored.get("problems") or [])
    return ImportCheck(
        upload_id=row.id,
        readable=stored.get("readable"),
        problems=[
            ImportProblem(
                code=item["code"],
                message=CHECK_PROBLEMS.get(item["code"], item["code"]),
                count=item.get("count", 0),
                places=item.get("places") or [],
                names=item.get("names") or [],
                guess=HeatmapGuess.stored(item.get("guess")),
                guesses=[
                    guess
                    for raw in cast("list[Any]", item.get("guesses") or [])
                    if (guess := HeatmapGuess.stored(raw)) is not None
                ],
                scale_question=item.get("scale_question"),
            )
            for item in found
        ],
    )


@router.get(
    "/{upload_id}/problems",
    operation_id="getImportProblems",
    **require(Permission.UPLOAD_SLIDES),
)
async def get_import_problems(
    upload_id: UploadId, principal: CurrentPrincipal, connection: TenantConnection
) -> ImportCheck:
    return problems_of(await own_upload(connection, principal, upload_id))


READ_AS = {ValueScale.PERCENT: "percent", ValueScale.UNIT: "0 to 1"}


def scale_rows(
    upload_id: uuid.UUID, item: ImportProblem, question: ValueScaleQuestion
) -> list[list[str]]:
    rows: list[list[str]] = []
    for reading in question.readings:
        message = f"Out of range when read as {READ_AS[reading.scale]}."
        more = reading.out_of_range - len(reading.places)
        places = [*reading.places, *([f"and {more} more"] if more > 0 else [])]
        rows += [[str(upload_id), item.code, cell_safe(place), message] for place in places]
    return rows


@router.get(
    "/{upload_id}/problems/report",
    operation_id="downloadImportProblems",
    response_class=Response,
    responses={
        200: {
            "description": "Every problem and where it is, as CSV",
            "content": {"text/csv": {"schema": {"type": "string"}}},
        }
    },
    **require(Permission.UPLOAD_SLIDES),
)
async def download_import_problems(
    upload_id: UploadId, principal: CurrentPrincipal, connection: TenantConnection
) -> Response:
    check = problems_of(await own_upload(connection, principal, upload_id))
    text = io.StringIO()
    writer = csv.writer(text)
    writer.writerow(["upload", "problem", "place", "message"])
    for item in check.problems:
        if item.scale_question is not None:
            writer.writerows(scale_rows(check.upload_id, item, item.scale_question))
            continue
        places = item.places or item.names or [""]
        writer.writerows(
            [check.upload_id, item.code, cell_safe(str(place)), cell_safe(item.message)]
            for place in places
        )
        if item.places and item.count > len(item.places):
            more = f"and {item.count - len(item.places)} more"
            writer.writerow([check.upload_id, item.code, more, cell_safe(item.message)])
    return Response(
        content=text.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{REPORT_NAME}"'},
    )


async def waiting_for_choices(connection: AsyncConnection, row: Any) -> None:
    if row.status != UploadStatus.COMPLETED:
        raise ResultImportEndedError
    if row.result_set_id is not None:
        raise ResultAlreadyImportedError
    status = await connection.scalar(select(jobs.c.status).where(jobs.c.id == row.job_id))
    if status in {JobStatus.FAILED, JobStatus.CANCELLING, JobStatus.CANCELLED}:
        raise ResultImportEndedError
    if row.import_choices is not None or status in {JobStatus.QUEUED, JobStatus.RUNNING}:
        raise ResultImportStartedError
    if row.import_problems is None:
        raise NothingToChooseError


async def project_class(
    connection: AsyncConnection, project_id: uuid.UUID, class_id: uuid.UUID | None
) -> None:
    if class_id is None:
        return
    found = await connection.scalar(
        select(project_classes.c.id).where(
            project_classes.c.id == class_id, project_classes.c.project_id == project_id
        )
    )
    if found is None:
        raise UnknownClassError


def require_offered_level(row: Any, level: int | None) -> None:
    if level is None:
        return
    offered = {guess.level for item in problems_of(row).problems for guess in item.guesses}
    if level not in offered:
        raise UnknownHeatmapLevelError


def require_asked_scales(row: Any, choices: ImportChoices) -> None:
    asked = {item.code for item in problems_of(row).problems}
    for code, picked in (
        (CheckProblem.SCORE_SCALE, choices.score_scale),
        (CheckProblem.PROBABILITY_SCALE, choices.probability_scale),
    ):
        if code in asked and picked is None:
            raise ValueScaleNeededError
        if code not in asked and picked is not None:
            raise ValueScaleNotAskedError


@router.put(
    "/{upload_id}/import-choices",
    operation_id="chooseHowToImport",
    **require(Permission.UPLOAD_SLIDES, write=True),
)
async def choose_how_to_import(
    upload_id: UploadId,
    choices: ImportChoices,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> UploadState:
    row = await own_result(connection, principal, upload_id)
    await require_uploading(connection, principal, row.project_id, row.archived_at is not None)
    await waiting_for_choices(connection, row)
    await project_class(connection, row.project_id, choices.unclassified_class_id)
    require_offered_level(row, choices.heatmap_level)
    require_asked_scales(row, choices)
    if choices.class_mappings:
        await remember_class_mappings(
            row.project_id, MappingChange(mappings=choices.class_mappings), principal, connection
        )
    job_id = await enqueue_result_import(connection, row.tenant_id, row.project_id, row.id)
    await connection.execute(
        update(uploads)
        .where(uploads.c.id == row.id)
        .values(
            job_id=job_id,
            import_choices=choices.model_dump(mode="json", exclude={"class_mappings"}),
        )
    )
    current = (await connection.execute(select(uploads).where(uploads.c.id == row.id))).one()
    return await state_of(connection, current)


@router.post(
    "/{upload_id}/leave-out",
    operation_id="leaveResultOut",
    **require(Permission.UPLOAD_SLIDES, write=True),
)
async def leave_result_out(
    upload_id: UploadId,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    store: Store,
) -> UploadState:
    row = await own_result(connection, principal, upload_id)
    await require_uploading(connection, principal, row.project_id, row.archived_at is not None)
    if row.status != UploadStatus.COMPLETED:
        raise ResultImportEndedError
    if row.result_set_id is not None:
        raise ResultAlreadyImportedError
    if row.job_id is not None:
        await waiting_for_choices(connection, row)
    await connection.execute(
        update(uploads)
        .where(uploads.c.id == row.id)
        .values(status=UploadStatus.ABORTED, job_id=None, closed_at=func.now())
    )
    await store.delete_object(row.object_key)
    await audit(connection, principal, AuditAction.UPLOAD_ABORTED, row)
    current = (await connection.execute(select(uploads).where(uploads.c.id == row.id))).one()
    return await state_of(connection, current)
