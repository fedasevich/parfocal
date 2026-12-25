import asyncio

import pytest
from chunk_support import chunk_bytes, delete_chunk, put_chunk
from db_support import ApiAs
from hand_case_support import good
from test_review_order import add_chunk
from test_reviewed_layer import review

from parfocal_common.chunk_store import chunk_key
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import ObjectResultStore

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]


def test_the_evaluation_reads_cell_files_side_by_side(
    api: ApiAs, database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    r = review(api, database)
    tenant = r.people["owner"].tenant_id
    prefix = result_set_prefix(tenant, r.slide, r.result_set)
    for chunk in range(1, 5):
        cells = [(chunk * 100, 255, 100, chunk * 2048 + 50.0, 50.0)]
        add_chunk(database, tenant, chunk_key(prefix, chunk), r.result_set, chunk, cells)
        put_chunk(chunk_key(prefix, chunk), chunk_bytes(cells, None))
    for name in ("C1", "C3"):
        good(api(r.people["first"]).put(f"{r.base}/decisions/{name}", json={"value": "agree"}))
    plain = ObjectResultStore.get
    running = most = 0

    async def watched(store: ObjectResultStore, key: str) -> bytes:
        nonlocal running, most
        running += 1
        most = max(most, running)
        try:
            await asyncio.sleep(0.05)
            return await plain(store, key)
        finally:
            running -= 1

    monkeypatch.setattr(ObjectResultStore, "get", watched)
    url = f"/api/review-tasks/{r.task}/evaluation"
    cells_row = good(api(r.people["owner"]).get(url)).json()["overall"][1]
    assert (cells_row["kind"], cells_row["true_positives"]) == ("cell", 2)
    assert most == 5
    delete_chunk(chunk_key(prefix, 0))
    missing = api(r.people["owner"]).get(url)
    assert missing.json()["code"] == "result-files-missing"
