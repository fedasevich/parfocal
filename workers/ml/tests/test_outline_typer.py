import asyncio
import json
import uuid
from collections.abc import Mapping
from contextlib import AsyncExitStack
from dataclasses import replace

import numpy as np
import pytest
from test_tumor_map import ArraySlide

from parfocal_common.ingest import ASSUMED_MPP
from parfocal_common.outline_types import (
    MAX_OUTLINE_SPAN,
    OutlineTypesCall,
    OutlineTypesCallError,
    outline_types_call_of,
    typed_outlines_in,
)
from parfocal_common.view_maps import seconds_in
from parfocal_ml.gpu_pool import POOLS, Family
from parfocal_ml.modal_pool import default_runners, pool_entry
from parfocal_ml.outline_typer import (
    LEAST_TYPER_PIXELS,
    WINDOW,
    answer_outline_types,
)
from parfocal_ml.outline_typer_worker import OutlineTyperService
from parfocal_ml.priority_gate import Kind, WrongLaneError
from parfocal_ml.stored_slides import level_table
from parfocal_ml.tumor_map_job import SlideImage
from parfocal_ml.typer import CLASS_CHANNELS, Model

TENANT = uuid.UUID("00000000-0000-4000-8000-000000000001")
SLIDE = uuid.UUID("00000000-0000-4000-8000-000000000002")
EMBEDDER = next(pool for pool in POOLS if pool.family is Family.EMBEDDER)
NEOPLASTIC, CONNECTIVE = 1, 3
WIDTH, HEIGHT = 2048, 1536


def opener(slide: SlideImage, folders: list[str | None] | None = None):
    async def open_slide(tenant_id: uuid.UUID, slide_id: uuid.UUID, folder: str | None):
        if folders is not None:
            folders.append(folder)
        return slide

    return open_slide


def small_slide(mpp: float | None = 0.25) -> tuple[SlideImage, ArraySlide]:
    red = np.full((HEIGHT, WIDTH), 255, np.uint8)
    red[100:140, 100:140] = 20
    red[1300:1340, 1700:1740] = 20
    source = ArraySlide(red)
    slide = SlideImage(
        reader=source,
        thumbnail=source.rgb[::16, ::16].copy(),
        downsample=16.0,
        width=WIDTH,
        height=HEIGHT,
        mpp=mpp,
    )
    return slide, source


def dark_is_neoplastic(rgb: np.ndarray) -> np.ndarray:
    dark = rgb[..., 0] < 128
    class_map = np.zeros((CLASS_CHANNELS, *dark.shape), np.float32)
    class_map[0] = 0.1
    class_map[NEOPLASTIC] = np.where(dark, 0.8, 0.1)
    class_map[CONNECTIVE] = np.where(dark, 0.1, 0.8)
    return class_map


def square(x: float, y: float, size: float = 20.0) -> tuple[float, ...]:
    return (x, y, x + size, y, x + size, y + size, x, y + size)


def call_for(*outlines: tuple[float, ...], temperature: float = 1.0) -> dict[str, object]:
    return OutlineTypesCall(TENANT, SLIDE, outlines, temperature).call()


def typed(slide: SlideImage, call: Mapping[str, object], model: Model = dark_is_neoplastic):
    return asyncio.run(answer_outline_types(call, opener(slide), model))


def test_each_outline_gets_the_type_under_it_in_the_order_sent() -> None:
    slide, source = small_slide()
    call = call_for(square(1710, 1310), square(500, 500), square(110, 110))
    reply = typed(slide, call)
    outlines = typed_outlines_in(reply, 3)
    assert outlines is not None
    assert [outline["type"] for outline in outlines] == ["tumor", "stroma", "tumor"]
    for outline in outlines:
        probabilities = outline["probabilities"]
        assert isinstance(probabilities, dict)
        assert sum(probabilities.values()) == pytest.approx(1.0)
        assert outline["foreground"] == pytest.approx(0.9)
    assert len(source.reads) == 2
    for x, y, width, height in source.reads:
        assert LEAST_TYPER_PIXELS <= width <= WINDOW + MAX_OUTLINE_SPAN
        assert LEAST_TYPER_PIXELS <= height <= WINDOW + MAX_OUTLINE_SPAN
        assert 0 <= x <= x + width <= WIDTH
        assert 0 <= y <= y + height <= HEIGHT


