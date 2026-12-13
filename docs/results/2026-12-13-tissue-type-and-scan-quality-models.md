# Result: GrandQC finds folds and out of focus areas on held-out slides, and the published tissue type heads drop to 0.88 and 0.52 on held-out data

- Date: 2026-12-13
- Backlog: PROTO-217 (research check on tissue type and scan quality models)
- Kind: ML evaluation
- Commit: the PROTO-217 commit on branch `worktree-agent-a7dc861351ac37638`, based on 25827360. Script `workers/ml/spike/tissue_quality_check.py`
- Environment: MacBook with Apple M4 and 24 GB, macOS 15, Python 3.12 on the MPS backend. TIAToolbox 2.2.1 with torch 2.15.0 for the tissue type models. GrandQC needs its pickled `segmentation_models_pytorch` 0.3.1 classes, so it ran in a second venv with torch 2.5.1. Another agent shared the machine, so times are indicative only. No cloud run
- Data: all downloads sit in `~/.cache/parfocal/proto-217/`, outside git, nothing committed, no PHI. CRC-VAL-HE-7K from Zenodo record 1214456 (CC BY 4.0, MD5 checked). The TIGER WSIROIs `tissue-cells` ROIs from the organisers' AWS Open Data bucket `tiger-training` (CC BY-NC 4.0). The GrandQC test set `MPP15.tar` from Zenodo record 14039591 (CC BY-NC-SA 4.0, MD5 checked)

## Question

The repo has no model for tissue type regions (tumour, stroma, necrosis and so on) or for a scan quality map. Which published heads are worth adding to Run a model, under which licences, and how well do they score on data they were not trained on? The owner accepted non-commercial weights while Parfocal has no paying customer (decision 183, non-commercial weights, option A).

## Candidates and licences

| Model | Task | Source of the weights | Weights licence | Code licence | Trained on |
|---|---|---|---|---|---|
| GrandQC artefact model, 7x (`GrandQC_MPP15.pth`, 1.5 µm/px) | Scan quality map with tissue, fold, dark spot or foreign object, pen marking, edge or air bubble, out of focus, background | Zenodo record 14041538, MD5 `005c8f4c…` matched | CC BY-NC-SA 4.0, "for academic research and non-commercial use only" | CC BY-NC-SA 4.0 (GitHub `cpath-ukk/grandqc`) | 420 slides from TCGA, University Hospital Cologne and a source the paper calls PAI-WSIT |
| GrandQC tissue detector (`Tissue_Detection_MPP10.pth`, 10 µm/px) | Tissue against background | Zenodo record 14507273, MD5 `25ccb259…` matched | CC BY-NC 4.0 | as above | not stated per model in the text read |
| TIAToolbox `fcn_resnet50_unet-bcss` (0.25 µm/px, 1024 px in, 512 px out) | Breast tissue type map with tumour, stroma, inflammatory, necrosis, other | Hugging Face `TIACentre/TIAToolbox_pretrained_weights` | CC0 1.0 per the TIAToolbox pretrained model page, which gives weights the licence of their training data | BSD-3-Clause | BCSS (TCGA breast cancer) |
| TIAToolbox `resnet18-kather100k` and `resnet50-kather100k` (0.5 µm/px, 224 px patches) | Colorectal tissue type per patch with background, normal mucosa, debris, tumour, adipose, mucus, smooth muscle, stroma, lymphocytes | as above | CC BY 4.0, same rule | BSD-3-Clause | NCT-CRC-HE-100K, 86 slides |

Strong candidates found but not scored, because no published head exists or the held-out set was not reachable on the Mac: a linear probe over a foundation model (H-optimus-0 under Apache-2.0, or the Kaiko Midnight weights already in the local Hugging Face cache) trained on NCT-CRC-HE-100K, which needs the 11.7 GB training set and a training step, and HistoQC, which is a rule-based tool with no learned head.

## Method

`tissue_quality_check.py` loads each model from the downloaded weights and scores it on a set that its training data does not include.

