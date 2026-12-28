import uuid
from collections.abc import Iterable, Mapping
from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, StringConstraints, model_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.adjudications import decide_as_adjudicator, letters_of, me, still_member
from parfocal_api.annotations import Geometry, checked
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.decision_styles import ANSWERS
from parfocal_api.disagreements import (
    DecisionDraft,
    KeptTypeDraft,
    NoteDraft,
    NotRetypedError,
    NotReviewerOutlineError,
    OutlineDraft,
    QueuedObject,
    QueueHiddenError,
    ReviewerOutline,
    SettledOutline,
    ask_reviewers_to_look_again,
    decide_disagreement,
    keep_reviewer_decisions,
    keep_reviewer_type,
    leave_disagreement_open,
    owner_outline_object,
    queue_of,
)
from parfocal_api.drawn_sources import Drawer, drawers_by_set, reviews_ai
from parfocal_api.evaluation import sets_of_slides
from parfocal_api.outline_settling import clear_outline, settle_outline
from parfocal_api.permissions import Permission, require
from parfocal_api.problems import BadRequestError, NotFoundError
from parfocal_api.regroupings import Regrouping
from parfocal_api.review_locks import hold_task
from parfocal_api.review_objects import UNKNOWN, AiClaim, AskedSlide, ai_claims_of_slides, kind_of
from parfocal_api.review_order import Results
from parfocal_api.review_tasks import readable_task, task_row
from parfocal_api.reviewed_layer import ai_object
from parfocal_api.reviewer_progress import slides_left_by_reviewer
from parfocal_api.shared_reads import Later, ready, shared_reads
from parfocal_api.tables import (
    REASON_TEXT,
    DecisionStyle,
    DrawingTool,
    adjudications,
    disagreement_decisions,
    project_classes,
    review_decisions,
    review_edits,
    review_order,
    slides,
)
from parfocal_api.task_kinds import TaskSignedOffError, review_only
from parfocal_common.disagreements import Why
from parfocal_common.object_ids import Letter
from parfocal_common.result_store import ResultStore

type Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
type Raw = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
type Key = tuple[uuid.UUID, str, int]

type ObjectKind = Literal["region", "cell"]

CLASS_ANSWER = "class"


class QueueTag(StrEnum):
    DIFFER = "differ"
    BOTH_AI = "bothai"
    SECOND = "second"
    OUTLINE = "outline"


class QueueRowState(StrEnum):
    OPEN = "open"
    DECIDED = "decided"
    LEFT_OPEN = "left-open"
    WITH_ADJUDICATOR = "with-adjudicator"
    DECLINED = "declined"
    ADJUDICATED = "adjudicated"
    LOOK_AGAIN = "look-again"


class QueueAction(StrEnum):
    DECIDE = "decide"
    LEAVE_OPEN = "leave-open"
    LOOK_AGAIN = "look-again"
    KEEP_DECISIONS = "keep-decisions"
    KEEP_TYPE = "keep-type"


class QueueAnswer(StrEnum):
    AGREE = "agree"
    DISAGREE = "disagree"
    UNSURE = "unsure"


TAGS = {
    Why.REVIEWERS_DIFFER: QueueTag.DIFFER,
    Why.AGAINST_THE_AI: QueueTag.BOTH_AI,
    Why.OUTLINES_DIFFER: QueueTag.OUTLINE,
}


class AiCall(BaseModel):
    class_name: str
    score: float | None


class QueueAnswerRecord(BaseModel):
    user_id: uuid.UUID
    raw: str
    reason: str | None
    note: str | None
    retyped_to: str | None = None


class QueueRowDecision(BaseModel):
    raw: str
    kept_type: str | None = None
    note: str | None
    by_user_id: uuid.UUID
    at: datetime


class QueueAdjudicator(BaseModel):
    user_id: uuid.UUID
    note: str | None


class QueueEdit(BaseModel):
    by_user_id: uuid.UUID
    on: date


