import uuid
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy import ColumnElement, Label, Select, and_, false, literal, or_, select, true
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.drawn_wording import drawn_only
from parfocal_api.permissions import Permission
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.problems import ConflictError, ForbiddenError
from parfocal_api.project_access import project_grant, read_whole_by, readable, reads_whole
from parfocal_api.shared_reads import shared_reads
from parfocal_api.tables import (
    DecisionStyle,
    TaskKind,
    annotations,
    opinions,
    review_assignments,
    review_decisions,
    review_edits,
    review_skips,
    review_tasks,
    stain_counts,
)


class OtherReviewerError(ForbiddenError):
    code = "other-reviewer"
    title = "You see another reviewer's work on this slide only after you submit it"


class AiHiddenError(ForbiddenError):
    code = "ai-hidden"
    title = "The AI stays hidden on this slide until you record your first read"


class ClaimHiddenError(ForbiddenError):
    code = "claim-hidden"
    title = "The AI's class stays hidden on this slide until you submit it"


class FirstReadOpenError(ConflictError):
    code = "first-read-open"
    title = "Record your first read before you judge the AI's objects"


class DrawnFirstReadOpenError(FirstReadOpenError):
    title = "Record your first read before you judge the drawn outlines"


class SlideSubmittedError(ConflictError):
    code = "already-submitted"
    title = "This slide is submitted. Reopen it to change your decisions"


class FirstReadStartedError(ConflictError):
    code = "task-started"
    title = "Reviewers have started, so the first read can no longer be switched on or off"


class ClaimHiddenElsewhereError(ConflictError):
    code = "claim-hidden-elsewhere"
    title = "Another task hides the AI's class on this slide. Submit the slide there first"


HIDES_CLAIM = (DecisionStyle.YES_NO, DecisionStyle.BLIND)


def user_of(principal: Principal) -> uuid.UUID | None:
    return principal.user_id if isinstance(principal, MemberPrincipal) else None


def open_first_reads(principal: Principal) -> Select[tuple[uuid.UUID]]:
    return (
        select(review_assignments.c.slide_id)
        .join(review_tasks, review_tasks.c.id == review_assignments.c.task_id)
        .where(
            review_assignments.c.user_id == user_of(principal),
            review_tasks.c.archived_at.is_(None),
            review_tasks.c.ai_hidden_first_read.is_(True),
            review_assignments.c.first_read_at.is_(None),
        )
    )


def ai_hidden(
    principal: Principal,
    project_column: ColumnElement[uuid.UUID],
    slide_column: ColumnElement[uuid.UUID],
) -> ColumnElement[bool]:
    if not isinstance(principal, MemberPrincipal):
        return false()
    return and_(slide_column.in_(open_first_reads(principal)), ~readable(principal, project_column))


async def sees_whole(
    connection: AsyncConnection, principal: Principal, project_id: uuid.UUID
) -> bool:
    return reads_whole(
        await project_grant(connection, principal, project_id, Permission.SEE_SLIDES)
    )


async def ai_hidden_on(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
) -> bool:
    if not isinstance(principal, MemberPrincipal):
        return False
    mine = open_first_reads(principal).where(review_assignments.c.slide_id == slide_id)
    async with shared_reads(connection) as reads:
        whole = reads.start(sees_whole(reads.connection, principal, project_id))
        unread = reads.start(reads.connection.scalar(select(mine.exists())))
    return not whole.result() and bool(unread.result())


async def blinded_on(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
) -> bool:
    if not isinstance(principal, MemberPrincipal):
        return False
    if await sees_whole(connection, principal, project_id):
        return False
    unsubmitted = (
        select(review_assignments.c.slide_id)
        .join(review_tasks, review_tasks.c.id == review_assignments.c.task_id)
        .where(
            review_assignments.c.user_id == principal.user_id,
            review_assignments.c.slide_id == slide_id,
            review_tasks.c.archived_at.is_(None),
            review_tasks.c.blinded.is_(True),
            review_assignments.c.submitted_at.is_(None),
        )
    )
    return bool(await connection.scalar(select(unsubmitted.exists())))


def open_claims(user_id: uuid.UUID | None) -> Select[tuple[uuid.UUID]]:
    return (
        select(review_assignments.c.slide_id)
        .join(review_tasks, review_tasks.c.id == review_assignments.c.task_id)
        .where(
            review_assignments.c.user_id == user_id,
            review_assignments.c.released_at.is_(None),
            review_assignments.c.submitted_at.is_(None),
            review_assignments.c.first_submitted_at.is_(None),
            review_tasks.c.archived_at.is_(None),
            review_tasks.c.kind == TaskKind.REVIEW,
            review_tasks.c.decision_style.in_(HIDES_CLAIM),
        )
        .correlate(None)
    )


def claim_hidden(
    user_id: uuid.UUID | None,
    project_column: ColumnElement[uuid.UUID],
    slide_column: ColumnElement[uuid.UUID],
) -> ColumnElement[bool]:
    if user_id is None:
        return false()
    return and_(
        slide_column.in_(open_claims(user_id)), project_column.not_in(read_whole_by(user_id))
    )


