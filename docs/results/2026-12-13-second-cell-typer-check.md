# Result: HoVer-NeXt with Lizard weights types colon nuclei best (0.95 against 0.80 on held-out GlaS) but falls to 0.71 outside the colon, and CellViT++ is second on colon at about 90 times the time

- Date: 2026-12-13
- Backlog: PROTO-218 (research check on a second cell typer)
- Kind: ML evaluation
- Commit: the PROTO-218 commit on branch `worktree-agent-aad4162d58cd8453c`, based on 4f12ca31. Script `workers/ml/spike/cell_typer_check.py`
- Environment: MacBook with Apple M4 and 24 GB, macOS 15, Python 3.12 in a scratch venv with torch 2.15.0, timm 1.0.32 and the MPS backend, float32, batch 1. CellViT code from `TIO-IKIM/CellViT-Inference` at d2143ded, HoVer-NeXt inference code read from `digitalpathologybern/hover_next_inference` at bde3c9d9 and rebuilt in the script. Another agent shared the machine, so times are indicative only. No cloud run
- Data: all downloads sit in `~/.cache/parfocal/proto-218/`, outside git, nothing committed, no PHI. Lizard from the dataset cache (`lizard-dataset.zip`, 238 images at 20x, CC BY-NC-SA 4.0). PanNuke fold 3 from the dataset cache (CC BY-NC-SA 4.0). HoVer-NeXt's own Lizard training archive `lizard_mitosis.zip` from Zenodo record 10636591 (MD5 matched), used only to find which Lizard images its models trained on

## Question

Parfocal types nuclei with HoVer-NeXt PanNuke weights, which the POC measured at 83.0% right on PanNuke fold 3. Does HoVer-NeXt with Lizard weights or CellViT++ type nuclei better on data none of them trained on, what does each cost on the Mac, and under which licences may Parfocal run them? The owner accepted non-commercial weights while Parfocal has no paying customer, with each licence recorded in the model registry (decision 183, non-commercial weights, option A).

## Candidates and licences

| Model | Weights | Bytes, MD5 as Zenodo states it | Weights licence | Code licence | Trained on |
|---|---|---|---|---|---|
| HoVer-NeXt PanNuke, kept (`pannuke_convnextv2_tiny_2`) | Zenodo record 10635618 | 133,736,390, `16a91941…` | CC BY-NC-SA 4.0 on the Zenodo record | GPL-3.0 (`hover_next_inference`) | PanNuke fold 2, fold 1 for model selection, fold 3 held out (`params.toml` fold 2 and `PANNUKE_FOLDS` in the training code) |
| HoVer-NeXt Lizard tiny (`lizard_convnextv2_tiny`) | same record | 133,745,951, `e2447454…` | CC BY-NC-SA 4.0 | GPL-3.0 | Lizard tiles from CRAG, DigestPath, CoNSeP and Lizard's PanNuke images plus a mitosis set. The GlaS tiles are the test set, used as validation for checkpoint choice (`test_as_val = true`) |
| HoVer-NeXt Lizard large (`lizard_convnextv2_large`), the paper's HoVer-NeXt Large | same record | 780,897,477, `50b8e05c…` | CC BY-NC-SA 4.0 | GPL-3.0 | as the tiny model |
| CellViT-SAM-H (`CellViT-SAM-H-x40-AMP.pth`), CellViT++'s detector with its own PanNuke type head | Zenodo record 15094831, the link the `cellvit` package downloads | 2,799,319,650, `cdbd74fd…` | Apache-2.0, per section 1 of the repository `LICENSE` for weights derived from SAM. The Zenodo record has no licence field and says "See License" | Apache-2.0 with the Commons Clause for the authors' own code, which covers the segmentation heads, classifier heads and inference code, and asks for citation | "90% of the data from all folds" of PanNuke, per the CellViT README, so no PanNuke fold is held out |
| CellViT++ Lizard classifier (`classifier/sam-h/lizard.pth`) | `classifier.zip` in the same record | 14,734,051 for the zip, `54294768…` | Apache-2.0 with the Commons Clause, as the authors' own work | as above | Lizard official split 2, split 3 for model selection, split 1 held out. The released head stores epoch 38, and only the Fold-1 log in `CellViT-plus-plus/logs/Classifiers/Lizard/SAM-H` saved its last best model at epoch 39 of 50, counted from 1, while Fold-0 and Fold-2 stopped at 20 and 28 |

Licence text read from the sources. The HoVer-NeXt weights record states CC BY-NC-SA 4.0. The CellViT `LICENSE` says of the Commons Clause parts: "You may not sell, rent, or commercially exploit the Original Code without explicit written permission". So the CellViT++ classifier heads and the code that runs them cannot be sold without the authors' permission, while the SAM-H weights alone are Apache-2.0. The HIPT-based CellViT-256 was not used. Lizard and PanNuke, the training data of both families, are CC BY-NC-SA 4.0.

