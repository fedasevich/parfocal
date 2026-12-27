import asyncio
import gzip
import hashlib
import io
import json
import os
import signal
import subprocess
import sys
import threading
import time
import uuid
from collections.abc import Callable
from dataclasses import replace
from pathlib import Path

import pytest
from db_support import APP_URL, ApiAs, with_database
from fixture_support import fixture_path
from PIL import Image
from storage_support import with_store
from test_tile_access import claims_of
from upload_support import (
    Lab,
    exists,
    keys_under,
    run_worker,
    send_file,
    single,
    start_upload,
    status_of,
)
from workspace_support import (
    make_folder,
    make_slide,
    make_workspace,
    owner,
)

from parfocal_api.principals import MemberPrincipal
from parfocal_api.slide_ingest import SlideFacts, publish_slide, upload_of
from parfocal_api.tables import Role
from parfocal_common.db import async_database_url, create_engine, tenant_transaction
from parfocal_common.ingest import (
    STEP_NAMES,
    restricted_prefix,
    restricted_ranges_key,
    slide_prefix,
)
from parfocal_ingest.parse_jobs import identify_file
from parfocal_ingest.pyramid import Pyramid, read_pyramid
from parfocal_ingest.thumbnail import THUMBNAIL_SIDE, previews

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

TESTS = Path(__file__).resolve().parent
PUBLIC_FILES = {
    "levels.json",
    "tile-index.json",
    "thumbnail.jpg",
    "overview.jpg",
    "tissue.png",
    "tissue.json",
    "restricted-ranges.json",
}
DERIVE = STEP_NAMES.index("derive")


def fixture_thumbnail(name: str) -> bytes:
    path = fixture_path(name)
    identified = identify_file(path, name)
    pyramid = read_pyramid(path, identified)
    assert isinstance(pyramid, Pyramid), pyramid
    assert identified.format is not None
    return previews(path, identified.format, pyramid).thumbnail


def upload_done_notifications(database: str, who: MemberPrincipal) -> list[tuple[object, ...]]:
    return owner(
        database,
        "SELECT target_type, target_id, payload->>'slide_id' FROM notifications "
        f"WHERE user_id = '{who.user_id}' AND kind = 'upload-done'",
    )


def upload_refused_notifications(database: str, who: MemberPrincipal) -> list[tuple[object, ...]]:
    return owner(
        database,
        "SELECT target_type, payload->>'reason', payload->>'detail' FROM notifications "
        f"WHERE user_id = '{who.user_id}' AND kind = 'upload-refused'",
    )


