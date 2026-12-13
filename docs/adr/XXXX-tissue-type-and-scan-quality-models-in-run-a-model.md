# XXXX. Run a model adds GrandQC for scan quality and the Kather ResNet18 head for colorectal tissue type, and leaves the BCSS breast head out

- Date: 2026-12-13
- Status: Proposed
- Deciders: Yurii Fedas (owner), proposed by the agent doing PROTO-217 (research check on tissue type and scan quality models)
- Backlog: PROTO-217. Builds on [ADR 0202](0202-v1-model-line-up-per-tier.md) (the v1 model line-up) and decision 183 (non-commercial weights are accepted while Parfocal has no paying customer)

## Context

The owner asked that every best model be available in Run a model and chosen by its output. The repo has a tumour map and nucleus models but nothing that maps tissue types (tumour, stroma, necrosis and so on) or scan quality (folds, blur, bubbles, pen). The owner accepted non-commercial weights until the first paying customer, with each licence recorded in the model registry, so licence class no longer rules a candidate out, but it must be written down.

The [result](../results/2026-12-13-tissue-type-and-scan-quality-models.md) scored the candidates with published heads on the Mac on sets outside their training data.

- GrandQC 7x artefact model, on the GrandQC external test set of 22,469 tiles from four organs. Fold Dice 0.882, out of focus 0.819, edge or air bubble 0.576, dark spot or foreign object 0.066, any artefact against clean tissue 0.804. A tile with at least 1% fold or blur is flagged 92% and 85% of the time at 97% and 94% specificity. Pen marking could not be scored. Weights CC BY-NC-SA 4.0, code CC BY-NC-SA 4.0.
- TIAToolbox `resnet18-kather100k`, on CRC-VAL-HE-7K (50 patients outside its training set). 0.882 accuracy over the eight tissue classes, 0.778 with background, which it calls debris. Weights CC BY 4.0, code BSD-3-Clause.
- TIAToolbox `resnet50-kather100k`, on the same set. 0.854 over the eight tissue classes and nearly three times slower.
- TIAToolbox `fcn_resnet50_unet-bcss`, on the TIGER ROIs from Radboud and Jules Bordet, which BCSS does not include. Pixel accuracy 0.523, tumour Dice 0.565, necrosis Dice 0.173 with necrosis overcalled four times. Weights CC0 1.0.

## Options considered

1. Add GrandQC and the Kather ResNet18 head, leave the BCSS head out. Scan quality gets a model that does its main job on held-out slides, and colorectal slides get a tissue type grid that is right about 88% of the time. Breast and other organs get no tissue type map yet.
2. Add all three. Breast gets a map, but one that misses more than half of the tumour on two outside centres and paints necrosis where there is none, which reviewers would learn to ignore.
3. Add none, and train a tissue type head on a foundation model first. Likely better and organ agnostic, but it is a training task with an 11.7 GB training set and leaves both outputs missing until it lands.

## Decision

Option 1. Each of the two models passed on data it never saw, and the BCSS head did not.

- GrandQC (`GrandQC_MPP15.pth`, 1.5 µm/px) enters Run a model as the scan quality model. It makes regions per artefact class and a heatmap, with tissue and background left out of what is shown. Its registry row records CC BY-NC-SA 4.0 for weights and code, the Zenodo record 14041538, the read date 2026-12-13, and training on TCGA, University Hospital Cologne and PAI-WSIT data. Dark spot and foreign object regions are hidden or marked unreliable until a better score exists, and pen marking carries no measured accuracy.
- TIAToolbox `resnet18-kather100k` (0.5 µm/px, 224 px patches) enters Run a model as the colorectal tissue type model. It makes a heatmap per tissue class on the tissue mask grid, inside the tissue mask so its background error never shows. Its registry row records CC BY 4.0 for the weights, BSD-3-Clause for the code, Hugging Face `TIACentre/TIAToolbox_pretrained_weights`, and training on NCT-CRC-HE-100K. Run a model names it a colorectal model, so a user does not run it on other organs by mistake.
- The BCSS head is not added. The ResNet50 Kather head is not added because it is slower and no better.
- Both models are served as exported state dicts or ONNX, never by unpickling at run time. GrandQC's checkpoint is a pickled `segmentation_models_pytorch` 0.3.1 `Unet`, so the export happens once on a machine with the old classes.

## Consequences

- A follow-up build task exports both models, publishes them as model artifact families, adds their registry rows and catalogue entries, and measures seconds and peak memory per slide on an L4, which the Mac cannot. GrandQC at 1.5 µm/px reads a slide six times coarser in each direction than a 0.25 µm/px scan, so it is expected to be cheap, but that number is `TODO`.
- Both licences are non-commercial or need attribution, so the first paid use reopens this choice, as decision 183 says. GrandQC's code licence is also non-commercial, so no GrandQC code is copied into the repository. The export script reimplements the tile loop.
- Tissue type for breast and other organs stays open. The next candidate is a linear probe over a foundation model such as H-optimus-0 (Apache-2.0), which needs a training set and its own held-out check.
- The GrandQC tissue detector and pen marking stay unmeasured (`TODO` in the result). Parfocal keeps its Otsu tissue mask until a held-out whole slide check says otherwise.
