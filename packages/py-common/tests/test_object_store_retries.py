import asyncio
from collections.abc import Awaitable, Callable

import httpx2
import pytest

from parfocal_common import object_store
from parfocal_common.object_store import ObjectStore, StorageLocation

LOCATION = StorageLocation("https://storage.test", "auto", "slides", "key", "secret")


@pytest.fixture(autouse=True)
def no_backoff(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(object_store, "STORAGE_BACKOFF_SECONDS", 0.0)


def attempts(work: Callable[[ObjectStore], Awaitable[object]], broken: int) -> tuple[object, int]:
    seen: list[str] = []

    def answer(request: httpx2.Request) -> httpx2.Response:
        seen.append(request.method)
        if len(seen) <= broken:
            raise httpx2.ConnectError("reset", request=request)
        return httpx2.Response(200, headers={"content-length": "0", "etag": "one"})

    async def go() -> object:
        async with httpx2.AsyncClient(transport=httpx2.MockTransport(answer)) as http:
            try:
                return await work(ObjectStore(LOCATION, http))
            except httpx2.TransportError as error:
                return type(error).__name__

    return asyncio.run(go()), len(seen)


def test_a_dropped_connection_is_tried_again_for_a_request_safe_to_repeat() -> None:
    assert attempts(lambda store: store.put_object("t/a", b"x", "text/plain"), 2) == (None, 3)
    assert attempts(lambda store: store.delete_object("t/a"), 1) == (None, 2)
    assert attempts(lambda store: store.head_object("t/a"), 1) == (0, 2)
    assert attempts(lambda store: store.get_object("t/a"), 9) == ("ConnectError", 4)


def test_a_request_that_may_have_taken_effect_is_not_repeated() -> None:
    assert attempts(lambda store: store.create_multipart_upload("t/a"), 1) == ("ConnectError", 1)
    assert attempts(lambda store: store.put_new_object("t/a", b"x", "text/plain"), 1) == (
        "ConnectError",
        1,
    )
