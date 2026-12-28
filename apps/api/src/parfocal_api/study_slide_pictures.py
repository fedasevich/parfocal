import uuid

from fastapi import APIRouter, Response
from sqlalchemy import select

from parfocal_api.context import CurrentPrincipal, Store, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.problems import NotFoundError
from parfocal_api.project_access import require_slide_reading
from parfocal_api.slide_thumbnail import stored_thumbnail
from parfocal_api.study_runs import refuse_study_seats
from parfocal_api.study_seats import is_study_seat
from parfocal_api.tables import project_members, slides, users
from parfocal_common.db import let_go_after_reading

SLIDE_MISSING = "Slide not found"

router = APIRouter(prefix="/api/tenant/study-slides", tags=["study"])


async def in_study_project(connection: TenantConnection, project_id: uuid.UUID) -> bool:
    subjects = await connection.scalars(
        select(users.c.subject)
        .join(project_members, project_members.c.user_id == users.c.id)
        .where(project_members.c.project_id == project_id)
    )
    return any(is_study_seat(subject) for subject in subjects)


@router.get(
    "/{slide_id}/thumbnail",
    operation_id="getStudySlideThumbnail",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}}},
    description=(
        "The picture of a slide in a recorded study, for whoever may replay the recording. "
        "It stays after the participant's project is removed. "
        "A slide with no stored thumbnail answers 204 with no body."
    ),
    **require(Permission.EDIT_PROJECTS),
)
async def get_study_slide_thumbnail(
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    store: Store,
) -> Response:
    refuse_study_seats(principal)
    row = (
        await connection.execute(
            select(slides.c.tenant_id, slides.c.project_id, slides.c.original_key).where(
                slides.c.id == slide_id
            )
        )
    ).one_or_none()
    if row is None:
        raise NotFoundError(SLIDE_MISSING)
    if not await in_study_project(connection, row.project_id):
        await require_slide_reading(connection, principal, row.project_id, slide_id, SLIDE_MISSING)
    let_go_after_reading(connection)
    return await stored_thumbnail(store, row.tenant_id, slide_id, row.original_key)
