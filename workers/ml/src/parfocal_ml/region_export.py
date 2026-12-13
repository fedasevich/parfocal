import argparse
import json
import pickle
import types
import urllib.request
import zipfile
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import torch
from torch import Tensor, nn
from torch.nn import functional

from parfocal_common.model_artifacts import sha256_of_file
from parfocal_ml.colon_typer import LIZARD_CHANNELS
from parfocal_ml.hovernext_export import export_typer, loaded_typer
from parfocal_ml.region_scorers import INPUT_NAME
from parfocal_ml.sam_contract import models_dir, onnx_dir

OPSET = 17
OUTPUT_NAME = "classes"
KATHER_CLASSES = 9
GRANDQC_DECODER = (256, 128, 64, 32, 16)
GRANDQC_STAGES = (2, 3, 5)
DOWNLOAD_CHUNK = 1 << 20


@dataclass(frozen=True)
class OfficialWeights:
    file: str
    url: str


GRANDQC_WEIGHTS = OfficialWeights(
    "GrandQC_MPP15.pth", "https://zenodo.org/records/14041538/files/GrandQC_MPP15.pth?download=1"
)
KATHER_WEIGHTS = OfficialWeights(
    "resnet18-kather100k.pth",
    "https://huggingface.co/TIACentre/TIAToolbox_pretrained_weights/resolve/main/"
    "resnet18-kather100k.pth",
)
LIZARD_WEIGHTS = OfficialWeights(
    "lizard_convnextv2_tiny.zip",
    "https://zenodo.org/records/10635618/files/lizard_convnextv2_tiny.zip?download=1",
)


def official_dir() -> Path:
    return models_dir() / "official"


def fetched(weights: OfficialWeights, folder: Path | None = None) -> Path:
    target = (folder or official_dir()) / weights.file
    if target.is_file():
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(target.suffix + ".part")
    with urllib.request.urlopen(weights.url) as response, partial.open("wb") as handle:
        while chunk := response.read(DOWNLOAD_CHUNK):
            handle.write(chunk)
    partial.rename(target)
    return target


def lizard_checkpoint(folder: Path | None = None) -> Path:
    archive = fetched(LIZARD_WEIGHTS, folder)
    unpacked = archive.with_suffix("")
    found = sorted(unpacked.glob("**/train/best_model"))
    if not found:
        with zipfile.ZipFile(archive) as opened:
            opened.extractall(unpacked)
        found = sorted(unpacked.glob("**/train/best_model"))
    if not found:
        raise FileNotFoundError(f"{archive} holds no train/best_model")
    return found[0]


class Stub:
    def __init__(self, *args: object, **kwargs: object) -> None:
        self.args = args


TORCH_REBUILDERS = ("torch._utils", "torch._tensor")
PLAIN = frozenset(
    {
        ("collections", "OrderedDict"),
        ("copyreg", "_reconstructor"),
        ("builtins", "object"),
        ("builtins", "set"),
        ("torch", "Size"),
        ("torch", "device"),
    }
)


class TensorOnlyUnpickler(pickle.Unpickler):
    def find_class(self, module: str, name: str) -> Any:
        if module in TORCH_REBUILDERS and name.startswith("_rebuild"):
            return super().find_class(module, name)
        if (module, name) in PLAIN:
            return super().find_class(module, name)
        if module == "torch" and isinstance(getattr(torch, name, None), torch.dtype):
            return getattr(torch, name)
        return type(name, (Stub,), {"__module__": f"stub.{module}"})


def tensor_only_module() -> types.ModuleType:
    module = types.ModuleType("tensor_only_pickle")
    module.__dict__["Unpickler"] = TensorOnlyUnpickler
    module.__dict__["load"] = pickle.load
    return module


def state_of(module: object, prefix: str = "") -> dict[str, Tensor]:
    fields = getattr(module, "__dict__", {})
    state: dict[str, Tensor] = {}
    for group in ("_parameters", "_buffers"):
        for key, value in (fields.get(group) or {}).items():
            if isinstance(value, Tensor):
                state[f"{prefix}{key}"] = value.detach()
    for key, child in (fields.get("_modules") or {}).items():
        if child is not None:
            state.update(state_of(child, f"{prefix}{key}."))
    return state


def pickled_state(path: Path) -> dict[str, Tensor]:
    loaded = torch.load(
        path, map_location="cpu", pickle_module=tensor_only_module(), weights_only=False
    )
    return state_of(loaded)


def conv_bn_relu(entering: int, leaving: int) -> nn.Sequential:
    return nn.Sequential(
        nn.Conv2d(entering, leaving, 3, padding=1, bias=False),
        nn.BatchNorm2d(leaving),
        nn.ReLU(inplace=True),
    )


class UnetBlock(nn.Module):
    def __init__(self, entering: int, skip: int, leaving: int) -> None:
        super().__init__()
        self.conv1 = conv_bn_relu(entering + skip, leaving)
        self.conv2 = conv_bn_relu(leaving, leaving)

    def forward(self, x: Tensor, skip: Tensor | None) -> Tensor:
        x = functional.interpolate(x, scale_factor=2.0, mode="nearest")
        if skip is not None:
            x = torch.cat([x, skip], 1)
        return self.conv2(self.conv1(x))


