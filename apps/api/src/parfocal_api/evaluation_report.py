import statistics
import uuid
from datetime import date, datetime
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.drawn_wording import drawn_only, drawn_text
from parfocal_api.evaluation import EvaluationHiddenError, ai_objects, class_names
from parfocal_api.evaluation_exports import as_signed, signed_layout
from parfocal_api.evaluation_versions import (
    EvaluationChange,
    as_change,
    changes_of,
    labels_of,
    last_signed,
    open_draft,
    result_set_of,
    reviewers_of,
    versions_of,
)
from parfocal_api.first_read_changes import FirstReadChange, first_read_changes
from parfocal_api.my_work import ProjectRef
from parfocal_api.opinion_forms import form_of
from parfocal_api.permissions import Permission, require
from parfocal_api.problems import NotFoundError
from parfocal_api.projects import code_of
from parfocal_api.review_order import Results
from parfocal_api.review_tasks import code_of as task_code_of
from parfocal_api.review_tasks import readable_task
from parfocal_api.study_templates import BUILT_INS, template_at
from parfocal_api.tables import (
    BuiltInTemplate,
    DecisionValue,
    adjudications,
    annotations,
    opinions,
    projects,
    review_assignments,
    review_decisions,
    review_edits,
    review_skips,
    review_task_slides,
    slides,
    tenants,
)
from parfocal_api.task_kinds import review_only
from parfocal_common import evaluation as engine
from parfocal_common.object_ids import Letter, ObjectId
from parfocal_common.report_blocks import ReportBlocks, ReportFormat

WORST_ROWS = 100
LETTERS = {"region": Letter.REGION, "cell": Letter.CELL}
DOWNLOAD_LABELS = {
    "pdf": "PDF, this layout",
    "docx": "Word, this layout, editable",
    "html": "Web page, this layout",
    "decisions": "Decisions per object, CSV",
    "objects": "Objects with full IDs, CSV",
    "geojson": "Reviewed annotations, GeoJSON",
    "json": "Reviewed annotations, JSON",
    "first-reads": "First reads and aided answers, CSV",
}


class EvaluationReportLab(BaseModel):
    name: str
    short: str


class EvaluationReportTemplate(BaseModel):
    id: str
    name: str
    version: int
    latest_version: int
    retired_on: date | None
    blocks: ReportBlocks
    format: ReportFormat


class EvaluationReportDownload(BaseModel):
    key: str
    label: str


class EvaluationReportConfusion(BaseModel):
    classes: list[str]
    counts: list[list[int]]


class EvaluationReportAnswer(BaseModel):
    user_id: uuid.UUID
    raw: DecisionValue


class EvaluationReportWorst(BaseModel):
    object: str
    what: str
    answers: list[EvaluationReportAnswer]


class EvaluationReportSlide(BaseModel):
    slide_id: uuid.UUID
    label: str
    objects: int
    disagreements: int
    review_ms: int | None = None


class EvaluationReport(BaseModel):
    task_id: uuid.UUID
    task_code: str
    round_name: str
    model: str
    project: ProjectRef
    lab: EvaluationReportLab
    slides: int
    objects: int
    reviewer_ids: list[uuid.UUID]
    adjudicators: int
    version: int
    signed_at: datetime | None
    signed_by_user_id: uuid.UUID | None
    template: EvaluationReportTemplate
    formats: list[EvaluationReportDownload]
    confusion: EvaluationReportConfusion
    worst: list[EvaluationReportWorst]
    slide_rows: list[EvaluationReportSlide] = []
    opinion_question: str
    changes: list[EvaluationChange]
    first_read_changes: list[FirstReadChange] = []


router = APIRouter(tags=["review-tasks"])


def short_of(name: str) -> str:
    return "".join(word[0] for word in name.split() if word[:1].isalnum())[:3].upper()


def confusion_of(objects: list[engine.AiObject]) -> EvaluationReportConfusion:
    pairs: list[tuple[str, str]] = []
    for item in objects:
        if item.kind != "cell":
            continue
        match engine.consensus(item):
            case engine.Consensus.AGREE:
                pairs.append((item.class_name, item.class_name))
            case engine.Consensus.DISAGREE if (other := engine.retyped_to(item)) is not None:
                pairs.append((item.class_name, other))
            case _:
                pass
    classes = sorted({name for pair in pairs for name in pair})
    counts = [[0] * len(classes) for _ in classes]
    for ai, agreed in pairs:
        counts[classes.index(ai)][classes.index(agreed)] += 1
    return EvaluationReportConfusion(classes=classes, counts=counts)


