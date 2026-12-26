import asyncio
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Any

import pytest

from parfocal_ml import tumor_map_job
from parfocal_ml.tumor_map_job import StepProgress


class QuietStep:
    @asynccontextmanager
    async def transaction(self) -> AsyncGenerator[None]:
        yield None

    async def mark_unit(self, connection: object, unit: int) -> None:
        return None


def test_a_tumor_map_reports_its_gpu_time_while_it_runs_so_a_stopped_run_is_still_counted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    reported: list[tuple[float, str | None]] = []
    ticks = iter([0.0, 10.0, 25.0, 25.0, 30.0, 32.0])

    async def report(step: object, seconds: float, gpu: str | None) -> None:
        reported.append((seconds, gpu))

    monkeypatch.setattr(tumor_map_job, "report_gpu_seconds", report)

    async def go() -> None:
        step: Any = QuietStep()
        progress = StepProgress(step, "T4", lambda: next(ticks))
        for index in range(3):
            await progress.mark(index)
        assert reported == [(25.0, "T4")]
        await progress.report()

    asyncio.run(go())
    assert reported == [(25.0, "T4"), (7.0, "T4")]
