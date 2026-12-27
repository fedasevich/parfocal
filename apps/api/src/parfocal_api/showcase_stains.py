import uuid

from sqlalchemy import func, insert, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import actor_of
from parfocal_api.principals import MemberPrincipal
from parfocal_api.projects import ProjectDraft, create_project
from parfocal_api.result_sets import ResultSetDraft, insert_result_set
from parfocal_api.sample_files import stored_facts
from parfocal_api.showcase_accounts import seat_on_project
from parfocal_api.showcase_demo import store_seeded_cells
from parfocal_api.showcase_results import CELLS_FILE, model_cells
from parfocal_api.showcase_workspaces import STAINED_SLIDE
from parfocal_api.tables import ProjectRole, ResultSource, project_classes, projects, slides
from parfocal_common.ingest import fixture_folder
from parfocal_common.object_store import ObjectStore
from parfocal_common.repository import repository_root
from parfocal_common.result_store import ResultStore

STAIN_PROJECT = "Counting Ki-67 cells"
STAIN_EXAMPLE = repository_root(__file__) / "packages/test-fixtures/stain-example"
NUCLEI_MODEL = "InstanSeg v0.1.1"
NUCLEUS_COLOUR = "#0072b2"


async def add_stain_example(
    connection: AsyncConnection,
    principal: MemberPrincipal,
    store: ObjectStore,
    results: ResultStore,
    owner: uuid.UUID | None = None,
) -> uuid.UUID | None:
    known = await connection.scalar(
        select(projects.c.id).where(
            projects.c.tenant_id == principal.tenant_id, projects.c.name == STAIN_PROJECT
        )
    )
    facts = await stored_facts(store, fixture_folder(STAINED_SLIDE.file))
    found = model_cells(STAINED_SLIDE.file, STAIN_EXAMPLE)
    if known is not None or facts is None or found is None:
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
    return project.id
