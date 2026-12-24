import asyncio
import base64
import gzip
import json
import uuid
from collections.abc import Awaitable, Callable, Generator
from contextlib import contextmanager
from dataclasses import replace
from typing import Any

import httpx2
import pytest
from db_support import APP_URL, ApiAs, with_database
from sqlalchemy import insert, select
from sqlalchemy.ext.asyncio import AsyncEngine
from storage_support import TEST_STORAGE, stored_keys, with_store
from workspace_support import make_workspace, owner

from parfocal_api import study_recordings
from parfocal_api.principals import MemberPrincipal
from parfocal_api.study_recordings import (
    clear_session,
    recording_key,
    save_part,
    session_recordings,
    workspace_recordings,
)
from parfocal_api.tables import Role, study_trace_parts
from parfocal_common.db import create_engine, tenant_transaction
from parfocal_common.object_store import ObjectStore, StorageLocation

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

SESSION = "s1-1766500000000"
EVENTS: list[dict[str, Any]] = [
    {"t": 1, "k": "task", "taskId": "open-case", "edge": "start"},
    {"t": 2, "k": "key", "key": "•"},
]


def gzipped(value: object) -> bytes:
    return gzip.compress(json.dumps(value).encode(), mtime=0)


@pytest.fixture
def people(database: str) -> dict[str, MemberPrincipal]:
    return make_workspace(
        database,
        {
            "moderator": Role.RESEARCHER,
            "seat": Role.RESEARCHER,
            "reader": Role.REVIEWER,
            "participant": Role.STUDY_PARTICIPANT,
        },
    ).people


def save_session(api: ApiAs, person: MemberPrincipal, session: str = SESSION) -> None:
    saved = api(person).put(
        f"/api/me/study-sessions/{session}",
        json={
            "participant": "P-ABCD",
            "round": 1,
            "answers_gz": base64.b64encode(gzipped({"id": session})).decode(),
        },
    )
    assert saved.status_code == 200, saved.text


def upload(
    api: ApiAs, person: MemberPrincipal, seq: int, body: bytes, session: str = SESSION
) -> httpx2.Response:
    return api(person).put(
        f"/api/me/study-sessions/{session}/trace/{seq}",
        json={"events_gz": base64.b64encode(body).decode()},
    )


def upload_pictures(api: ApiAs, person: MemberPrincipal, seq: int, body: bytes) -> None:
    saved = api(person).put(
        f"/api/me/study-sessions/{SESSION}/trace/{seq}",
        json={"events_gz": base64.b64encode(body).decode(), "pictures": True},
    )
    assert saved.status_code == 200, saved.text


def page_of(
    api: ApiAs, person: MemberPrincipal, **query: str | int
) -> tuple[list[int], int | None]:
    trace = api(person).get(f"/api/tenant/study-sessions/{SESSION}/trace", params=query)
    assert trace.status_code == 200, trace.text
    return [part["seq"] for part in trace.json()["parts"]], trace.json()["next"]


def played(api: ApiAs, person: MemberPrincipal, session: str = SESSION) -> dict[int, bytes]:
    trace = api(person).get(f"/api/tenant/study-sessions/{session}/trace")
    assert trace.status_code == 200, trace.text
    return {part["seq"]: base64.b64decode(part["events_gz"]) for part in trace.json()["parts"]}


def rows(database: str, tenant_id: uuid.UUID) -> list[tuple[object, ...]]:
    return owner(
        database,
        "SELECT seq, body IS NULL, object_key, size FROM study_trace_parts "
        f"WHERE tenant_id = '{tenant_id}' ORDER BY seq",
    )


def with_engine[T](database: str, work: Callable[[AsyncEngine, ObjectStore], Awaitable[T]]) -> T:
    async def go() -> T:
        engine = create_engine(with_database(APP_URL, database))
        try:
            async with httpx2.AsyncClient(timeout=30) as http:
                return await work(engine, ObjectStore(TEST_STORAGE, http))
        finally:
            await engine.dispose()

    return asyncio.run(go())


def store_in_database(database: str, tenant_id: uuid.UUID, seq: int, body: bytes) -> None:
    async def work(engine: AsyncEngine, _: ObjectStore) -> None:
        async with tenant_transaction(engine, tenant_id) as connection:
            await connection.execute(
                insert(study_trace_parts).values(
                    tenant_id=tenant_id, session_key=SESSION, seq=seq, body=body, size=len(body)
                )
            )

    with_engine(database, work)


@contextmanager
def storage_down(api: ApiAs) -> Generator[None]:
    store: ObjectStore = api.app.state.storage
    working: StorageLocation = store.location
    store.location = replace(working, endpoint="http://127.0.0.1:1")
    try:
        yield
    finally:
        store.location = working


