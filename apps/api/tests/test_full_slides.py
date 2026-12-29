import random
import threading
import uuid
from types import ModuleType
from typing import Any

import pytest
from db_support import ApiAs
from order_support import run_orders
from test_final_layers import exported, ok, worked_review
from test_review_order import made, ordered
from test_shared_ai_objects import checking, read

from parfocal_api import (
    annotate_layer,
    beside_the_loop,
    dataset_versions,
    evaluation,
    final_layers,
    review_objects,
    training_exports,
)
from parfocal_api.beside_the_loop import (
    FEW_OBJECTS,
    SMALL_CHUNK_BYTES,
    with_chunk,
    with_objects,
)
from parfocal_common import chunk_store
from parfocal_common.chunk_store import Cell, build_cells
from parfocal_common.object_ids import Letter

CELLS = 50_000
CHOSEN = 100


class Watched:
    def __init__(self, api: ApiAs, patch: pytest.MonkeyPatch) -> None:
        self.api = api
        self.patch = patch
        self.seen: set[str] = set()

    def step(self, module: ModuleType, name: str) -> None:
        plain = getattr(module, name)

        def meanwhile(*given: Any, **named: Any) -> Any:
            assert self.api.client.get("/api/health").status_code == 200
            self.seen.add(name)
            return plain(*given, **named)

        self.patch.setattr(module, name, meanwhile)


@pytest.fixture
def watched(api: ApiAs, monkeypatch: pytest.MonkeyPatch) -> Watched:
    monkeypatch.setattr(beside_the_loop, "FEW_OBJECTS", 0)
    monkeypatch.setattr(beside_the_loop, "SMALL_CHUNK_BYTES", 0)
    return Watched(api, monkeypatch)


@pytest.mark.db
@pytest.mark.usefixtures("storage")
def test_others_are_answered_while_the_objects_of_a_slide_are_listed(
    api: ApiAs, database: str, watched: Watched
) -> None:
    o = ordered(database, api)
    task = made(api, o, {"kind": "inside-rois"})
    run_orders(database, o.tenant)
    url = f"/api/review-tasks/{task}/slides/{o.slides[0]}/objects"
    plain = ok(api(o.people["first"]).get(url)).json()
    assert {item["kind"] for item in plain["objects"]} == {"region", "cell"}
    steps = {"region_claims", "claims_of_cells", "listed_objects"}
    for name in steps:
        watched.step(review_objects, name)
    assert ok(api(o.people["first"]).get(url)).json() == plain
    assert watched.seen == steps


@pytest.mark.db
@pytest.mark.usefixtures("storage")
def test_others_are_answered_while_a_page_of_the_shared_layer_is_built(
    api: ApiAs, database: str, watched: Watched
) -> None:
    o, layer = checking(api, database)
    plain = read(api, o, layer)
    steps = {"cells_of", "shared_objects"}
    for name in steps:
        watched.step(annotate_layer, name)
    assert read(api, o, layer) == plain
    assert watched.seen == steps


@pytest.mark.db
def test_others_are_answered_from_the_added_objects_to_the_training_files(
    api: ApiAs, database: str, watched: Watched
) -> None:
    r = worked_review(api, database)
    task = f"/api/review-tasks/{r.task}"
    watched.step(review_objects, "listed_added")
    assert ok(api(r.people["first"]).get(f"{r.base}/objects")).json()["added"]
    for name in ("judged_objects", "score_quality"):
        watched.step(evaluation, name)
    ok(api(r.people["owner"]).get(f"{task}/evaluation"))
    for name in ("consensus_by_slide", "settled_entries"):
        watched.step(final_layers, name)
    ok(api(r.people["owner"]).post(f"{task}/sign-off"))
    for name in ("layer_rows", "region_shapes", "placed_objects", "cut_slide", "zipped"):
        watched.step(training_exports, name)
    assert exported(api, r)[1]
    watched.step(dataset_versions, "frozen_zip")
    ok(api(r.people["owner"]).post(f"{task}/dataset-versions", json={}), 201)
    assert watched.seen == {
        "listed_added",
        "judged_objects",
        "score_quality",
        "consensus_by_slide",
        "settled_entries",
        "layer_rows",
        "region_shapes",
        "placed_objects",
        "cut_slide",
        "zipped",
        "frozen_zip",
    }


@pytest.mark.db
def test_the_preview_of_a_dataset_writes_no_files_and_counts_the_same(
    api: ApiAs, database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    r = worked_review(api, database)
    task = f"/api/review-tasks/{r.task}"
    ok(api(r.people["owner"]).post(f"{task}/sign-off"))
    frozen = ok(api(r.people["owner"]).post(f"{task}/dataset-versions", json={}), 201).json()

    def refuse(_: Any) -> bytes:
        raise AssertionError("The preview wrote a file")

    monkeypatch.setattr(training_exports, "encoded", refuse)
    assert ok(api(r.people["owner"]).get(f"{task}/dataset")).json() == frozen["counts"]


async def test_only_work_on_many_objects_goes_to_a_thread() -> None:
    here = threading.get_ident()
    assert await with_objects(FEW_OBJECTS, threading.get_ident) == here
    assert await with_objects(FEW_OBJECTS + 1, threading.get_ident) != here
    assert await with_chunk(bytes(SMALL_CHUNK_BYTES), lambda _: threading.get_ident()) == here
    assert await with_chunk(bytes(SMALL_CHUNK_BYTES + 1), lambda _: threading.get_ident()) != here


class OneChunk:
    def __init__(self, data: bytes) -> None:
        self.data = data

    async def get(self, object_key: str) -> bytes:
        return self.data

    async def get_packed(self, object_key: str) -> bytes:
        return self.data

    async def put(self, object_key: str, data: bytes) -> None:
        self.data = data


async def test_choosing_a_hundred_cells_of_a_full_slide_builds_only_those(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ring = [10.0, 10.0, 14.0, 10.0, 14.0, 14.0]
    [chunk] = build_cells(
        uuid.uuid4(),
        uuid.uuid4(),
        uuid.uuid4(),
        (Cell(number, ring, 0, 200) for number in range(1, CELLS + 1)),
        1,
    ).chunks
    built: list[int] = []

    def counted(*given: Any, **named: Any) -> Cell:
        built.append(named["number"])
        return Cell(*given, **named)

    monkeypatch.setattr(chunk_store, "Cell", counted)
    chosen = random.Random(3).sample(range(1, CELLS + 1), CHOSEN)
    claims = await review_objects.cell_claims(
        OneChunk(chunk.data), [chunk.key], [*chosen, CELLS + 1], {0: "Tumor"}, 1.0
    )
    assert built == sorted(chosen)
    assert list(claims) == [(Letter.CELL, number) for number in sorted(chosen)]
    assert {claim.class_name for claim in claims.values()} == {"Tumor"}
