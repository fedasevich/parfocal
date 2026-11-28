import asyncio
import hashlib
import json
import uuid
from collections import Counter
from collections.abc import Sequence
from pathlib import Path

import httpx2
import pytest

from parfocal_common.ingest import slide_prefix
from parfocal_common.object_store import Downloaded, ObjectStore, StorageError, StorageLocation
from parfocal_ingest import tissue_seed
from parfocal_ingest.fixture_slides import SYNTHETIC_FOLDER
from parfocal_ingest.tissue_seed import (
    COPIED,
    FACTS_FILE,
    FAILED,
    MASK_FILE,
    MISSING,
    PRESENT,
    STORED,
    UNREADABLE,
    MaskFiles,
    NoMaskError,
    SeededSlide,
    beside_folder,
    files_for,
    mask_files_from,
    store_seeded_masks,
)

LOCATION = StorageLocation(
    endpoint="http://memory.invalid",
    region="auto",
    bucket="memory",
    access_key_id="memory",
    secret_access_key="memory",
)
SLIDE = SYNTHETIC_FOLDER / "synthetic-jpeg.tiff"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
BROKEN = "fixtures/broken.tiff"


class MemoryStore(ObjectStore):
    def __init__(self, objects: dict[str, bytes], failing: Sequence[str] = ()) -> None:
        super().__init__(LOCATION, httpx2.AsyncClient())
        self.objects = objects
        self.failing = set(failing)
        self.downloads: list[str] = []

    def check(self, key: str) -> bytes:
        if key in self.failing:
            raise StorageError(500, "internal-error")
        if key not in self.objects:
            raise StorageError(404, "not-found")
        return self.objects[key]

    async def get_object(self, key: str) -> bytes:
        return self.check(key)

    async def put_object(
        self, key: str, body: bytes, content_type: str, *, content_encoding: str | None = None
    ) -> None:
        self.objects[key] = body

    async def head_object(self, key: str) -> int | None:
        return len(self.objects[key]) if key in self.objects else None

    async def download(self, key: str, target: Path) -> Downloaded:
        self.downloads.append(key)
        body = self.check(key)
        await asyncio.to_thread(target.write_bytes, body)
        return Downloaded(size=len(body), sha256=hashlib.sha256(body).hexdigest())


def seeded(original_key: str) -> SeededSlide:
    return SeededSlide(uuid.uuid4(), uuid.uuid4(), original_key)


def test_a_readable_slide_gives_a_png_mask_and_its_facts(tmp_path: Path) -> None:
    files = mask_files_from(SLIDE, tmp_path)
    assert files.mask.startswith(PNG_SIGNATURE)
    assert isinstance(json.loads(files.facts), dict)


def test_a_file_that_is_no_slide_has_no_mask(tmp_path: Path) -> None:
    path = tmp_path / "notes.txt"
    path.write_bytes(b"not a slide")
    with pytest.raises(NoMaskError, match="not a slide"):
        mask_files_from(path, tmp_path)


def test_fixture_originals_keep_nothing_beside_them_and_samples_do() -> None:
    assert beside_folder("fixtures/a.tiff") is None
    assert beside_folder("samples/camelyon16/sample/original.tiff") == "samples/camelyon16/sample/"


def test_a_sample_mask_is_rendered_once_kept_beside_and_copied_the_next_time() -> None:
    original = "samples/camelyon16/sample/original.tiff"
    store = MemoryStore({original: SLIDE.read_bytes()})

    async def twice() -> tuple[str, str, MaskFiles | None, MaskFiles | None]:
        first, made = await files_for(store, original)
        second, copied = await files_for(store, original)
        return first, second, made, copied

    first, second, made, copied = asyncio.run(twice())
    assert (first, second) == (STORED, COPIED)
    assert made == copied
    assert store.downloads == [original]
    assert store.objects[f"samples/camelyon16/sample/{MASK_FILE}"].startswith(PNG_SIGNATURE)
    assert f"samples/camelyon16/sample/{FACTS_FILE}" in store.objects


def test_a_missing_or_unreadable_original_gives_no_mask() -> None:
    store = MemoryStore({BROKEN: b"II*\x00 not really a tiff"})
    missing = asyncio.run(files_for(store, "fixtures/gone.tiff"))
    unreadable = asyncio.run(files_for(store, BROKEN))
    assert missing == (MISSING, None)
    assert unreadable == (UNREADABLE, None)


def test_a_storage_fault_other_than_not_found_is_raised() -> None:
    store = MemoryStore({}, failing=["fixtures/a.tiff", "samples/x/tissue.png"])
    with pytest.raises(StorageError):
        asyncio.run(files_for(store, "fixtures/a.tiff"))
    with pytest.raises(StorageError):
        asyncio.run(files_for(store, "samples/x/original.tiff"))


def test_seeded_slides_share_one_render_per_original_and_skip_those_with_a_mask(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    good = "fixtures/synthetic-jpeg.tiff"
    sharing = [seeded(good), seeded(good)]
    done = seeded(good)
    gone = seeded("fixtures/gone.tiff")
    broken = seeded(BROKEN)
    faulty = seeded("fixtures/faulty.tiff")
    slides = [*sharing, done, gone, broken, faulty]
    store = MemoryStore(
        {
            good: SLIDE.read_bytes(),
            BROKEN: b"II*\x00 not really a tiff",
            f"{done.prefix}{MASK_FILE}": b"kept",
        },
        failing=["fixtures/faulty.tiff"],
    )
    tenants = [uuid.uuid4()]

    async def found(database_url: str, tenant_ids: Sequence[uuid.UUID]) -> list[SeededSlide]:
        assert (database_url, list(tenant_ids)) == ("postgresql://memory", tenants)
        return slides

    monkeypatch.setattr(tissue_seed, "seeded_slides", found)
    outcomes = asyncio.run(store_seeded_masks("postgresql://memory", store, tenants))

    assert outcomes == Counter({STORED: 2, PRESENT: 1, MISSING: 1, UNREADABLE: 1, FAILED: 1})
    assert store.downloads.count(good) == 1
    first, second = (store.objects[f"{slide.prefix}{MASK_FILE}"] for slide in sharing)
    assert first == second
    assert first.startswith(PNG_SIGNATURE)
    assert store.objects[f"{done.prefix}{MASK_FILE}"] == b"kept"
    for slide in (gone, broken, faulty):
        assert f"{slide.prefix}{MASK_FILE}" not in store.objects
    assert sharing[0].prefix == slide_prefix(sharing[0].tenant_id, sharing[0].slide_id)