def test_a_part_goes_to_the_bucket_and_its_row_is_only_an_index(
    api: ApiAs, database: str, people: dict[str, MemberPrincipal]
) -> None:
    seat, body = people["seat"], gzipped(EVENTS)
    save_session(api, seat)
    assert upload(api, seat, 7, body).status_code == 200
    assert upload(api, seat, 7, gzipped([{"t": 9, "k": "mutation"}])).status_code == 200

    key = recording_key(seat.tenant_id, SESSION, 7)
    assert key.startswith(f"study-recordings/{seat.tenant_id}/")
    assert rows(database, seat.tenant_id) == [(7, True, key, len(body))]
    assert stored_keys(workspace_recordings(seat.tenant_id)) == [key]
    assert with_store(lambda store: store.get_stored_bytes(key)) == body
    assert played(api, people["moderator"]) == {7: body}


def test_the_log_opens_in_pages_without_the_picture_parts(
    api: ApiAs, database: str, people: dict[str, MemberPrincipal]
) -> None:
    seat, moderator = people["seat"], people["moderator"]
    save_session(api, seat)
    store_in_database(database, seat.tenant_id, 1, gzipped(EVENTS))
    assert upload(api, seat, 2, gzipped(EVENTS)).status_code == 200
    upload_pictures(api, seat, 3, gzipped(EVENTS))
    assert upload(api, seat, 4, gzipped(EVENTS)).status_code == 200
    upload_pictures(api, seat, 5, gzipped(EVENTS))

    assert page_of(api, moderator) == ([1, 2, 3, 4, 5], None)
    assert page_of(api, moderator, pictures="false") == ([1, 2, 4], None)
    assert page_of(api, moderator, pictures="false", limit=2) == ([1, 2], 4)
    assert page_of(api, moderator, **{"from": 4}, pictures="false", limit=2) == ([4], None)
    assert page_of(api, moderator, pictures="true") == ([3, 5], None)
    assert page_of(api, moderator, **{"from": 3}, limit=1) == ([3], 4)
    path = f"/api/tenant/study-sessions/{SESSION}/trace"
    assert api(moderator).get(path, params={"limit": 65}).status_code == 422
    assert api(moderator).get(path, params={"from": -1}).status_code == 422
    assert api(people["reader"]).get(path, params={"from": 3, "limit": 1}).status_code == 403


def test_a_page_stops_at_its_byte_limit_and_still_moves_on(
    api: ApiAs, people: dict[str, MemberPrincipal], monkeypatch: pytest.MonkeyPatch
) -> None:
    seat = people["seat"]
    body = gzipped(EVENTS)
    monkeypatch.setattr(study_recordings, "PAGE_BYTES", len(body) * 2)
    save_session(api, seat)
    for seq in range(1, 6):
        assert upload(api, seat, seq, body).status_code == 200
    assert page_of(api, people["moderator"]) == ([1, 2], 3)
    assert page_of(api, people["moderator"], **{"from": 5}) == ([5], None)
    monkeypatch.setattr(study_recordings, "PAGE_BYTES", 1)
    assert page_of(api, people["moderator"], **{"from": 2}) == ([2], 3)


def test_an_old_recording_in_the_database_plays_together_with_new_parts(
    api: ApiAs, database: str, people: dict[str, MemberPrincipal]
) -> None:
    seat, moderator = people["seat"], people["moderator"]
    old, new = gzipped(EVENTS[:1]), gzipped(EVENTS[1:])
    save_session(api, seat)
    store_in_database(database, seat.tenant_id, 1, old)
    assert played(api, moderator) == {1: old}

    assert upload(api, seat, 1, new).status_code == 200
    assert upload(api, seat, 2, new).status_code == 200
    assert played(api, moderator) == {1: old, 2: new}

    gone = api(moderator).delete(f"/api/tenant/study-sessions/{SESSION}/trace")
    assert gone.json() == {"deleted_parts": 2}
    assert rows(database, seat.tenant_id) == []
    assert stored_keys(workspace_recordings(seat.tenant_id)) == []


def test_a_failed_write_leaves_no_row_and_the_retry_stores_the_part(
    api: ApiAs, database: str, people: dict[str, MemberPrincipal]
) -> None:
    seat, body = people["seat"], gzipped(EVENTS)
    save_session(api, seat)
    with storage_down(api):
        refused = upload(api, seat, 1, body)
    assert refused.status_code == 503
    assert refused.json()["code"] == "study-storage-unavailable"
    assert rows(database, seat.tenant_id) == []

    assert upload(api, seat, 1, body).status_code == 200
    assert played(api, people["moderator"]) == {1: body}
    with storage_down(api):
        unread = api(people["moderator"]).get(f"/api/tenant/study-sessions/{SESSION}/trace")
    assert unread.status_code == 503


