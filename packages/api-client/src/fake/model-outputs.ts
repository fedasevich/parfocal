import type { OutputEvidence } from "../generated/api.ts";

const tumor: OutputEvidence = {
  output: "tumor-regions",
  measured: "FROC 0.722 and Dice 0.899 at 0.5, lymph node only",
  data: "Three annotated CAMELYON16 test slides and one normal slide",
  result: "docs/results/2026-11-16-tumor-map-evaluation-on-three-test-slides.md",
};

const outlines: OutputEvidence = {
  output: "cell-outlines",
  measured:
    "Matches the PyTorch reference on 97.5% of 366 nuclei, about 150 s per mm² of tissue on one L4. Not yet compared with hand outlines",
  data: "CMU-1-Small-Region for the match, CAMELYON16 test_001 for the time",
  result: "docs/results/2026-11-16-nucleus-job-throughput-on-l4.md",
};

const instansegOutlines: OutputEvidence = {
  output: "cell-outlines",
  measured:
    "PQ 0.440 against hand outlines, recall 0.446 and precision 0.817, 0.439 for the same weights in PyTorch. Time on an L4 not yet measured",
  data: "CryoNuSeg, 30 frozen-section images held out from its training",
  result: "docs/results/2026-11-28-instanseg-server-detector.md",
};

const types: OutputEvidence = {
  output: "cell-types",
  measured: "83.0% of nuclei typed right, calibration error 0.022",
  data: "PanNuke test split, 12,928 nuclei from 18 tissue sites, lung left out",
  result: "docs/results/2026-11-04-typer-calibration-registry.md",
};

const tissueResult = "docs/results/2026-12-13-tissue-type-and-scan-quality-models.md";

const scanQuality: OutputEvidence = {
  output: "scan-quality",
  measured:
    "Fold Dice 0.882, out of focus 0.819, edge or air bubble 0.576. Dark spots are hidden, pen marks not measured",
  data: "GrandQC external test set, 22,469 tiles from four organs",
  result: tissueResult,
};

const tissueTypes: OutputEvidence = {
  output: "tissue-types",
  measured: "88.2% of patches typed right over eight tissue classes, colorectal only",
  data: "CRC-VAL-HE-7K, 50 patients outside its training set",
  result: tissueResult,
};

const colonTypes: OutputEvidence = {
  output: "cell-types",
  measured:
    "94.6% of colon nuclei typed right against 80.4% for the PanNuke typer, 71% outside the colon",
  data: "GlaS images in Lizard split 1, 30,249 nuclei",
  result: "docs/results/2026-12-13-second-cell-typer-check.md",
};

const notMeasured = (output: OutputEvidence["output"]): OutputEvidence => ({
  output,
  measured: null,
  data: null,
  result: null,
});

const outputs: Record<string, OutputEvidence[]> = {
  "camelyon-tumor": [tumor],
  "pathosam-hovernext": [outlines, types],
  instanseg: [instansegOutlines],
  hovernet: [notMeasured("cell-outlines"), notMeasured("cell-types")],
  "grandqc-artefacts": [scanQuality],
  "kather-resnet18": [tissueTypes],
  "hovernext-lizard": [colonTypes],
};

export const fakeOutputsOf = (name: string): OutputEvidence[] => outputs[name] ?? [];
