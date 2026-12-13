# Result: GrandQC and the Kather tissue type head each map CMU-1 on one L4 in about 2.5 minutes for about 4 to 5 cents, and the colon typer types CMU-1-Small-Region in 73 seconds for under a cent

- Date: 2026-12-13
- Backlog: PROTO-268 (Run a model offers GrandQC scan quality, the Kather tissue type head and a colon cell typer)
- Kind: benchmark, one run per model
- Commit: the PROTO-268 commit that adds this file, `workers/ml/spike/region_models_run.py` and `workers/ml/src/parfocal_ml/region_export.py`
- Environment: Modal environment `dev`, one ephemeral app per model, each one NVIDIA L4 (driver 620.70.06, 23,034 MiB), 4 CPU cores and the memory limits of the `detector_best` pool, image `pool_image()`. Apps `ap-2aFQ9hb2X5lQFLjdn1BTht` (Kather, us-central), `ap-of8ZcifjbDW1qVOA5R4ULu` (GrandQC, us-central) and `ap-21auxv7vICT9Xq3uzyniS3` (colon typer, eu-west). Every graph ran on `CUDAExecutionProvider`
- Data: `CMU-1.svs` (46,000 by 32,914 px at 0.499 µm/px) for the two region maps and `CMU-1-Small-Region.svs` (0.499 µm/px) for the colon typer, both OpenSlide test data from the local fixture cache. Neither is colorectal, so the tissue types and nucleus types below are timing outputs, not accuracy. No PHI

## Question

What does one run of each new Run a model entry cost on an L4, through the code the job runs? ADR 0451 (tissue type and scan quality models in Run a model) left the seconds per slide on an L4 as `TODO`, and PROTO-218 (second cell typer check) left cloud times open.

## Method

The three graphs are exported once from the official weights by `python -m parfocal_ml.region_export`, which fetches `GrandQC_MPP15.pth` from Zenodo record 14041538, `resnet18-kather100k.pth` from Hugging Face `TIACentre/TIAToolbox_pretrained_weights` and `lizard_convnextv2_tiny.zip` from Zenodo record 10635618. The GrandQC pickle is read with an unpickler that only rebuilds tensors and turns every other class into an inert stub, and its weights load into a network rebuilt in the repository, so no GrandQC or `segmentation_models_pytorch` code is imported.

Parity before the cloud runs, on the Mac:

| Graph | Reference | Max absolute difference | Argmax agreement |
| --- | --- | ---: | ---: |
| `grandqc-artefacts.onnx` | the pickled model in the PROTO-217 venv with `segmentation_models_pytorch` 0.3.1, on one 512 px GrandQC test tile | 3.9e-5 | 100% of 262,144 pixels |
| `kather-resnet18.onnx` | TIAToolbox `CNNModel` on three CRC-VAL-HE-7K patches | 1.5e-6 | 3 of 3 |

Then one call per model, run once each:

```
PARFOCAL_SPIKE_MODEL=<name> uv run --package parfocal-ml modal run -e dev \
  workers/ml/spike/region_models_run.py --out <name>.json
```

For the region maps the function calls the tumor map job's own pieces for a region model: `score_region_tiles` over the tissue mask, `assembled_classes`, `heat_map`, `store_tumor_map` and `class_regions`, with an in-memory store. For the colon typer it plans Best tier tiles as the nucleus run does and runs `PathoSamDetector` wrapped in `TypingDetector` with the colon typer. The spend is Modal's own billing readout, `modal billing report --for today --json -r h --show-resources`, filtered by app id and read right after the last run.

## Results

| Model | Slide | Tiles | Tile loop | Wall time in the function | Seconds per tile | L4 dollars | CPU dollars | Memory dollars | Total dollars |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Kather ResNet18 tissue types | CMU-1 | 175 | 146.3 s | 158.4 s | 0.836 | 0.0348 | 0.0089 | 0.0030 | 0.0467 |
| GrandQC scan quality | CMU-1 | 175 | 144.7 s | 147.4 s | 0.827 | 0.0320 | 0.0082 | 0.0028 | 0.0430 |
| HoVer-NeXt colon typer with PathoSAM | CMU-1-Small-Region | 11 | 68.3 s | 73.1 s | 6.2 | 0.0049 | 0.0013 | 0.0004 | 0.0066 |

GPU seconds: each container held one L4 for its whole wall time, so 158.4, 147.4 and 73.1 s. A first colon typer attempt (`ap-3SQjGNUolNePSabnJy9d7h`) failed on a script error after loading and cost 0.0045 dollars. The four apps together cost 0.1008 dollars, far under the 2 dollar stop.

Regions found on CMU-1, to show the stored output only: Kather 63 normal mucosa, 44 debris, 335 tumor, 118 adipose, 56 mucus, 875 smooth muscle, 746 stroma and 143 lymphocyte regions. GrandQC 60 fold, 40 pen marking, 8 edge or air bubble and 5 out of focus regions. The colon run found 2,837 cells, typed 1,462 stroma, 1,126 immune and 249 other.

## Interpretation

- Both region maps take the same 0.83 s per tile although GrandQC reads a 6 times coarser image, so the tile loop is bound by reading 2,560 px squares at level 0 and resizing them on the CPU, not by the model. Reading a lower pyramid level for GrandQC would cut its time. CMU-1 has 64,322 tissue cells of 32 µm, about 66 mm², so a slide of that size costs about 4 to 5 cents.
- The colon typer adds nothing measurable to the cost of a nucleus run, which PathoSAM dominates, as the 2026-12-13 test_001 run showed.
- The jobs' pool for region maps is `detector_good`, a T4. These runs used an L4 as the task asked, so a T4 time is still `TODO`.
- CMU-1 is not colorectal, so its tissue type and nucleus type counts carry no accuracy. The held-out accuracy stays the PROTO-217 and PROTO-218 numbers.

## Follow-ups

- The lead publishes the three graphs as model artifact families `grandqc-artefacts` v1.0, `kather-resnet18` v1.0 and `hovernext-lizard` v1.0 with `workers/ml/spike/publish_region_models.py`, so the deployed workers load them. `TODO`
- A T4 time for the two region maps in the `detector_good` pool. `TODO`