class QueueRow(BaseModel):
    key: str
    slide_id: uuid.UUID
    slide_label: str
    object: str
    kind: ObjectKind
    ai: AiCall
    size_mm: float | None
    tag: QueueTag
    answers: list[QueueAnswerRecord]
    state: QueueRowState
    decision: QueueRowDecision | None
    adjudicator: QueueAdjudicator | None
    edited: QueueEdit | None
    outline_differs: bool = False
    outline_overlap: float | None = None
    outlines: list[ReviewerOutline] = []
    regrouped: list[Regrouping] = []
    settled_outline: SettledOutline | None = None
    drawn: bool = False
    drawn_by_user_id: uuid.UUID | None = None
    tool: DrawingTool | None = None


class QueueLock(BaseModel):
    user_id: uuid.UUID
    slides_left: int


class DisagreementQueue(BaseModel):
    task_id: uuid.UUID
    total_objects: int
    locked: QueueLock | None
    rows: list[QueueRow]
    ai_result: bool = True


class QueuedObjectUpdate(BaseModel):
    action: QueueAction
    raw: Raw | None = None
    counts_as: QueueAnswer | None = None
    note: Note | None = None


type ReviewerLetter = Annotated[str, StringConstraints(pattern=r"^[A-Z]{1,2}$")]


class AnonymousAnswer(BaseModel):
    reviewer: ReviewerLetter
    raw: str
    reason: str | None
    note: str | None


class AnonymousOutline(BaseModel):
    reviewer: ReviewerLetter
    outline: list[float]
    parts: list[list[float]] = []
    whole: dict[str, Any] | None = None
    whole_parts: list[dict[str, Any] | None] = []


class AnonymousRegrouping(BaseModel):
    reviewer: ReviewerLetter
    merged_with: list[str]
    parts: int


class AnonymousSettledOutline(BaseModel):
    outline: list[float]
    parts: list[list[float]] = []
    whole: dict[str, Any] | None = None
    whole_parts: list[dict[str, Any] | None] = []
    from_reviewer: ReviewerLetter | None
    at: datetime


class AdjudicationObject(BaseModel):
    key: str
    slide_id: uuid.UUID
    slide_label: str
    object: str
    kind: ObjectKind
    ai: AiCall
    size_mm: float | None
    reviewers: list[AnonymousAnswer]
    decision: str | None
    decision_note: str | None
    outlines: list[AnonymousOutline] = []
    regrouped: list[AnonymousRegrouping] = []
    settled_outline: AnonymousSettledOutline | None = None
    drawn: bool = False


class AdjudicatorOutlineDraft(BaseModel):
    reviewer: ReviewerLetter | None = None
    geometry: Geometry | None = None
    ai: bool = False

    @model_validator(mode="after")
    def picks_or_draws(self) -> AdjudicatorOutlineDraft:
        if [self.reviewer is not None, self.geometry is not None, self.ai].count(True) != 1:
            raise ValueError("Pick one outline or draw a new one")
        if self.geometry is not None:
            checked(self.geometry)
        return self


class MyAdjudicationTask(BaseModel):
    task_id: uuid.UUID
    asked_by_user_id: uuid.UUID
    note: str | None
    objects: list[AdjudicationObject]


class AdjudicationAnswer(BaseModel):
    raw: Raw
    note: Note | None = None


class RawNeededError(BadRequestError):
    code = "answer-needed"
    title = "Deciding needs an answer"


class UnknownClassAnswerError(BadRequestError):
    code = "unknown-class-answer"
    title = "No class of this project has that name"


router = APIRouter(prefix="/api/review-tasks/{task_id}", tags=["review-tasks"])
adjudication_router = APIRouter(prefix="/api/review-tasks/{task_id}", tags=["adjudications"])


def key_of(item: QueuedObject) -> Key:
    return item.slide_id, item.kind.value, item.number


def letter_of(item: QueuedObject) -> Letter:
    return Letter.REGION if item.kind.value == "region" else Letter.CELL