class UnetDecoder(nn.Module):
    def __init__(self, encoder_channels: tuple[int, ...]) -> None:
        super().__init__()
        deep = list(reversed(encoder_channels))
        entering = [deep[0], *GRANDQC_DECODER[:-1]]
        skips = [*deep[1:], 0]
        self.blocks = nn.ModuleList(
            UnetBlock(width_in, skip, width_out)
            for width_in, skip, width_out in zip(entering, skips, GRANDQC_DECODER, strict=True)
        )

    def forward(self, features: list[Tensor]) -> Tensor:
        deep = list(reversed(features))
        x = deep[0]
        for index, block in enumerate(self.blocks):
            x = block(x, deep[index + 1] if index + 1 < len(deep) else None)
        return x


class GrandQcNet(nn.Module):
    def __init__(self, classes: int) -> None:
        super().__init__()
        import timm

        self.encoder: Any = timm.create_model("efficientnet_b0", pretrained=False)
        del self.encoder.classifier
        channels = (32, 24, 40, 112, 320)
        self.decoder = UnetDecoder(channels)
        self.segmentation_head = nn.Sequential(
            nn.Conv2d(GRANDQC_DECODER[-1], classes, 3, padding=1)
        )

    def features(self, x: Tensor) -> list[Tensor]:
        first, second, third = GRANDQC_STAGES
        blocks = self.encoder.blocks
        stem = self.encoder.bn1(self.encoder.conv_stem(x))
        two = blocks[:first](stem)
        three = blocks[first:second](two)
        four = blocks[second:third](three)
        five = blocks[third:](four)
        return [stem, two, three, four, five]

    def forward(self, pixels: Tensor) -> Tensor:
        logits = self.segmentation_head(self.decoder(self.features(pixels)))
        return logits.softmax(1)


def loaded_grandqc(path: Path) -> GrandQcNet:
    state = pickled_state(path)
    classes = int(state["segmentation_head.0.weight"].shape[0])
    network = GrandQcNet(classes)
    kept = {key: value for key, value in state.items() if key in network.state_dict()}
    missing, unexpected = network.load_state_dict(kept, strict=False)
    if missing or unexpected:
        raise ValueError(
            f"GrandQC weights do not fit: missing {missing[:5]}, extra {unexpected[:5]}"
        )
    return network.eval()


class KatherNet(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        import torchvision

        backbone = torchvision.models.resnet18()
        self.feat_extract = nn.Sequential(*list(backbone.children())[:-2])
        self.pool = nn.AdaptiveAvgPool2d((1, 1))
        self.classifier = nn.Linear(512, KATHER_CLASSES)

    def forward(self, pixels: Tensor) -> Tensor:
        pooled = torch.flatten(self.pool(self.feat_extract(pixels)), 1)
        return self.classifier(pooled).softmax(1)


def loaded_kather(path: Path) -> KatherNet:
    network = KatherNet()
    network.load_state_dict(torch.load(path, map_location="cpu", weights_only=True), strict=True)
    return network.eval()


def exported(network: nn.Module, example: Tensor, target: Path, axes: Mapping[str, Any]) -> Path:
    target.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        network,
        (example,),
        str(target),
        input_names=[INPUT_NAME],
        output_names=[OUTPUT_NAME],
        dynamic_axes=dict(axes),
        opset_version=OPSET,
        dynamo=False,
    )
    return target


def grandqc_onnx(folder: Path | None = None, target: Path | None = None) -> Path:
    network = loaded_grandqc(fetched(GRANDQC_WEIGHTS, folder))
    axes = {INPUT_NAME: {2: "height", 3: "width"}, OUTPUT_NAME: {2: "height", 3: "width"}}
    with torch.no_grad():
        return exported(
            network,
            torch.zeros(1, 3, 256, 256),
            target or onnx_dir() / "grandqc-artefacts.onnx",
            axes,
        )


def kather_onnx(folder: Path | None = None, target: Path | None = None) -> Path:
    network = loaded_kather(fetched(KATHER_WEIGHTS, folder))
    axes = {INPUT_NAME: {0: "batch"}, OUTPUT_NAME: {0: "batch"}}
    with torch.no_grad():
        return exported(
            network,
            torch.zeros(2, 3, 224, 224),
            target or onnx_dir() / "kather-resnet18.onnx",
            axes,
        )


def colon_typer_onnx(folder: Path | None = None, target: Path | None = None) -> Path:
    typer = loaded_typer(lizard_checkpoint(folder), LIZARD_CHANNELS)
    path = target or onnx_dir() / "hovernext-lizard.typer.onnx"
    export_typer(typer, path)
    return path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--weights", type=Path, default=official_dir())
    parser.add_argument("--out", type=Path, default=onnx_dir())
    arguments = parser.parse_args()
    paths = [
        grandqc_onnx(arguments.weights, arguments.out / "grandqc-artefacts.onnx"),
        kather_onnx(arguments.weights, arguments.out / "kather-resnet18.onnx"),
        colon_typer_onnx(arguments.weights, arguments.out / "hovernext-lizard.typer.onnx"),
    ]
    report = {
        path.name: {"sha256": sha256_of_file(path), "bytes": path.stat().st_size} for path in paths
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