@pytest.mark.parametrize("whole_session", [False, True])
def test_a_delete_that_storage_refuses_is_finished_by_the_next_one(
    api: ApiAs, database: str, people: dict[str, MemberPrincipal], whole_session: bool
) -> None:
    seat, moderator = people["seat"], people["moderator"]
    path = f"/api/tenant/study-sessions/{SESSION}{'' if whole_session else '/trace'}"
    save_session(api, seat)
    for seq in (1, 2):
        assert upload(api, seat, seq, gzipped(EVENTS)).status_code == 200
    with storage_down(api):
        assert api(moderator).delete(path).status_code == 503
    assert rows(database, seat.tenant_id) == []
    assert len(stored_keys(workspace_recordings(seat.tenant_id))) == 2

    again = api(moderator).delete(path)
    assert (again.status_code, again.json()) == (200, {"deleted_parts": 2})
    assert stored_keys(workspace_recordings(seat.tenant_id)) == []
    sessions = api(moderator).get("/api/tenant/study-sessions").json()["sessions"]
    assert len(sessions) == (0 if whole_session else 1)


def test_a_part_that_is_refused_reaches_neither_place(
    api: ApiAs, database: str, people: dict[str, MemberPrincipal]
) -> None:
    seat = people["seat"]
    save_session(api, seat)
    for body in (b"not gzip", gzipped({"not": "a list"}), gzip.compress(b"{broken")):
        assert upload(api, seat, 1, body).status_code == 400
    too_big = base64.b64encode(b"\x1f\x8b" + b"0" * (2 * 1024 * 1024)).decode()
    refused = api(seat).put(
        f"/api/me/study-sessions/{SESSION}/trace/1", json={"events_gz": too_big}
    )
    assert refused.status_code in {400, 422}
    assert rows(database, seat.tenant_id) == []
    assert stored_keys(workspace_recordings(seat.tenant_id)) == []


def test_two_workspaces_with_one_session_key_never_see_each_others_recording(
    api: ApiAs, database: str, people: dict[str, MemberPrincipal]
) -> None:
    seat = people["seat"]
    stranger = make_workspace(database, {"moderator": Role.RESEARCHER}).people["moderator"]
    own, foreign = gzipped(EVENTS[:1]), gzipped(EVENTS[1:])
    save_session(api, seat)
    assert upload(api, seat, 1, own).status_code == 200
    assert played(api, stranger) == {}
    save_session(api, stranger)
    assert upload(api, stranger, 1, foreign).status_code == 200
    for refused in ("reader", "participant"):
        path = f"/api/tenant/study-sessions/{SESSION}/trace"
        assert api(people[refused]).get(path).status_code == 403
        assert api(people[refused]).delete(path).status_code == 403

    gone = api(stranger).delete(f"/api/tenant/study-sessions/{SESSION}")
    assert gone.json() == {"deleted_parts": 1}
    assert stored_keys(workspace_recordings(stranger.tenant_id)) == []
    assert played(api, people["moderator"]) == {1: own}


def test_a_session_delete_leaves_a_session_with_a_longer_key_alone(
    api: ApiAs, people: dict[str, MemberPrincipal]
) -> None:
    seat, body = people["seat"], gzipped(EVENTS)
    for session in (SESSION, f"{SESSION}0"):
        save_session(api, seat, session)
        assert upload(api, seat, 1, body, session).status_code == 200
    assert api(seat).delete(f"/api/tenant/study-sessions/{SESSION}").status_code == 200
    assert played(api, seat, f"{SESSION}0") == {1: body}


def test_a_dotted_session_key_stays_inside_its_workspace() -> None:
    tenant_id = uuid.uuid4()
    folder = session_recordings(tenant_id, "..").removeprefix(workspace_recordings(tenant_id))
    assert folder == "session-../"
    assert ".." not in folder.split("/")


def test_an_upload_during_a_delete_never_leaves_a_row_without_its_object(
    database: str, people: dict[str, MemberPrincipal]
) -> None:
    tenant_id, body = people["seat"].tenant_id, gzipped(EVENTS)

    async def work(engine: AsyncEngine, store: ObjectStore) -> None:
        async def save(seq: int) -> None:
            async with tenant_transaction(engine, tenant_id) as connection:
                await save_part(connection, store, tenant_id, SESSION, seq, body)

        for _ in range(5):
            await asyncio.gather(
                save(1),
                clear_session(engine, store, tenant_id, SESSION),
                save(2),
                save(1),
                clear_session(engine, store, tenant_id, SESSION),
            )
            async with tenant_transaction(engine, tenant_id) as connection:
                listed = await connection.scalars(select(study_trace_parts.c.object_key))
                indexed = set(listed)
            stored = await store.list_keys(session_recordings(tenant_id, SESSION))
            assert indexed == set(stored)

    with_engine(database, work)