How the held-out sets were found. Matching the 4,981 tiles in `lizard_mitosis.zip` pixel for pixel against the Lizard images placed every tile: the 702 test tiles all come from the 61 GlaS images, and the 4,279 training and validation tiles from CRAG, DigestPath, CoNSeP and the PanNuke part of Lizard. CellViT++'s Lizard folds are the official Lizard splits without the 28 PanNuke images, per its `filelist.csv` files.

| Set | Images, nuclei | Held out for |
|---|---|---|
| GlaS images in Lizard split 1 | 29, 30,249 | every model. The one set common to all five |
| All GlaS images in Lizard | 61, 55,364 | both HoVer-NeXt families and CellViT-SAM-H's PanNuke head, not the CellViT++ Lizard classifier, which trained on split 2 GlaS images |
| Lizard split 1 | 70, 149,371 | HoVer-NeXt PanNuke and both CellViT heads, not HoVer-NeXt Lizard, which trained on its CRAG and DigestPath images |
| PanNuke fold 3, every fifth image | 523 with nuclei, 12,912 | HoVer-NeXt PanNuke only |
| The same without the Colon tissue | 435, 10,369 | HoVer-NeXt PanNuke and HoVer-NeXt Lizard, whose training held Lizard's PanNuke colon images. CellViT trained on every PanNuke fold |

## Method

```
python workers/ml/spike/cell_typer_check.py pannuke --models hovernext-pannuke,hovernext-lizard-tiny,hovernext-lizard-large
python workers/ml/spike/cell_typer_check.py lizard
python workers/ml/spike/cell_typer_check.py summary
```

Every model types the true nuclei outlines, the measure behind the POC's 83.0%: the class probabilities are averaged inside each true outline and the largest wins. Detection is not scored. HoVer-NeXt runs its class branch once with no test time flips, inputs scaled to 0 to 1, in 512 px windows whose central 384 px are kept, at its own resolution: 0.25 µm/px for the PanNuke weights and 0.5 µm/px for the Lizard weights, so Lizard images are upscaled 2x bilinear for the PanNuke model and PanNuke images downscaled 2x for the Lizard models, and maps go back to the label grid. CellViT-SAM-H runs at 0.25 µm/px with its 0.5 mean and 0.5 std normalisation in 1024 px windows whose central 768 px are kept. Its PanNuke head is read from `nuclei_type_map`. For the CellViT++ classifier, each nucleus gets the mean of the ViT tokens over its bounding box on the 16 px token grid, as `postprocessing_cupy.py` does for detected cells, here with the true outline's box, and the Lizard head types that token.

