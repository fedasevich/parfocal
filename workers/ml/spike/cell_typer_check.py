import argparse
import csv
import json
import resource
import sys
import time
import zipfile
from pathlib import Path

import numpy as np
import torch
from scipy import ndimage
from torch import nn
from torch.nn import functional

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from parfocal_ml.datasets import LIZARD_CLASSES, PANNUKE_CLASSES, lizard, npy_rows

ROOT = Path.home() / ".cache" / "parfocal"
WORK = ROOT / "proto-218"
WEIGHTS = WORK / "weights"
CELLVIT_SOURCE = WORK / "src" / "CellViT-Inference"
LIZARD_ZIP = ROOT / "datasets" / "lizard" / "lizard-dataset.zip"
PANNUKE_FOLD3 = ROOT / "datasets" / "pannuke-fold3" / "fold_3.zip"
DEVICE = "mps" if torch.backends.mps.is_available() else "cpu"

COARSE = ("epithelial", "immune", "connective")
LIZARD_ORDER = tuple(LIZARD_CLASSES[number] for number in sorted(LIZARD_CLASSES))
TO_COARSE = {
    "neoplastic": 0,
    "epithelial": 0,
    "mitosis": 0,
    "inflammatory": 1,
    "neutrophil": 1,
    "lymphocyte": 1,
    "plasma": 1,
    "eosinophil": 1,
    "connective": 2,
    "dead": -1,
}
HOVERNEXT_LIZARD_HEAD = (*LIZARD_ORDER, "mitosis")
HOVERNEXT = {
    "hovernext-pannuke": ("pannuke_convnextv2_tiny_2", "convnextv2_tiny", PANNUKE_CLASSES, 0.25),
    "hovernext-lizard-tiny": (
        "lizard_convnextv2_tiny",
        "convnextv2_tiny",
        HOVERNEXT_LIZARD_HEAD,
        0.5,
    ),
    "hovernext-lizard-large": (
        "lizard_convnextv2_large",
        "convnextv2_large",
        HOVERNEXT_LIZARD_HEAD,
        0.5,
    ),
}
CELLVIT_LIZARD = ("neutrophil", "epithelial", "lymphocyte", "plasma", "eosinophil", "connective")


def conv_relu(entering, leaving):
    return nn.Sequential(nn.Conv2d(entering, leaving, 3, padding=1), nn.ReLU())


class UpBlock(nn.Module):
    def __init__(self, entering, skip, leaving):
        super().__init__()
        self.conv1 = conv_relu(entering + skip, leaving)
        self.conv2 = conv_relu(leaving, leaving)

    def forward(self, x, skip):
        x = functional.interpolate(x, scale_factor=2.0, mode="nearest")
        if skip is not None:
            x = torch.cat([x, skip], 1)
        return self.conv2(self.conv1(x))


class Decoder(nn.Module):
    def __init__(self, channels):
        super().__init__()
        widths = (256, 128, 64, 32)
        deep = list(reversed(channels))
        entering = [deep[0], *widths[:-1]]
        skips = [*deep[1:], 0]
        blocks = [UpBlock(a, b, c) for a, b, c in zip(entering, skips, widths, strict=True)]
        blocks.append(UpBlock(32, 0, 16))
        self.blocks = nn.ModuleList(blocks)

    def forward(self, features):
        deep = list(reversed(features))
        x = deep[0]
        for index, block in enumerate(self.blocks):
            x = block(x, deep[index + 1] if index + 1 < len(deep) else None)
        return x


class Encoder(nn.Module):
    def __init__(self, name):
        super().__init__()
        import timm

        self.model = timm.create_model(
            f"{name}.fcmae_ft_in22k_in1k",
            pretrained=False,
            features_only=True,
            out_indices=(0, 1, 2, 3),
        )
        self.channels = [int(c) for c in self.model.feature_info.channels()]

    def forward(self, x):
        return list(self.model(x))


class HoverNext(nn.Module):
    def __init__(self, encoder, classes):
        super().__init__()
        self.encoder = Encoder(encoder)
        self.decoders = nn.ModuleList([Decoder(self.encoder.channels) for _ in range(2)])
        self.heads = nn.ModuleList(
            [nn.Sequential(nn.Conv2d(16, 5, 1)), nn.Sequential(nn.Conv2d(16, classes, 1))]
        )

    def forward(self, x):
        return self.heads[1](self.decoders[1](self.encoder(x))).softmax(1)