def test_a_lone_outline_at_the_edge_still_gets_the_least_window() -> None:
    slide, source = small_slide()
    typed(slide, call_for(square(WIDTH - 21, HEIGHT - 21)))
    assert source.reads == [
        (
            WIDTH - LEAST_TYPER_PIXELS,
            HEIGHT - LEAST_TYPER_PIXELS,
            LEAST_TYPER_PIXELS,
            LEAST_TYPER_PIXELS,
        )
    ]


def tumor_share(slide: SlideImage, temperature: float) -> tuple[float, float, str]:
    call = call_for(square(110, 110), temperature=temperature)
    outlines = typed_outlines_in(typed(slide, call), 1)
    assert outlines is not None
    probabilities = outlines[0]["probabilities"]
    assert isinstance(probabilities, dict)
    shares = {str(name): float(share) for name, share in probabilities.items()}
    return shares["tumor"], sum(shares.values()), str(outlines[0]["type"])


def test_the_temperature_softens_the_answer() -> None:
    slide, _ = small_slide()
    sharp, _, _ = tumor_share(slide, 1.0)
    soft, total, kind = tumor_share(slide, 3.0)
    assert soft < sharp
    assert kind == "tumor"
    assert total == pytest.approx(1.0)


def test_a_coarser_slide_is_scaled_to_the_typer_resolution() -> None:
    slide, _ = small_slide(mpp=0.5)
    seen: list[tuple[int, ...]] = []

    def model(rgb: np.ndarray) -> np.ndarray:
        seen.append(rgb.shape)
        return dark_is_neoplastic(rgb)

    reply = typed_outlines_in(typed(slide, call_for(square(110, 110)), model), 1)
    assert reply is not None
    assert reply[0]["type"] == "tumor"
    assert seen == [(256, 256, 3)]


@pytest.mark.parametrize("mpp", [None, 0.0])
def test_a_slide_without_a_scale_is_typed_at_the_assumed_scale(mpp: float | None) -> None:
    slide, _ = small_slide(mpp=mpp)
    seen: list[tuple[int, ...]] = []

    def model(rgb: np.ndarray) -> np.ndarray:
        seen.append(rgb.shape)
        return dark_is_neoplastic(rgb)

    reply = typed(slide, call_for(square(110, 110)), model)
    outlines = typed_outlines_in(reply, 1)
    assert outlines is not None
    assert outlines[0]["type"] == "tumor"
    assert reply["scale_assumed"] is True
    assert ASSUMED_MPP == 0.25
    assert seen == [(LEAST_TYPER_PIXELS, LEAST_TYPER_PIXELS, 3)]


def test_a_slide_with_a_scale_says_the_scale_was_not_assumed() -> None:
    slide, _ = small_slide()
    reply = typed(slide, call_for(square(110, 110)))
    assert (reply["scale_assumed"], reply["scale_source"], reply["scale_mpp"]) == (
        False,
        "stated",
        0.25,
    )


def test_an_older_level_table_with_an_estimated_scale_reads_as_objective() -> None:
    data = {
        "levels": [{"width": WIDTH, "height": HEIGHT}],
        "scale": {"mpp_x": 0.5, "mpp_y": 0.5, "notices": ["mpp-estimated"]},
    }
    assert level_table(json.dumps(data).encode()).mpp_source == "objective"