async def labels_of(
    connection: AsyncConnection, queued: Later[list[QueuedObject]]
) -> dict[Any, str]:
    wanted = list({item.slide_id for item in await ready(queued)})
    if not wanted:
        return {}
    rows = await connection.execute(
        select(slides.c.id, slides.c.label).where(slides.c.id.in_(wanted))
    )
    return {row.id: row.label for row in rows}


async def class_names(connection: AsyncConnection, project_id: uuid.UUID) -> dict[Any, str]:
    rows = await connection.execute(
        select(project_classes.c.id, project_classes.c.name).where(
            project_classes.c.project_id == project_id
        )
    )
    return {row.id: row.name for row in rows}


async def answer_classes(connection: AsyncConnection, task_id: uuid.UUID) -> dict[Any, uuid.UUID]:
    rows = await connection.execute(
        select(
            review_decisions.c.slide_id,
            review_decisions.c.kind,
            review_decisions.c.number,
            review_decisions.c.user_id,
            review_decisions.c.answer_class_id,
        ).where(
            review_decisions.c.task_id == task_id, review_decisions.c.answer_class_id.is_not(None)
        )
    )
    return {(row.slide_id, row.kind, row.number, row.user_id): row.answer_class_id for row in rows}


def raw_of(answer: str | None, class_id: uuid.UUID | None, names: Mapping[Any, str]) -> str:
    if answer == CLASS_ANSWER and class_id is not None:
        return names.get(class_id, CLASS_ANSWER)
    return answer or ""


def reason_of(reasons: Iterable[str]) -> str | None:
    first = next(iter(reasons), None)
    return None if first is None else REASON_TEXT.get(first, first)


async def claims_of(
    connection: AsyncConnection,
    store: ResultStore,
    task_id: uuid.UUID,
    queued: Later[list[QueuedObject]],
) -> tuple[dict[Key, AiClaim], dict[Key, Drawer]]:
    sets = await sets_of_slides(connection, task_id)
    queue = await ready(queued)
    claims: dict[Key, AiClaim] = {}
    drawn: dict[Key, Drawer] = {}
    asked: dict[uuid.UUID, AskedSlide] = {}
    for item in queue:
        set_id = sets.get(item.slide_id)
        if set_id is None:
            continue
        on_slide = asked.setdefault(item.slide_id, AskedSlide(item.slide_id, set_id, []))
        on_slide.keys.append((letter_of(item), item.number))
    async with shared_reads(connection) as reads:
        drew = reads.start(
            drawers_by_set(reads.connection, [each.set_id for each in asked.values()])
        )
        claimed = reads.start(ai_claims_of_slides(reads.connection, store, asked.values()))
    drawers, found = drew.result(), claimed.result()
    for item in queue:
        set_id = sets.get(item.slide_id)
        drawer = None if set_id is None else drawers.get(set_id, {}).get(item.number)
        if item.drawn and drawer is not None:
            drawn[key_of(item)] = drawer
        on_this_slide = found.get(item.slide_id, {})
        claims[key_of(item)] = on_this_slide.get((letter_of(item), item.number), UNKNOWN)
    return claims, drawn


async def decided_at(connection: AsyncConnection, task_id: uuid.UUID) -> dict[Key, datetime]:
    rows = await connection.execute(
        select(
            disagreement_decisions.c.slide_id,
            disagreement_decisions.c.kind,
            disagreement_decisions.c.number,
            disagreement_decisions.c.updated_at,
        ).where(disagreement_decisions.c.task_id == task_id)
    )
    return {(row.slide_id, row.kind, row.number): row.updated_at for row in rows}


async def last_editors(connection: AsyncConnection, task_id: uuid.UUID) -> dict[Key, Any]:
    rows = await connection.execute(
        select(
            review_edits.c.slide_id,
            review_edits.c.kind,
            review_edits.c.number,
            review_edits.c.user_id,
            review_edits.c.updated_at,
        )
        .where(review_edits.c.task_id == task_id, review_edits.c.geometry.is_not(None))
        .order_by(review_edits.c.updated_at)
    )
    return {(row.slide_id, row.kind, row.number): row for row in rows}