def claim_locked(principal: Principal, slide_id: uuid.UUID) -> ColumnElement[bool]:
    if not isinstance(principal, MemberPrincipal):
        return false()
    return open_claims(principal.user_id).where(review_assignments.c.slide_id == slide_id).exists()


def confidence_locked(principal: Principal, slide_id: uuid.UUID) -> ColumnElement[bool]:
    if not isinstance(principal, MemberPrincipal):
        return false()
    by_display = (
        select(review_assignments.c.slide_id)
        .join(review_tasks, review_tasks.c.id == review_assignments.c.task_id)
        .where(
            review_assignments.c.user_id == principal.user_id,
            review_assignments.c.slide_id == slide_id,
            review_assignments.c.released_at.is_(None),
            review_assignments.c.submitted_at.is_(None),
            review_tasks.c.archived_at.is_(None),
            review_tasks.c.display["defaults"]["confidence"].astext == "hidden",
            review_tasks.c.display["locks"].has_key("confidence"),
        )
        .exists()
    )
    return or_(by_display, claim_locked(principal, slide_id))


@dataclass(frozen=True)
class AiShown:
    claim: bool
    confidence: bool
    claim_kept_back: bool = False


ALL_SHOWN = AiShown(claim=True, confidence=True)


def ai_locks(
    principal: Principal, project_id: uuid.UUID, slide_id: uuid.UUID
) -> tuple[Label[bool], Label[bool], Label[bool]]:
    user_id = user_of(principal)
    whole = true() if user_id is None else literal(project_id).in_(read_whole_by(user_id))
    return (
        claim_locked(principal, slide_id).label("claim_locked"),
        confidence_locked(principal, slide_id).label("confidence_locked"),
        whole.label("reads_whole"),
    )


def ai_shown_in(locks: Any) -> AiShown:
    return AiShown(
        claim=locks.reads_whole or not locks.claim_locked,
        confidence=locks.reads_whole or not locks.confidence_locked,
        claim_kept_back=locks.claim_locked,
    )


async def ai_shown_on(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
) -> AiShown:
    if not isinstance(principal, MemberPrincipal):
        return ALL_SHOWN
    locks = await connection.execute(select(*ai_locks(principal, project_id, slide_id)))
    return ai_shown_in(locks.one())


async def confidence_hidden_on(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
) -> bool:
    return not (await ai_shown_on(connection, principal, project_id, slide_id)).confidence


async def claim_hidden_on(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
) -> bool:
    return not (await ai_shown_on(connection, principal, project_id, slide_id)).claim


async def require_ai_shown(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    slide_id: uuid.UUID,
) -> None:
    if await ai_hidden_on(connection, principal, project_id, slide_id):
        raise AiHiddenError


async def first_read_open(
    connection: AsyncConnection, principal: Principal, task_id: uuid.UUID, slide_id: uuid.UUID
) -> bool:
    mine = (
        select(review_assignments.c.slide_id)
        .join(review_tasks, review_tasks.c.id == review_assignments.c.task_id)
        .where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.slide_id == slide_id,
            review_assignments.c.user_id == user_of(principal),
            review_tasks.c.ai_hidden_first_read.is_(True),
            review_assignments.c.first_read_at.is_(None),
        )
    )
    return bool(await connection.scalar(select(mine.exists())))


async def was_sent_back(
    connection: AsyncConnection,
    principal: Principal,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    sent_back: tuple[str, int] | None,
) -> bool:
    if sent_back is None:
        return False
    kind, number = sent_back
    return bool(
        await connection.scalar(
            select(
                select(review_decisions.c.number)
                .where(
                    review_decisions.c.task_id == task_id,
                    review_decisions.c.slide_id == slide_id,
                    review_decisions.c.user_id == user_of(principal),
                    review_decisions.c.kind == kind,
                    review_decisions.c.number == number,
                    review_decisions.c.reopened_at.is_not(None),
                )
                .exists()
            )
        )
    )


async def require_judging_allowed(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    sent_back: tuple[str, int] | None = None,
) -> None:
    mine = (
        await connection.execute(
            select(
                review_assignments.c.submitted_at,
                and_(
                    review_tasks.c.decision_style.not_in(HIDES_CLAIM),
                    claim_locked(principal, slide_id),
                ).label("claim_elsewhere"),
            )
            .join(review_tasks, review_tasks.c.id == review_assignments.c.task_id)
            .where(
                review_assignments.c.task_id == task_id,
                review_assignments.c.slide_id == slide_id,
                review_assignments.c.user_id == user_of(principal),
            )
        )
    ).one_or_none()
    if (
        mine is not None
        and mine.submitted_at is not None
        and not await was_sent_back(connection, principal, task_id, slide_id, sent_back)
    ):
        raise SlideSubmittedError
    if await first_read_open(connection, principal, task_id, slide_id) or await ai_hidden_on(
        connection, principal, project_id, slide_id
    ):
        if await drawn_only(connection, task_id):
            raise DrawnFirstReadOpenError
        raise FirstReadOpenError
    if (
        mine is not None
        and mine.claim_elsewhere
        and not await sees_whole(connection, principal, project_id)
    ):
        raise ClaimHiddenElsewhereError