@pytest.mark.parametrize(
    ("mpp", "source", "expected"),
    [
        (0.5, "objective", ("objective", 0.5, False)),
        (0.5, "resolution-tag", ("resolution-tag", 0.5, False)),
        (None, None, ("assumed", ASSUMED_MPP, True)),
        (0.5, None, ("stated", 0.5, False)),
    ],
)
def test_the_typer_uses_the_scale_the_level_table_found_and_says_where_from(
    mpp: float | None, source: str | None, expected: tuple[str, float, bool]
) -> None:
    table = level_table(
        json.dumps(
            {
                "levels": [{"width": WIDTH, "height": HEIGHT}],
                "scale": {"mpp_x": mpp, "mpp_y": mpp, "mpp_source": source},
            }
        ).encode()
    )
    slide, _ = small_slide(mpp=table.mpp)
    slide = replace(slide, mpp_source=table.mpp_source)
    seen: list[tuple[int, ...]] = []

    def model(rgb: np.ndarray) -> np.ndarray:
        seen.append(rgb.shape)
        return dark_is_neoplastic(rgb)

    reply = typed(slide, call_for(square(110, 110)), model)
    assert (reply["scale_source"], reply["scale_mpp"], reply["scale_assumed"]) == expected
    assert seen == [(LEAST_TYPER_PIXELS, LEAST_TYPER_PIXELS, 3)]


def test_the_slide_is_opened_from_the_folder_the_call_names() -> None:
    slide, _ = small_slide()
    folders: list[str | None] = []
    sample = OutlineTypesCall(TENANT, SLIDE, (square(110, 110),), folder="samples/x/").call()
    for call in (call_for(square(110, 110)), sample):
        asyncio.run(answer_outline_types(call, opener(slide, folders), dark_is_neoplastic))
    assert folders == [None, "samples/x/"]


def test_the_call_refuses_a_folder_that_is_not_a_storage_prefix() -> None:
    for folder in ("samples/x", "/samples/x/", "samples/../t/x/", 7):
        with pytest.raises(OutlineTypesCallError):
            outline_types_call_of({**call_for(square(0, 0)), "folder": folder})


def test_the_call_refuses_rings_that_are_not_small_nuclei() -> None:
    for outlines in ([], [[0, 0, 1, 1]], [[0, 0, 1, 1, 2]], [list(square(0, 0, 600))]):
        with pytest.raises(OutlineTypesCallError):
            outline_types_call_of({**call_for(square(0, 0)), "outlines": outlines})
    with pytest.raises(OutlineTypesCallError):
        outline_types_call_of({**call_for(square(0, 0)), "temperature": 0})
    assert typed_outlines_in({"outlines": []}, 1) is None


def test_the_service_sets_up_once_and_times_each_answer() -> None:
    slide, _ = small_slide()
    setups: list[int] = []

    async def setup(stack: AsyncExitStack):
        setups.append(1)
        return opener(slide), dark_is_neoplastic

    service = OutlineTyperService(setup)
    try:
        first = service.answer(call_for(square(110, 110)))
        service.answer(call_for(square(500, 500)))
    finally:
        service.close()
    assert setups == [1]
    assert typed_outlines_in(first, 1) is not None
    assert seconds_in(first) is not None


def test_a_failed_setup_closes_what_it_opened_and_is_tried_again() -> None:
    slide, _ = small_slide()
    closed: list[int] = []

    async def setup(stack: AsyncExitStack):
        stack.callback(closed.append, 1)
        if not closed:
            raise FileNotFoundError("no typer weights yet")
        return opener(slide), dark_is_neoplastic

    service = OutlineTyperService(setup)
    try:
        with pytest.raises(FileNotFoundError):
            service.answer(call_for(square(110, 110)))
        assert closed == [1]
        assert typed_outlines_in(service.answer(call_for(square(110, 110))), 1) is not None
        assert closed == [1]
    finally:
        service.close()
    assert closed == [1, 1]


def test_only_the_interactive_pool_types_outlines() -> None:
    families = {pool.family for pool in POOLS if Kind.OUTLINE_TYPES in default_runners(pool)}
    assert families == {Family.EMBEDDER}
    calls: list[Mapping[str, object]] = []

    def runner(call: Mapping[str, object]) -> Mapping[str, object]:
        calls.append(call)
        return {"outlines": []}

    reply = pool_entry(EMBEDDER, {Kind.OUTLINE_TYPES: runner})(call_for(square(0, 0)))
    assert reply["kind"] == Kind.OUTLINE_TYPES
    assert calls[0]["kind"] == "outline-types"
    job_pool = next(pool for pool in POOLS if pool.family is not Family.EMBEDDER)
    with pytest.raises(WrongLaneError):
        pool_entry(job_pool)(call_for(square(0, 0)))
