import uuid
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.evaluation_rates import RateOut, rate
from parfocal_api.opinions import form_of
from parfocal_api.shared_reads import shared_reads
from parfocal_api.tables import opinions, review_assignments
from parfocal_common import evaluation as engine

FIRST_READ_COLUMNS = (
    "evaluation_version",
    "evaluation_checksum",
    "slide_id",
    "reviewer_id",
    "recorded_at",
    "form_version",
    "question",
    "label",
    "unaided_answer",
    "aided_answer",
    "outcome",
    "added_objects",
)


class FirstReadMove(BaseModel):
    to: str
    count: int


class FirstReadChange(BaseModel):
    question_key: str
    question: str
    reviewer_id: uuid.UUID
    answer: str
    stayed: int
    changed: int
    raised: int
    lowered: int
    moves: list[FirstReadMove]
    share: RateOut


@dataclass(frozen=True)
class Read:
    slide_id: uuid.UUID
    reviewer_id: uuid.UUID
    recorded_at: Any
    form_version: int
    answers: dict[str, Any]
    added: int
    aided: dict[str, Any] | None


async def reads_of(connection: AsyncConnection, task_id: uuid.UUID) -> list[Read]:
    rows = await connection.execute(
        select(
            review_assignments.c.slide_id,
            review_assignments.c.user_id,
            review_assignments.c.first_read_at,
            review_assignments.c.first_read,
            review_assignments.c.submitted_at,
            opinions.c.answers.label("aided"),
        )
        .outerjoin(
            opinions,
            (opinions.c.task_id == review_assignments.c.task_id)
            & (opinions.c.slide_id == review_assignments.c.slide_id)
            & (opinions.c.user_id == review_assignments.c.user_id),
        )
        .where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.released_at.is_(None),
            review_assignments.c.first_read_at.is_not(None),
        )
        .order_by(review_assignments.c.slide_id, review_assignments.c.user_id)
    )
    return [
        Read(
            slide_id=row.slide_id,
            reviewer_id=row.user_id,
            recorded_at=row.first_read_at,
            form_version=row.first_read["form_version"],
            answers=row.first_read["answers"],
            added=len(row.first_read["added"]),
            aided=row.aided if row.submitted_at is not None else None,
        )
        for row in rows
    ]


async def first_read_changes(
    connection: AsyncConnection, task_id: uuid.UUID
) -> list[FirstReadChange]:
    async with shared_reads(connection) as reads:
        form = reads.start(form_of(reads.connection, task_id))
        first_reads = reads.start(reads_of(reads.connection, task_id))
    _, questions = form.result()
    both = {question.key: question for question in questions if question.asked == "both"}
    pairs = [
        engine.ReadPair(
            key,
            both[key].kind,
            str(read.reviewer_id),
            str(read.slide_id),
            read.answers[key],
            read.aided[key],
        )
        for read in first_reads.result()
        if read.aided is not None
        for key in both
        if key in read.answers and key in read.aided
    ]
    return [
        FirstReadChange(
            question_key=row.key,
            question=both[row.key].label,
            reviewer_id=uuid.UUID(row.reviewer),
            answer=row.answer,
            stayed=row.stayed,
            changed=row.changed,
            raised=row.raised,
            lowered=row.lowered,
            moves=[FirstReadMove(to=to, count=count) for to, count in row.moves.items()],
            share=rate(row.share),
        )
        for row in engine.read_changes(pairs)
    ]


async def first_read_rows(
    connection: AsyncConnection, task_id: uuid.UUID, number: int, checksum: str
) -> list[dict[str, Any]]:
    _, questions = await form_of(connection, task_id)
    by_key = {question.key: question for question in questions}
    rows: list[dict[str, Any]] = []
    for read in await reads_of(connection, task_id):
        for key, answer in read.answers.items():
            question = by_key.get(key)
            if question is None:
                continue
            counted = question.asked == "both" and read.aided is not None
            aided = read.aided.get(key) if counted and read.aided is not None else None
            rows.append(
                {
                    "evaluation_version": number,
                    "evaluation_checksum": checksum,
                    "slide_id": read.slide_id,
                    "reviewer_id": read.reviewer_id,
                    "recorded_at": read.recorded_at.isoformat(),
                    "form_version": read.form_version,
                    "question": key,
                    "label": question.label,
                    "unaided_answer": answer,
                    "aided_answer": "" if aided is None else aided,
                    "outcome": engine.read_outcome(question.kind, answer, aided) or "",
                    "added_objects": read.added,
                }
            )
    return rows
