import asyncio
import uuid

import pytest
from chunk_support import chunk_bytes, delete_chunk, put_chunk
from db_support import ApiAs
from hand_case_support import good
from test_annotations import make_slide
from test_review_order import add_chunk, run_orders
from test_reviewed_layer import review
from workspace_support import owner

from parfocal_common.chunk_store import chunk_key
from parfocal_common.result_imports import result_set_prefix
from parfocal_common.result_store import ObjectResultStore

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

CHUNKS = 5


def test_the_evaluation_reads_cell_files_side_by_side(
    api: ApiAs, database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    r = review(api, database)
    head = api(r.people["owner"])
    tenant = r.people["owner"].tenant_id
    slide = make_slide(database, tenant, r.project)
    [(made,)] = owner(
        database,
        "INSERT INTO result_sets (tenant_id, project_id, slide_id, name, source) "
        f"VALUES ('{tenant}', '{r.project}', '{slide}', 'Cells', 'import') RETURNING id",
    )
    set_id = uuid.UUID(str(made))
    prefix = result_set_prefix(tenant, slide, set_id)
    for chunk in range(CHUNKS):
        cells = [(chunk + 1, 255, 100, chunk * 2048 + 50.0, 50.0)]
        add_chunk(database, tenant, chunk_key(prefix, chunk), set_id, chunk, cells)
        put_chunk(chunk_key(prefix, chunk), chunk_bytes(cells, None))
    owner(
        database,
        f"UPDATE result_sets SET status = 'ready', cell_count = {CHUNKS} WHERE id = '{set_id}'",
    )
    task = good(
        head.post(
            f"/api/projects/{r.project}/review-tasks",
            json={
                "name": "Cells",
                "slide_ids": [str(slide)],
                "result_sets": [{"slide_id": str(slide), "result_set_id": str(set_id)}],
                "reviewer_ids": [str(r.people["first"].user_id)],
                "split": "everyone",
                "scope": {"kind": "random-cells", "count": CHUNKS},
                "decision": {"style": "agree"},
            },
        ),
        201,
    ).json()["id"]
    run_orders(database, tenant)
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
    url = f"/api/review-tasks/{task}/evaluation"
    cells_row = good(head.get(url)).json()["overall"][1]
    assert (cells_row["kind"], cells_row["undecided"]) == ("cell", CHUNKS)
    assert most == CHUNKS
    delete_chunk(chunk_key(prefix, 0))
    missing = head.get(url)
    assert (missing.status_code, missing.json()["code"]) == (409, "result-files-missing")