def hovernext(name):
    release, encoder, head, mpp = HOVERNEXT[name]
    network = HoverNext(encoder, 1 + len(head))
    stored = torch.load(
        WEIGHTS / release / "train" / "best_model"
        if (WEIGHTS / release).exists()
        else ROOT / "models" / "hovernext" / release / "train" / "best_model",
        map_location="cpu",
        weights_only=True,
    )
    state = {k.removeprefix("module."): v for k, v in stored["model_state_dict"].items()}
    network.load_state_dict(state, strict=True)
    return network.eval().to(DEVICE), head, mpp


def cellvit():
    sys.path.insert(0, str(CELLVIT_SOURCE))
    from cellvit.models.cell_segmentation.cellvit_sam import CellViTSAM
    from cellvit.models.classifier.linear_classifier import LinearClassifier

    stored = torch.load(
        WEIGHTS / "CellViT-SAM-H-x40-AMP.pth", map_location="cpu", weights_only=False
    )
    model = CellViTSAM(
        model_path=None, num_nuclei_classes=6, num_tissue_classes=19, vit_structure="SAM-H"
    )
    model.load_state_dict(stored["model_state_dict"], strict=True)
    head = torch.load(
        WEIGHTS / "classifier" / "sam-h" / "lizard.pth", map_location="cpu", weights_only=False
    )
    classifier = LinearClassifier(embed_dim=1280, hidden_dim=512, num_classes=6, drop_rate=0)
    classifier.load_state_dict(head["model_state_dict"], strict=True)
    return model.eval().to(DEVICE), classifier.eval().to(DEVICE)


