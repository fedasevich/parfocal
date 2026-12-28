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
    results_of,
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
from parfocal_api.shared_reads import Later, ready, shared_reads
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
    slide_id: uuid.UUID | None = None
    slide_label: str | None = None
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
    blinded: bool = True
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


def worst_of(objects: list[engine.AiObject], labels: dict[str, str]) -> list[EvaluationReportWorst]:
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
            slide_id=uuid.UUID(item.slide),
            slide_label=labels.get(item.slide),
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
    async with shared_reads(connection) as reads:
        chosen = reads.start(
            template_at(reads.connection, task.study_template_id, task.study_template_version)
        )
        newest = reads.start(template_at(reads.connection, task.study_template_id))
    used, latest = chosen.result(), newest.result()
    retired = used.retired_at.date() if used.retired_at else None
    return str(used.id), used.name, used.version, latest.version, retired


async def opinion_question_of(connection: AsyncConnection, task: Any) -> str:
    async with shared_reads(connection) as reads:
        drawn = reads.start(drawn_only(reads.connection, task.id))
        try:
            form = await form_of(reads.connection, task.project_id, task.opinion_form_version)
        except NotFoundError:
            return ""
    if not form.questions:
        return ""
    label = form.questions[0].label
    return drawn_text(label) if drawn.result() else label


async def slide_durations_of(
    connection: AsyncConnection, task_id: uuid.UUID
) -> dict[uuid.UUID, int]:
    work = (
        select(
            review_decisions.c.slide_id,
            review_decisions.c.user_id,
            review_decisions.c.created_at,
        )
        .where(review_decisions.c.task_id == task_id)
        .union_all(
            select(
                review_edits.c.slide_id,
                review_edits.c.user_id,
                review_edits.c.created_at,
            ).where(review_edits.c.task_id == task_id),
            select(
                review_skips.c.slide_id,
                review_skips.c.user_id,
                review_skips.c.created_at,
            ).where(review_skips.c.task_id == task_id),
            select(
                annotations.c.slide_id,
                annotations.c.created_by_user_id.label("user_id"),
                annotations.c.created_at,
            ).where(
                annotations.c.task_id == task_id,
                annotations.c.deleted_at.is_(None),
                annotations.c.created_by_user_id.is_not(None),
            ),
            select(
                opinions.c.slide_id,
                opinions.c.user_id,
                opinions.c.created_at,
            ).where(opinions.c.task_id == task_id),
        )
        .subquery()
    )
    async with shared_reads(connection) as reads:
        begun_at = reads.start(
            reads.connection.execute(
                select(
                    work.c.slide_id,
                    work.c.user_id,
                    func.min(work.c.created_at).label("first_at"),
                ).group_by(work.c.slide_id, work.c.user_id)
            )
        )
        submitted = reads.start(
            reads.connection.execute(
                select(
                    review_assignments.c.slide_id,
                    review_assignments.c.user_id,
                    review_assignments.c.first_read_at,
                    review_assignments.c.submitted_at,
                ).where(
                    review_assignments.c.task_id == task_id,
                    review_assignments.c.released_at.is_(None),
                    review_assignments.c.submitted_at.is_not(None),
                )
            )
        )
    first_work = {(row.slide_id, row.user_id): row.first_at for row in begun_at.result()}
    by_slide: dict[uuid.UUID, list[int]] = {}
    for row in submitted.result():
        begun = [
            moment
            for moment in (first_work.get((row.slide_id, row.user_id)), row.first_read_at)
            if moment is not None
        ]
        if begun:
            elapsed = round((row.submitted_at - min(begun)).total_seconds() * 1000)
            by_slide.setdefault(row.slide_id, []).append(max(elapsed, 0))
    return {
        slide_id: round(statistics.fmean(values)) for slide_id, values in by_slide.items() if values
    }


async def slide_summaries_of(
    connection: AsyncConnection, task_id: uuid.UUID, judged: Later[list[engine.AiObject]]
) -> list[EvaluationReportSlide]:
    async with shared_reads(connection) as reads:
        listed = reads.start(
            reads.connection.execute(
                select(review_task_slides.c.slide_id, slides.c.label)
                .join(slides, slides.c.id == review_task_slides.c.slide_id)
                .where(review_task_slides.c.task_id == task_id)
                .order_by(review_task_slides.c.position, review_task_slides.c.slide_id)
            )
        )
        took = reads.start(slide_durations_of(reads.connection, task_id))
        objects = await ready(judged)
    task_slides, durations = listed.result().all(), took.result()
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
    async with shared_reads(connection) as reads:
        shared = reads.connection
        placed = reads.start(
            shared.execute(
                select(projects.c.number, projects.c.name, tenants.c.name.label("lab"))
                .join(tenants, tenants.c.id == projects.c.tenant_id)
                .where(projects.c.id == task.project_id)
            )
        )
        versions_read = reads.start(versions_of(shared, task_id))
        layout = reads.start(signed_layout(shared, task))
        template = reads.start(template_facts(shared, task))
        results = reads.start(results_of(shared, task))
        named = reads.start(class_names(shared, task.project_id))
        judged = reads.start(ai_objects(shared, task_id, named, store))
        summaries = reads.start(slide_summaries_of(shared, task_id, judged))
        slides_counted = reads.start(
            shared.scalar(select(func.count()).where(review_task_slides.c.task_id == task_id))
        )
        reviewers = reads.start(reviewers_of(shared, task_id, reading=True))
        adjudicators = reads.start(
            shared.scalar(
                select(func.count(func.distinct(adjudications.c.adjudicator_user_id))).where(
                    adjudications.c.task_id == task_id
                )
            )
        )
        question = reads.start(opinion_question_of(shared, task))
        first_changes = reads.start(first_read_changes(shared, task_id))
        still_signed = reads.start(as_signed(shared, task))
        versions = await versions_read
        signed = last_signed(versions)
        draft = open_draft(versions)
        model, object_count = await results
        if signed is not None and draft is None and signed.snapshot:
            model = signed.snapshot.get("result_set_name", model)
        if draft is not None:
            signed = None
        changes = await changes_of(shared, task_id, signed.number) if signed else []
        labels = await labels_of(shared, {row.slide_id for row in changes})
    place = placed.result().one()
    blocks, report_format = layout.result()
    template_id, name, version, latest, retired = template.result()
    objects, slide_rows, frozen = judged.result(), summaries.result(), still_signed.result()
    report = EvaluationReport(
        task_id=task_id,
        task_code=task_code_of(task.number),
        round_name=task.name,
        model=model,
        project=ProjectRef(id=task.project_id, code=code_of(place.number), name=place.name),
        lab=EvaluationReportLab(name=place.lab, short=short_of(place.lab)),
        slides=slides_counted.result() or 0,
        objects=object_count,
        reviewer_ids=reviewers.result(),
        blinded=task.blinded,
        adjudicators=adjudicators.result() or 0,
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
        worst=worst_of(objects, {str(row.slide_id): row.label for row in slide_rows}),
        slide_rows=slide_rows,
        opinion_question=question.result(),
        changes=[as_change(row, labels) for row in changes],
        first_read_changes=first_changes.result(),
    )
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
