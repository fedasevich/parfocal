import asyncio
import shutil
from collections.abc import Iterator
from pathlib import Path

import pytest
from db_support import OWNER_URL, migrated_database, run_sql, with_database
from test_showcase import RESULTS, EmptyStore

from parfocal_api.showcase import seed
from parfocal_api.showcase_nuclei import (
    NUCLEI_CLASSES,
    NUCLEI_MODEL,
    NUCLEI_RUN_KEY,
    NUCLEI_SLIDE,
    cells_of_tar,
)
from parfocal_common.repository import repository_root

pytestmark = pytest.mark.db

OWNER = "owner@example.test"
TINY_RUN = (
    repository_root(__file__, 3) / "packages/test-fixtures/nuclei-run/test_001-nuclei-run.tar"
)


class RunStore(EmptyStore):
    async def download(self, key: str, target: Path) -> None:
        if key != NUCLEI_RUN_KEY:
            await super().download(key, target)
        await asyncio.to_thread(shutil.copyfile, TINY_RUN, target)


def seed_with(url: str, store: EmptyStore) -> None:
    asyncio.run(seed(url, store, RESULTS, OWNER))  # type: ignore[arg-type]


@pytest.fixture(scope="module")
def with_run() -> Iterator[str]:
    with migrated_database() as name:
        url = with_database(OWNER_URL, name)
        seed_with(url, RunStore())
        yield url


@pytest.fixture(scope="module")
def without_run() -> Iterator[str]:
    with migrated_database() as name:
        url = with_database(OWNER_URL, name)
        seed_with(url, EmptyStore())
        yield url


SETS = (
    "SELECT r.id, r.status, r.cell_count, r.model_version FROM result_sets r "
    f"JOIN slides s ON s.id = r.slide_id WHERE s.label = '{NUCLEI_SLIDE}'"
)


async def test_the_seed_imports_the_stored_nucleus_run_as_a_finished_set_on_test_001(
    with_run: str,
) -> None:
    expected = len(cells_of_tar(TINY_RUN))
    assert 200 <= expected <= 600
    rows = await run_sql(with_run, SETS)
    assert rows
    for _, status, count, model in rows:
        assert str(status) == "ready"
        assert int(str(count)) == expected
        assert str(model) == NUCLEI_MODEL


async def test_the_nucleus_set_lists_its_four_classes_with_cells(with_run: str) -> None:
    rows = await run_sql(
        with_run,
        "SELECT o.source_name, sum(o.object_count) FROM result_set_classes o "
        "JOIN result_sets r ON r.id = o.result_set_id JOIN slides s ON s.id = r.slide_id "
        f"WHERE s.label = '{NUCLEI_SLIDE}' GROUP BY o.position, o.source_name ORDER BY o.position",
    )
    assert [str(name) for name, _ in rows] == NUCLEI_CLASSES
    assert sum(int(str(count)) for _, count in rows) > 0


async def test_a_seed_without_the_stored_run_still_adds_the_slide_and_no_nucleus_set(
    without_run: str,
) -> None:
    slides = await run_sql(without_run, f"SELECT id FROM slides WHERE label = '{NUCLEI_SLIDE}'")
    assert slides
    assert await run_sql(without_run, SETS) == []