- Kather heads on CRC-VAL-HE-7K. 7,180 patches of 224 px at 0.5 µm/px from 50 patients with no overlap with NCT-CRC-HE-100K, per the Zenodo record. Inputs are scaled to 0 to 1 as TIAToolbox's `kather100k` preprocessing does, batch 32. `python tissue_quality_check.py kather`.
- BCSS head on the TIGER ROIs from Radboud University Medical Center (RUMC) and Institut Jules Bordet (JB), 135 ROIs of about 500 µm at about 0.5 µm/px. BCSS is TCGA only, so these centres are outside its training data. Each ROI is upscaled 2x bicubic to the model's 0.25 µm/px, padded by reflection, run in 1024 px windows whose central 512 px are kept, and the label map is taken back to the ROI grid. TIGER labels map to the BCSS classes as invasive and in-situ tumour to tumour, tumour-associated stroma to stroma, inflamed stroma to inflammatory, necrosis to necrosis, healthy glands and rest to other, and unlabelled pixels are ignored. `python tissue_quality_check.py bcss`.
- The same BCSS run on TIGER's 1,744 TCGA crops, as a pipeline sanity check only. These come from the BCSS slides the model was trained on, so they are not a held-out score. `--tiger tiger-tcga`.
- GrandQC artefact model on the whole GrandQC MPP15 test set, 22,469 tiles of 512 px at 1.5 µm/px from 286 case folders of breast, colon, kidney and prostate. The paper calls it "a large external test dataset" from the pathology department in Wiener Neustadt, Austria, and does not say whether PAI-WSIT overlaps that site. Each tile runs once through the model with the `timm-efficientnet-b0` ImageNet normalisation, the argmax is scored against the mask, and mask value 0 is ignored. GrandQC's own slide pipeline runs the artefact model only where its tissue detector found tissue, and this check runs the artefact model alone. `python tissue_quality_check.py grandqc` in the GrandQC venv.
- The GrandQC tissue detector was not scored. It works on whole slide thumbnails at 10 µm/px, and the only held-out set reached holds 512 px tiles at 1.5 µm/px, which would become 77 px inputs.

## Results

### Colorectal tissue type heads on CRC-VAL-HE-7K

| Model | Accuracy, 9 classes | Balanced accuracy | Macro F1 | Accuracy on the 8 tissue classes | MPS seconds for 7,180 patches |
|---|---|---|---|---|---|
| `resnet18-kather100k` | 0.778 | 0.768 | 0.710 | 0.882 (5,585 of 6,333) | 18 |
| `resnet50-kather100k` | 0.754 | 0.757 | 0.688 | 0.854 (5,411 of 6,333) | 50 |

Recall per class for `resnet18-kather100k`: background 0.000, normal mucosa 0.980, debris 0.994, tumour 0.961, adipose 0.866, mucus 0.988, smooth muscle 0.654, stroma 0.767, lymphocytes 0.702. Both models call 838 and 837 of the 847 background patches debris. Smooth muscle loses 200 patches to stroma, and lymphocytes lose 183 to debris in the ResNet18 head.

### Breast tissue type head on TIGER, RUMC and JB

135 ROIs, 186,304,696 labelled pixels, 1,069 s on MPS.

| Class | Share of labelled pixels | Share predicted | Dice |
|---|---|---|---|
| Tumour | 0.296 | 0.163 | 0.565 |
| Stroma | 0.267 | 0.451 | 0.530 |
| Inflammatory | 0.014 | 0.014 | 0.280 |
| Necrosis | 0.019 | 0.073 | 0.173 |
| Other | 0.405 | 0.299 | 0.543 |

Pixel accuracy 0.523. Stroma with inflammatory grouped, as TIGER scores stroma, Dice 0.542. By centre, RUMC pixel accuracy 0.566 with tumour Dice 0.685, JB pixel accuracy 0.490 with tumour Dice 0.449. Of the TIGER "rest" and healthy gland pixels, 34.8 million of 75.5 million are called stroma. Of the tumour pixels, 24.1 million of 55.1 million are called tumour, 12.0 million stroma, 9.7 million other and 8.4 million necrosis.

Sanity check on TIGER's 1,744 TCGA crops, which come from the model's own BCSS training slides and so are not a held-out score: 36,786,532 labelled pixels, pixel accuracy 0.725, tumour Dice 0.825, stroma 0.685, inflammatory 0.749, stroma with inflammatory 0.827, necrosis 0.093, other 0.133, 567 s on MPS.

