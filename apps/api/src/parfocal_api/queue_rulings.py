import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.disagreements import complete_slides, outline_gaps, queued_why
from parfocal_api.regroupings import regroupings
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
    rulings = {
        (row.slide_id, row.kind, row.number): row
        for row in await connection.execute(
            select(
                disagreement_decisions,
                func.ST_AsGeoJSON(disagreement_decisions.c.outline).label("outline_geojson"),
            ).where(disagreement_decisions.c.task_id == task_id)
        )
    }
    if not rulings:
        return {}
    complete = await complete_slides(connection, [task_id])
    answers: dict[tuple[uuid.UUID, str, int], list[Any]] = {}
    for row in await connection.execute(RULED_ANSWERS.where(review_decisions.c.task_id == task_id)):
        readers = complete.get((task_id, row.slide_id))
        if readers is not None and row.user_id in readers[0]:
            answers.setdefault((row.slide_id, row.kind, row.number), []).append(row)
    queued = {key for key, rows in answers.items() if queued_why(rows) is not None}
    if rulings.keys() - queued:
        queued |= {key[1:] for key in await outline_gaps(connection, [task_id])}
    if rulings.keys() - queued:
        queued |= {key[1:] for key in await regroupings(connection, [task_id])}
    return {key: row for key, row in rulings.items() if key in queued}
