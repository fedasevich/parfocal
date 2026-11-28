import asyncio
from dataclasses import dataclass, field

import numpy as np
import pytest

from parfocal_ml.instanseg import full_size, model_dir, model_rgb, rings_of
from parfocal_ml.instanseg_detector import (
    DenseLayer,
    InstanSegDetector,
    InstanSegLabels,
    OnnxInstanSeg,
    PostProcess,
    holes_in,
    instanseg_labels,
    network_input,
    post_process_of,
    seed_peaks,
)
from parfocal_ml.nucleus_lineup import (
    POC_FIXTURES,
    fixture_samples,
    instanseg_server_detector,
    run,
)
from parfocal_ml.whole_slide import Window

MAC_CRYONUSEG_PQ = 0.4387
SERVER_CRYONUSEG_PQ = 0.4404
HAVE_CRYONUSEG = (POC_FIXTURES / "cryonuseg" / "index.json").exists()
HAVE_WEIGHTS = (model_dir() / "instanseg-fcn.onnx").exists()


def distance_post(overlap: float = 0.3) -> PostProcess:
    hidden = np.array([[1, 0, 0, 0], [-1, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0]], np.float64)
    return PostProcess(
        classifier=(
            DenseLayer(hidden, np.zeros(4)),
            DenseLayer(np.full((1, 4), -1.0), np.array([2.0])),
        ),
        mask_threshold=0.53,
        peak_distance=5,
        seed_threshold=0.7,
        overlap_threshold=overlap,
        window_size=32,
    )


def seeded_maps(size: int, seeds: list[tuple[int, int]]) -> np.ndarray:
    maps = np.zeros((5, size, size), np.float32)
    maps[4] = -7.5
    for row, column in seeds:
        maps[4, row, column] = 7.5
    return maps


def test_two_far_seeds_give_two_diamond_nuclei():
    found = instanseg_labels(seeded_maps(128, [(30, 30), (90, 90)]), 128, 128, distance_post())
    assert found.seeds == 2
    first, second = found.labels[30, 30], found.labels[90, 90]
    assert first > 0
    assert second > 0
    assert first != second
    assert set(np.unique(found.labels)) == {0, int(first), int(second)}
    assert int((found.labels == first).sum()) == 113
    assert found.probability[30, 30] == pytest.approx(1 / (1 + np.exp(-2)), abs=1e-6)
    assert found.probability[0, 0] == 0


def test_seeds_closer_than_the_peak_distance_keep_only_the_first_in_raster_order():
    peaks = seed_peaks(seeded_maps(64, [(30, 30), (30, 33)])[4] / 15 + 0.5, 5, 0.7)
    assert peaks.tolist() == [30 * 64 + 30]


def test_seeds_whose_masks_overlap_merge_into_one_nucleus():
    found = instanseg_labels(
        seeded_maps(128, [(60, 40), (60, 48)]), 128, 128, distance_post(overlap=0.2)
    )
    assert found.seeds == 2
    assert len(np.unique(found.labels)) == 2
    apart = instanseg_labels(
        seeded_maps(128, [(60, 40), (60, 48)]), 128, 128, distance_post(overlap=0.9)
    )
    assert len(np.unique(apart.labels)) == 3


def test_holes_in_finds_the_enclosed_pixels_of_a_ring():
    filled = np.zeros((64, 64), bool)
    filled[20:30, 20:30] = True
    filled[23:27, 23:27] = False
    holes = holes_in(filled)
    assert holes.sum() == 16
    assert holes[23:27, 23:27].all()


def test_network_input_pads_by_reflection_to_sixteen_and_clamps():
    planes = np.linspace(-5, 5, 3 * 20 * 30, dtype=np.float32).reshape(3, 20, 30)
    pixels = network_input(planes)
    assert pixels.shape == (1, 3, 32, 32)
    assert pixels.min() == -2
    assert pixels.max() == 3
    assert np.array_equal(pixels[0, :, 20, :30], np.clip(planes[:, 18], -2, 3))
    assert np.array_equal(pixels[0, :, :20, 30], np.clip(planes[:, :, 28], -2, 3))
    assert network_input(planes[:, :10, :10], 64).shape == (1, 3, 64, 64)