def tiled(rgb, window, margin, run, factors):
    height, width = rgb.shape[:2]
    step = window - 2 * margin
    rows, cols = -(-height // step), -(-width // step)
    padded = np.pad(
        rgb,
        ((margin, rows * step - height + margin), (margin, cols * step - width + margin), (0, 0)),
        mode="reflect",
    )
    outputs = None
    for row in range(rows):
        for col in range(cols):
            y, x = row * step, col * step
            maps = run(padded[y : y + window, x : x + window])
            if outputs is None:
                outputs = [
                    np.zeros((m.shape[0], rows * step // f, cols * step // f), np.float32)
                    for m, f in zip(maps, factors, strict=True)
                ]
            for out, m, f in zip(outputs, maps, factors, strict=True):
                out[:, y // f : (y + step) // f, x // f : (x + step) // f] = m[
                    :, margin // f : (margin + step) // f, margin // f : (margin + step) // f
                ]
    return [
        out[:, : -(-height // f), : -(-width // f)] for out, f in zip(outputs, factors, strict=True)
    ]


def rescaled(rgb, scale):
    if scale == 1:
        return rgb
    tensor = torch.from_numpy(np.ascontiguousarray(rgb)).permute(2, 0, 1)[None].float()
    out = functional.interpolate(tensor, scale_factor=scale, mode="bilinear", antialias=scale < 1)
    return out[0].permute(1, 2, 0).round().clamp(0, 255).byte().numpy()


def back_to(prob, shape):
    tensor = torch.from_numpy(prob)[None]
    return functional.interpolate(tensor, size=shape, mode="bilinear", antialias=True)[0].numpy()


def inside(labels, prob, ids):
    flat = labels.ravel()
    size = int(labels.max()) + 1
    counts = np.bincount(flat, minlength=size)
    sums = np.stack([np.bincount(flat, weights=c.ravel(), minlength=size) for c in prob])
    return (sums[:, ids] / np.maximum(counts[ids], 1)).T


def hovernext_probs(model, rgb, sample_mpp):
    network, head, mpp = model
    scale = sample_mpp / mpp
    image = rescaled(rgb, scale)

    @torch.no_grad()
    def run(window):
        x = torch.from_numpy(np.ascontiguousarray(window)).permute(2, 0, 1)[None].float() / 255
        return [network(x.to(DEVICE))[0, 1:].float().cpu().numpy()]

    (prob,) = tiled(image, 512, 64, run, (1,))
    return back_to(prob, rgb.shape[:2]), head


def cellvit_outputs(model, rgb, sample_mpp, labels, ids):
    network, classifier = model
    scale = sample_mpp / 0.25
    image = rescaled(rgb, scale)

    @torch.no_grad()
    def run(window):
        x = torch.from_numpy(np.ascontiguousarray(window)).permute(2, 0, 1)[None].float() / 255
        x = ((x - 0.5) / 0.5).to(DEVICE)
        out = network(x, retrieve_tokens=True)
        types = out["nuclei_type_map"].softmax(1)[0, 1:].float().cpu().numpy()
        return [types, out["tokens"][0].float().cpu().numpy()]

    types, tokens = tiled(image, 1024, 128, run, (1, 16))
    pannuke = inside(labels, back_to(types, rgb.shape[:2]), ids)
    boxes = ndimage.find_objects(labels)
    cells = []
    for number in ids:
        rows, cols = boxes[number - 1]
        top, bottom = int(rows.start * scale // 16), int(-(-rows.stop * scale // 16))
        left, right = int(cols.start * scale // 16), int(-(-cols.stop * scale // 16))
        cells.append(tokens[:, top:bottom, left:right].reshape(tokens.shape[0], -1).mean(1))
    with torch.no_grad():
        logits = classifier(torch.from_numpy(np.stack(cells)).to(DEVICE))
    return pannuke, logits.softmax(1).float().cpu().numpy()


def lizard_samples(wanted):
    for sample in lizard(LIZARD_ZIP):
        if sample.name in wanted:
            yield sample, 0.5


def pannuke_samples(stride):
    with zipfile.ZipFile(PANNUKE_FOLD3) as archive:
        names = archive.namelist()
        images = next(n for n in names if n.endswith("/images.npy"))
        masks = next(n for n in names if n.endswith("/masks.npy"))
        types = next(n for n in names if n.endswith("/types.npy"))
        import io

        tissues = np.load(io.BytesIO(archive.read(types)))
        rows = zip(npy_rows(archive, images), npy_rows(archive, masks), tissues, strict=True)
        for index, (image, mask, tissue) in enumerate(rows):
            if index % stride:
                continue
            labels = np.zeros(mask.shape[:2], np.int32)
            classes = {}
            for channel, kind in enumerate(PANNUKE_CLASSES):
                for instance in np.unique(mask[..., channel][mask[..., channel] > 0]).tolist():
                    labels[mask[..., channel] == instance] = len(classes) + 1
                    classes[len(classes) + 1] = kind
            present = set(np.unique(labels).tolist())
            yield (
                type(
                    "Sample",
                    (),
                    {
                        "name": f"fold3_{index:04d}",
                        "rgb": image.astype(np.uint8),
                        "labels": labels,
                        "classes": {k: v for k, v in classes.items() if k in present},
                        "group": str(tissue),
                    },
                ),
                0.25,
            )


def collect(models, samples, out):
    records = []
    times = dict.fromkeys(models, 0.0)
    for sample, mpp in samples:
        ids = sorted(n for n in sample.classes if (sample.labels == n).any())
        if not ids:
            continue
        record = {
            "image": sample.name,
            "group": sample.group,
            "truth": [sample.classes[n] for n in ids],
        }
        for name, model in models.items():
            start = time.perf_counter()
            if name == "cellvit":
                pannuke, liz = cellvit_outputs(model, sample.rgb, mpp, sample.labels, ids)
                record["cellvit-pannuke"] = pannuke.round(4).tolist()
                record["cellvit-lizard"] = liz.round(4).tolist()
            else:
                prob, _ = hovernext_probs(model, sample.rgb, mpp)
                record[name] = inside(sample.labels, prob, ids).round(4).tolist()
            times[name] += time.perf_counter() - start
        records.append(record)
        print(sample.name, len(ids), flush=True)
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e9
    out.write_text(json.dumps({"records": records, "seconds": times, "peak_gb": peak}))


HEADS = {
    "hovernext-pannuke": PANNUKE_CLASSES,
    "hovernext-lizard-tiny": HOVERNEXT_LIZARD_HEAD,
    "hovernext-lizard-large": HOVERNEXT_LIZARD_HEAD,
    "cellvit-pannuke": PANNUKE_CLASSES,
    "cellvit-lizard": CELLVIT_LIZARD,
}


def coarse_of(prob, head):
    out = np.zeros((prob.shape[0], len(COARSE)))
    for index, kind in enumerate(head):
        if TO_COARSE[kind] >= 0:
            out[:, TO_COARSE[kind]] += prob[:, index]
    return out.argmax(1)


def scores(truth, pred, classes):
    keep = truth >= 0
    truth, pred = truth[keep], pred[keep]
    recall, precision, f1 = {}, {}, []
    for index, name in enumerate(classes):
        tp = int(((truth == index) & (pred == index)).sum())
        n_true, n_pred = int((truth == index).sum()), int((pred == index).sum())
        r = tp / n_true if n_true else float("nan")
        p = tp / n_pred if n_pred else float("nan")
        recall[name], precision[name] = round(r, 4), round(p, 4)
        f1.append(2 * tp / (n_true + n_pred) if n_true + n_pred else float("nan"))
    present = [recall[c] for c in classes if (truth == classes.index(c)).any()]
    return {
        "nuclei": int(keep.sum()),
        "accuracy": round(float((truth == pred).mean()), 4),
        "balanced": round(float(np.mean(present)), 4),
        "macro_f1": round(float(np.nanmean(f1)), 4),
        "recall": recall,
        "precision": precision,
    }


def summarise(path, subsets):
    data = json.loads(Path(path).read_text())
    result = {}
    for subset, (keep, models) in subsets.items():
        records = [r for r in data["records"] if keep(r)]
        truth = [k for r in records for k in r["truth"]]
        coarse_truth = np.array([TO_COARSE[k] for k in truth])
        fine_truth = np.array([LIZARD_ORDER.index(k) if k in LIZARD_ORDER else -1 for k in truth])
        result[subset] = {"images": len(records)}
        for model in models:
            prob = np.array([p for r in records for p in r[model]])
            head = HEADS[model]
            entry = {"coarse": scores(coarse_truth, coarse_of(prob, head), list(COARSE))}
            if head[: len(LIZARD_ORDER)] == LIZARD_ORDER and (fine_truth >= 0).all():
                fine = prob[:, : len(LIZARD_ORDER)].argmax(1)
                entry["lizard"] = scores(fine_truth, fine, list(LIZARD_ORDER))
            result[subset][model] = entry
    result["seconds"] = data["seconds"]
    result["peak_gb"] = data["peak_gb"]
    return result


def lizard_split():
    with (WORK / "data" / "lizard-info.csv").open() as handle:
        return {row["Filename"]: row["Split"].strip() for row in csv.DictReader(handle)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("set", choices=["lizard", "pannuke", "summary"])
    parser.add_argument(
        "--models", default="hovernext-pannuke,hovernext-lizard-tiny,hovernext-lizard-large,cellvit"
    )
    parser.add_argument("--stride", type=int, default=5)
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--threads", type=int, default=4)
    args = parser.parse_args()
    torch.set_num_threads(args.threads)
    split = lizard_split()
    if args.set == "summary":
        every = ["hovernext-pannuke", "hovernext-lizard-tiny", "hovernext-lizard-large"]
        cell = ["cellvit-pannuke", "cellvit-lizard"]
        lizard_sets = {
            "glas-split-1": (
                lambda r: r["image"].startswith("glas") and split[r["image"]] == "1",
                [*every, *cell],
            ),
            "glas-all": (lambda r: r["image"].startswith("glas"), [*every, "cellvit-pannuke"]),
            "lizard-split-1": (lambda r: split[r["image"]] == "1", ["hovernext-pannuke", *cell]),
        }
        pannuke_sets = {
            "pannuke-fold-3": (lambda r: True, ["hovernext-pannuke"]),
            "pannuke-fold-3-without-colon": (
                lambda r: r["group"] != "Colon",
                ["hovernext-pannuke", "hovernext-lizard-tiny", "hovernext-lizard-large"],
            ),
        }
        out = {
            "lizard": summarise(WORK / "lizard.json", lizard_sets),
            "pannuke": summarise(WORK / "pannuke.json", pannuke_sets),
        }
        (WORK / "summary.json").write_text(json.dumps(out, indent=1))
        print(json.dumps(out, indent=1))
        return
    names = args.models.split(",")
    models = {n: cellvit() if n == "cellvit" else hovernext(n) for n in names}
    if args.set == "lizard":
        wanted = {n for n, s in split.items() if n.startswith("glas") or s == "1"}
        if args.limit:
            wanted = set(sorted(wanted)[: args.limit])
        collect(
            models, lizard_samples(wanted), WORK / f"lizard{'-smoke' if args.limit else ''}.json"
        )
    else:
        samples = pannuke_samples(args.stride)
        if args.limit:
            samples = (s for i, s in enumerate(samples) if i < args.limit)
        collect(models, samples, WORK / f"pannuke{'-smoke' if args.limit else ''}.json")


if __name__ == "__main__":
    main()
