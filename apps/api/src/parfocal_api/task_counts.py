import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response

from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.region_measurements import CSV_RESPONSE
from parfocal_api.stain_counts import (
    AllStainMarks,
    StainCount,
    StainCountChange,
    StainMarkChanges,
    StainMarks,
)
from parfocal_api.stain_table import StainTable
from parfocal_api.task_count_models import (
    CountAgreement,
    CountedCell,
    CountEdit,
    CountEditChange,
    CountEditDraft,
    CountSubmission,
    FinishedCount,
    InsideCells,
    TaskCountState,
)

router = APIRouter(
    prefix="/api/review-tasks/{task_id}/slides/{slide_id}/count", tags=["review-tasks"]
)
set_router = APIRouter(prefix="/api/result-sets/{result_set_id}/stain", tags=["result-sets"])

Whose = Annotated[
    uuid.UUID | None,
    Query(description="Whose own count to read. Without it, the reader's own"),
]
READS = require(Permission.SEE_SLIDES)
WRITES = require(Permission.REVIEW, write=True)


@router.get("", operation_id="getTaskCount", **READS)
async def get_task_count(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Whose = None,
) -> TaskCountState:
    raise NotImplementedError


@router.post("/measure", operation_id="measureTaskCount", status_code=202, **WRITES)
async def measure_task_count(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> TaskCountState:
    raise NotImplementedError


@router.put("/rules", operation_id="changeTaskCount", **WRITES)
async def change_task_count(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    change: StainCountChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> StainCount:
    raise NotImplementedError


@router.get("/marks", operation_id="listTaskCountMarks", **READS)
async def list_task_count_marks(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Whose = None,
) -> AllStainMarks:
    raise NotImplementedError


@router.put("/marks", operation_id="changeTaskCountMarks", **WRITES)
async def change_task_count_marks(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    changes: StainMarkChanges,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> StainMarks:
    raise NotImplementedError


@router.get("/cells/{cell}", operation_id="getCountedCell", **READS)
async def get_counted_cell(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    cell: int,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Whose = None,
) -> CountedCell:
    raise NotImplementedError


@router.get("/inside", operation_id="listCellsInside", **READS)
async def list_cells_inside(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> InsideCells:
    raise NotImplementedError


@router.get("/edits", operation_id="listCountEdits", **READS)
async def list_count_edits(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Whose = None,
) -> list[CountEdit]:
    raise NotImplementedError


@router.post("/edits", operation_id="addCountEdit", status_code=201, **WRITES)
async def add_count_edit(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    draft: CountEditDraft,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> CountEdit:
    raise NotImplementedError


@router.patch("/edits/{edit_id}", operation_id="changeCountEdit", **WRITES)
async def change_count_edit(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    edit_id: uuid.UUID,
    change: CountEditChange,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> CountEdit:
    raise NotImplementedError


@router.delete("/edits/{edit_id}", operation_id="removeCountEdit", status_code=204, **WRITES)
async def remove_count_edit(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    edit_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> None:
    raise NotImplementedError


@router.post("/submit", operation_id="submitTaskCount", **WRITES)
async def submit_task_count(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    submission: CountSubmission,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> TaskCountState:
    raise NotImplementedError


@router.post(
    "/reopen", operation_id="reopenTaskCount", **require(Permission.EDIT_PROJECTS, write=True)
)
async def reopen_task_count(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Annotated[
        uuid.UUID | None, Query(description="Whose own count to open. Not for a shared count")
    ] = None,
) -> TaskCountState:
    raise NotImplementedError


@router.get("/table", operation_id="getTaskCountTable", **READS)
async def get_task_count_table(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Whose = None,
) -> StainTable:
    raise NotImplementedError


@router.get(
    "/table.csv",
    operation_id="downloadTaskCountTable",
    response_class=Response,
    responses=CSV_RESPONSE,
    **READS,
)
async def download_task_count_table(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    user_id: Annotated[
        uuid.UUID | None,
        Query(description="Without it, the reader's open count, or everyone once all submitted"),
    ] = None,
) -> Response:
    raise NotImplementedError


@router.get("/agreement", operation_id="getCountAgreement", **READS)
async def get_count_agreement(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> CountAgreement:
    raise NotImplementedError


@set_router.get("/finished-counts", operation_id="listFinishedCounts", **READS)
async def list_finished_counts(
    result_set_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> list[FinishedCount]:
    raise NotImplementedError
