import uuid
from dataclasses import dataclass
from functools import cache
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Response
from pydantic import BaseModel
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, actor_of
from parfocal_api.class_templates import TaxonomyTemplate
from parfocal_api.context import CurrentPrincipal, Store, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import MemberPrincipal
from parfocal_api.projects import (
    IN_THIS_TENANT,
    LIVE,
    OnlyMembersCreateProjectsError,
    Project,
    ProjectDraft,
    audit,
    create_project,
    project_of,
)
from parfocal_api.realtime import NoRealtime
from parfocal_api.result_sets import (
    RegionRow,
    ResultSetDraft,
    add_regions,
    finish,
    insert_result_set,
)
from parfocal_api.review_order import Results
from parfocal_api.review_tasks import SlideSet, TaskDraft, create_review_task
from parfocal_api.sample_files import SampleFile, stored_facts
from parfocal_api.sample_tumor_maps import store_tumor_map
from parfocal_api.seed_request import seed_request
from parfocal_api.showcase_demo import order_now, store_seeded_cells
from parfocal_api.tables import (
    AnalysisTemplate,
    ResultObjectKind,
    ResultSource,
    TaskScope,
    TaskSplit,
    folders,
    projects,
    slides,
)
from parfocal_api.task_scope import Scope
from parfocal_common.chunk_store import Cell
from parfocal_common.ingest import fixture_folder
from parfocal_common.object_store import ObjectStore
from parfocal_common.result_store import ResultStore

SAMPLE_NAME = "Sample · sentinel nodes"
SAMPLE_TASK = "Try a review"
SAMPLE_SLIDES = ("tumor_001", "tumor_002", "tumor_003", "normal_001")
SAMPLE_FOLDERS = {
    "CMU-1 file formats": ("CMU-1.ndpi", "CMU-1.tiff", "CMU-1-JP2K-33005-v2.zip"),
    "Other scanners": ("Leica-1.scn", "Philips-4.tiff", "Huron-1-40x.tif", "Argos-1.avs"),
}
SAMPLE_MODEL = "CAMELYON tumor model"
SAMPLE_CELL_SET = "Cell typer"
SAMPLE_CELLS_CHECKED = 20
SAMPLE_RESULTS = Path(__file__).with_name("sample_results.json")


class SampleRegion(BaseModel):
    wkt: str
    class_position: int
    score: int


class SampleCell(BaseModel):
    ring: list[float]
    class_index: int
    score: int
    probs: list[int] | None = None


class SampleSlide(BaseModel):
    label: str
    facts: SampleFile | None = None
    reviewed: bool = False
    classes: list[str] = []
    regions: list[SampleRegion] = []
    cell_classes: list[str] = []
    cells: list[SampleCell] = []


class SampleResults(BaseModel):
    model: str
    cell_model: str
    slides: list[SampleSlide]


class SampleOutline(BaseModel):
    slides: int
    review_slides: int
    cell_review_slides: int
    result_sets: int
    cells: int
    run_slide: str | None


@dataclass
class SeededSets:
    regions: dict[uuid.UUID, uuid.UUID]
    cells: dict[uuid.UUID, uuid.UUID]


router = APIRouter(prefix="/api/projects", tags=["projects"])
outline_router = APIRouter(prefix="/api/sample-project", tags=["projects"])


@cache
def sample_results() -> SampleResults:
    return SampleResults.model_validate_json(SAMPLE_RESULTS.read_bytes())


def sample_outline() -> SampleOutline:
    bundled = sample_results().slides
    empty = [slide.label for slide in bundled if not slide.regions and not slide.cells]
    return SampleOutline(
        slides=len(bundled),
        review_slides=sum(slide.reviewed for slide in bundled),
        cell_review_slides=sum(slide.reviewed and bool(slide.cells) for slide in bundled),
        result_sets=sum(bool(slide.regions) + bool(slide.cells) for slide in bundled),
        cells=sum(len(slide.cells) for slide in bundled),
        run_slide=empty[0] if empty else None,
    )


def cells_of(slide: SampleSlide) -> list[Cell]:
    return [
        Cell(
            number=number,
            ring=tuple(cell.ring),
            class_index=cell.class_index,
            score=cell.score,
            probs=cell.probs,
        )
        for number, cell in enumerate(slide.cells, start=1)
    ]


def shows_tumor(slide: SampleSlide) -> bool:
    return any(name.lower().startswith("tum") for name in slide.classes)


def regions(slide: SampleSlide) -> list[RegionRow]:
    return [
        RegionRow(
            kind=ResultObjectKind.REGION,
            number=number,
            wkt=region.wkt,
            class_position=region.class_position,
            score=region.score,
        )
        for number, region in enumerate(slide.regions, start=1)
    ]


async def live_sample(connection: AsyncConnection) -> uuid.UUID | None:
    return await connection.scalar(
        select(projects.c.id).where(IN_THIS_TENANT, LIVE, projects.c.sample.is_(True))
    )


async def seed_folders(
    connection: AsyncConnection, principal: MemberPrincipal, project_id: uuid.UUID
) -> dict[str, uuid.UUID]:
    ids = {name: uuid.uuid4() for name in SAMPLE_FOLDERS}
    await connection.execute(
        folders.insert(),
        [
            {
                "id": folder_id,
                "tenant_id": principal.tenant_id,
                "project_id": project_id,
                "name": name,
                "position": position,
                "created_by_user_id": principal.user_id,
            }
            for position, (name, folder_id) in enumerate(ids.items(), start=1)
        ],
    )
    return {label: ids[name] for name, labels in SAMPLE_FOLDERS.items() for label in labels}


