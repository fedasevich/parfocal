import asyncio
import logging
import uuid
from datetime import UTC, date, datetime, timedelta

import httpx2
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from parfocal_api.deactivation import finish_due_deactivations
from parfocal_api.notifications import deliver_pending_emails
from parfocal_api.realtime import REALTIME_TIMEOUT_SECONDS, Realtime, realtime_for
from parfocal_api.settings import ApiSettings
from parfocal_api.tables import (
    NotificationKind,
    notifications,
    review_assignments,
    review_tasks,
    tenants,
)
from parfocal_api.task_notices import iso, told
from parfocal_common.clients import EmailSender
from parfocal_common.db import (
    DatabaseScope,
    create_engine,
    require_row_security,
    scoped_transaction,
)
from parfocal_common.jobs import PLATFORM
from parfocal_common.settings import load_settings

logger = logging.getLogger("parfocal.api.sweeps")


def reminder_due(due_on: date, reminder_days: list[int], today: date) -> int | None:
    if today > due_on:
        return None
    reached = [days for days in reminder_days if today >= due_on - timedelta(days=days)]
    return min(reached) if reached else None


async def already_reminded(
    connection: AsyncConnection, task_id: uuid.UUID, user_id: uuid.UUID, due_on: date, days: int
) -> bool:
    found = await connection.scalar(
        select(notifications.c.id)
        .where(
            notifications.c.task_id == task_id,
            notifications.c.user_id == user_id,
            notifications.c.kind == NotificationKind.TASK_DUE_SOON,
            notifications.c.payload["due_on"].astext == iso(due_on),
            notifications.c.payload["days_before"].astext == str(days),
        )
        .limit(1)
    )
    return found is not None


async def remind_workspace(connection: AsyncConnection, today: date) -> int:
    tasks = (
        await connection.execute(
            select(review_tasks)
            .where(
                review_tasks.c.due_on.is_not(None),
                review_tasks.c.due_on >= today,
                review_tasks.c.archived_at.is_(None),
                review_tasks.c.withdrawn_at.is_(None),
                func.cardinality(review_tasks.c.reminder_days) > 0,
            )
            .order_by(review_tasks.c.id)
        )
    ).all()
    sent = 0
    for task in tasks:
        days = reminder_due(task.due_on, list(task.reminder_days), today)
        if days is None:
            continue
        reviewers = (
            await connection.scalars(
                select(review_assignments.c.user_id)
                .distinct()
                .where(
                    review_assignments.c.task_id == task.id,
                    review_assignments.c.released_at.is_(None),
                    review_assignments.c.submitted_at.is_(None),
                )
                .order_by(review_assignments.c.user_id)
            )
        ).all()
        for reviewer in reviewers:
            if await already_reminded(connection, task.id, reviewer, task.due_on, days):
                continue
            await told(
                connection,
                task,
                [reviewer],
                NotificationKind.TASK_DUE_SOON,
                {"due_on": iso(task.due_on), "days_before": days},
            )
            sent += 1
    return sent


async def tenant_ids_of(engine: AsyncEngine) -> list[uuid.UUID]:
    async with scoped_transaction(engine, PLATFORM) as connection:
        return list(await connection.scalars(select(tenants.c.id).order_by(tenants.c.id)))


async def remind_every_workspace(engine: AsyncEngine, today: date) -> int:
    sent = 0
    for tenant_id in await tenant_ids_of(engine):
        async with scoped_transaction(engine, DatabaseScope(tenant_id=tenant_id)) as connection:
            sent += await remind_workspace(connection, today)
    return sent


async def deliver_every_workspace(
    engine: AsyncEngine, sender: EmailSender, origin: str, now: datetime
) -> int:
    sent = 0
    for tenant_id in await tenant_ids_of(engine):
        async with scoped_transaction(engine, DatabaseScope(tenant_id=tenant_id)) as connection:
            sent += await deliver_pending_emails(connection, sender, origin, now)
    return sent


async def run_sweeps(
    engine: AsyncEngine, sender: EmailSender, origin: str, now: datetime, live: Realtime
) -> dict[str, int]:
    today = now.astimezone(UTC).date()
    finished = len(await finish_due_deactivations(engine, today, live))
    reminded = await remind_every_workspace(engine, today)
    emailed = await deliver_every_workspace(engine, sender, origin, now)
    counts = {"deactivated": finished, "reminded": reminded, "emailed": emailed}
    if any(counts.values()):
        logger.info("scheduled sweeps ran", extra=counts)
    return counts


async def run_once(settings: ApiSettings) -> dict[str, int]:
    from parfocal_api.app import PRODUCTION_FACTORIES, public_origin
    from parfocal_common.clients import select_clients

    engine = create_engine(str(settings.database_url))
    try:
        await require_row_security(engine)
        clients = select_clients(settings, PRODUCTION_FACTORIES)
        async with httpx2.AsyncClient(timeout=REALTIME_TIMEOUT_SECONDS) as http:
            live = realtime_for(settings, http)
            return await run_sweeps(
                engine, clients.email, public_origin(settings), datetime.now(UTC), live
            )
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run_once(load_settings(ApiSettings)))
