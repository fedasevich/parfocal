import uuid

from fastapi import BackgroundTasks
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.mentions import token_for
from parfocal_api.principals import MemberPrincipal
from parfocal_api.showcase_folder import seed_http
from parfocal_api.showcase_outcomes import Placed, placed_on
from parfocal_api.showcase_roles import REVIEWER, ROLE_REVIEW, task_named, tour_sets
from parfocal_api.tables import Role, projects, users
from parfocal_api.tables.threads import AnchorKind
from parfocal_api.threads import (
    Anchor,
    MessageCreate,
    ThreadCreate,
    create_thread,
    reply_to_thread,
    resolve_thread,
)
from parfocal_common.result_store import ResultStore

BORDER_TITLE = "Is the border of this region right"
BORDER_ASK = "please look at the edge of this region and tell me whether it is drawn too wide"
BORDER_ANSWER = "It runs a little past the tissue on the left, I would pull it in"
FOCUS_TITLE = "The corner of this slide is out of focus"
FOCUS_BODY = "The lower left corner is blurred, so I did not decide anything there"
FOCUS_CLOSING = "Thanks, the scan is fine for this task, I am closing this"
SECOND_TITLE = "Same stain as the first slide"
SECOND_BODY = "This region looks like the one on the first slide, is that the same finding"
POINT = {"type": "Point", "coordinates": [900, 700]}
SEEDED_THREAD_TITLES = (BORDER_TITLE, FOCUS_TITLE, SECOND_TITLE)


def point_anchor() -> Anchor:
    return Anchor.model_validate({"kind": "point", "geometry": POINT})


def object_anchor(placed: Placed) -> Anchor:
    return Anchor(kind=AnchorKind.OBJECT, object_id=placed.object)


async def reviewer_principal(
    connection: AsyncConnection, tenant_id: uuid.UUID, user_id: uuid.UUID
) -> MemberPrincipal:
    subject = await connection.scalar(select(users.c.subject).where(users.c.id == user_id))
    return MemberPrincipal(str(subject), tenant_id, user_id, Role.REVIEWER, False)


async def seed_role_comments(
    connection: AsyncConnection,
    researcher: MemberPrincipal,
    results: ResultStore,
    project_id: uuid.UUID,
    reviewers: list[uuid.UUID],
) -> None:
    task_id = await task_named(connection, project_id, ROLE_REVIEW)
    sets = await tour_sets(connection, project_id)
    if task_id is None or len(sets) < 2 or not reviewers:
        return
    first_slide, second_slide = list(sets)
    first = await reviewer_principal(connection, researcher.tenant_id, reviewers[0])
    second = (
        first
        if len(reviewers) < 2
        else await reviewer_principal(connection, researcher.tenant_id, reviewers[1])
    )
    http = seed_http(results)
    background = BackgroundTasks()
    placed = await placed_on(
        connection, [(slide, set_id) for slide, set_id in sets.items() if set_id is not None]
    )
    on_first = [item for item in placed if item.slide_id == first_slide]
    on_second = [item for item in placed if item.slide_id == second_slide]

    border = await create_thread(
        task_id,
        first_slide,
        ThreadCreate(
            title=BORDER_TITLE,
            body=f"{token_for(first.user_id)} {BORDER_ASK}",
            anchor=object_anchor(on_first[0]) if on_first else point_anchor(),
        ),
        researcher,
        connection,
        http,
        background,
    )
    await reply_to_thread(
        task_id,
        first_slide,
        border.id,
        MessageCreate(body=BORDER_ANSWER),
        first,
        connection,
        http,
        background,
    )

    focus = await create_thread(
        task_id,
        first_slide,
        ThreadCreate(title=FOCUS_TITLE, body=FOCUS_BODY, anchor=point_anchor()),
        first,
        connection,
        http,
        background,
    )
    await reply_to_thread(
        task_id,
        first_slide,
        focus.id,
        MessageCreate(body=FOCUS_CLOSING),
        researcher,
        connection,
        http,
        background,
    )
    await resolve_thread(task_id, first_slide, focus.id, researcher, connection)

    await create_thread(
        task_id,
        second_slide,
        ThreadCreate(
            title=SECOND_TITLE,
            body=SECOND_BODY,
            anchor=object_anchor(on_second[0]) if on_second else point_anchor(),
        ),
        second,
        connection,
        http,
        background,
    )


async def seed_comments(
    connection: AsyncConnection,
    researcher: MemberPrincipal,
    results: ResultStore,
    gallery: str,
    seats: dict[str, list[uuid.UUID]],
) -> None:
    project_id = await connection.scalar(
        select(projects.c.id).where(
            projects.c.tenant_id == researcher.tenant_id, projects.c.name == gallery
        )
    )
    if project_id is not None:
        await seed_role_comments(
            connection, researcher, results, project_id, seats.get(REVIEWER, [])
        )
