import subprocess
import time
from pathlib import Path

import pytest
from db_support import ApiAs
from test_export_main_paths import LEVEL, TILE, ok, signed_off_task
from test_large_result_imports import remove_tenant_objects, worker
from workspace_support import owner

from parfocal_api import patch_exports
from parfocal_api.context import store_of
from parfocal_common.object_store import ObjectStore

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

WAIT_SECONDS = 120
POLL_SECONDS = 0.1


def test_a_patch_export_whose_cut_fails_ends_failed_with_its_reason(
    api: ApiAs, database: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    tenant, who, task, _ = signed_off_task(api, database, 10)
    exports = f"/api/review-tasks/{task}/patch-exports"
    job = ok(
        api(who).post(exports, json={"level": LEVEL, "tile_size": TILE, "format": "coco"}), 202
    )["job_id"]
    monkeypatch.setenv("INGEST_PARSE_SECONDS", "0.001")
    process = worker(database, tenant, "export", tmp_path / "work", None, idle_exit=30)
    try:
        started = time.monotonic()
        state = "cutting"
        while state == "cutting" and time.monotonic() - started < WAIT_SECONDS:
            time.sleep(POLL_SECONDS)
            state = ok(api(who).get(f"{exports}/{job}/status"))["state"]
    finally:
        process.terminate()
        try:
            process.wait(timeout=30)
        except subprocess.TimeoutExpired:
            process.kill()
    assert state == "failed"
    rows = owner(database, f"SELECT status, error_code FROM jobs WHERE id = '{job}'")
    assert [(str(rows[0][0]), rows[0][1])] == [("failed", "parse-too-slow")]
    download = api(who).get(f"{exports}/{job}")
    assert download.status_code == 409
    assert download.json()["code"] == "patch-export-failed"
    remove_tenant_objects(tenant)


def test_a_patch_export_is_sent_in_pieces_and_never_held_whole(
    api: ApiAs, database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    tenant, who, task, _ = signed_off_task(api, database, 10)
    exports = f"/api/review-tasks/{task}/patch-exports"
    job = ok(api(who).post(exports, json={"level": LEVEL, "tile_size": TILE}), 202)["job_id"]
    owner(database, f"UPDATE jobs SET status = 'done', finished_at = now() WHERE id = '{job}'")
    content = bytes(range(256)) * 10
    asked: list[tuple[int, int]] = []

    class Pieces(ObjectStore):
        def __init__(self) -> None:
            pass

        async def head_object(self, key: str) -> int | None:
            return len(content) if job in key else None

        async def get_object(self, key: str) -> bytes:
            raise AssertionError(key)

        async def get_range(self, key: str, start: int, length: int) -> bytes:
            asked.append((start, length))
            return content[start : start + length]

    monkeypatch.setattr(patch_exports, "DOWNLOAD_PIECE_BYTES", 1000)
    api.app.dependency_overrides[store_of] = Pieces
    try:
        answer = api(who).get(f"{exports}/{job}")
    finally:
        del api.app.dependency_overrides[store_of]
    assert (answer.status_code, answer.headers["content-length"]) == (200, "2560")
    assert answer.content == content
    assert asked == [(0, 1000), (1000, 1000), (2000, 560)]
    remove_tenant_objects(tenant)
