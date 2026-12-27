import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import func, insert, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotations import author_of
from parfocal_api.blinding import require_ai_shown, sees_whole
from parfocal_api.count_settings import CountSettings
from parfocal_api.principals import Principal
from parfocal_api.problems import BadRequestError, ConflictError, NotFoundError
from parfocal_api.result_sets import set_row
from parfocal_api.reviewed_layer import assigned_slide, task_slide
from parfocal_api.stain_counts import (
    OtherCountHiddenError,
    counts_hidden,
    measurement_of,
    require_counts_shown,
)
from parfocal_api.stain_rules import StainNotMeasuredError, StainRules
from parfocal_api.tables import (
    CountWay,
    StainStatus,
    review_assignments,
    review_tasks,
    stain_count_revisions,
    stain_counts,
)
from parfocal_api.task_kinds import count_only


class CountsStillOpenError(ConflictError):
    code = "counts-still-open"
    title = "Not everyone has submitted their count of this slide"


class CountSubmittedError(ConflictError):
    code = "count-submitted"
    title = "This count is submitted. A project owner can open it again"


class NameAPersonError(BadRequestError):
    code = "name-a-person"
    title = "Say whose count you mean"


@dataclass(frozen=True)
class CountSeat:
    task: Any
    result_set: Any
    settings: CountSettings
    inside: list[str] | None
    people: Mapping[uuid.UUID, datetime | None]
    me: uuid.UUID | None

    @property
    def own(self) -> bool:
        return self.settings.way is CountWay.OWN

    @property
    def assigned(self) -> bool:
        return self.me is not None and self.me in self.people

    @property
    def waiting(self) -> list[uuid.UUID]:
        return [user for user, submitted in self.people.items() if submitted is None]

    @property
    def start(self) -> StainRules:
        return StainRules(cutoffs=[self.settings.cutoff], undefined=self.settings.undefined)


async def people_on(
    connection: AsyncConnection, task_id: uuid.UUID, slide_id: uuid.UUID
) -> dict[uuid.UUID, datetime | None]:
    rows = await connection.execute(
        select(review_assignments.c.user_id, review_assignments.c.submitted_at)
        .where(
            review_assignments.c.task_id == task_id,
            review_assignments.c.slide_id == slide_id,
            review_assignments.c.released_at.is_(None),
        )
        .order_by(review_assignments.c.assigned_at, review_assignments.c.user_id)
    )
    return {row.user_id: row.submitted_at for row in rows}


async def seat_of(
    connection: AsyncConnection, principal: Principal, task_id: uuid.UUID, slide_id: uuid.UUID
) -> CountSeat:
    row = await task_slide(connection, principal, task_id, slide_id)
    people = await people_on(connection, task_id, slide_id)
    me = author_of(principal)
    if me not in people and not await sees_whole(connection, principal, row.project_id):
        raise NotFoundError("Task slide not found")
    count_only(row.kind)
    await require_ai_shown(connection, principal, row.project_id, slide_id)
    stored = (
        await connection.execute(
            select(review_tasks.c.count_settings, review_tasks.c.scope_inside).where(
                review_tasks.c.id == task_id
            )
        )
    ).one()
    return CountSeat(
        task=row,
        result_set=await set_row(connection, principal, row.result_set_id),
        settings=CountSettings.model_validate(stored.count_settings),
        inside=stored.scope_inside,
        people=people,
        me=me,
    )


async def seat_to_change(
    connection: AsyncConnection, principal: Principal, task_id: uuid.UUID, slide_id: uuid.UUID
) -> CountSeat:
    await assigned_slide(connection, principal, task_id, slide_id, review=False)
    seat = await seat_of(connection, principal, task_id, slide_id)
    if not seat.own:
        await require_counts_shown(connection, principal, slide_id)
    return seat


def chosen(seat: CountSeat, owner: uuid.UUID | None) -> list[Any]:
    return [
        stain_counts.c.task_id == seat.task.task_id,
        stain_counts.c.slide_id == seat.task.slide_id,
        stain_counts.c.result_set_id == seat.result_set.id,
        stain_counts.c.owner_user_id.is_(None)
        if owner is None
        else stain_counts.c.owner_user_id == owner,
    ]


async def count_row(connection: AsyncConnection, seat: CountSeat, owner: uuid.UUID | None) -> Any:
    return (
        await connection.execute(select(stain_counts).where(*chosen(seat, owner)))
    ).one_or_none()


async def whose_count(
    connection: AsyncConnection, principal: Principal, seat: CountSeat, wanted: uuid.UUID | None
) -> uuid.UUID | None:
    if not seat.own:
        await require_counts_shown(connection, principal, seat.task.slide_id)
        return None
    if wanted is None and seat.assigned:
        return seat.me
    if wanted is None:
        raise CountsStillOpenError if seat.waiting else NameAPersonError
    if wanted not in seat.people:
        raise NotFoundError("This person does not count this slide")
    if wanted != seat.me and (
        seat.waiting or await counts_hidden(connection, principal, seat.task.slide_id)
    ):
        raise OtherCountHiddenError
    return wanted


async def require_measured(connection: AsyncConnection, seat: CountSeat) -> None:
    measurement = await measurement_of(connection, seat.result_set.id)
    if measurement is None or measurement.status != StainStatus.READY:
        raise StainNotMeasuredError


async def held_count(connection: AsyncConnection, seat: CountSeat) -> Any:
    owner = seat.me if seat.own else None
    start = seat.start.model_dump()
    tenant_id = seat.task.tenant_id
    made = await connection.scalar(
        upsert(stain_counts)
        .values(
            tenant_id=tenant_id,
            result_set_id=seat.result_set.id,
            task_id=seat.task.task_id,
            slide_id=seat.task.slide_id,
            owner_user_id=owner,
            revision=0,
            rules=start,
        )
        .on_conflict_do_nothing()
        .returning(stain_counts.c.id)
    )
    if made is not None:
        await connection.execute(
            insert(stain_count_revisions).values(
                tenant_id=tenant_id,
                count_id=made,
                revision=0,
                rules=start,
                changed_by_user_id=seat.me,
            )
        )
    held = (
        await connection.execute(select(stain_counts).where(*chosen(seat, owner)).with_for_update())
    ).one()
    if held.locked_at is not None:
        raise CountSubmittedError
    return held


async def mark_submitted(
    connection: AsyncConnection, seat: CountSeat, people: Sequence[uuid.UUID], *, submitted: bool
) -> None:
    await connection.execute(
        update(review_assignments)
        .where(
            review_assignments.c.task_id == seat.task.task_id,
            review_assignments.c.slide_id == seat.task.slide_id,
            review_assignments.c.user_id.in_(people),
            review_assignments.c.released_at.is_(None),
        )
        .values(
            submitted_at=func.now() if submitted else None,
            first_submitted_at=func.coalesce(
                review_assignments.c.first_submitted_at,
                func.now() if submitted else review_assignments.c.submitted_at,
            ),
        )
    )