def test_an_uploaded_slide_goes_from_uploading_to_processing_to_ready(
    api: ApiAs, database: str, lab: Lab, tmp_path: Path
) -> None:
    data = fixture_path("CMU-1-Small-Region.svs").read_bytes()
    case = make_folder(database, lab.tenant_id, lab.project, "S26-100")
    upload = start_upload(
        api, lab.lead, lab.project, "CMU-1-Small-Region.svs", len(data), folder_id=str(case)
    )
    seen = [status_of(api, lab.lead, upload)]
    assert (seen[0]["status"], seen[0]["slide_id"], seen[0]["job_id"]) == ("uploading", None, None)
    send_file(api, lab.lead, upload, data)
    seen.append(status_of(api, lab.lead, upload))
    assert (seen[-1]["status"], seen[-1]["step"]) == ("processing", "quarantine")

    worker = threading.Thread(target=run_worker, args=(database, lab.tenant_id, tmp_path / "work"))
    worker.start()
    while worker.is_alive():
        seen.append(status_of(api, lab.lead, upload))
        time.sleep(0.05)
    worker.join()
    final = status_of(api, lab.lead, upload)
    seen.append(final)

    order = ["uploading", "processing", "ready"]
    statuses = [entry["status"] for entry in seen]
    assert statuses == sorted(statuses, key=order.index)
    assert set(statuses) == set(order)
    steps = [entry["step"] for entry in seen if entry["status"] == "processing"]
    assert steps == sorted(steps, key=STEP_NAMES.index)
    assert (final["reason"], final["message"], final["upload_status"]) == (None, None, "completed")
    slide_id = uuid.UUID(final["slide_id"])

    row = single(
        database,
        "SELECT label, folder_id, format, variant, reader, width, height, level_count, "
        "file_bytes, sha256, original_key, published_at IS NOT NULL "
        f"FROM slides WHERE id = '{slide_id}'",
    )
    mpp_x, mpp_y, objective_power = single(
        database,
        f"SELECT mpp_x, mpp_y, objective_power FROM slides WHERE id = '{slide_id}'",
    )
    assert (mpp_x, mpp_y) == (pytest.approx(0.499, abs=5e-4), pytest.approx(0.499, abs=5e-4))
    assert objective_power == 20
    original = f"t/{lab.tenant_id}/s/{slide_id}/original.svs"
    assert row == (
        "Slide 1",
        case,
        "aperio-svs",
        "jpeg",
        "openslide",
        2220,
        2967,
        1,
        len(data),
        hashlib.sha256(data).hexdigest(),
        original,
        True,
    )
    case_view = api(lab.colleague).get(f"/api/projects/{lab.project}/folders/{case}")
    assert case_view.status_code == 200, case_view.text
    [listed] = case_view.json()["slides"]
    assert listed["id"] == str(slide_id)
    assert "restricted_images" not in listed

    public = slide_prefix(lab.tenant_id, slide_id)
    assert keys_under(public) == {*PUBLIC_FILES, "overview-levels.tiff", "original.svs"}
    assert keys_under(restricted_prefix(lab.tenant_id, slide_id)) == set()
    assert keys_under(f"t/{lab.tenant_id}/quarantine/") == set()
    assert with_store(lambda store: store.get_object(original)) == data
    table = json.loads(with_store(lambda store: store.get_object(f"{public}levels.json")))
    sizes = [
        (level["index"], level["downsample"], level["width"], level["height"])
        for level in table["levels"]
    ]
    assert sizes == [(0, 1, 2220, 2967)]
    assert (table["scale"]["mpp_x"], table["scale"]["mpp_y"]) == (mpp_x, mpp_y)
    stored_index = with_store(lambda store: store.get_stored_bytes(f"{public}tile-index.json"))
    tiles = json.loads(gzip.decompress(stored_index))
    assert (tiles["formatId"], tiles["tileKind"]) == ("aperio-svs", "grid")
    assert [(level["page"], level["width"]) for level in tiles["levels"]] == [(0, 2220)]
    assert tiles["overviewLevels"] == {
        "path": "overview-levels.tiff",
        "downsamples": [2, 4, 8, 16],
    }
    thumbnail = with_store(lambda store: store.get_object(f"{public}thumbnail.jpg"))
    assert max(Image.open(io.BytesIO(thumbnail)).size) == THUMBNAIL_SIDE
    expected = fixture_thumbnail("CMU-1-Small-Region.svs")
    assert hashlib.sha256(thumbnail).hexdigest() == hashlib.sha256(expected).hexdigest()
    ranges = json.loads(
        with_store(lambda store: store.get_object(restricted_ranges_key(lab.tenant_id, slide_id)))
    )["ranges"]
    assert ranges
    access = api(lab.colleague).get(f"/api/slides/{slide_id}/tile-access")
    assert access.status_code == 200, access.text
    assert claims_of(access.json()["token"])["d"] == ranges

    job = uuid.UUID(final["job_id"])
    assert upload_done_notifications(database, lab.lead) == [("job", job, str(slide_id))]
    assert owner(database, f"SELECT kind FROM jobs WHERE tenant_id = '{lab.tenant_id}'") == [
        ("ingest",)
    ]
    assert owner(database, f"SELECT id FROM result_sets WHERE slide_id = '{slide_id}'") == []
    actions = owner(
        database,
        f"SELECT action FROM audit_events WHERE tenant_id = '{lab.tenant_id}' ORDER BY seq",
    )
    assert ("slide.published",) in actions


