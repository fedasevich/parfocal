import asyncio
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx2
import pytest
from db_support import APP_URL, OWNER_URL, ApiAs, with_database
from storage_support import TEST_STORAGE, stored_keys, with_store
from test_audit import trail
from test_retention import files_of, give_files, run_retention, set_policy, slide, team
from workspace_support import Workspace, join_project, make_project, make_slide, owner

from parfocal_api import file_erasure
from parfocal_api.file_erasure import (
    ErasurePlan,
    GoneWorkspace,
    erase,
    plan_erasure,
    plan_workspaces,
    sweep,
)
from parfocal_common.db import async_database_url, create_engine
from parfocal_common.ingest import slide_prefix
from parfocal_common.object_store import ListedObject, ObjectStore, StorageError

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]


def using[T](database: str, work: Callable[[Any, ObjectStore], Awaitable[T]]) -> T:
    async def go() -> T:
        engine = create_engine(async_database_url(with_database(APP_URL, database)))
        try:
            async with httpx2.AsyncClient() as http:
                return await work(engine, ObjectStore(TEST_STORAGE, http))
        finally:
            await engine.dispose()

    return asyncio.run(go())


def planned(database: str, w: Workspace) -> ErasurePlan:
    async def go(engine: Any, store: ObjectStore) -> ErasurePlan:
        plan = ErasurePlan()
        await file_erasure.plan_slides(engine, store, w.tenant_id, plan)
        return plan

    return using(database, go)


def erased(database: str, plan: ErasurePlan, **options: Any) -> dict[str, int]:
    return using(database, lambda engine, store: erase(engine, store, plan, **options))


def ids(plan: ErasurePlan) -> set[uuid.UUID]:
    return {doomed.slide_id for doomed in plan.slides}


def with_files(
    database: str, w: Workspace, project: uuid.UUID, days: int | None, original: str | None = None
) -> uuid.UUID:
    made = slide(database, w, project, days)
    give_files(w, made)
    key = original or f"{slide_prefix(w.tenant_id, made)}original.svs"
    owner(database, f"UPDATE slides SET original_key = '{key}' WHERE id = '{made}'")
    return made


def erased_at(database: str, slide_id: uuid.UUID) -> object:
    return owner(database, f"SELECT files_erased_at FROM slides WHERE id = '{slide_id}'")[0][0]


def test_the_run_erases_exactly_the_planned_slides_and_writes_an_audit_entry(
    api: ApiAs, database: str
) -> None:
    w = team(database)
    project = make_project(database, w.tenant_id)
    old = with_files(database, w, project, 31)
    kept = [with_files(database, w, project, days) for days in (None, 0, 29)]
    plan = planned(database, w)
    assert ids(plan) == {old}
    totals = plan.totals()
    assert (totals["slides"], totals["slide_files"]) == (1, 3)
    assert totals["slide_bytes"] == sum(item.size for item in plan.slides[0].files) > 0
    result = erased(database, plan)
    assert (result["erased"], result["files"], result["failed"]) == (1, 3, 0)
    assert files_of(w, old) == []
    assert erased_at(database, old) is not None
    for other in kept:
        assert len(files_of(w, other)) == 3
        assert erased_at(database, other) is None
    [entry] = trail(api, w.people["admin"], action="retention.purged")
    assert (entry.target_type, str(entry.target_id)) == ("slide", str(old))
    assert '"files":3' in entry.details
    assert '"finished":true' in entry.details
    assert planned(database, w).slides == []