async def reviewer_retypes(connection: AsyncConnection, task_id: uuid.UUID) -> dict[Any, uuid.UUID]:
    rows = await connection.execute(
        select(
            review_edits.c.slide_id,
            review_edits.c.kind,
            review_edits.c.number,
            review_edits.c.user_id,
            review_edits.c.class_id,
        ).where(
            review_edits.c.task_id == task_id,
            review_edits.c.class_id.is_not(None),
            review_edits.c.split == "",
            review_edits.c.deleted.is_(False),
            review_edits.c.retired.is_(None),
        )
    )
    return {(row.slide_id, row.kind, row.number, row.user_id): row.class_id for row in rows}


def state_of(item: QueuedObject) -> QueueRowState:
    sent = item.adjudication
    decision = item.decision
    if item.looking_again:
        return QueueRowState.LOOK_AGAIN
    if sent is not None and sent.active:
        if decision is not None and decision.decided_by_user_id == sent.adjudicator_user_id:
            return QueueRowState.ADJUDICATED
        return QueueRowState.WITH_ADJUDICATOR
    if item.left_open:
        return QueueRowState.LEFT_OPEN
    if decision is not None:
        return QueueRowState.DECIDED
    if sent is not None:
        return QueueRowState.DECLINED
    return QueueRowState.OPEN


class QueueFacts:
    def __init__(
        self,
        labels: dict[Any, str],
        names: dict[Any, str],
        picked: dict[Any, uuid.UUID],
        claims: dict[Key, AiClaim],
        drawers: dict[Key, Drawer],
        decided: dict[Key, datetime],
        editors: dict[Key, Any],
        retypes: dict[Any, uuid.UUID],
    ) -> None:
        self.labels = labels
        self.names = names
        self.picked = picked
        self.claims = claims
        self.drawers = drawers
        self.decided = decided
        self.editors = editors
        self.retypes = retypes

    def label(self, item: QueuedObject) -> str:
        return self.labels.get(item.slide_id, "")

    def claim(self, item: QueuedObject) -> AiClaim:
        return self.claims.get(key_of(item), UNKNOWN)

    def raw(self, item: QueuedObject, user_id: uuid.UUID, answer: str) -> str:
        return raw_of(answer, self.picked.get((*key_of(item), user_id)), self.names)

    def retyped_to(self, item: QueuedObject, user_id: uuid.UUID) -> str | None:
        class_id = self.retypes.get((*key_of(item), user_id))
        return None if class_id is None else self.names.get(class_id)


async def facts_of(
    connection: AsyncConnection,
    store: ResultStore,
    task: Any,
    queue: Later[list[QueuedObject]],
) -> QueueFacts:
    async with shared_reads(connection) as reads:
        shared = reads.connection
        claimed = reads.start(claims_of(shared, store, task.id, queue))
        labels = reads.start(labels_of(shared, queue))
        names = reads.start(class_names(shared, task.project_id))
        picked = reads.start(answer_classes(shared, task.id))
        decided = reads.start(decided_at(shared, task.id))
        editors = reads.start(last_editors(shared, task.id))
        retypes = reads.start(reviewer_retypes(shared, task.id))
    claims, drawers = claimed.result()
    return QueueFacts(
        labels=labels.result(),
        names=names.result(),
        picked=picked.result(),
        claims=claims,
        drawers=drawers,
        decided=decided.result(),
        editors=editors.result(),
        retypes=retypes.result(),
    )


def call_of(item: QueuedObject, claim: AiClaim) -> AiCall:
    return AiCall(class_name=claim.class_name, score=None if item.drawn else claim.score)