@pytest.mark.parametrize(
    ("name", "cut", "reason"),
    [
        ("notes.svs", None, "unknown"),
        ("cut-short.tiff", "synthetic-jpeg.tiff", "truncated"),
    ],
)
def test_a_file_that_is_not_a_usable_slide_fails_with_its_reason(
    api: ApiAs,
    database: str,
    lab: Lab,
    tmp_path: Path,
    name: str,
    cut: str | None,
    reason: str,
) -> None:
    if cut is None:
        data = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
    else:
        whole = fixture_path(cut).read_bytes()
        data = whole[: len(whole) * 2 // 3]
    upload = start_upload(api, lab.lead, lab.project, name, len(data))
    send_file(api, lab.lead, upload, data)
    run_worker(database, lab.tenant_id, tmp_path / "work")

    state = status_of(api, lab.lead, upload)
    assert (state["status"], state["reason"], state["slide_id"]) == ("failed", reason, None)
    assert state["message"]
    assert state["failure_class"] == ("transient" if reason == "truncated" else "permanent")
    assert owner(database, f"SELECT id FROM slides WHERE project_id = '{lab.project}'") == []
    assert not exists(upload["key"])
    assert keys_under(f"t/{lab.tenant_id}/s/") == set()
    assert keys_under(f"t/{lab.tenant_id}/restricted/") == set()
    assert upload_done_notifications(database, lab.lead) == []
    assert upload_refused_notifications(database, lab.lead) == [("job", reason, state["message"])]
    assert ("upload.refused",) in owner(
        database, f"SELECT action FROM audit_events WHERE tenant_id = '{lab.tenant_id}'"
    )
    assert list((tmp_path / "work").iterdir()) == []


def start_worker(
    database: str, tenant_id: uuid.UUID, name: str, work_dir: Path
) -> subprocess.Popen[bytes]:
    env = {
        **os.environ,
        "PYTHONPATH": os.pathsep.join([str(TESTS), os.environ.get("PYTHONPATH", "")]),
        "APP_ENV": "test",
        "PARFOCAL_TEST_INGEST_DIR": str(work_dir),
    }
    return subprocess.Popen(
        [
            sys.executable,
            "-m",
            "parfocal_ingest",
            "--database-url",
            with_database(APP_URL, database),
            "--workflow",
            "workflow_support:SLOW_INGEST",
            "--worker",
            name,
            "--idle-exit",
            "3",
            "--poll",
            "0.2",
            "--workspace",
            str(tenant_id),
        ],
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def wait_for(check: Callable[[], bool], seconds: float) -> None:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if check():
            return
        time.sleep(0.1)
    raise AssertionError("timed out")


def derive_units(database: str, job: str) -> list[tuple[object, ...]]:
    return owner(
        database,
        "SELECT worker, unit FROM job_units "
        f"WHERE job_id = '{job}' AND ordinal = {DERIVE} ORDER BY unit",
    )


def test_a_worker_killed_while_deriving_is_resumed_without_duplicate_outputs(
    api: ApiAs, database: str, lab: Lab, tmp_path: Path
) -> None:
    data = fixture_path("synthetic-jpeg.tiff").read_bytes()
    upload = start_upload(api, lab.lead, lab.project, "synthetic-jpeg.tiff", len(data))
    send_file(api, lab.lead, upload, data)
    job = status_of(api, lab.lead, upload)["job_id"]
    first = start_worker(database, lab.tenant_id, "worker-a", tmp_path / "a")
    try:
        wait_for(lambda: len(derive_units(database, job)) >= 1, 60)
    finally:
        first.send_signal(signal.SIGKILL)
        first.wait()
    assert status_of(api, lab.lead, upload)["status"] == "processing"
    second = start_worker(database, lab.tenant_id, "worker-b", tmp_path / "b")
    try:
        wait_for(lambda: status_of(api, lab.lead, upload)["status"] == "ready", 60)
        wait_for(
            lambda: single(database, f"SELECT status FROM jobs WHERE id = '{job}'")[0] == "done", 30
        )
    finally:
        second.terminate()
        second.wait()

    units = derive_units(database, job)
    assert sorted(int(str(unit)) for _, unit in units) == [0, 1]
    workers = {str(worker) for worker, _ in units}
    assert workers == {"worker-a", "worker-b"}
    runs = {
        str(name): int(str(count))
        for name, count in owner(
            database, f"SELECT name, runs FROM job_steps WHERE job_id = '{job}' ORDER BY ordinal"
        )
    }
    assert runs["derive"] == 2
    assert all(runs[name] == 1 for name in STEP_NAMES[:DERIVE])
    slide_id = uuid.UUID(status_of(api, lab.lead, upload)["slide_id"])
    assert owner(database, f"SELECT id FROM slides WHERE project_id = '{lab.project}'") == [
        (slide_id,)
    ]
    assert keys_under(slide_prefix(lab.tenant_id, slide_id)) == {*PUBLIC_FILES, "original.tiff"}
    assert keys_under(restricted_prefix(lab.tenant_id, slide_id)) == set()
    assert len(upload_done_notifications(database, lab.lead)) == 1
    assert not (tmp_path / "b" / job).exists()


def test_a_second_slide_with_the_same_name_gets_its_own_label(
    api: ApiAs, database: str, lab: Lab, tmp_path: Path
) -> None:
    data = fixture_path("synthetic-jpeg.tiff").read_bytes()
    make_slide(database, lab.tenant_id, lab.project, "Biopsy")
    upload = start_upload(api, lab.lead, lab.project, "Biopsy.tiff", len(data))
    send_file(api, lab.lead, upload, data)
    run_worker(database, lab.tenant_id, tmp_path / "work")
    state = status_of(api, lab.lead, upload)
    assert state["status"] == "ready"
    assert single(database, f"SELECT label FROM slides WHERE id = '{state['slide_id']}'") == (
        "Slide 1",
    )


def facts_of(slide_id: uuid.UUID) -> SlideFacts:
    return SlideFacts(
        slide_id=slide_id,
        format="generic-tiff",
        variant=None,
        reader="openslide",
        width=1024,
        height=1024,
        level_count=1,
        mpp_x=None,
        mpp_y=None,
        objective_power=None,
        notices=(),
        file_bytes=1,
        sha256="0" * 64,
        original_key=f"original/{slide_id}",
    )


def test_uploads_published_at_once_get_different_labels(
    api: ApiAs, database: str, lab: Lab
) -> None:
    ids = [
        uuid.UUID(start_upload(api, lab.lead, lab.project, f"{n}.tiff", 1024)["uploadId"])
        for n in range(8)
    ]

    async def publish_all() -> None:
        engine = create_engine(async_database_url(with_database(APP_URL, database)))

        async def publish(upload_id: uuid.UUID) -> None:
            async with tenant_transaction(engine, lab.tenant_id) as connection:
                upload = await upload_of(connection, upload_id)
                facts = replace(facts_of(uuid.uuid4()), fluorescent=upload_id == ids[0])
                assert await publish_slide(connection, upload, facts)
                await asyncio.sleep(0.2)

        try:
            await asyncio.gather(*map(publish, ids))
        finally:
            await engine.dispose()

    asyncio.run(publish_all())
    labels = owner(database, f"SELECT label FROM slides WHERE project_id = '{lab.project}'")
    assert sorted(labels) == [(f"Slide {n}",) for n in range(1, 9)]
    stains = owner(database, f"SELECT stain FROM slides WHERE project_id = '{lab.project}'")
    assert sorted(stains) == [("Fluorescence",), *[("H&E",)] * 7]


def test_an_aborted_upload_reads_as_failed(api: ApiAs, lab: Lab) -> None:
    upload = start_upload(api, lab.lead, lab.project, "never.svs", 10)
    response = api(lab.lead).delete(
        f"/api/uploads/s3/multipart/{upload['uploadId']}", params={"key": upload["key"]}
    )
    assert response.status_code == 200, response.text
    state = status_of(api, lab.lead, upload)
    assert (state["status"], state["reason"], state["upload_status"]) == (
        "failed",
        "upload-aborted",
        "aborted",
    )


def test_only_the_uploader_reads_the_status(api: ApiAs, database: str, lab: Lab) -> None:
    upload = start_upload(api, lab.lead, lab.project, "mine.svs", 10)
    path = f"/api/uploads/{upload['uploadId']}/status"
    assert api(lab.colleague).get(path).status_code == 404
    other = make_workspace(database, {"stranger": Role.RESEARCHER}).people["stranger"]
    assert api(other).get(path).status_code == 404
    assert api(lab.lead).get(f"/api/uploads/{uuid.uuid4()}/status").status_code == 404


def test_a_stopped_check_reads_as_failed(api: ApiAs, database: str, lab: Lab) -> None:
    data = fixture_path("synthetic-jpeg.tiff").read_bytes()
    upload = start_upload(api, lab.lead, lab.project, "stopped.tiff", len(data))
    send_file(api, lab.lead, upload, data)
    job = status_of(api, lab.lead, upload)["job_id"]
    owner(database, f"UPDATE jobs SET status = 'cancelled', finished_at = now() WHERE id = '{job}'")
    state = status_of(api, lab.lead, upload)
    assert (state["status"], state["reason"], state["slide_id"]) == (
        "failed",
        "check-stopped",
        None,
    )
