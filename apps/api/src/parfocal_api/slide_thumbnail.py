import uuid

from fastapi import APIRouter, Response

from parfocal_api.context import CurrentPrincipal, Store, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.slide_coverage import readable_slide
from parfocal_common.db import let_go_after_reading
from parfocal_common.ingest import FIXTURES_PREFIX, folder_of, slide_prefix
from parfocal_common.object_store import ObjectStore, StorageError

THUMBNAIL_FILE = "thumbnail.jpg"
THUMBNAIL_HEADERS = {"Cache-Control": "private, max-age=3600"}


async def stored_thumbnail(
    store: ObjectStore, tenant_id: uuid.UUID, slide_id: uuid.UUID, original_key: str | None
) -> Response:
    own = f"{slide_prefix(tenant_id, slide_id)}{THUMBNAIL_FILE}"
    keys = [own]
    if original_key is not None:
        beside_original = f"{folder_of(original_key)}{THUMBNAIL_FILE}"
        if beside_original != own and not original_key.startswith(FIXTURES_PREFIX):
            keys.append(beside_original)
    stored = None
    for key in keys:
        try:
            stored = await store.get_object(key)
            break
        except StorageError as error:
            if error.status != 404:
                raise
    if stored is None:
        return Response(status_code=204, headers=THUMBNAIL_HEADERS)
    return Response(stored, media_type="image/jpeg", headers=THUMBNAIL_HEADERS)


router = APIRouter(prefix="/api/slides/{slide_id}/thumbnail", tags=["slides"])


@router.get(
    "",
    operation_id="getSlideThumbnail",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}}},
    description="A slide with no stored thumbnail yet answers 204 with no body.",
    **require(Permission.SEE_SLIDES),
)
async def get_slide_thumbnail(
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    store: Store,
) -> Response:
    row = await readable_slide(connection, principal, slide_id)
    let_go_after_reading(connection)
    return await stored_thumbnail(store, row.tenant_id, slide_id, row.original_key)