async def sees_reviewer(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    reviewer: uuid.UUID | None,
) -> bool:
    me = user_of(principal)
    if reviewer is not None and reviewer == me:
        return True
    if me is None or reviewer is None:
        return await sees_whole(connection, principal, project_id)
    async with shared_reads(connection) as reads:
        whole = reads.start(sees_whole(reads.connection, principal, project_id))
        assigned = reads.start(
            reads.connection.execute(
                select(review_assignments.c.user_id, review_assignments.c.submitted_at).where(
                    review_assignments.c.task_id == task_id,
                    review_assignments.c.slide_id == slide_id,
                    review_assignments.c.user_id.in_([me, reviewer]),
                )
            )
        )
        hidden = reads.start(ai_hidden_on(reads.connection, principal, project_id, slide_id))
        blinded = reads.start(
            reads.connection.scalar(
                select(review_tasks.c.blinded).where(review_tasks.c.id == task_id)
            )
        )
    if whole.result():
        return True
    submitted = {row.user_id: row.submitted_at for row in assigned.result()}
    if me not in submitted or reviewer not in submitted or hidden.result():
        return False
    return not blinded.result() or submitted[me] is not None


type ReviewerSight = Callable[[uuid.UUID, uuid.UUID | None], bool]
type TaskSight = Callable[[uuid.UUID, uuid.UUID, uuid.UUID | None], bool]


async def reviewer_sight(
    connection: AsyncConnection, principal: Principal, project_id: uuid.UUID, task_id: uuid.UUID
) -> ReviewerSight:
    sees = await reviewer_sight_in(connection, principal, project_id, [task_id])
    return lambda slide_id, reviewer: sees(task_id, slide_id, reviewer)


async def reviewer_sight_in(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    task_ids: Sequence[uuid.UUID],
) -> TaskSight:
    me = user_of(principal)
    if me is None:
        whole_reader = await sees_whole(connection, principal, project_id)
        return lambda _task_id, _slide_id, _reviewer: whole_reader
    async with shared_reads(connection) as reads:
        whole = reads.start(sees_whole(reads.connection, principal, project_id))
        assigned = reads.start(
            reads.connection.execute(
                select(
                    review_assignments.c.task_id,
                    review_assignments.c.slide_id,
                    review_assignments.c.user_id,
                    review_assignments.c.submitted_at,
                ).where(review_assignments.c.task_id.in_(task_ids))
            )
        )
        unread = reads.start(reads.connection.execute(open_first_reads(principal)))
        blinding = reads.start(
            reads.connection.execute(
                select(review_tasks.c.id).where(
                    review_tasks.c.id.in_(task_ids), review_tasks.c.blinded.is_(True)
                )
            )
        )
    if whole.result():
        return lambda _task_id, _slide_id, _reviewer: True
    submitted = {
        (row.task_id, row.slide_id, row.user_id): row.submitted_at for row in assigned.result()
    }
    hidden = {row.slide_id for row in unread.result()}
    blinded = {row.id for row in blinding.result()}

    def sees(task_id: uuid.UUID, slide_id: uuid.UUID, reviewer: uuid.UUID | None) -> bool:
        if reviewer == me:
            return True
        mine = (task_id, slide_id, me)
        if (
            reviewer is None
            or mine not in submitted
            or (task_id, slide_id, reviewer) not in submitted
        ):
            return False
        return slide_id not in hidden and (task_id not in blinded or submitted[mine] is not None)

    return sees


async def require_seeing_reviewer(
    connection: AsyncConnection,
    principal: Principal,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    reviewer: uuid.UUID | None,
) -> None:
    if not await sees_reviewer(connection, principal, project_id, task_id, slide_id, reviewer):
        raise OtherReviewerError


async def task_started(connection: AsyncConnection, task_id: uuid.UUID) -> bool:
    moved = select(review_assignments.c.task_id).where(
        review_assignments.c.task_id == task_id,
        or_(
            review_assignments.c.submitted_at.is_not(None),
            review_assignments.c.first_read_at.is_not(None),
        ),
    )
    worked = [
        moved,
        select(review_decisions.c.task_id).where(review_decisions.c.task_id == task_id),
        select(review_edits.c.task_id).where(review_edits.c.task_id == task_id),
        select(review_skips.c.task_id).where(review_skips.c.task_id == task_id),
        select(opinions.c.task_id).where(opinions.c.task_id == task_id),
        select(annotations.c.task_id).where(annotations.c.task_id == task_id),
        select(stain_counts.c.task_id).where(stain_counts.c.task_id == task_id),
    ]
    for statement in worked:
        if await connection.scalar(select(statement.exists())):
            return True
    return False
