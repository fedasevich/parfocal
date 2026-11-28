# Result: the InstanSeg server detector reproduces the Mac scores, PQ 0.439 on CryoNuSeg through its labels and 0.440 through the server's outlines

- Date: 2026-11-28
- Backlog: PROTO-216 (InstanSeg as a fast server cell detector)
- Kind: ML evaluation
- Commit: the PROTO-216 commit on branch `worktree-agent-a216a7d715554af0d`, based on 05d3f2db. Modules `parfocal_ml.instanseg_detector` and `parfocal_ml.nucleus_lineup`
- Environment: MacBook with Apple M4 and 24 GB, macOS 15, Python 3.14, onnxruntime 1.31.1 on the CPU. Other agents shared the machine, so times are indicative only
- Data: the POC's held-out fixtures in `poc/server/fixtures` (read only, nothing committed, no PHI). CryoNuSeg, all 30 images. TNBC, all 50 images. Both at 0.25 µm/px. The shipped `test-input.npy` and `test-output_instance_segmentation.npy` of InstanSeg release `instanseg_models_v0.1.1`

## Question

The GPU pool image has no PyTorch, so the server cannot run InstanSeg's TorchScript model. Does the exported network `instanseg-fcn.onnx` with a NumPy port of its post-processing give the same nuclei as the TorchScript model that the [newer nucleus models result](2026-11-16-newer-nucleus-models-on-the-mac.md) scored on the Mac (PQ 0.439 on CryoNuSeg, 0.712 on TNBC)? And which outline settings keep that score once labels become rings?

## Method

`OnnxInstanSeg.segment` stretches each channel between its 0.1 and 99.9 percentiles, pads by reflection to a multiple of 16 (and to at least 64 px), clamps to -2 and 3, runs the network on onnxruntime and post-processes the five maps in NumPy and SciPy. The port follows the browser's `packages/viewer-engine/src/instanseg/labels.ts`: seed peaks with the same tie rule, a per-seed window classifier, flood fill, hole filling, the best probability per pixel and the overlap merge.

- Shipped output: `tests/test_instanseg_detector.py::test_the_onnx_port_reproduces_the_shipped_test_output_exactly`.
- Labels path, the Mac's own path with the ONNX port in place of TorchScript: resize to 0.5 µm/px, segment, resize the labels back with nearest neighbour, `instanseg.rings_of`, score with `parfocal_ml.scoring`.
- Server path, what `InstanSegDetector` stores: segment at 0.5 µm/px, trace outlines with `nuclei.traced` at model scale, map rings back to the image, score. `nucleus_lineup --model instanseg-server` runs it.
- `tests/test_instanseg_detector.py::test_the_server_detector_matches_the_mac_score_on_cryonuseg` checks both paths, marked `weights`.

## Results

Shipped test input, 256 by 256 px: 338 seeds, 336 objects in both outputs, every one of the 336 objects identical in its pixels, foreground identical.

Pooled scores over nuclei:

| Path | Set | PQ | Recall | Precision | Median ms per image |
|---|---|---|---|---|---|
| TorchScript on the Mac, from the 2026-11-16 result | CryoNuSeg | 0.439 | 0.446 | 0.816 | |
| Labels path, ONNX port | CryoNuSeg | 0.4387 | 0.4457 | 0.8164 | 579, with `rings_of` |
| Server path, ONNX port | CryoNuSeg | 0.4404 | 0.446 | 0.817 | 218 |
| TorchScript on the Mac, from the 2026-11-16 result | TNBC | 0.712 | | | |
| Labels path, ONNX port | TNBC | 0.7118 | 0.836 | 0.9438 | 250, with `rings_of` |
| Server path, ONNX port | TNBC | 0.7144 | 0.8363 | 0.9441 | 129 |

The server path ran the 30 CryoNuSeg images in 13.8 s and the 50 TNBC images in 12.1 s, each 512 px image read as a 256 px model input.

Outline settings on CryoNuSeg, server path, minimum area 5 px at 0.5 µm/px:

| Outline smoothing | Simplify px | PQ | Recall | Precision |
|---|---|---|---|---|
| 1.0, PathoSAM's setting | 0.25 | 0.4264 | 0.4433 | 0.8121 |
| 0.7 | 0.125 | 0.4355 | 0.446 | 0.817 |
| 0.5 | 0.25 | 0.4349 | 0.4458 | 0.8166 |
| 0.0, chosen | 0.25 | 0.4404 | 0.446 | 0.817 |
| 0.0 | 0.5 | 0.4366 | 0.4451 | 0.8154 |
| 0.0 | 0.0 | 0.4404 | 0.446 | 0.817 |

## Interpretation

- The ONNX network and the NumPy post-processing reproduce TorchScript: identical objects on the shipped test, and the Mac's PQ, recall and precision to the third decimal on CryoNuSeg and TNBC.
- PathoSAM's outline smoothing of 1 px costs InstanSeg 0.014 PQ, because InstanSeg's pixels are 0.5 µm, so the same smoothing is twice as wide on tissue. The server traces InstanSeg without smoothing, which scores 0.440 on CryoNuSeg.
- CryoNuSeg stays its only held-out set. TNBC and NuInsSeg are in its training data per its model README.
- The Mac CPU times are not L4 times. The 11 tile L4 run is the lead's deployed check and is `TODO` here.

## Follow-ups

- The lead publishes `instanseg-fcn.onnx` and `instanseg-postprocess.json` as model artifact family `instanseg-brightfield-nuclei`, version `v0.1.1`, with `workers/ml/spike/publish_instanseg.py`, then runs the 11 tile L4 check and records its seconds. `TODO`
- ADR 0202 (the v1 model line-up) is amended with the weights licence read from the model README.
