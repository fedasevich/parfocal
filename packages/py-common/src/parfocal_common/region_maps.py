from collections.abc import Mapping
from dataclasses import dataclass

GRANDQC = "grandqc-artefacts"
GRANDQC_VERSION = "v1.0"
KATHER = "kather-resnet18"
KATHER_VERSION = "v1.0"
COLON_TYPER = "hovernext-lizard"
COLON_TYPER_VERSION = "v1.0"
COLON_TISSUE = "colon"
WEIGHTS_NAME = "model.onnx"
COLON_TYPER_WEIGHTS = "typer.onnx"


@dataclass(frozen=True)
class RegionMapModel:
    name: str
    version: str
    channels: tuple[str | None, ...]
    heat: tuple[str, ...]
    mpp: float

    @property
    def classes(self) -> tuple[str, ...]:
        return tuple(name for name in self.channels if name is not None)


REGION_MAPS: Mapping[str, RegionMapModel] = {
    GRANDQC: RegionMapModel(
        GRANDQC,
        GRANDQC_VERSION,
        (
            None,
            None,
            "Fold",
            None,
            "Pen marking",
            "Edge or air bubble",
            "Out of focus",
            None,
        ),
        ("Fold", "Pen marking", "Edge or air bubble", "Out of focus"),
        1.5,
    ),
    KATHER: RegionMapModel(
        KATHER,
        KATHER_VERSION,
        (
            None,
            "Normal mucosa",
            "Debris",
            "Tumor",
            "Adipose",
            "Mucus",
            "Smooth muscle",
            "Stroma",
            "Lymphocytes",
        ),
        ("Tumor",),
        0.5,
    ),
}


def region_map_of(name: str) -> RegionMapModel | None:
    return REGION_MAPS.get(name)