def row_of(item: QueuedObject, facts: QueueFacts) -> QueueRow:
    claim = facts.claim(item)
    label = facts.label(item)
    decision = item.decision
    sent = item.adjudication
    editor = facts.editors.get(key_of(item)) if item.edited_after_decisions else None
    drawer = facts.drawers.get(key_of(item))
    return QueueRow(
        drawn=item.drawn,
        drawn_by_user_id=None if drawer is None else drawer.user_id,
        tool=None if drawer is None or drawer.tool is None else DrawingTool(drawer.tool),
        key=f"{label}:{item.object}",
        slide_id=item.slide_id,
        slide_label=label,
        object=item.object,
        kind=kind_of(letter_of(item)),
        ai=call_of(item, claim),
        size_mm=claim.size_mm,
        tag=TAGS.get(item.why, QueueTag.SECOND),
        answers=[
            QueueAnswerRecord(
                user_id=given.user_id,
                raw=facts.raw(item, given.user_id, given.answer),
                reason=reason_of(given.reasons),
                note=given.note,
                retyped_to=facts.retyped_to(item, given.user_id),
            )
            for given in item.reviewers()
        ],
        state=state_of(item),
        decision=None
        if decision is None or decision.decided_by_user_id is None
        else QueueRowDecision(
            raw=raw_of(decision.answer, decision.answer_class_id, facts.names),
            kept_type=None
            if decision.kept_class_id is None
            else facts.names.get(decision.kept_class_id),
            note=item.note,
            by_user_id=decision.decided_by_user_id,
            at=facts.decided.get(key_of(item), datetime.now().astimezone()),
        ),
        adjudicator=None
        if sent is None
        else QueueAdjudicator(
            user_id=sent.adjudicator_user_id,
            note=sent.note if sent.active else sent.declined_note,
        ),
        edited=None
        if editor is None
        else QueueEdit(by_user_id=editor.user_id, on=editor.updated_at.date()),
        outline_differs=item.outline_overlap is not None or bool(item.regrouped),
        outline_overlap=item.outline_overlap,
        outlines=item.outlines,
        regrouped=item.regrouped,
        settled_outline=item.settled,
    )


async def total_objects(connection: AsyncConnection, task_id: uuid.UUID) -> int:
    total = await connection.scalar(
        select(func.coalesce(func.sum(review_order.c.count), 0)).where(
            review_order.c.task_id == task_id
        )
    )
    return int(total or 0)


async def lock_of(connection: AsyncConnection, task_id: uuid.UUID) -> QueueLock | None:
    left = await slides_left_by_reviewer(connection, task_id)
    if not left:
        return None
    user_id, slides_left = min(left.items(), key=lambda item: (-item[1], item[0]))
    return QueueLock(user_id=user_id, slides_left=slides_left)


async def queue_task(connection: AsyncConnection, principal: Any, task_id: uuid.UUID) -> Any:
    task, whole = await readable_task(connection, principal, task_id)
    review_only(task.kind)
    if not whole:
        raise QueueHiddenError
    return task