def worst_of(objects: list[engine.AiObject]) -> list[EvaluationReportWorst]:
    decided = [item for item in objects if item.decisions]

    def count(item: engine.AiObject, value: str) -> int:
        return sum(given.value == value for given in item.decisions.values())

    ranked = sorted(
        decided,
        key=lambda item: (
            -count(item, engine.DISAGREE),
            -count(item, engine.UNSURE),
            item.slide,
            item.kind,
            item.number,
        ),
    )
    return [
        EvaluationReportWorst(
            object=ObjectId(LETTERS[item.kind], item.number).text(ascii=True),
            what=f"{item.class_name[:1].upper()}{item.class_name[1:]} {item.kind}",
            answers=[
                EvaluationReportAnswer(user_id=uuid.UUID(user_id), raw=DecisionValue(given.value))
                for user_id, given in sorted(item.decisions.items())
            ],
        )
        for item in ranked[:WORST_ROWS]
        if item.kind in LETTERS
    ]


async def template_facts(
    connection: AsyncConnection, task: Any
) -> tuple[str, str, int, int, date | None]:
    if task.study_template_id is None:
        built_in = BUILT_INS[BuiltInTemplate.DETECTION]
        return BuiltInTemplate.DETECTION.value, built_in.name, 1, 1, None
    used = await template_at(connection, task.study_template_id, task.study_template_version)
    latest = await template_at(connection, task.study_template_id)
    retired = used.retired_at.date() if used.retired_at else None
    return str(used.id), used.name, used.version, latest.version, retired


async def opinion_question_of(connection: AsyncConnection, task: Any) -> str:
    try:
        form = await form_of(connection, task.project_id, task.opinion_form_version)
    except NotFoundError:
        return ""
    if not form.questions:
        return ""
    label = form.questions[0].label
    return drawn_text(label) if await drawn_only(connection, task.id) else label


async def slide_durations_of(
    connection: AsyncConnection, task_id: uuid.UUID
) -> dict[uuid.UUID, int]:
    work = (
        select(
            review_decisions.c.slide_id,
            review_decisions.c.user_id,
            review_decisions.c.created_at,
            review_decisions.c.updated_at,
        )
        .where(review_decisions.c.task_id == task_id)
        .union_all(
            select(
                review_edits.c.slide_id,
                review_edits.c.user_id,
                review_edits.c.created_at,
                review_edits.c.updated_at,
            ).where(review_edits.c.task_id == task_id),
            select(
                review_skips.c.slide_id,
                review_skips.c.user_id,
                review_skips.c.created_at,
                review_skips.c.updated_at,
            ).where(review_skips.c.task_id == task_id),
            select(
                annotations.c.slide_id,
                annotations.c.created_by_user_id.label("user_id"),
                annotations.c.created_at,
                annotations.c.updated_at,
            ).where(
                annotations.c.task_id == task_id,
                annotations.c.deleted_at.is_(None),
                annotations.c.created_by_user_id.is_not(None),
            ),
            select(
                opinions.c.slide_id,
                opinions.c.user_id,
                opinions.c.created_at,
                opinions.c.updated_at,
            ).where(opinions.c.task_id == task_id),
        )
        .subquery()
    )
    spans = {
        (row.slide_id, row.user_id): (row.first_at, row.last_at)
        for row in await connection.execute(
            select(
                work.c.slide_id,
                work.c.user_id,
                func.min(work.c.created_at).label("first_at"),
                func.max(work.c.updated_at).label("last_at"),
            ).group_by(work.c.slide_id, work.c.user_id)
        )
    }
    by_slide: dict[uuid.UUID, list[int]] = {}
    for row in await connection.execute(
        select(
            review_assignments.c.slide_id,
            review_assignments.c.user_id,
            review_assignments.c.assigned_at,
            review_assignments.c.first_read_at,
            review_assignments.c.submitted_at,
        ).where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.released_at.is_(None),
        )
    ):
        moments: list[datetime] = []
        if (span := spans.get((row.slide_id, row.user_id))) is not None:
            moments.append(span[0])
            if row.submitted_at is None:
                moments.append(span[1])
        if row.first_read_at is not None:
            moments.append(row.first_read_at)
        if row.submitted_at is not None:
            moments.append(row.submitted_at)
        if len(moments) >= 2 and max(moments) > min(moments):
            elapsed = round((max(moments) - min(moments)).total_seconds() * 1000)
            by_slide.setdefault(row.slide_id, []).append(elapsed)
        elif (
            row.submitted_at is not None
            and row.assigned_at is not None
            and row.submitted_at > row.assigned_at
        ):
            elapsed = round((row.submitted_at - row.assigned_at).total_seconds() * 1000)
            by_slide.setdefault(row.slide_id, []).append(elapsed)
    return {
        slide_id: round(statistics.fmean(values)) for slide_id, values in by_slide.items() if values
    }


