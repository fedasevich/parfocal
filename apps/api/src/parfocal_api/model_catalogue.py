import math
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Annotated

from pydantic import StringConstraints

from parfocal_common.model_runs import INSTANSEG_DETECTOR, INSTANSEG_VERSION
from parfocal_common.outline_types import SINGLE_VIEW, TYPER_TEMPERATURES
from parfocal_common.region_maps import (
    COLON_TISSUE,
    COLON_TYPER,
    COLON_TYPER_VERSION,
    GRANDQC,
    GRANDQC_VERSION,
    KATHER,
    KATHER_VERSION,
)


class ModelMakes(StrEnum):
    REGIONS = "regions"
    CELLS = "cells"
    HEATMAP = "heatmap"


class ModelHost(StrEnum):
    PARFOCAL = "parfocal"
    LAB = "lab"


class ModelTask(StrEnum):
    TUMOR_MAP = "tumor-map"
    DETECTOR = "detector"
    TYPER = "typer"
    INTERACTIVE_ENCODER = "interactive-encoder"
    DECODER = "decoder"
    TISSUE_TYPES = "tissue-types"
    SCAN_QUALITY = "scan-quality"


class ModelStatus(StrEnum):
    CANDIDATE = "candidate"
    VALIDATED = "validated"
    RETIRED = "retired"


class LicenceClass(StrEnum):
    PERMITTED = "permitted"
    RESTRICTED = "restricted"
    UNCONFIRMED = "unconfirmed"
    OWN = "own"


type ModelName = Annotated[
    str,
    StringConstraints(min_length=1, max_length=80, pattern=r"^[A-Za-z0-9][A-Za-z0-9._/-]*$"),
]
type ModelVersion = Annotated[
    str,
    StringConstraints(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9][A-Za-z0-9._+-]*$"),
]

PARFOCAL_SERVER = "Parfocal GPU"
MIN_SAMPLES = 3
LAST_SAMPLES = 20


@dataclass(frozen=True)
class CatalogueModel:
    name: str
    version: str
    title: str
    description: str
    makes: tuple[ModelMakes, ...]
    nominal_minutes: int
    projected_seconds_per_mm2: float | None = None
    licence: str | None = None
    tissue: str | None = None


L4_RUN_SECONDS = 94.9
L4_RUN_DOLLARS = 0.0178
L4_DOLLARS_PER_SECOND = L4_RUN_DOLLARS / L4_RUN_SECONDS


def cost_of(seconds: float) -> float | None:
    return round(seconds * L4_DOLLARS_PER_SECOND, 4) if seconds > 0 else None


NUCLEI_SECONDS_PER_MM2 = 9198 / 61.27
PATHOSAM_NOMINAL_MINUTES = 17
NON_COMMERCIAL = "CC BY-NC-SA 4.0, non-commercial use only"


CATALOGUE: tuple[CatalogueModel, ...] = (
    CatalogueModel(
        "camelyon-tumor",
        "v1.0",
        "CAMELYON tumor model",
        "Tumor regions and a heatmap",
        (ModelMakes.REGIONS, ModelMakes.HEATMAP),
        4,
    ),
    CatalogueModel(
        "pathosam-hovernext",
        "v1.2",
        "PathoSAM + HoVer-NeXt",
        "Every nucleus outlined and typed",
        (ModelMakes.CELLS,),
        PATHOSAM_NOMINAL_MINUTES,
        NUCLEI_SECONDS_PER_MM2,
    ),
    CatalogueModel(
        INSTANSEG_DETECTOR,
        INSTANSEG_VERSION,
        "InstanSeg",
        "Every nucleus outlined, faster and untyped",
        (ModelMakes.CELLS,),
        PATHOSAM_NOMINAL_MINUTES,
    ),
    CatalogueModel(
        "hovernet",
        "v0.9",
        "HoVer-Net",
        "Every cell with a type, no regions",
        (ModelMakes.CELLS,),
        9,
    ),
    CatalogueModel(
        GRANDQC,
        GRANDQC_VERSION,
        "GrandQC",
        "Folds, blur, bubbles and pen marks",
        (ModelMakes.REGIONS, ModelMakes.HEATMAP),
        4,
        licence=NON_COMMERCIAL,
    ),
    CatalogueModel(
        KATHER,
        KATHER_VERSION,
        "Kather colorectal tissue types",
        "Tumor, stroma, mucosa and six more colorectal tissue types",
        (ModelMakes.REGIONS, ModelMakes.HEATMAP),
        4,
        licence="CC BY 4.0, credit the authors",
    ),
    CatalogueModel(
        COLON_TYPER,
        COLON_TYPER_VERSION,
        "HoVer-NeXt colon typer",
        "Types colon nuclei, trained on Lizard",
        (ModelMakes.CELLS,),
        PATHOSAM_NOMINAL_MINUTES,
        licence=NON_COMMERCIAL,
        tissue=COLON_TISSUE,
    ),
)
BY_NAME: Mapping[str, CatalogueModel] = {model.name: model for model in CATALOGUE}


