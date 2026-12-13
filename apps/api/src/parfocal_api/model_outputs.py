from collections.abc import Mapping
from enum import StrEnum

from pydantic import BaseModel

from parfocal_api.model_catalogue import CALIBRATIONS, NUCLEI_SECONDS_PER_MM2
from parfocal_common.model_runs import INSTANSEG_DETECTOR
from parfocal_common.outline_types import SINGLE_VIEW
from parfocal_common.region_maps import COLON_TYPER, GRANDQC, KATHER


class ModelOutput(StrEnum):
    TUMOR_REGIONS = "tumor-regions"
    CELL_OUTLINES = "cell-outlines"
    CELL_TYPES = "cell-types"
    TISSUE_TYPES = "tissue-types"
    SCAN_QUALITY = "scan-quality"


class OutputEvidence(BaseModel):
    output: ModelOutput
    measured: str | None
    data: str | None
    result: str | None


PATHOSAM_TYPES = CALIBRATIONS[("pathosam-hovernext", "v1.2", SINGLE_VIEW)]

TUMOR_EVIDENCE = OutputEvidence(
    output=ModelOutput.TUMOR_REGIONS,
    measured="FROC 0.722 and Dice 0.899 at 0.5, lymph node only",
    data="Three annotated CAMELYON16 test slides and one normal slide",
    result="docs/results/2026-11-16-tumor-map-evaluation-on-three-test-slides.md",
)
OUTLINE_EVIDENCE = OutputEvidence(
    output=ModelOutput.CELL_OUTLINES,
    measured=(
        "Matches the PyTorch reference on 97.5% of 366 nuclei, "
        f"about {round(NUCLEI_SECONDS_PER_MM2)} s per mm² of tissue on one L4. "
        "Not yet compared with hand outlines"
    ),
    data="CMU-1-Small-Region for the match, CAMELYON16 test_001 for the time",
    result="docs/results/2026-11-16-nucleus-job-throughput-on-l4.md",
)
INSTANSEG_OUTLINE_EVIDENCE = OutputEvidence(
    output=ModelOutput.CELL_OUTLINES,
    measured=(
        "PQ 0.440 against hand outlines, recall 0.446 and precision 0.817, "
        "0.439 for the same weights in PyTorch. Time on an L4 not yet measured"
    ),
    data="CryoNuSeg, 30 frozen-section images held out from its training",
    result="docs/results/2026-11-28-instanseg-server-detector.md",
)
TYPE_EVIDENCE = OutputEvidence(
    output=ModelOutput.CELL_TYPES,
    measured=(
        f"{PATHOSAM_TYPES.test_set_accuracy:.1%} of nuclei typed right, "
        f"calibration error {PATHOSAM_TYPES.ece_after:.3f}"
    ),
    data=(
        f"PanNuke test split, 12,928 nuclei from {len(PATHOSAM_TYPES.validated_sites)} "
        "tissue sites, lung left out"
    ),
    result="docs/results/2026-11-04-typer-calibration-registry.md",
)


TISSUE_RESULT = "docs/results/2026-12-13-tissue-type-and-scan-quality-models.md"
SCAN_QUALITY_EVIDENCE = OutputEvidence(
    output=ModelOutput.SCAN_QUALITY,
    measured=(
        "Fold Dice 0.882, out of focus 0.819, edge or air bubble 0.576. "
        "Dark spots are hidden, pen marks not measured"
    ),
    data="GrandQC external test set, 22,469 tiles from four organs",
    result=TISSUE_RESULT,
)
TISSUE_TYPE_EVIDENCE = OutputEvidence(
    output=ModelOutput.TISSUE_TYPES,
    measured="88.2% of patches typed right over eight tissue classes, colorectal only",
    data="CRC-VAL-HE-7K, 50 patients outside its training set",
    result=TISSUE_RESULT,
)
COLON_TYPE_EVIDENCE = OutputEvidence(
    output=ModelOutput.CELL_TYPES,
    measured=(
        "94.6% of colon nuclei typed right against 80.4% for the PanNuke typer, "
        "71% outside the colon"
    ),
    data="GlaS images in Lizard split 1, 30,249 nuclei",
    result="docs/results/2026-12-13-second-cell-typer-check.md",
)


def not_measured(output: ModelOutput) -> OutputEvidence:
    return OutputEvidence(output=output, measured=None, data=None, result=None)


OUTPUTS: Mapping[str, tuple[OutputEvidence, ...]] = {
    "camelyon-tumor": (TUMOR_EVIDENCE,),
    "pathosam-hovernext": (OUTLINE_EVIDENCE, TYPE_EVIDENCE),
    INSTANSEG_DETECTOR: (INSTANSEG_OUTLINE_EVIDENCE,),
    "hovernet": (not_measured(ModelOutput.CELL_OUTLINES), not_measured(ModelOutput.CELL_TYPES)),
    GRANDQC: (SCAN_QUALITY_EVIDENCE,),
    KATHER: (TISSUE_TYPE_EVIDENCE,),
    COLON_TYPER: (COLON_TYPE_EVIDENCE,),
}


def outputs_of(name: str) -> list[OutputEvidence]:
    return list(OUTPUTS.get(name, ()))