@router.get(
    "/disagreement-queue",
    operation_id="getDisagreementQueue",
    **require(Permission.SEE_SLIDES),
)
async def get_disagreement_queue(
    task_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> DisagreementQueue:
    task = await queue_task(connection, principal, task_id)
    async with shared_reads(connection) as reads:
        shared = reads.connection
        queue = reads.start(queue_of(shared, task_id))
        found = reads.start(facts_of(shared, results, task, queue))
        total = reads.start(total_objects(shared, task_id))
        locked = reads.start(lock_of(shared, task_id))
        ai_result = reads.start(reviews_ai(shared, task_id))
    facts = found.result()
    return DisagreementQueue(
        task_id=task_id,
        total_objects=total.result(),
        locked=locked.result(),
        rows=[row_of(item, facts) for item in queue.result()],
        ai_result=ai_result.result(),
    )


async def answer_for(
    connection: AsyncConnection, task: Any, raw: str | None
) -> tuple[str, uuid.UUID | None]:
    if raw is None:
        raise RawNeededError
    allowed = ANSWERS[DecisionStyle(task.decision_style)]
    if raw in allowed:
        return raw, None
    if CLASS_ANSWER not in allowed:
        return raw, None
    class_id = await connection.scalar(
        select(project_classes.c.id).where(
            project_classes.c.project_id == task.project_id,
            func.lower(project_classes.c.name) == raw.lower(),
        )
    )
    if class_id is None:
        raise UnknownClassAnswerError
    return CLASS_ANSWER, class_id


async def kept_class(connection: AsyncConnection, task: Any, raw: str | None) -> uuid.UUID:
    if raw is None:
        raise RawNeededError
    class_id = await connection.scalar(
        select(project_classes.c.id).where(
            project_classes.c.project_id == task.project_id,
            func.lower(project_classes.c.name) == raw.lower(),
        )
    )
    if class_id is None:
        raise NotRetypedError
    return class_id


async def queued_row(
    connection: AsyncConnection,
    store: ResultStore,
    task: Any,
    slide_id: uuid.UUID,
    object_id: str,
) -> QueueRow:
    found = ai_object(object_id)
    kind = "region" if found.letter is Letter.REGION else "cell"
    queue = [
        item
        for item in await queue_of(connection, task.id)
        if item.slide_id == slide_id and item.kind.value == kind and item.number == found.number
    ]
    if not queue:
        raise NotFoundError("This object is not in the disagreement queue")
    return row_of(queue[0], await facts_of(connection, store, task, queue))


@router.post(
    "/disagreement-queue/{slide_id}/{object_id}",
    operation_id="updateQueuedObject",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def update_queued_object(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    update: QueuedObjectUpdate,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> QueueRow:
    task, _ = await readable_task(connection, principal, task_id)
    match update.action:
        case QueueAction.DECIDE:
            answer, class_id = await answer_for(connection, task, update.raw)
            await decide_disagreement(
                task_id,
                slide_id,
                object_id,
                DecisionDraft(answer=answer, answer_class_id=class_id, note=update.note),
                principal,
                connection,
                results,
            )
        case QueueAction.LEAVE_OPEN:
            await leave_disagreement_open(
                task_id, slide_id, object_id, NoteDraft(note=update.note), principal, connection
            )
        case QueueAction.LOOK_AGAIN:
            await ask_reviewers_to_look_again(
                task_id, slide_id, object_id, NoteDraft(note=update.note), principal, connection
            )
        case QueueAction.KEEP_DECISIONS:
            await keep_reviewer_decisions(task_id, slide_id, object_id, principal, connection)
        case QueueAction.KEEP_TYPE:
            await keep_reviewer_type(
                task_id,
                slide_id,
                object_id,
                KeptTypeDraft(
                    class_id=await kept_class(connection, task, update.raw), note=update.note
                ),
                principal,
                connection,
            )
    return await queued_row(connection, results, task, slide_id, object_id)


def in_letter_order(reviewer: str) -> tuple[int, str]:
    return len(reviewer), reviewer


def anonymous_outlines(
    item: QueuedObject, letters: dict[uuid.UUID, str]
) -> tuple[list[AnonymousOutline], AnonymousSettledOutline | None]:
    outlines = sorted(
        (
            AnonymousOutline(
                reviewer=letters[drawn.user_id],
                outline=drawn.outline,
                parts=drawn.parts,
                whole_parts=drawn.whole_parts,
                whole=drawn.whole,
            )
            for drawn in item.outlines
        ),
        key=lambda drawn: in_letter_order(drawn.reviewer),
    )
    settled = item.settled
    if settled is None:
        return outlines, None
    return outlines, AnonymousSettledOutline(
        outline=settled.outline,
        parts=settled.parts,
        whole_parts=settled.whole_parts,
        whole=settled.whole,
        from_reviewer=letters.get(settled.from_user_id) if settled.from_user_id else None,
        at=settled.at,
    )


def anonymous(
    item: QueuedObject, facts: QueueFacts, letters: dict[uuid.UUID, str]
) -> list[AnonymousAnswer]:
    return sorted(
        (
            AnonymousAnswer(
                reviewer=letters[answer.user_id],
                raw=facts.raw(item, answer.user_id, answer.answer),
                reason=reason_of(answer.reasons),
                note=answer.note,
            )
            for answer in item.reviewers()
        ),
        key=lambda given: in_letter_order(given.reviewer),
    )


def adjudication_object(
    item: QueuedObject, facts: QueueFacts, letters: dict[uuid.UUID, str], user_id: uuid.UUID
) -> AdjudicationObject:
    claim = facts.claim(item)
    label = facts.label(item)
    decision = item.decision
    mine = decision is not None and decision.decided_by_user_id == user_id
    outlines, settled = anonymous_outlines(item, letters)
    return AdjudicationObject(
        key=f"{label}:{item.object}",
        slide_id=item.slide_id,
        slide_label=label,
        object=item.object,
        kind=kind_of(letter_of(item)),
        ai=call_of(item, claim),
        drawn=item.drawn,
        size_mm=claim.size_mm,
        reviewers=anonymous(item, facts, letters),
        decision=raw_of(decision.answer, decision.answer_class_id, facts.names)
        if mine and decision is not None
        else None,
        decision_note=item.note if mine else None,
        outlines=outlines,
        regrouped=sorted(
            (
                AnonymousRegrouping(
                    reviewer=letters[made.user_id], merged_with=made.merged_with, parts=made.parts
                )
                for made in item.regrouped
            ),
            key=lambda made: in_letter_order(made.reviewer),
        ),
        settled_outline=settled,
    )


def for_me(item: QueuedObject, user_id: uuid.UUID) -> bool:
    sent = item.adjudication
    return sent is not None and sent.active and sent.adjudicator_user_id == user_id


async def adjudication_task(
    connection: AsyncConnection, store: ResultStore, task: Any, user_id: uuid.UUID
) -> MyAdjudicationTask:
    queue = [item for item in await queue_of(connection, task.id) if for_me(item, user_id)]
    if not queue:
        raise NotFoundError("Adjudication not found")
    facts = await facts_of(connection, store, task, queue)
    letters = await letters_of(connection, task.id)
    latest = max(
        (item.adjudication for item in queue if item.adjudication is not None),
        key=lambda sent: sent.sent_at,
    )
    asked_by = await connection.scalar(
        select(adjudications.c.sent_by_user_id).where(adjudications.c.id == latest.id)
    )
    return MyAdjudicationTask(
        task_id=task.id,
        asked_by_user_id=asked_by or user_id,
        note=latest.note,
        objects=[adjudication_object(item, facts, letters, user_id) for item in queue],
    )


@adjudication_router.get(
    "/adjudication", operation_id="getMyAdjudication", **require(Permission.REVIEW)
)
async def get_my_adjudication(
    task_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> MyAdjudicationTask:
    user_id = me(principal)
    task = await task_row(connection, task_id)
    await still_member(connection, principal, task)
    return await adjudication_task(connection, results, task, user_id)


@adjudication_router.post(
    "/adjudication/{slide_id}/{object_id}",
    operation_id="decideAdjudication",
    **require(Permission.REVIEW, write=True),
)
async def decide_adjudication(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    answer: AdjudicationAnswer,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> AdjudicationObject:
    user_id = me(principal)
    task = await task_row(connection, task_id)
    raw, class_id = await answer_for(connection, task, answer.raw)
    await decide_as_adjudicator(
        task_id,
        slide_id,
        object_id,
        DecisionDraft(answer=raw, answer_class_id=class_id, note=answer.note),
        principal,
        connection,
        results,
    )
    shown = await adjudication_task(connection, results, task, user_id)
    found = ai_object(object_id).text(ascii=True)
    return next(
        item for item in shown.objects if item.slide_id == slide_id and item.object == found
    )


@router.put(
    "/disagreement-queue/{slide_id}/{object_id}/outline",
    operation_id="settleQueuedOutline",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def settle_queued_outline(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    draft: OutlineDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> QueueRow:
    task, found, item = await owner_outline_object(
        connection, principal, task_id, slide_id, object_id
    )
    await settle_outline(connection, principal, task, item, found, draft, {})
    return await queued_row(connection, results, task, slide_id, object_id)


@router.delete(
    "/disagreement-queue/{slide_id}/{object_id}/outline",
    operation_id="clearQueuedOutline",
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def clear_queued_outline(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> QueueRow:
    task, found, item = await owner_outline_object(
        connection, principal, task_id, slide_id, object_id
    )
    await clear_outline(connection, principal, task, item, found, {})
    return await queued_row(connection, results, task, slide_id, object_id)


async def my_adjudicated(
    connection: AsyncConnection, task: Any, slide_id: uuid.UUID, object_id: str, user_id: uuid.UUID
) -> QueuedObject:
    found = ai_object(object_id)
    kind = "region" if found.letter is Letter.REGION else "cell"
    item = next(
        (
            entry
            for entry in await queue_of(connection, task.id)
            if entry.slide_id == slide_id
            and entry.kind.value == kind
            and entry.number == found.number
            and for_me(entry, user_id)
        ),
        None,
    )
    if item is None:
        raise NotFoundError("Adjudication not found")
    if task.signed_off_at is not None:
        raise TaskSignedOffError
    return item


async def shown_to_me(
    connection: AsyncConnection,
    store: ResultStore,
    task: Any,
    slide_id: uuid.UUID,
    object_id: str,
    user_id: uuid.UUID,
) -> AdjudicationObject:
    shown = await adjudication_task(connection, store, task, user_id)
    found = ai_object(object_id).text(ascii=True)
    return next(
        item for item in shown.objects if item.slide_id == slide_id and item.object == found
    )


def sent_details(item: QueuedObject) -> dict[str, Any]:
    return {} if item.adjudication is None else {"adjudication_id": str(item.adjudication.id)}


@adjudication_router.put(
    "/adjudication/{slide_id}/{object_id}/outline",
    operation_id="settleAdjudicationOutline",
    **require(Permission.REVIEW, write=True),
)
async def settle_adjudication_outline(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    draft: AdjudicatorOutlineDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> AdjudicationObject:
    user_id = me(principal)
    await hold_task(connection, task_id)
    task = await task_row(connection, task_id)
    await still_member(connection, principal, task)
    item = await my_adjudicated(connection, task, slide_id, object_id, user_id)
    letters = await letters_of(connection, task_id)
    by_letter = {letters[drawn.user_id]: drawn.user_id for drawn in item.outlines}
    picked = None if draft.reviewer is None else by_letter.get(draft.reviewer)
    if draft.reviewer is not None and picked is None:
        raise NotReviewerOutlineError
    settled = (
        OutlineDraft(geometry=draft.geometry, ai=draft.ai)
        if picked is None
        else OutlineDraft(from_user_id=picked)
    )
    found = ai_object(object_id)
    await settle_outline(connection, principal, task, item, found, settled, sent_details(item))
    return await shown_to_me(connection, results, task, slide_id, object_id, user_id)


@adjudication_router.delete(
    "/adjudication/{slide_id}/{object_id}/outline",
    operation_id="clearAdjudicationOutline",
    **require(Permission.REVIEW, write=True),
)
async def clear_adjudication_outline(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    object_id: str,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
) -> AdjudicationObject:
    user_id = me(principal)
    await hold_task(connection, task_id)
    task = await task_row(connection, task_id)
    await still_member(connection, principal, task)
    item = await my_adjudicated(connection, task, slide_id, object_id, user_id)
    found = ai_object(object_id)
    await clear_outline(connection, principal, task, item, found, sent_details(item))
    return await shown_to_me(connection, results, task, slide_id, object_id, user_id)