Classes are compared on three groups both label sets share: epithelial (PanNuke neoplastic and epithelial, Lizard epithelial and HoVer-NeXt's mitosis channel), immune (PanNuke inflammatory, Lizard neutrophil, lymphocyte, plasma and eosinophil) and connective. PanNuke dead nuclei are left out of the truth and their probability is dropped. These groups differ from the viewer's tumour, stroma, immune and other, so 0.841 below is not the POC's 83.0%. Lizard-headed models also get the six Lizard classes. Balanced accuracy is the mean recall over the classes present.

## Results

### Three groups on the set held out for every model, GlaS in Lizard split 1

| Model | Accuracy | Balanced | Macro F1 | Recall epithelial, immune, connective | Precision epithelial, immune, connective |
|---|---|---|---|---|---|
| HoVer-NeXt PanNuke, kept | 0.804 | 0.753 | 0.760 | 0.968, 0.593, 0.696 | 0.811, 0.946, 0.645 |
| HoVer-NeXt Lizard tiny | 0.946 | 0.924 | 0.929 | 0.978, 0.959, 0.835 | 0.981, 0.901, 0.924 |
| HoVer-NeXt Lizard large | **0.948** | **0.930** | **0.932** | 0.977, 0.949, 0.864 | 0.981, 0.919, 0.902 |
| CellViT-SAM-H, PanNuke head | 0.795 | 0.736 | 0.739 | 0.995, 0.521, 0.693 | 0.816, 0.978, 0.596 |
| CellViT++ Lizard classifier | 0.903 | 0.873 | 0.874 | 0.962, 0.886, 0.771 | 0.959, 0.877, 0.790 |

Six Lizard classes on the same set, accuracy, balanced accuracy and macro F1: HoVer-NeXt Lizard tiny 0.901, 0.754, 0.702. Large 0.905, 0.739, 0.737. CellViT++ 0.843, 0.568, 0.574. Recall for neutrophil, epithelial, lymphocyte, plasma, eosinophil and connective: tiny 0.63, 0.98, 0.91, 0.41, 0.75, 0.85. Large 0.51, 0.98, 0.90, 0.48, 0.70, 0.87. CellViT++ 0.16, 0.96, 0.77, 0.38, 0.34, 0.78.

### Three groups on the wider sets held out for some models

| Set | Model | Accuracy | Balanced | Macro F1 |
|---|---|---|---|---|
| All GlaS, 61 images | HoVer-NeXt PanNuke | 0.821 | 0.733 | 0.760 |
| | HoVer-NeXt Lizard tiny | 0.951 | 0.931 | 0.933 |
| | HoVer-NeXt Lizard large | 0.953 | 0.934 | 0.935 |
| | CellViT-SAM-H, PanNuke head | 0.812 | 0.709 | 0.737 |
| Lizard split 1, 70 images | HoVer-NeXt PanNuke | 0.839 | 0.808 | 0.810 |
| | CellViT-SAM-H, PanNuke head | 0.828 | 0.784 | 0.791 |
| | CellViT++ Lizard classifier | 0.904 | 0.888 | 0.886 |
| PanNuke fold 3 | HoVer-NeXt PanNuke | 0.841 | 0.809 | 0.808 |
| PanNuke fold 3 without colon | HoVer-NeXt PanNuke | 0.837 | 0.798 | 0.795 |
| | HoVer-NeXt Lizard tiny | 0.682 | 0.723 | 0.655 |
| | HoVer-NeXt Lizard large | 0.706 | 0.731 | 0.670 |

On PanNuke without colon the Lizard models keep epithelial precision at 0.94 but recall falls to 0.64 and 0.69, and immune precision falls to 0.45: they call many non-colon epithelial and connective nuclei immune. CellViT++'s six-class neutrophil and eosinophil recall stays low on split 1 too (0.45 and 0.42).

### Cost on the M4 with MPS

| Model | Seconds for 102 Lizard images at 20x | Seconds for 523 PanNuke tiles at 40x | Weights |
|---|---|---|---|
| HoVer-NeXt PanNuke | 289, on 2x upscaled input | 46 | 134 MB |
| HoVer-NeXt Lizard tiny | 92 | 45 | 134 MB |
| HoVer-NeXt Lizard large | 374 | 173 | 781 MB |
| CellViT-SAM-H with both heads | 8,489, about 83 s per image | not run | 2.8 GB plus 2.6 MB for the head |

Peak RAM of the process was 6.32 GB for the Lizard run with all models loaded and 2.15 GB for the PanNuke run. CellViT-SAM-H needs the 2x upscale to 40x, so it pays four times the pixels of the Lizard models on top of a ViT-H encoder.

## Interpretation

- On colon tissue the Lizard weights type nuclei far better than the kept PanNuke weights: 0.948 against 0.804 on the set held out for everyone, almost all from immune recall (0.95 against 0.59) and connective recall. The PanNuke weights call many Lizard immune and connective nuclei epithelial. GlaS was the HoVer-NeXt Lizard checkpoint choice set, so the GlaS numbers may flatter those models a little, and the margin of 0.14 is far above anything that choice could add.
- The Lizard weights do not carry outside the colon. On PanNuke's 18 other tissues they drop to 0.71, below the PanNuke weights' 0.84. They are a colon model and should not replace the PanNuke weights as the default typer.
- Tiny and large are within 0.006 of each other on the three groups and large costs four times the time and six times the bytes. The tiny Lizard model has the same architecture and size as the deployed PanNuke typer, so it fits the existing ONNX export path in `hovernext_export.py` with an eight-channel head.
- CellViT++ with its Lizard classifier is the second best colon typer (0.903, and 0.904 on its full held-out split 1), 0.045 below HoVer-NeXt Lizard on the common set, with much weaker rare classes (neutrophil recall 0.16). Its PanNuke head is no better than HoVer-NeXt PanNuke on colon (0.795 against 0.804). It costs about 83 s per 20x Lizard image here, about 90 times HoVer-NeXt Lizard tiny's time and 23 times the large model's, needs a 2.8 GB ViT-H and its classifier and code carry the Commons Clause. It brings no accuracy gain over HoVer-NeXt Lizard, so it is not worth adding now.
- The HoVer-NeXt weights are CC BY-NC-SA 4.0, which decision 183 accepts until a paying customer. The ShareAlike term means a fine-tuned derivative of them must keep that licence.

Recommendation: add HoVer-NeXt Lizard tiny to Run a model as a colorectal cell typer next to the PanNuke typer, chosen by output for colon slides with the six Lizard classes, with its CC BY-NC-SA 4.0 licence, its Zenodo record and its training data recorded in the model registry. Keep HoVer-NeXt PanNuke as the default for every other tissue. Do not add CellViT++ now.

## Not done

- Detection and segmentation quality (PQ, detection F1) of the candidates. Only typing of true outlines was scored. `TODO`
- Test time flips, which the HoVer-NeXt pipeline uses by default (`--tta 4`), and the POC's eight-view average. One view only here.
- CellViT++'s other classifiers (CoNSeP, NuCLS, PanopTILs, OCELOT, MIDOG) and CellViT-256, which is HIPT-based and under the Commons Clause.
- Times on an L4 or any cloud GPU. `TODO`
- The model registry rows themselves, which belong with the task that adds the model to Run a model.

## Follow-ups

- A task to export HoVer-NeXt Lizard tiny to ONNX with the six Lizard classes and offer it in Run a model for colorectal slides, with its licence in the model registry. `TODO` for the lead.
