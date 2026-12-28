import uuid
from typing import Any

from sqlalchemy import Text, func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.disagreements import complete_slides, outline_gaps, queued_why
from parfocal_api.regroupings import regroupings
from parfocal_api.shared_reads import shared_reads
from parfocal_api.tables import disagreement_decisions, review_decisions

type Rulings = dict[tuple[uuid.UUID, str, int], Any]

RULED_ANSWERS = (
    select(review_decisions)
    .join(
        disagreement_decisions,
        (disagreement_decisions.c.task_id == review_decisions.c.task_id)
        & (disagreement_decisions.c.slide_id == review_decisions.c.slide_id)
        & (disagreement_decisions.c.kind == review_decisions.c.kind)
        & (disagreement_decisions.c.number == review_decisions.c.number),
    )
    .order_by(review_decisions.c.user_id)
)


async def rulings_in_force(connection: AsyncConnection, task_id: uuid.UUID) -> Rulings:
    async with shared_reads(connection) as reads:
        chosen = reads.start(
            reads.connection.execute(
                select(
                    disagreement_decisions,
                    func.ST_AsGeoJSON(disagreement_decisions.c.outline, type_=Text()).label(
                        "outline_geojson"
                    ),
                ).where(disagreement_decisions.c.task_id == task_id)
            )
        )
        slides_read = reads.start(complete_slides(reads.connection, [task_id]))
        answered = reads.start(
            reads.connection.execute(RULED_ANSWERS.where(review_decisions.c.task_id == task_id))
        )
    rulings = {(row.slide_id, row.kind, row.number): row for row in chosen.result()}
    if not rulings:
        return {}
    complete = slides_read.result()
    answers: dict[tuple[uuid.UUID, str, int], list[Any]] = {}
    for row in answered.result():
        readers = complete.get((task_id, row.slide_id))
        if readers is not None and row.user_id in readers[0]:
            answers.setdefault((row.slide_id, row.kind, row.number), []).append(row)
    queued = {key for key, rows in answers.items() if queued_why(rows) is not None}
    if rulings.keys() - queued:
        async with shared_reads(connection) as reads:
            gaps = reads.start(outline_gaps(reads.connection, [task_id]))
            regrouped = reads.start(regroupings(reads.connection, [task_id]))
        queued |= {key[1:] for key in gaps.result().keys() | regrouped.result().keys()}
    return {key: row for key, row in rulings.items() if key in queued}