class ConfidenceBand(StrEnum):
    CONFIDENT = "confident"
    LIKELY = "likely"
    UNSURE = "unsure"
    DOUBTFUL = "doubtful"


BAND_CUTOFFS: tuple[tuple[ConfidenceBand, float], ...] = (
    (ConfidenceBand.CONFIDENT, 0.8),
    (ConfidenceBand.LIKELY, 0.55),
    (ConfidenceBand.UNSURE, 0.4),
    (ConfidenceBand.DOUBTFUL, 0.0),
)


def band_at(probability: float) -> ConfidenceBand:
    for band, lowest in BAND_CUTOFFS:
        if probability >= lowest:
            return band
    return BAND_CUTOFFS[-1][0]


@dataclass(frozen=True)
class TyperBand:
    band: ConfidenceBand
    lowest: float
    share: float
    accuracy: float | None


@dataclass(frozen=True)
class TyperCalibration:
    temperature: float
    ece_after: float
    test_set_accuracy: float
    test_set_confident_share: float
    test_set_unsure_share: float
    validated_sites: tuple[str, ...]
    bands: tuple[TyperBand, ...]

    def band_of(self, probability: float) -> ConfidenceBand:
        for row in self.bands:
            if probability >= row.lowest:
                return row.band
        return self.bands[-1].band

    def band_accuracy(self) -> dict[ConfidenceBand, float]:
        return {row.band: row.accuracy for row in self.bands if row.accuracy is not None}


def typer_bands(*rows: tuple[float, float | None]) -> tuple[TyperBand, ...]:
    return tuple(
        TyperBand(band, lowest, share, accuracy)
        for (band, lowest), (share, accuracy) in zip(BAND_CUTOFFS, rows, strict=True)
    )


PANNUKE_SITES_BUT_LUNG = (
    "Adrenal Gland",
    "Bile Duct",
    "Bladder",
    "Breast",
    "Cervix",
    "Colon",
    "Esophagus",
    "Head & Neck",
    "Kidney",
    "Liver",
    "Ovarian",
    "Pancreatic",
    "Prostate",
    "Skin",
    "Stomach",
    "Testis",
    "Thyroid",
    "Uterus",
)

CALIBRATIONS: Mapping[tuple[str, str, int], TyperCalibration] = {
    ("pathosam-hovernext", "v1.2", SINGLE_VIEW): TyperCalibration(
        temperature=TYPER_TEMPERATURES[SINGLE_VIEW],
        ece_after=0.0223,
        test_set_accuracy=0.8297,
        test_set_confident_share=0.5941,
        test_set_unsure_share=0.0755,
        validated_sites=PANNUKE_SITES_BUT_LUNG,
        bands=typer_bands((0.594, 0.950), (0.278, 0.722), (0.117, 0.512), (0.011, 0.438)),
    ),
    ("pathosam-hovernext", "v1.2", 8): TyperCalibration(
        temperature=TYPER_TEMPERATURES[8],
        ece_after=0.0187,
        test_set_accuracy=0.8348,
        test_set_confident_share=0.6076,
        test_set_unsure_share=0.0694,
        validated_sites=PANNUKE_SITES_BUT_LUNG,
        bands=typer_bands((0.608, 0.955), (0.275, 0.706), (0.105, 0.523), (0.012, 0.442)),
    ),
}


def calibration_of(name: str, version: str, test_time_views: int) -> TyperCalibration | None:
    return CALIBRATIONS.get((name, version, test_time_views))


def latest_version(name: str) -> str | None:
    model = BY_NAME.get(name)
    return model.version if model is not None else None


@dataclass(frozen=True)
class Throughput:
    minutes_per_slide: int
    measured: bool


def throughput(samples: Sequence[float], nominal_minutes: int) -> Throughput:
    if len(samples) < MIN_SAMPLES:
        return Throughput(nominal_minutes, False)
    mean = sum(samples) / len(samples)
    return Throughput(max(1, round(mean / 60)), True)


@dataclass(frozen=True)
class QueuedRun:
    detector: str
    running_since: datetime | None


def queue_minutes(
    ahead: Iterable[QueuedRun],
    minutes_by_model: Mapping[str, int],
    fallback: int,
    now: datetime,
    shared: float = 0.0,
) -> int:
    total = max(0.0, shared)
    for run in ahead:
        minutes = float(minutes_by_model.get(run.detector, fallback))
        if run.running_since is not None:
            minutes -= (now - run.running_since).total_seconds() / 60
        total += max(0.0, minutes)
    return math.ceil(total)