### Scan quality model on the GrandQC test set

22,469 tiles, 3,827,089,532 labelled pixels, 2,103 s on MPS. Pixel accuracy 0.782. The test set has no pen marking and no background pixels at 1.5 µm/px.

| Class | Share of labelled pixels | Dice | Breast | Colon | Kidney | Prostate | Tiles with at least 1% | Tile sensitivity at 1% | Tile specificity at 1% |
|---|---|---|---|---|---|---|---|---|---|
| Tissue | 0.778 | 0.870 | 0.804 | 0.854 | 0.914 | 0.829 | | | |
| Fold | 0.038 | 0.882 | 0.920 | 0.949 | 0.832 | 0.821 | 2,409 | 0.920 | 0.973 |
| Dark spot or foreign object | 0.009 | 0.066 | 0.045 | 0.040 | 0.117 | 0.106 | 3,427 | 0.143 | 0.967 |
| Edge or air bubble | 0.085 | 0.576 | 0.528 | 0.602 | 0.517 | 0.641 | 2,815 | 0.826 | 0.843 |
| Out of focus | 0.090 | 0.819 | 0.832 | 0.868 | 0.695 | 0.646 | 3,328 | 0.850 | 0.941 |

Any artefact against clean tissue, Dice 0.804. The model calls 380.6 million of 2,978.8 million tissue pixels (12.8%) background, which GrandQC's own pipeline leaves to its tissue detector. Of the 32.5 million dark spot pixels, 23.3 million are called edge or air bubble, and 26.3 million out of focus pixels are called dark spot.

## Interpretation

- GrandQC is the only scan quality model with published weights found, and it does its main job on slides from a site outside its named training sources. Folds and out of focus areas reach Dice 0.88 and 0.82, and a tile with at least 1% of either is flagged 92% and 85% of the time with 97% and 94% specificity. Dark spots and foreign objects are not usable (Dice 0.07), and pen marking could not be scored because the test set has none at this resolution. The paper's tissue Dice of 0.919 to 0.938 is for its full pipeline with the tissue detector, which this check did not run, so the 0.870 here is not a like-for-like comparison.
- The deposited 7x artefact checkpoint is a pickled `segmentation_models_pytorch` `Unet` with an EfficientNet-B0 encoder and a softmax head, while the paper names UNet++. Serving it needs the pickle loaded once with the old classes and its state dict exported, for example to ONNX, because loading a pickle runs code and the old `timm` does not import under the repo's pins.
- The Kather ResNet18 head is accurate on held-out colorectal tissue apart from background, 0.882 over the eight tissue classes. Its background error does not matter in Parfocal, where the tissue mask removes glass first, but smooth muscle against stroma and lymphocytes against debris are real confusions. ResNet50 is slower and no better. It is colorectal only and patch level, a 224 px patch is 112 µm, so a slide map is a coarse grid.
- The BCSS head does not transfer to the two TIGER centres. Tumour Dice is 0.565 and necrosis is overcalled four times. Part of the gap is the label mapping, since TIGER puts healthy stroma in "rest" while BCSS calls it stroma, but the tumour class has no such ambiguity and still misses more than half of the tumour pixels. The same code reaches tumour Dice 0.825 on the TCGA crops it was trained on, so the pipeline is sound and the drop from 0.825 to 0.565 is the shift to new centres.
- Assumptions. The TIGER ROI size and the 0.5 µm/px spacing come from the TIGER data documentation as quoted by search results, because its page refused the fetch. GrandQC's test tiles were taken as independent of its training slides on the paper's word.

## Follow-ups

- ADR `XXXX-tissue-type-and-scan-quality-models-in-run-a-model` recommends GrandQC as the scan quality model and the Kather ResNet18 head as a colorectal tissue type model, both non-commercial or attribution licences recorded in the model registry, and leaves the BCSS head out.
- `TODO` Peak memory and seconds per slide on an L4 for both, which the Mac cannot measure.
- `TODO` The GrandQC tissue detector on a held-out whole slide set, and pen marking on any held-out set.
- `TODO` A foundation model linear probe for tissue type, which needs NCT-CRC-HE-100K or another training set and is a training task, not a check.
