import asyncio
import uuid
from collections.abc import Awaitable, Callable
from typing import Any

import pytest
from db_support import APP_URL, OWNER_URL, ApiAs, query, with_database
from folder_support import SeededFolder, seed_folder, seed_project
from sqlalchemy import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine
from workspace_support import join_project, person

from parfocal_api.principals import MemberPrincipal
from parfocal_api.tables import Role, folders, slides
from parfocal_common.db import DatabaseScope, async_database_url, scoped_transaction

pytestmark = pytest.mark.db


def make_tenant(database: str) -> uuid.UUID:
    slug = f"case-{uuid.uuid4().hex[:10]}"
    rows = query(
        with_database(OWNER_URL, database),
        "WITH organisation AS (INSERT INTO organisations (slug, name) "
        f"VALUES ('{slug}', '{slug}') RETURNING id) "
        "INSERT INTO tenants (organisation_id, slug, name, kind, region, plan) "
        f"SELECT id, '{slug}', '{slug}', 'diagnostic', 'eu', 'pilot' FROM organisation "
        "RETURNING id",
    )
    return uuid.UUID(str(rows[0][0]))


def run[T](
    database: str, scope: DatabaseScope, work: Callable[[AsyncConnection], Awaitable[T]]
) -> T:
    async def go() -> T:
        engine = create_async_engine(async_database_url(with_database(APP_URL, database)))
        try:
            async with scoped_transaction(engine, scope) as connection:
                return await work(connection)
        finally:
            await engine.dispose()

    return asyncio.run(go())


def seeded(database: str, tenant_id: uuid.UUID) -> SeededFolder:
    async def work(connection: AsyncConnection) -> SeededFolder:
        return await seed_folder(connection, tenant_id)

    return run(database, DatabaseScope(tenant_id=tenant_id), work)


def reader(database: str, tenant_id: uuid.UUID, *seeds: SeededFolder) -> MemberPrincipal:
    who = person(database, tenant_id, f"reader-{uuid.uuid4().hex[:6]}", Role.RESEARCHER)
    for case in seeds:
        join_project(database, case.project_id, who, "viewer")
    return who


def member(tenant_id: uuid.UUID, role: Role = Role.REVIEWER) -> MemberPrincipal:
    return MemberPrincipal(f"case-{role}", tenant_id, uuid.uuid4(), role)


def test_a_member_reads_the_whole_folder(api: ApiAs, database: str) -> None:
    tenant = make_tenant(database)
    case = seeded(database, tenant)
    path = f"/api/projects/{case.project_id}/folders/{case.folder_id}"
    response = api(reader(database, tenant, case)).get(path)
    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["project_id"], body["name"]) == (str(case.project_id), case.label)
    assert {"patient", "clinical_note", "specimens", "requested_by", "source"}.isdisjoint(body)
    assert [slide["label"] for slide in body["slides"]] == ["A1", "A2"]
    assert all({"block_id", "level"}.isdisjoint(slide) for slide in body["slides"])


def test_a_folder_is_created_read_and_listed_with_only_a_name(api: ApiAs, database: str) -> None:
    tenant = make_tenant(database)
    existing = seeded(database, tenant)
    creator = person(database, tenant, f"owner-{uuid.uuid4().hex[:6]}", Role.RESEARCHER)
    join_project(database, existing.project_id, creator, "owner")
    base = f"/api/projects/{existing.project_id}/folders"
    created = api(creator).post(base, json={"name": "PLAIN-01"})
    assert created.status_code == 201, created.text
    body = created.json()
    assert set(body) == {"id", "project_id", "name", "slides"}
    assert (body["project_id"], body["name"], body["slides"]) == (
        str(existing.project_id),
        "PLAIN-01",
        [],
    )
    fetched = api(creator).get(f"{base}/{body['id']}")
    assert fetched.status_code == 200, fetched.text
    assert fetched.json() == body
    listed = api(creator).get(base)
    assert listed.status_code == 200, listed.text
    assert "PLAIN-01" in [row["name"] for row in listed.json()]


def test_folders_list_by_project(api: ApiAs, database: str) -> None:
    tenant = make_tenant(database)
    first, second = seeded(database, tenant), seeded(database, tenant)
    both = reader(database, tenant, first, second)
    listed = api(both).get(f"/api/projects/{first.project_id}/folders")
    assert [row["name"] for row in listed.json()] == [first.label]
    other = api(both).get(f"/api/projects/{second.project_id}/folders")
    assert [row["id"] for row in other.json()] == [str(second.folder_id)]


def test_a_folder_is_not_found_under_another_project(api: ApiAs, database: str) -> None:
    tenant = make_tenant(database)
    first, second = seeded(database, tenant), seeded(database, tenant)
    both = reader(database, tenant, first, second)
    crossed = api(both).get(f"/api/projects/{second.project_id}/folders/{first.folder_id}")
    assert (crossed.status_code, crossed.json()["code"]) == (404, "folder-not-found")


