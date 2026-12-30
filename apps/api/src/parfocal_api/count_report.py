import uuid
from typing import Any

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.adjudications import letter_at
from parfocal_api.count_settings import CountWay
from parfocal_api.tables import review_assignments, review_task_slides, stain_counts


class SharedCountRow(BaseModel):
    slide: int
    person: str | None
    not_countable: bool
    positive: int
    negative: int
    undefined: int
    positive_share: float | None
    share_low: float | None
    share_high: float | None


class SharedCount(BaseModel):
    way: CountWay
    slides: int
    slides_ready: int
    rows: list[SharedCountRow]


async def shared_count(connection: AsyncConnection, task: Any) -> SharedCount:
    placed = (
        await connection.execute(
            select(review_task_slides.c.slide_id, review_task_slides.c.result_set_id)
            .where(review_task_slides.c.task_id == task.id)
            .order_by(review_task_slides.c.position)
        )
    ).all()
    seats = (
        await connection.execute(
            select(
                review_assignments.c.slide_id,
                review_assignments.c.user_id,
                review_assignments.c.submitted_at,
            )
            .where(
                review_assignments.c.task_id == task.id,
                review_assignments.c.released_at.is_(None),
            )
            .order_by(review_assignments.c.assigned_at, review_assignments.c.user_id)
        )
    ).all()
    letters: dict[uuid.UUID, str] = {}
    for seat in seats:
        letters.setdefault(seat.user_id, letter_at(len(letters)))
    waiting = {seat.slide_id for seat in seats if seat.submitted_at is None}
    assigned = {(seat.slide_id, seat.user_id) for seat in seats}
    way = CountWay(task.count_settings["way"])
    counts = (
        await connection.execute(
            select(stain_counts).where(
                stain_counts.c.task_id == task.id, stain_counts.c.locked_at.is_not(None)
            )
        )
    ).all()
    rows: list[SharedCountRow] = []
    ready = 0
    for number, slide in enumerate(placed, start=1):
        if slide.slide_id in waiting:
            continue
        found = [
            item
            for item in counts
            if (item.slide_id, item.result_set_id) == (slide.slide_id, slide.result_set_id)
            and (item.owner_user_id is None or (item.slide_id, item.owner_user_id) in assigned)
        ]
        ready += bool(found)
        for item in sorted(found, key=lambda each: letters.get(each.owner_user_id, "")):
            numbers: dict[str, Any] = item.submitted_numbers or {}
            rows.append(
                SharedCountRow(
                    slide=number,
                    person=letters.get(item.owner_user_id),
                    not_countable=item.not_countable is not None,
                    positive=numbers.get("positive", 0),
                    negative=numbers.get("negative", 0),
                    undefined=numbers.get("undefined", 0),
                    positive_share=numbers.get("positive_share"),
                    share_low=numbers.get("share_low"),
                    share_high=numbers.get("share_high"),
                )
            )
    return SharedCount(way=way, slides=len(placed), slides_ready=ready, rows=rows)