async def slide_summaries_of(
    connection: AsyncConnection, task_id: uuid.UUID, objects: list[engine.AiObject]
) -> list[EvaluationReportSlide]:
    task_slides = (
        await connection.execute(
            select(review_task_slides.c.slide_id, slides.c.label)
            .join(slides, slides.c.id == review_task_slides.c.slide_id)
            .where(review_task_slides.c.task_id == task_id)
            .order_by(review_task_slides.c.position, review_task_slides.c.slide_id)
        )
    ).all()
    durations = await slide_durations_of(connection, task_id)
    by_slide: dict[str, list[engine.AiObject]] = {}
    for item in objects:
        by_slide.setdefault(item.slide, []).append(item)
    rows: list[EvaluationReportSlide] = []
    for row in task_slides:
        found = by_slide.get(str(row.slide_id), [])
        disagreements = sum(
            1
            for item in found
            if any(given.value == engine.DISAGREE for given in item.decisions.values())
            or len({given.value for given in item.decisions.values()}) > 1
        )
        rows.append(
            EvaluationReportSlide(
                slide_id=row.slide_id,
                label=row.label or str(row.slide_id),
                objects=len(found),
                disagreements=disagreements,
                review_ms=durations.get(row.slide_id),
            )
        )
    return rows


@router.get(
    "/api/review-tasks/{task_id}/evaluation-report",
    operation_id="getEvaluationReport",
    **require(Permission.SEE_SLIDES),
)
async def get_evaluation_report(
    task_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    store: Results,
) -> EvaluationReport:
    task, whole = await readable_task(connection, principal, task_id)
    review_only(task.kind)
    if not whole:
        raise EvaluationHiddenError
    place = (
        await connection.execute(
            select(projects.c.number, projects.c.name, tenants.c.name.label("lab"))
            .join(tenants, tenants.c.id == projects.c.tenant_id)
            .where(projects.c.id == task.project_id)
        )
    ).one()
    versions = await versions_of(connection, task_id)
    signed = last_signed(versions)
    draft = open_draft(versions)
    blocks, report_format = await signed_layout(connection, task)
    template_id, name, version, latest, retired = await template_facts(connection, task)
    facts = await result_set_of(connection, task)
    if signed is not None and draft is None and signed.snapshot:
        facts = facts.model_copy(
            update={"name": signed.snapshot.get("result_set_name", facts.name)}
        )
    changes = await changes_of(connection, task_id, signed.number) if signed else []
    labels = await labels_of(connection, {row.slide_id for row in changes})
    objects = await ai_objects(
        connection, task_id, await class_names(connection, task.project_id), store
    )
    report = EvaluationReport(
        task_id=task_id,
        task_code=task_code_of(task.number),
        round_name=task.name,
        model=facts.name,
        project=ProjectRef(id=task.project_id, code=code_of(place.number), name=place.name),
        lab=EvaluationReportLab(name=place.lab, short=short_of(place.lab)),
        slides=await connection.scalar(
            select(func.count()).where(review_task_slides.c.task_id == task_id)
        )
        or 0,
        objects=facts.objects,
        reviewer_ids=await reviewers_of(connection, task_id),
        adjudicators=await connection.scalar(
            select(func.count(func.distinct(adjudications.c.adjudicator_user_id))).where(
                adjudications.c.task_id == task_id
            )
        )
        or 0,
        version=signed.number if signed else draft.number if draft else 1,
        signed_at=signed.signed_at if signed else None,
        signed_by_user_id=signed.signed_by_user_id if signed else None,
        template=EvaluationReportTemplate(
            id=template_id,
            name=name,
            version=version,
            latest_version=latest,
            retired_on=retired,
            blocks=list(blocks),
            format=report_format,
        ),
        formats=[
            EvaluationReportDownload(key=key, label=DOWNLOAD_LABELS[key])
            for key in report_format.downloads
        ],
        confusion=confusion_of(objects),
        worst=worst_of(objects),
        slide_rows=await slide_summaries_of(connection, task_id, objects),
        opinion_question=await opinion_question_of(connection, task),
        changes=[as_change(row, labels) for row in changes],
        first_read_changes=await first_read_changes(connection, task_id),
    )
    frozen = await as_signed(connection, task)
    if frozen is None or not frozen.snapshot:
        return report
    then = EvaluationReport.model_validate(frozen.snapshot["report"])
    return report.model_copy(
        update={
            "objects": then.objects,
            "confusion": then.confusion,
            "worst": then.worst,
            "slide_rows": then.slide_rows,
            "reviewer_ids": then.reviewer_ids,
        }
    )