def in_tenant(
    database: str, tenant: uuid.UUID, work: Callable[[AsyncConnection], Awaitable[Any]]
) -> Any:
    return run(database, DatabaseScope(tenant_id=tenant), work)


def test_a_loose_slide_belongs_to_the_project_outside_a_folder(database: str) -> None:
    tenant = make_tenant(database)
    case = seeded(database, tenant)
    rows = query(
        with_database(OWNER_URL, database),
        f"SELECT project_id, folder_id FROM slides WHERE id = '{case.loose_slide_id}'",
    )
    assert rows == [(case.project_id, None)]


def test_slide_labels_are_unique_per_folder_and_among_loose_slides(database: str) -> None:
    tenant = make_tenant(database)
    case = seeded(database, tenant)
    loose = query(
        with_database(OWNER_URL, database),
        f"SELECT label FROM slides WHERE id = '{case.loose_slide_id}'",
    )[0][0]
    attempts: list[dict[str, Any]] = [
        {"folder_id": case.folder_id, "label": "A1"},
        {"folder_id": None, "label": loose},
    ]
    for values in attempts:
        with pytest.raises(IntegrityError):
            in_tenant(
                database,
                tenant,
                lambda c, v=values: c.execute(
                    insert(slides).values(tenant_id=tenant, project_id=case.project_id, **v)
                ),
            )
    in_tenant(
        database,
        tenant,
        lambda c: c.execute(
            insert(slides).values(
                tenant_id=tenant, project_id=case.project_id, folder_id=None, label="A1"
            )
        ),
    )


def test_a_slide_stays_in_its_folders_project(database: str) -> None:
    tenant = make_tenant(database)
    first, second = seeded(database, tenant), seeded(database, tenant)
    with pytest.raises(IntegrityError):
        in_tenant(
            database,
            tenant,
            lambda c: c.execute(
                insert(slides).values(
                    tenant_id=tenant,
                    project_id=second.project_id,
                    folder_id=first.folder_id,
                    label="X1",
                )
            ),
        )


def test_folder_names_are_unique_within_a_project(database: str) -> None:
    tenant = make_tenant(database)
    case = seeded(database, tenant)

    async def other_project(connection: AsyncConnection) -> uuid.UUID:
        return await seed_project(connection, tenant)

    elsewhere = in_tenant(database, tenant, other_project)
    with pytest.raises(IntegrityError):
        in_tenant(
            database,
            tenant,
            lambda c: c.execute(
                insert(folders).values(
                    tenant_id=tenant, project_id=case.project_id, name=case.label
                )
            ),
        )
    in_tenant(
        database,
        tenant,
        lambda c: c.execute(
            insert(folders).values(tenant_id=tenant, project_id=elsewhere, name=case.label)
        ),
    )


def test_records_cannot_point_into_another_workspace(database: str) -> None:
    mine, theirs = make_tenant(database), make_tenant(database)
    their_case = seeded(database, theirs)

    attempts: list[Callable[[AsyncConnection], Awaitable[Any]]] = [
        lambda c: c.execute(
            insert(folders).values(tenant_id=mine, project_id=their_case.project_id, name="X-2")
        ),
        lambda c: c.execute(
            insert(slides).values(tenant_id=mine, project_id=their_case.project_id, label="X-3")
        ),
    ]
    for attempt in attempts:
        with pytest.raises(IntegrityError):
            run(database, DatabaseScope(tenant_id=mine), attempt)


def test_other_workspaces_admins_and_deleted_folders_get_nothing(api: ApiAs, database: str) -> None:
    mine, theirs = make_tenant(database), make_tenant(database)
    case = seeded(database, mine)
    path = f"/api/projects/{case.project_id}/folders/{case.folder_id}"
    viewer = reader(database, mine, case)
    assert api(viewer).get(path).status_code == 200
    assert api(member(theirs)).get(path).status_code == 404
    admin = MemberPrincipal("case-admin", mine, uuid.uuid4(), Role.RESEARCHER, admin_rights=True)
    assert api(admin).get(path).status_code == 404
    query(
        with_database(OWNER_URL, database),
        f"UPDATE folders SET deleted_at = now() WHERE id = '{case.folder_id}'",
    )
    assert api(viewer).get(path).status_code == 404
    assert (
        api(viewer).get(f"/api/projects/{case.project_id}/folders/{uuid.uuid4()}").status_code
        == 404
    )


def test_codes_outside_the_model_are_refused(database: str) -> None:
    tenant = make_tenant(database)
    case = seeded(database, tenant)
    with pytest.raises(Exception, match="check constraint"):
        query(
            with_database(OWNER_URL, database),
            f"UPDATE projects SET template = 'staging' WHERE id = '{case.project_id}'",
        )
