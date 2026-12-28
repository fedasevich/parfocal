import asyncio
import threading
import time
import uuid
from dataclasses import replace

import pytest

from parfocal_api.report_cache import ReportCache, ReportKey

KEY = ReportKey(uuid.uuid4(), uuid.uuid4(), "sum", "en", None, "source", "pdf")


async def test_other_work_goes_on_while_a_report_is_made() -> None:
    cache = ReportCache(entries=2, total_bytes=100)
    release = threading.Event()

    def slow() -> bytes:
        assert release.wait(5)
        return b"report"

    making = asyncio.create_task(cache.kept(KEY, slow, len))
    await asyncio.sleep(0.01)
    assert not making.done()
    release.set()
    assert await making == b"report"


async def test_two_readers_at_once_share_one_report() -> None:
    cache = ReportCache(entries=2, total_bytes=100)
    made: list[int] = []

    def make() -> bytes:
        made.append(1)
        time.sleep(0.02)
        return b"report"

    found = await asyncio.gather(*(cache.kept(KEY, make, len) for _ in range(5)))
    assert found == [b"report"] * 5
    assert made == [1]


async def test_a_reader_who_leaves_does_not_stop_the_report_for_the_other() -> None:
    cache = ReportCache(entries=2, total_bytes=100)
    release = threading.Event()

    def slow() -> bytes:
        assert release.wait(5)
        return b"report"

    leaving = asyncio.create_task(cache.kept(KEY, slow, len))
    staying = asyncio.create_task(cache.kept(KEY, slow, len))
    await asyncio.sleep(0.01)
    leaving.cancel()
    release.set()
    assert await staying == b"report"


async def test_a_failed_report_is_made_again() -> None:
    cache = ReportCache(entries=2, total_bytes=100)

    def fail() -> bytes:
        raise ValueError("broken")

    with pytest.raises(ValueError, match="broken"):
        await cache.kept(KEY, fail, len)
    assert await cache.kept(KEY, lambda: b"report", len) == b"report"


async def test_the_oldest_report_goes_when_the_cache_is_full() -> None:
    cache = ReportCache(entries=2, total_bytes=100)
    keys = [replace(KEY, source=str(index)) for index in range(3)]
    for key in keys:
        await cache.kept(key, lambda: b"report", len)
    assert list(cache.held) == keys[1:]
    assert cache.making == {}
