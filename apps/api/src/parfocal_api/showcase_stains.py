import uuid
from collections.abc import Sequence

from fastapi import BackgroundTasks
from sqlalchemy import func, insert, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import actor_of
from parfocal_api.count_settings import CountSettings
from parfocal_api.principals import MemberPrincipal
from parfocal_api.projects import ProjectDraft, create_project
from parfocal_api.realtime import NoRealtime
from parfocal_api.result_sets import ResultSetDraft, insert_result_set
from parfocal_api.review_tasks import REVIEWING_ROLES, SlideSet, TaskDraft, create_review_task
from parfocal_api.sample_files import stored_facts
from parfocal_api.seed_request import seed_request
from parfocal_api.showcase_accounts import seat_on_project
from parfocal_api.showcase_demo import store_seeded_cells
from parfocal_api.showcase_results import CELLS_FILE, model_cells
from parfocal_api.showcase_workspaces import STAINED_SLIDE
from parfocal_api.stain_counts import ask_for_stain
from parfocal_api.tables import (
    CountWay,
    ProjectRole,
    ResultSource,
    ResultStatus,
    TaskKind,
    TaskSplit,
    memberships,
    project_classes,
    project_members,
    projects,
    result_sets,
    review_tasks,
    slides,
)
from parfocal_common.ingest import fixture_folder
from parfocal_common.object_store import ObjectStore
from parfocal_common.repository import repository_root
from parfocal_common.result_store import ResultStore

STAIN_PROJECT = "Counting Ki-67 cells"
COUNTING_TASK = "Count Ki-67 positive nuclei"
STAIN_EXAMPLE = repository_root(__file__) / "packages/test-fixtures/stain-example"
NUCLEI_MODEL = "InstanSeg v0.1.1"
NUCLEUS_COLOUR = "#0072b2"


async def add_counting_task(
    connection: AsyncConnection,
    principal: MemberPrincipal,
    results: ResultStore,
    project_id: uuid.UUID,
    people: Sequence[uuid.UUID],
) -> uuid.UUID | None:
    seeded = await connection.scalar(
        select(review_tasks.c.id)
        .where(review_tasks.c.project_id == project_id, review_tasks.c.name == COUNTING_TASK)
        .limit(1)
    )
    nuclei = (
        await connection.execute(
            select(result_sets)
            .join(slides, slides.c.id == result_sets.c.slide_id)
            .where(
                result_sets.c.project_id == project_id,
                result_sets.c.status == ResultStatus.READY,
                result_sets.c.cell_count > 0,
                slides.c.label == STAINED_SLIDE.file,
                slides.c.deleted_at.is_(None),
            )
            .order_by(result_sets.c.created_at)
            .limit(1)
        )
    ).one_or_none()
    members = await connection.scalars(
        select(memberships.c.user_id).where(
            memberships.c.tenant_id == principal.tenant_id, memberships.c.user_id.in_(people)
        )
    )
    counting = sorted(set(members), key=people.index)
    if seeded is not None or nuclei is None or not counting:
        return None
    for user_id in counting:
        await seat_on_project(
            connection, principal.tenant_id, user_id, ProjectRole.REVIEWER, project_id
        )
    allowed = set(
        await connection.scalars(
            select(project_members.c.user_id).where(
                project_members.c.project_id == project_id,
                project_members.c.user_id.in_(counting),
                project_members.c.role.in_(REVIEWING_ROLES),
            )
        )
    )
    counting = [user_id for user_id in counting if user_id in allowed]
    if not counting:
        return None
    await ask_for_stain(connection, principal, nuclei)
    task = await create_review_task(
        project_id,
        TaskDraft(
            name=COUNTING_TASK,
            description="Count the brown nuclei as positive and the blue ones as negative.",
            kind=TaskKind.COUNT,
            count=CountSettings(way=CountWay.TOGETHER),
            slide_ids=[nuclei.slide_id],
            result_sets=[SlideSet(slide_id=nuclei.slide_id, result_set_id=nuclei.id)],
            reviewer_ids=counting,
            split=TaskSplit.EVERYONE,
        ),
        principal,
        connection,
        results,
        NoRealtime(),
        BackgroundTasks(),
        seed_request(),
    )
    return task.id


async def add_stain_example(
    connection: AsyncConnection,
    principal: MemberPrincipal,
    store: ObjectStore,
    results: ResultStore,
    owner: uuid.UUID | None = None,
    partner: uuid.UUID | None = None,
) -> uuid.UUID | None:
    people = [person for person in (owner or principal.user_id, partner) if person is not None]
    known = await connection.scalar(
        select(projects.c.id).where(
            projects.c.tenant_id == principal.tenant_id, projects.c.name == STAIN_PROJECT
        )
    )
    facts = await stored_facts(store, fixture_folder(STAINED_SLIDE.file))
    found = model_cells(STAINED_SLIDE.file, STAIN_EXAMPLE)
    if known is not None:
        await add_counting_task(connection, principal, results, known, people)
        return None
    if facts is None or found is None:
        return None
    project = await create_project(ProjectDraft(name=STAIN_PROJECT), principal, connection)
    if owner is not None:
        await seat_on_project(connection, principal.tenant_id, owner, ProjectRole.OWNER, project.id)
    await connection.execute(
        insert(project_classes),
        [
            {
                "tenant_id": principal.tenant_id,
                "project_id": project.id,
                "key": key,
                "name": name,
                "colour": NUCLEUS_COLOUR,
            }
            for key, name in enumerate(found.classes, start=1)
        ],
    )
    slide = (
        await connection.execute(
            insert(slides)
            .values(
                tenant_id=principal.tenant_id,
                project_id=project.id,
                label=STAINED_SLIDE.file,
                **{**facts.model_dump(), "stain": STAINED_SLIDE.stain, "published_at": func.now()},
            )
            .returning(slides.c.id, slides.c.project_id)
        )
    ).one()
    set_id = await insert_result_set(
        connection,
        principal.tenant_id,
        slide,
        ResultSetDraft(
            name="InstanSeg nuclei",
            model_version=NUCLEI_MODEL,
            classes=found.classes,
            source_file=CELLS_FILE,
        ),
        ResultSource.IMPORT,
        actor_of(principal),
        principal.user_id,
    )
    await store_seeded_cells(
        connection,
        results,
        principal.tenant_id,
        slide.id,
        set_id,
        found.cells,
        len(found.classes),
    )
    await add_counting_task(connection, principal, results, project.id, people)
    return project.id