def test_with_the_setting_off_the_sweep_deletes_nothing(
    database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    w = team(database)
    project = make_project(database, w.tenant_id)
    old = with_files(database, w, project, 40)
    gone = uuid.uuid4()
    stray = f"t/{gone}/s/x/original.svs"
    with_store(lambda store: store.put_object(stray, b"stray", "image/tiff"))
    sent: list[str] = []
    plain = ObjectStore.send

    async def watched(self: ObjectStore, method: str, *rest: Any, **options: Any) -> Any:
        sent.append(method)
        return await plain(self, method, *rest, **options)

    monkeypatch.setattr(ObjectStore, "send", watched)
    monkeypatch.setattr(file_erasure, "LOCKED_FOR", timedelta(hours=-1))
    plan = using(database, lambda engine, store: sweep(engine, store, False))
    assert old in ids(plan)
    assert gone in {item.tenant_id for item in plan.workspaces}
    assert set(sent) == {"GET"}
    assert len(files_of(w, old)) == 3
    assert stored_keys(stray) == [stray]
    assert erased_at(database, old) is None


@pytest.mark.parametrize("whole_workspace", [True, False])
def test_a_legal_hold_keeps_the_files_also_when_it_comes_after_the_plan(
    api: ApiAs, database: str, whole_workspace: bool
) -> None:
    w = team(database)
    project = make_project(database, w.tenant_id)
    old = with_files(database, w, project, 40)
    before = planned(database, w)
    body = {"reason": "Court order"} | ({} if whole_workspace else {"project_id": str(project)})
    hold = api(w.people["admin"]).post("/api/tenant/legal-holds", json=body)
    assert hold.status_code == 201, hold.text
    assert erased(database, before)["skipped"] == 1
    during = planned(database, w)
    assert (ids(during), during.slides_held) == (set(), 1)
    assert len(files_of(w, old)) == 3
    api(w.people["admin"]).post(f"/api/tenant/legal-holds/{hold.json()['id']}/release")
    assert ids(planned(database, w)) == {old}


def test_a_source_is_kept_while_a_copy_reads_its_original(database: str) -> None:
    w = team(database)
    project, other = (make_project(database, w.tenant_id) for _ in range(2))
    source = with_files(database, w, project, 40)
    original = f"{slide_prefix(w.tenant_id, source)}original.svs"
    copy = with_files(database, w, other, None, original)
    plan = planned(database, w)
    assert (ids(plan), plan.slides_in_use) == (set(), 1)
    owner(database, f"UPDATE slides SET deleted_at = now() WHERE id = '{copy}'")
    assert ids(planned(database, w)) == set()
    owner(
        database, f"UPDATE slides SET deleted_at = now() - interval '31 days' WHERE id = '{copy}'"
    )
    first = planned(database, w)
    assert ids(first) == {copy}
    erased(database, first)
    assert len(files_of(w, source)) == 3
    assert ids(planned(database, w)) == {source}


def test_erasing_a_copy_leaves_the_original_of_its_source(database: str) -> None:
    w = team(database)
    project, other = (make_project(database, w.tenant_id) for _ in range(2))
    source = with_files(database, w, project, None)
    original = f"{slide_prefix(w.tenant_id, source)}original.svs"
    copy = with_files(database, w, other, 40, original)
    plan = planned(database, w)
    assert ids(plan) == {copy}
    assert all(str(copy) in item.key for item in plan.slides[0].files)
    erased(database, plan)
    assert files_of(w, copy) == []
    assert original in files_of(w, source)
    assert len(files_of(w, source)) == 3


def test_a_copy_made_after_the_plan_still_keeps_the_source(database: str) -> None:
    w = team(database)
    project, other = (make_project(database, w.tenant_id) for _ in range(2))
    source = with_files(database, w, project, 40)
    plan = planned(database, w)
    with_files(database, w, other, None, f"{slide_prefix(w.tenant_id, source)}original.svs")
    assert erased(database, plan)["skipped"] == 1
    assert len(files_of(w, source)) == 3


def test_the_older_retention_purge_keeps_an_original_a_copy_reads(
    api: ApiAs, database: str
) -> None:
    w = team(database)
    project, other = (make_project(database, w.tenant_id) for _ in range(2))
    source = with_files(database, w, project, 40)
    with_files(database, w, other, None, f"{slide_prefix(w.tenant_id, source)}original.svs")
    set_policy(api, w, deleted_after_days=30)
    assert run_retention(database, w) == 1
    assert len(files_of(w, source)) == 3


def test_a_slide_of_a_task_or_a_frozen_dataset_is_kept(database: str) -> None:
    w = team(database)
    project = make_project(database, w.tenant_id)
    tasked, frozen = (with_files(database, w, project, 40) for _ in range(2))
    owner(
        database,
        "INSERT INTO review_tasks (tenant_id, project_id, number, name, split, scope, "
        "opinion_form_version, start_mode, kind, class_snapshot) "
        f"VALUES ('{w.tenant_id}', '{project}', 1, 'T', "
        "'everyone', 'whole-slide', 1, 'guided', 'annotate', '[]')",
    )
    owner(
        database,
        "INSERT INTO review_task_slides (tenant_id, project_id, task_id, slide_id, position, kind) "
        f"SELECT tenant_id, project_id, id, '{tasked}', 0, 'annotate' FROM review_tasks "
        f"WHERE tenant_id = '{w.tenant_id}'",
    )
    owner(
        database,
        "INSERT INTO dataset_versions (id, tenant_id, project_id, task_id, number, note, filters, "
        "counts, object_key, sha256, bytes) "
        f"SELECT gen_random_uuid(), tenant_id, project_id, id, 1, '', '{{}}', "
        f"""'{{"slides": [{{"slide_id": "{frozen}"}}]}}', 'k', repeat('a', 64), 1 """
        f"FROM review_tasks WHERE tenant_id = '{w.tenant_id}'",
    )
    plan = planned(database, w)
    assert (ids(plan), plan.slides_in_use) == (set(), 2)


def test_a_slide_restored_on_day_29_or_between_plan_and_run_is_kept(
    api: ApiAs, database: str
) -> None:
    w = team(database)
    project = make_project(database, w.tenant_id)
    join_project(database, project, w.people["researcher"], "owner")
    early = with_files(database, w, project, 29)
    restored = api(w.people["researcher"]).post(
        f"/api/projects/{project}/slides/restore", json={"slide_ids": [str(early)]}
    )
    assert restored.status_code == 200, restored.text
    late = with_files(database, w, project, 40)
    plan = planned(database, w)
    assert ids(plan) == {late}
    owner(database, f"UPDATE slides SET deleted_at = NULL WHERE id = '{late}'")
    assert erased(database, plan)["skipped"] == 1
    assert len(files_of(w, early)) == len(files_of(w, late)) == 3


def test_a_run_stops_at_its_time_limit_and_the_next_one_goes_on(database: str) -> None:
    w = team(database)
    project = make_project(database, w.tenant_id)
    both = {with_files(database, w, project, days) for days in (40, 50)}
    ticks = iter([0.0, 0.0, 200.0])
    first = erased(database, planned(database, w), clock=lambda: next(ticks))
    assert (first["erased"], first["left_for_next_run"]) == (1, 1)
    second = planned(database, w)
    assert len(ids(second)) == 1
    assert erased(database, second)["erased"] == 1
    assert [files_of(w, one) for one in both] == [[], []]


def test_a_storage_failure_halfway_is_finished_by_the_next_run(
    database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    w = team(database)
    project = make_project(database, w.tenant_id)
    old = with_files(database, w, project, 40)
    plan = planned(database, w)
    plain = ObjectStore.discard_object
    calls: list[str] = []

    async def failing(self: ObjectStore, key: str) -> bool:
        calls.append(key)
        if len(calls) == 2:
            raise StorageError(503, "SlowDown")
        return await plain(self, key)

    monkeypatch.setattr(ObjectStore, "discard_object", failing)
    assert erased(database, plan)["failed"] == 1
    assert erased_at(database, old) is None
    assert len(files_of(w, old)) == 2
    monkeypatch.setattr(ObjectStore, "discard_object", plain)
    assert erased(database, planned(database, w))["files"] == 2
    assert erased_at(database, old) is not None


def test_a_locked_file_leaves_the_slide_for_a_later_run(
    database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    w = team(database)
    old = with_files(database, w, make_project(database, w.tenant_id), 40)

    async def locked(self: ObjectStore, key: str) -> bool:
        return False

    monkeypatch.setattr(ObjectStore, "discard_object", locked)
    erased(database, planned(database, w))
    assert erased_at(database, old) is None


class ListedStore:
    def __init__(self, listed: list[ListedObject]) -> None:
        self.listed = listed

    async def list_objects(self, prefix: str) -> list[ListedObject]:
        return [item for item in self.listed if item.key.startswith(prefix)]


NOW = datetime(2026, 12, 26, tzinfo=UTC)


def stored(tenant: object, days: int | None, name: str = "a") -> ListedObject:
    modified = None if days is None else NOW - timedelta(days=days)
    return ListedObject(key=f"t/{tenant}/{name}", size=10, modified=modified, etag="e")


def workspaces(database: str, listed: list[ListedObject]) -> ErasurePlan:
    async def go(engine: Any, _: ObjectStore) -> ErasurePlan:
        plan = ErasurePlan()
        store: Any = ListedStore(listed)
        await plan_workspaces(engine, store, plan, NOW)
        return plan

    return using(database, go)


def test_only_old_files_of_workspaces_that_no_longer_exist_are_listed(database: str) -> None:
    w = team(database)
    gone, young = uuid.uuid4(), uuid.uuid4()
    plan = workspaces(
        database,
        [
            stored(w.tenant_id, 90),
            stored(gone, 8),
            stored(gone, 6, "b"),
            stored(gone, None, "c"),
            stored(young, 1),
            stored("not-a-workspace", 90),
        ],
    )
    assert [(item.tenant_id, len(item.files)) for item in plan.workspaces] == [(gone, 1)]
    assert plan.totals()["removed_workspace_bytes"] == 10


@pytest.mark.parametrize("trouble", ["empty", "failed", "another-database"])
def test_removed_workspaces_are_refused_without_a_trusted_list(
    database: str, monkeypatch: pytest.MonkeyPatch, trouble: str
) -> None:
    team(database)

    async def tenants(_: Any) -> list[uuid.UUID]:
        if trouble == "failed":
            raise OSError("the database is away")
        return []

    if trouble != "another-database":
        monkeypatch.setattr(file_erasure, "every_tenant", tenants)
    plan = workspaces(database, [stored(uuid.uuid4(), 90)])
    assert plan.workspaces == []
    assert plan.workspaces_refused is not None


def test_the_files_of_a_removed_workspace_are_erased_and_a_returned_one_is_not(
    database: str,
) -> None:
    w = team(database)
    gone = uuid.uuid4()
    keys = {tenant: f"t/{tenant}/s/x/original.svs" for tenant in (gone, w.tenant_id)}
    for key in keys.values():
        with_store(lambda store, key=key: store.put_object(key, b"12345", "image/tiff"))
    files = {
        tenant: (ListedObject(key=key, size=5, modified=NOW, etag="e"),)
        for tenant, key in keys.items()
    }
    plan = ErasurePlan(workspaces=[GoneWorkspace(tenant, files[tenant]) for tenant in files])
    result = erased(database, plan)
    assert (result["erased"], result["skipped"]) == (1, 1)
    assert stored_keys(keys[gone]) == []
    assert stored_keys(keys[w.tenant_id]) == [keys[w.tenant_id]]
    [(details,)] = owner(
        database,
        f"SELECT details::text FROM audit_events WHERE target_id = '{gone}' "
        "AND action = 'retention.purged'",
    )
    assert "5" in str(details)


def test_the_preview_counts_without_names_and_cannot_write(database: str) -> None:
    preview = pytest.importorskip("parfocal_deploy.erasure_preview").preview
    w = team(database)
    project = make_project(database, w.tenant_id)
    old = with_files(database, w, project, 40)
    make_slide(database, w.tenant_id, project, "Named slide")
    url = async_database_url(with_database(OWNER_URL, database))
    totals = asyncio.run(preview(url, TEST_STORAGE))
    assert totals["slides"] >= 1
    assert all(value is None or isinstance(value, int | str) for value in totals.values())
    assert str(old) not in str(totals)
    assert len(files_of(w, old)) == 3


def test_the_whole_plan_covers_every_workspace(database: str) -> None:
    first, second = team(database), team(database)
    old = {
        with_files(database, w, make_project(database, w.tenant_id), 40) for w in (first, second)
    }
    plan = using(database, lambda engine, store: plan_erasure(engine, store, datetime.now(UTC)))
    assert old <= ids(plan)