def test_a_post_process_without_a_classifier_is_refused():
    with pytest.raises(ValueError, match="no classifier"):
        post_process_of(
            {
                "classifier": [],
                "maskThreshold": 0.5,
                "peakDistance": 5,
                "seedThreshold": 0.7,
                "overlapThreshold": 0.3,
                "windowSize": 32,
            }
        )


@dataclass
class HalfReader:
    mpp: float = 0.25
    asked: list[tuple[Window, int, int]] = field(default_factory=list[tuple[Window, int, int]])

    async def read(self, window: Window, width: int, height: int) -> np.ndarray:
        self.asked.append((window, width, height))
        return np.full((height, width, 3), 200, np.uint8)


class DiscSegmenter:
    def segment(self, rgb: np.ndarray) -> InstanSegLabels:
        height, width = rgb.shape[:2]
        ys, xs = np.mgrid[0:height, 0:width]
        labels = ((xs - 40) ** 2 + (ys - 30) ** 2 <= 36).astype(np.int32)
        return InstanSegLabels(labels, labels.astype(np.float32) * 0.8, 1)


def test_the_detector_reads_at_half_a_micron_and_places_cells_on_the_slide():
    reader = HalfReader()
    detector = InstanSegDetector(reader, DiscSegmenter())
    cells = asyncio.run(detector.detect(Window(1000, 2000, 200, 160)))
    assert reader.asked == [(Window(1000, 2000, 200, 160), 100, 80)]
    assert len(cells) == 1
    ring = np.asarray(cells[0].ring).reshape(-1, 2)
    assert ring[:, 0].mean() == pytest.approx(1000 + 40.5 * 2 - 0.5, abs=1.5)
    assert ring[:, 1].mean() == pytest.approx(2000 + 30.5 * 2 - 0.5, abs=1.5)
    assert cells[0].score == round(0.8 * 255)


@pytest.mark.weights
def test_the_onnx_port_reproduces_the_shipped_test_output_exactly():
    if not HAVE_WEIGHTS:
        pytest.skip(f"instanseg-fcn.onnx not in {model_dir()}")
    folder = model_dir()
    model = OnnxInstanSeg(folder, ["CPUExecutionProvider"])
    raw = np.load(folder / "test-input.npy")
    low = np.percentile(raw, 0.1, axis=(2, 3), keepdims=True)
    high = np.percentile(raw, 99.9, axis=(2, 3), keepdims=True)
    pixels = ((raw - low) / (high - low + 1e-6)).astype(np.float32)
    expected = np.load(folder / "test-output_instance_segmentation.npy")[0, 0].astype(np.int32)
    (maps,) = model.session.run(None, {"pixels": network_input(pixels[0])})
    height, width = pixels.shape[2:]
    found = instanseg_labels(np.asarray(maps[0]), height, width, model.post)
    assert np.array_equal(found.labels > 0, expected > 0)
    pairs = set(
        zip(found.labels[expected > 0].tolist(), expected[expected > 0].tolist(), strict=True)
    )
    assert len(pairs) == len(np.unique(expected)) - 1


@pytest.mark.weights
def test_the_server_detector_matches_the_mac_score_on_cryonuseg():
    if not HAVE_WEIGHTS or not HAVE_CRYONUSEG:
        pytest.skip("InstanSeg weights or the CryoNuSeg fixture are missing")
    images = fixture_samples("cryonuseg")
    model = OnnxInstanSeg(model_dir(), ["CPUExecutionProvider"])

    def labels_path(rgb: np.ndarray) -> list[list[float]]:
        found = model.segment(np.ascontiguousarray(model_rgb(rgb, 0.25)[..., :3]))
        return rings_of(full_size(found.labels, (rgb.shape[0], rgb.shape[1])))

    mac = run(labels_path, images)
    server = run(instanseg_server_detector(), images)
    assert mac.images == server.images == 30
    assert mac.summary.pq == pytest.approx(MAC_CRYONUSEG_PQ, abs=0.001)
    assert server.summary.pq == pytest.approx(SERVER_CRYONUSEG_PQ, abs=0.002)