async def seed_slides(
    connection: AsyncConnection,
    store: ObjectStore,
    principal: MemberPrincipal,
    project_id: uuid.UUID,
) -> dict[uuid.UUID, SampleSlide]:
    folder_of_label = await seed_folders(connection, principal, project_id)
    created: dict[uuid.UUID, SampleSlide] = {}
    for slide in sample_results().slides:
        stored = slide.facts or await stored_facts(store, fixture_folder(slide.label))
        file = {} if stored is None else {**stored.model_dump(), "published_at": func.now()}
        slide_id = await connection.scalar(
            slides.insert()
            .values(
                tenant_id=principal.tenant_id,
                project_id=project_id,
                folder_id=folder_of_label.get(slide.label),
                label=slide.label,
                stain="H&E",
                **file,
            )
            .returning(slides.c.id)
        )
        assert isinstance(slide_id, uuid.UUID)
        created[slide_id] = slide
    return created


async def seed_results(
    connection: AsyncConnection,
    principal: MemberPrincipal,
    store: ResultStore,
    seeded: dict[uuid.UUID, SampleSlide],
) -> SeededSets:
    sets = SeededSets({}, {})
    bundle = sample_results()
    for slide_id, slide in seeded.items():
        row = (
            await connection.execute(
                select(
                    slides.c.id,
                    slides.c.project_id,
                    slides.c.width,
                    slides.c.height,
                    slides.c.mpp_x,
                ).where(slides.c.id == slide_id)
            )
        ).one()
        if slide.regions:
            draft = ResultSetDraft(
                name=SAMPLE_MODEL, model_version=bundle.model, classes=slide.classes
            )
            set_id = await insert_result_set(
                connection,
                principal.tenant_id,
                row,
                draft,
                ResultSource.IMPORT,
                actor_of(principal),
                principal.user_id,
            )
            await add_regions(connection, set_id, regions(slide))
            await finish(connection, set_id)
            if row.width and row.height and shows_tumor(slide):
                await store_tumor_map(
                    store,
                    principal.tenant_id,
                    slide_id,
                    set_id,
                    row.width,
                    row.height,
                    row.mpp_x,
                    [region.wkt for region in slide.regions],
                )
            sets.regions[slide_id] = set_id
        if slide.cells:
            draft = ResultSetDraft(
                name=SAMPLE_CELL_SET, model_version=bundle.cell_model, classes=slide.cell_classes
            )
            set_id = await insert_result_set(
                connection,
                principal.tenant_id,
                row,
                draft,
                ResultSource.IMPORT,
                actor_of(principal),
                principal.user_id,
            )
            await store_seeded_cells(
                connection,
                store,
                principal.tenant_id,
                slide_id,
                set_id,
                cells_of(slide),
                len(slide.cell_classes),
            )
            sets.cells[slide_id] = set_id
    return sets


def reviewed_set(sets: SeededSets, slide_id: uuid.UUID) -> uuid.UUID:
    return sets.cells.get(slide_id) or sets.regions[slide_id]


async def seed(
    connection: AsyncConnection, store: ObjectStore, principal: MemberPrincipal, results: Results
) -> uuid.UUID:
    project = await create_project(
        ProjectDraft(
            name=SAMPLE_NAME,
            template=AnalysisTemplate.SENTINEL_NODE,
            taxonomy=TaxonomyTemplate.SENTINEL_NODE,
        ),
        principal,
        connection,
    )
    await connection.execute(
        update(projects).where(projects.c.id == project.id).values(sample=True)
    )
    seeded = await seed_slides(connection, store, principal, project.id)
    sets = await seed_results(connection, principal, results, seeded)
    toured = [slide_id for slide_id, slide in seeded.items() if slide.reviewed]
    task = await create_review_task(
        project.id,
        TaskDraft(
            name=SAMPLE_TASK,
            slide_ids=toured,
            result_sets=[
                SlideSet(slide_id=slide_id, result_set_id=reviewed_set(sets, slide_id))
                for slide_id in toured
            ],
            reviewer_ids=[principal.user_id],
            split=TaskSplit.EVERYONE,
            scope=Scope(kind=TaskScope.ALL_REGIONS),
            extra_scopes=[Scope(kind=TaskScope.RANDOM_CELLS, count=SAMPLE_CELLS_CHECKED)],
            blinded=False,
        ),
        principal,
        connection,
        results,
        NoRealtime(),
        BackgroundTasks(),
        seed_request(),
    )
    await order_now(connection, results, task.id, toured)
    outline = sample_outline()
    await audit(
        connection,
        principal,
        AuditAction.SAMPLE_PROJECT_CREATED,
        project.id,
        {
            "slides": outline.slides,
            "review_slides": outline.review_slides,
            "result_sets": outline.result_sets,
        },
    )
    return project.id


@outline_router.get(
    "",
    operation_id="getSampleOutline",
    **require(Permission.EDIT_PROJECTS),
)
async def get_sample_outline() -> SampleOutline:
    return sample_outline()


@router.post(
    "/sample",
    operation_id="createSampleProject",
    status_code=201,
    responses={
        200: {"description": "The workspace already has a sample project", "model": Project}
    },
    **require(Permission.EDIT_PROJECTS, write=True, study_participants=False),
)
async def create_sample_project(
    response: Response,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    store: Store,
    results: Results,
) -> Project:
    if not isinstance(principal, MemberPrincipal):
        raise OnlyMembersCreateProjectsError
    await connection.execute(
        select(
            func.pg_advisory_xact_lock(
                func.hashtextextended(f"sample-project:{principal.tenant_id}", 0)
            )
        )
    )
    existing = await live_sample(connection)
    if existing is not None:
        response.status_code = 200
        return await project_of(connection, principal, existing)
    return await project_of(
        connection, principal, await seed(connection, store, principal, results)
    )
