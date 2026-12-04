import uuid
from dataclasses import dataclass

from db_support import TEST_MASTER_KEYS
from sqlalchemy import func, insert, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.opinion_questions import DEFAULT_QUESTIONS, publish
from parfocal_api.tables import folders, projects, slides
from parfocal_common.envelope import MasterKeyring
from parfocal_common.ingest import original_key

TEST_KEYRING = MasterKeyring.from_setting(TEST_MASTER_KEYS)


@dataclass(frozen=True)
class SeededFolder:
    project_id: uuid.UUID
    folder_id: uuid.UUID
    label: str
    slide_ids: list[uuid.UUID]
    loose_slide_id: uuid.UUID


async def seed_project(
    connection: AsyncConnection,
    tenant_id: uuid.UUID,
    project_id: uuid.UUID | None = None,
) -> uuid.UUID:
    number = select(func.coalesce(func.max(projects.c.number), 0) + 1).where(
        projects.c.tenant_id == tenant_id
    )
    project_id = await connection.scalar(
        insert(projects)
        .values(
            id=project_id or uuid.uuid4(),
            tenant_id=tenant_id,
            number=number.scalar_subquery(),
            name=f"Project {uuid.uuid4().hex[:8]}",
        )
        .returning(projects.c.id)
    )
    assert isinstance(project_id, uuid.UUID)
    await publish(connection, tenant_id, project_id, None, DEFAULT_QUESTIONS)
    return project_id


async def seed_folder(connection: AsyncConnection, tenant_id: uuid.UUID) -> SeededFolder:
    project_id = await seed_project(connection, tenant_id)
    folder_id = uuid.uuid4()
    label = f"S26-{uuid.uuid4().hex[:6].upper()}"
    await connection.execute(
        insert(folders).values(
            id=folder_id,
            tenant_id=tenant_id,
            project_id=project_id,
            name=label,
        )
    )
    slide_ids = [uuid.uuid4(), uuid.uuid4()]
    loose_slide_id = uuid.uuid4()
    await connection.execute(
        insert(slides),
        [
            {
                "id": slide_ids[0],
                "tenant_id": tenant_id,
                "project_id": project_id,
                "folder_id": folder_id,
                "label": "A1",
                "barcode": f"{label}-A1",
                "original_key": None,
                "file_bytes": None,
            },
            {
                "id": slide_ids[1],
                "tenant_id": tenant_id,
                "project_id": project_id,
                "folder_id": folder_id,
                "label": "A2",
                "barcode": None,
                "original_key": None,
                "file_bytes": None,
            },
            {
                "id": loose_slide_id,
                "tenant_id": tenant_id,
                "project_id": project_id,
                "folder_id": None,
                "label": f"tcga-{uuid.uuid4().hex[:4]}",
                "barcode": None,
                "original_key": original_key(tenant_id, loose_slide_id, "tcga.svs"),
                "file_bytes": 1000,
            },
        ],
    )
    return SeededFolder(project_id, folder_id, label, slide_ids, loose_slide_id)
