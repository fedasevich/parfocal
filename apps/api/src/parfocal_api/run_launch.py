import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import Actor, AuditAction, AuditTarget, Entry, record_entries
from parfocal_api.model_run_errors import SlideNotInProjectError
from parfocal_api.result_sets import (
    NewResultSet,
    ResultSetDraft,
    created_details,
    insert_result_sets,
)
from parfocal_api.run_area import on_tumor_map
from parfocal_api.tables import ResultSource, slides
from parfocal_common.ingest import folder_of
from parfocal_common.jobs import enqueue_many
from parfocal_common.model_runs import (
    PLAN,
    QueuedModelRun,
    RunSettings,
    plan_input,
    record_model_runs,
)
from parfocal_common.tumor_maps import PLAN as TUMOR_PLAN
from parfocal_common.tumor_maps import TumorMapInput


@dataclass(frozen=True)
class Launch:
    tenant_id: uuid.UUID
    project_id: uuid.UUID
    slide_ids: Sequence[uuid.UUID]
    settings: RunSettings
    tumor_maps: dict[uuid.UUID, uuid.UUID] | None
    result_draft: ResultSetDraft
    detector: str
    tumor: bool
    lab_model: bool
    scope_kind: str
    batch_id: uuid.UUID
    task_id: uuid.UUID | None
    started_by: uuid.UUID | None


async def slide_folders_in(
    connection: AsyncConnection, project_id: uuid.UUID, slide_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, str | None]:
    rows = await connection.execute(
        select(slides.c.id, slides.c.original_key).where(
            slides.c.id.in_(slide_ids),
            slides.c.project_id == project_id,
            slides.c.deleted_at.is_(None),
        )
    )
    found = {
        row.id: None if row.original_key is None else folder_of(row.original_key) for row in rows
    }
    if len(found) != len(slide_ids):
        raise SlideNotInProjectError
    return found


async def queued_jobs(
    connection: AsyncConnection, launch: Launch, set_ids: Sequence[uuid.UUID]
) -> list[uuid.UUID]:
    if not launch.tumor:
        inputs = [plan_input(slide_id, launch.lab_model) for slide_id in launch.slide_ids]
        return await enqueue_many(connection, PLAN, launch.tenant_id, launch.project_id, inputs)
    folders = await slide_folders_in(connection, launch.project_id, launch.slide_ids)
    inputs = [
        TumorMapInput(slide_id, set_id, folders[slide_id], launch.detector).described()
        for slide_id, set_id in zip(launch.slide_ids, set_ids, strict=True)
    ]
    return await enqueue_many(connection, TUMOR_PLAN, launch.tenant_id, launch.project_id, inputs)


def entries_of(launch: Launch, made: NewResultSet) -> tuple[Entry, Entry]:
    settings = launch.settings
    return (
        Entry(
            AuditAction.RESULT_SET_CREATED,
            AuditTarget.RESULT_SET,
            made.id,
            created_details(made.slide_id, ResultSource.RUN, launch.result_draft),
        ),
        Entry(
            AuditAction.MODEL_RUN_STARTED,
            AuditTarget.MODEL_RUN,
            made.job_id,
            {
                "project_id": str(launch.project_id),
                "slide_id": str(made.slide_id),
                "result_set_id": str(made.id),
                "batch_id": str(launch.batch_id),
                "task_id": str(launch.task_id) if launch.task_id else None,
                "scope": launch.scope_kind,
                "detector": f"{settings.detector}@{settings.detector_version}",
                "typer": (f"{settings.typer}@{settings.typer_version}" if settings.typer else None),
                "test_time_views": settings.test_time_views,
                "ordering": settings.ordering.value,
                "tier": settings.tier.value if settings.tier else None,
            },
        ),
    )


async def queue_runs(connection: AsyncConnection, launch: Launch, actor: Actor) -> list[uuid.UUID]:
    set_ids = [uuid.uuid4() for _ in launch.slide_ids]
    job_ids = await queued_jobs(connection, launch, set_ids)
    maps = launch.tumor_maps
    await record_model_runs(
        connection,
        launch.tenant_id,
        launch.project_id,
        [
            QueuedModelRun(
                job_id,
                slide_id,
                launch.settings if maps is None else on_tumor_map(launch.settings, maps[slide_id]),
            )
            for job_id, slide_id in zip(job_ids, launch.slide_ids, strict=True)
        ],
        batch_id=launch.batch_id,
        task_id=launch.task_id,
        started_by=launch.started_by,
    )
    new_sets = [
        NewResultSet(set_id, slide_id, job_id)
        for set_id, slide_id, job_id in zip(set_ids, launch.slide_ids, job_ids, strict=True)
    ]
    await insert_result_sets(
        connection,
        launch.tenant_id,
        launch.project_id,
        launch.result_draft,
        ResultSource.RUN,
        launch.started_by,
        new_sets,
    )
    await record_entries(
        connection,
        actor,
        launch.tenant_id,
        [entry for made in new_sets for entry in entries_of(launch, made)],
    )
    return job_ids
