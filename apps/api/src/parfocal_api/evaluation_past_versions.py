import uuid
from dataclasses import replace
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Query
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.evaluation import COUNTING_RULES, Evaluation, EvaluationHiddenError
from parfocal_api.evaluation_documents import docx_of, html_of
from parfocal_api.evaluation_exports import (
    ExportKind,
    Version,
    attachment,
    changes_since,
    paper_report,
    task_pdf,
)
from parfocal_api.evaluation_paper import paper_of
from parfocal_api.evaluation_paper_inputs import paper_inputs
from parfocal_api.evaluation_snapshot import counts_as_changes_of, queue_of, report_of
from parfocal_api.evaluation_versions import (
    as_change,
    changes_of,
    labels_of,
    last_signed,
    stored_evaluation,
    version_row,
    versions_of,
)
from parfocal_api.locales import DEFAULT_LOCALE, Locale
from parfocal_api.permissions import Permission, require
from parfocal_api.reader_zone import zone_of
from parfocal_api.review_order import Results
from parfocal_api.review_tasks import readable_task
from parfocal_api.task_kinds import review_only
from parfocal_common.report_blocks import BLOCKS, ReportFormat


class VersionExportKind(StrEnum):
    PDF = ExportKind.PDF.value
    DOCX = ExportKind.DOCX.value
    HTML = ExportKind.HTML.value


class EvaluationVersionEntry(BaseModel):
    version: int
    reason: str
    started_at: datetime
    started_by_user_id: uuid.UUID | None
    signed_at: datetime | None
    signed_by_user_id: uuid.UUID | None
    checksum: str | None
    signed: bool
    latest: bool
    newest_rules: int = COUNTING_RULES


router = APIRouter(prefix="/api/review-tasks/{task_id}/evaluation-versions", tags=["review-tasks"])


def entry_of(row: Any, latest: int | None) -> EvaluationVersionEntry:
    return EvaluationVersionEntry(
        version=row.number,
        reason=row.reason or "",
        started_at=row.started_at,
        started_by_user_id=row.started_by_user_id,
        signed_at=row.signed_at,
        signed_by_user_id=row.signed_by_user_id,
        checksum=row.checksum,
        signed=row.signed_at is not None,
        latest=row.number == latest,
    )


async def readable_review(connection: AsyncConnection, principal: Any, task_id: uuid.UUID) -> Any:
    task, whole = await readable_task(connection, principal, task_id)
    review_only(task.kind)
    if not whole:
        raise EvaluationHiddenError
    return task


@router.get("", operation_id="listEvaluationVersions", **require(Permission.SEE_SLIDES))
async def list_evaluation_versions(
    task_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> list[EvaluationVersionEntry]:
    await readable_review(connection, principal, task_id)
    versions = await versions_of(connection, task_id)
    signed = last_signed(versions)
    latest = signed.number if signed else None
    return [entry_of(row, latest) for row in reversed(versions)]


@router.get("/{version}", operation_id="getEvaluationVersion", **require(Permission.SEE_SLIDES))
async def get_evaluation_version(
    task_id: uuid.UUID, version: int, principal: CurrentPrincipal, connection: TenantConnection
) -> Evaluation:
    await readable_review(connection, principal, task_id)
    return stored_evaluation(await version_row(connection, task_id, version))


async def version_inputs(
    connection: AsyncConnection,
    principal: Any,
    task: Any,
    results: Results,
    row: Any,
    zone: ZoneInfo | None,
) -> Any:
    inputs = await paper_inputs(
        connection, principal, task, results, stored_evaluation(row), row.checksum, zone
    )
    blocks = tuple(BLOCKS.validate_python(row.blocks)) if row.blocks is not None else inputs.blocks
    shape = ReportFormat.model_validate(row.format) if row.format is not None else inputs.format
    logged = await changes_of(connection, task.id, row.number)
    labels = await labels_of(connection, {change.slide_id for change in logged})
    changes = [as_change(change, labels) for change in logged]
    snapshot = row.snapshot
    report = (report_of(snapshot) if snapshot else inputs.report).model_copy(
        update={
            "version": row.number,
            "signed_at": row.signed_at,
            "signed_by_user_id": row.signed_by_user_id,
            "changes": changes,
        }
    )
    if snapshot:
        inputs = replace(
            inputs,
            queue=queue_of(snapshot),
            counts_as_changes=counts_as_changes_of(snapshot),
        )
    return replace(inputs, report=report, blocks=blocks, format=shape, changes=changes)


@router.get(
    "/{version}/exports/{kind}",
    operation_id="exportEvaluationVersion",
    response_class=Response,
    **require(Permission.SEE_SLIDES),
)
async def export_evaluation_version(
    task_id: uuid.UUID,
    version: int,
    kind: VersionExportKind,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
    locale: Locale = DEFAULT_LOCALE,
    zone: Annotated[str | None, Query(max_length=64)] = None,
) -> Response:
    task = await readable_review(connection, principal, task_id)
    row = await version_row(connection, task_id, version)
    inputs = await version_inputs(connection, principal, task, results, row, zone_of(zone))
    stamp = Version(
        number=row.number,
        checksum=row.checksum,
        signed_at=row.signed_at,
        changes=await changes_since(connection, task_id, row.number),
    )
    export = ExportKind(kind.value)
    paper = paper_of(inputs)
    content: str | bytes
    match export:
        case ExportKind.PDF:
            content = await task_pdf(
                principal, task, paper_report(paper, inputs.format, locale), stamp
            )
        case ExportKind.DOCX:
            content = docx_of(paper, inputs.format, stamp.signed_at)
        case _:
            content = html_of(paper, inputs.format)
    return attachment(export, content, stamp)
