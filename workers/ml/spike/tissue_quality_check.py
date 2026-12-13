import argparse
import json
import sys
import time
import zipfile
from io import BytesIO
from pathlib import Path

import numpy as np
import torch
from PIL import Image

ROOT = Path.home() / ".cache" / "parfocal" / "proto-217"
WEIGHTS = ROOT / "weights"
DEVICE = "mps" if torch.backends.mps.is_available() else "cpu"

KATHER_CLASSES = ["BACK", "NORM", "DEB", "TUM", "ADI", "MUC", "MUS", "STR", "LYM"]

BCSS_CLASSES = ["tumour", "stroma", "inflammatory", "necrosis", "other"]
TIGER_TO_BCSS = {1: 0, 2: 1, 3: 0, 4: 4, 5: 3, 6: 2, 7: 4}

GRANDQC_CLASSES = {
    1: "tissue",
    2: "fold",
    3: "dark spot or foreign object",
    4: "pen marking",
    5: "edge or air bubble",
    6: "out of focus",
    7: "background",
}


def confusion(truth, pred, n):
    keep = truth >= 0
    return np.bincount(n * truth[keep] + pred[keep], minlength=n * n).reshape(n, n)


def dice_per_class(cm):
    tp = np.diag(cm).astype(float)
    fp = cm.sum(0) - tp
    fn = cm.sum(1) - tp
    denom = 2 * tp + fp + fn
    return np.where(denom > 0, 2 * tp / np.maximum(denom, 1), np.nan)


def kather(args):
    from tiatoolbox.models.architecture.vanilla import CNNModel

    archive = zipfile.ZipFile(ROOT / "data" / "crc7k" / "CRC-VAL-HE-7K.zip")
    names = sorted(n for n in archive.namelist() if n.lower().endswith(".tif"))
    labels = np.array([KATHER_CLASSES.index(n.split("/")[-2]) for n in names])
    report = {"dataset": "CRC-VAL-HE-7K", "patches": len(names), "models": {}}
    for backbone in args.backbones:
        model = CNNModel(backbone=backbone, num_classes=9)
        model.load_state_dict(
            torch.load(WEIGHTS / f"{backbone}-kather100k.pth", map_location="cpu")
        )
        model.eval().to(DEVICE)
        preds = []
        started = time.perf_counter()
        for start in range(0, len(names), args.batch):
            batch = np.stack(
                [
                    np.asarray(Image.open(BytesIO(archive.read(n))).convert("RGB"))
                    for n in names[start : start + args.batch]
                ]
            )
            out = CNNModel.infer_batch(
                model, torch.from_numpy(batch.astype(np.float32) / 255.0), device=DEVICE
            )
            preds.append(np.argmax(out, axis=1))
        seconds = time.perf_counter() - started
        pred = np.concatenate(preds)
        cm = confusion(labels, pred, 9)
        recall = np.diag(cm) / cm.sum(1)
        f1 = dice_per_class(cm)
        report["models"][f"{backbone}-kather100k"] = {
            "accuracy": round(float(np.trace(cm) / cm.sum()), 4),
            "balanced_accuracy": round(float(np.mean(recall)), 4),
            "macro_f1": round(float(np.nanmean(f1)), 4),
            "recall": {c: round(float(r), 4) for c, r in zip(KATHER_CLASSES, recall, strict=True)},
            "f1": {c: round(float(v), 4) for c, v in zip(KATHER_CLASSES, f1, strict=True)},
            "seconds": round(seconds, 1),
            "confusion": cm.tolist(),
        }
        print(backbone, report["models"][f"{backbone}-kather100k"]["accuracy"], file=sys.stderr)
    return report


def bcss_logits(model, image):
    h, w = image.shape[:2]
    inner, outer = 512, 1024
    margin = (outer - inner) // 2
    rows = -(-h // inner)
    cols = -(-w // inner)
    padded = np.pad(
        image,
        ((margin, rows * inner - h + margin), (margin, cols * inner - w + margin), (0, 0)),
        mode="reflect",
    )
    probs = np.zeros((rows * inner, cols * inner, 5), dtype=np.float32)
    spots = [(r, c) for r in range(rows) for c in range(cols)]
    for start in range(0, len(spots), 2):
        chunk = spots[start : start + 2]
        batch = np.stack(
            [padded[r * inner : r * inner + outer, c * inner : c * inner + outer] for r, c in chunk]
        )
        out = model.infer_batch(model, torch.from_numpy(batch), device=DEVICE)
        for (r, c), tile in zip(chunk, out, strict=True):
            probs[r * inner : (r + 1) * inner, c * inner : (c + 1) * inner] = tile
    return probs[:h, :w]


def bcss(args):
    from tiatoolbox.models.architecture.unet import UNetModel

    model = UNetModel(
        num_input_channels=3, num_output_channels=5, encoder="resnet50", decoder_block=[3, 3]
    )
    model.load_state_dict(torch.load(WEIGHTS / "fcn_resnet50_unet-bcss.pth", map_location="cpu"))
    model.eval().to(DEVICE)
    lut = np.full(256, -1, dtype=np.int64)
    for tiger, ours in TIGER_TO_BCSS.items():
        lut[tiger] = ours
    images = sorted((ROOT / "data" / args.tiger / "images").glob("*.png"))
    if args.limit:
        images = images[: args.limit]
    cm = np.zeros((5, 5), dtype=np.int64)
    per_centre = {}
    started = time.perf_counter()
    for path in images:
        mask_path = ROOT / "data" / args.tiger / "masks" / path.name
        rgb = np.asarray(Image.open(path).convert("RGB"))
        truth = lut[np.asarray(Image.open(mask_path))]
        up = np.asarray(
            Image.fromarray(rgb).resize(
                (rgb.shape[1] * 2, rgb.shape[0] * 2), Image.Resampling.BICUBIC
            )
        )
        probs = bcss_logits(model, up)
        pred = np.argmax(probs, axis=2)[::2, ::2]
        one = confusion(truth.ravel(), pred.ravel(), 5)
        cm += one
        centre = (
            "TCGA"
            if path.name.startswith("TCGA")
            else ("JB" if path.name.startswith("TC_") else "RUMC")
        )
        per_centre.setdefault(centre, np.zeros((5, 5), dtype=np.int64))
        per_centre[centre] += one
    seconds = time.perf_counter() - started
    grouped = np.zeros((3, 3), dtype=np.int64)
    groups = [0, 1, 1, 2, 2]
    for t in range(5):
        for p in range(5):
            grouped[groups[t], groups[p]] += cm[t, p]
    dice = dice_per_class(cm)
    return {
        "dataset": f"TIGER WSIROIs tissue-cells in {args.tiger}",
        "rois": len(images),
        "labelled_pixels": int(cm.sum()),
        "pixel_accuracy": round(float(np.trace(cm) / cm.sum()), 4),
        "dice": {c: round(float(d), 4) for c, d in zip(BCSS_CLASSES, dice, strict=True)},
        "dice_grouped": {
            c: round(float(d), 4)
            for c, d in zip(
                ["tumour", "stroma with inflammatory", "necrosis and other"],
                dice_per_class(grouped),
                strict=True,
            )
        },
        "truth_share": {
            c: round(float(s), 4) for c, s in zip(BCSS_CLASSES, cm.sum(1) / cm.sum(), strict=True)
        },
        "pred_share": {
            c: round(float(s), 4) for c, s in zip(BCSS_CLASSES, cm.sum(0) / cm.sum(), strict=True)
        },
        "per_centre": {
            k: {
                "pixel_accuracy": round(float(np.trace(v) / v.sum()), 4),
                "dice": {
                    c: round(float(d), 4)
                    for c, d in zip(BCSS_CLASSES, dice_per_class(v), strict=True)
                },
            }
            for k, v in per_centre.items()
        },
        "seconds": round(seconds, 1),
        "confusion": cm.tolist(),
    }


def grandqc_model():
    import segmentation_models_pytorch as smp

    model = torch.load(WEIGHTS / "GrandQC_MPP15.pth", map_location="cpu", weights_only=False)
    model.eval().to(DEVICE)
    return model, smp.encoders.get_preprocessing_fn("timm-efficientnet-b0", "imagenet")


def grandqc(args):
    model, prep = grandqc_model()
    base = ROOT / "data" / "grandqc" / "x" / "MPP15"
    pairs = []
    for organ in sorted(p for p in base.iterdir() if p.is_dir()):
        for image in sorted(organ.rglob("*.jpg")):
            mask = image.with_suffix(".png")
            if mask.exists():
                pairs.append((organ.name, image, mask))
    if args.limit:
        pairs = pairs[:: max(1, len(pairs) // args.limit)][: args.limit]
    cm = np.zeros((8, 8), dtype=np.int64)
    per_organ = {}
    tile_truth = []
    tile_pred = []
    sizes = set()
    started = time.perf_counter()
    for organ, image, mask in pairs:
        rgb = np.asarray(Image.open(image).convert("RGB"))
        truth = np.asarray(Image.open(mask)).astype(np.int64)
        if truth.ndim == 3:
            truth = truth[..., 0]
        sizes.add(rgb.shape[:2])
        pred = grandqc_predict(model, prep, rgb)
        truth = np.where(truth == 0, -1, truth)
        one = confusion(truth.ravel(), pred.ravel(), 8)
        cm += one
        per_organ.setdefault(organ, np.zeros((8, 8), dtype=np.int64))
        per_organ[organ] += one
        labelled = truth >= 0
        tile_truth.append(
            [float(np.mean(truth[labelled] == k)) if labelled.any() else 0.0 for k in range(2, 7)]
        )
        tile_pred.append(
            [float(np.mean(pred[labelled] == k)) if labelled.any() else 0.0 for k in range(2, 7)]
        )
    seconds = time.perf_counter() - started
    dice = dice_per_class(cm)[1:]
    artefact = np.zeros((2, 2), dtype=np.int64)
    for t in range(1, 8):
        for p in range(1, 8):
            artefact[int(2 <= t <= 6), int(2 <= p <= 6)] += cm[t, p]
    tile_truth = np.array(tile_truth)
    tile_pred = np.array(tile_pred)
    tile_level = {}
    for i, k in enumerate(range(2, 7)):
        has = tile_truth[:, i] >= 0.01
        said = tile_pred[:, i] >= 0.01
        tile_level[GRANDQC_CLASSES[k]] = {
            "tiles_with_it": int(has.sum()),
            "sensitivity": round(float((has & said).sum() / max(has.sum(), 1)), 4),
            "specificity": round(float((~has & ~said).sum() / max((~has).sum(), 1)), 4),
        }
    return {
        "dataset": "GrandQC test set MPP15",
        "tiles": len(pairs),
        "tile_sizes": sorted(sizes)[:5],
        "labelled_pixels": int(cm[1:, :].sum()),
        "pixel_accuracy": round(float(np.trace(cm[1:, 1:]) / cm[1:, :].sum()), 4),
        "dice": {
            GRANDQC_CLASSES[k]: round(float(d), 4) for k, d in zip(range(1, 8), dice, strict=True)
        },
        "dice_any_artefact": round(float(dice_per_class(artefact)[1]), 4),
        "macro_dice_artefacts": round(float(np.nanmean(dice[1:6])), 4),
        "truth_share": {
            GRANDQC_CLASSES[k]: round(float(cm[k].sum() / cm[1:].sum()), 4) for k in range(1, 8)
        },
        "tile_level_at_1_percent": tile_level,
        "per_organ": {
            o: {
                "dice": {
                    GRANDQC_CLASSES[k]: round(float(d), 4)
                    for k, d in zip(range(1, 8), dice_per_class(v)[1:], strict=True)
                }
            }
            for o, v in per_organ.items()
        },
        "seconds": round(seconds, 1),
        "confusion": cm.tolist(),
    }


def grandqc_predict(model, prep, rgb):
    h, w = rgb.shape[:2]
    size = 512
    rows = -(-h // size)
    cols = -(-w // size)
    padded = np.pad(rgb, ((0, rows * size - h), (0, cols * size - w), (0, 0)), constant_values=255)
    out = np.zeros((rows * size, cols * size), dtype=np.int64)
    for r in range(rows):
        for c in range(cols):
            tile = padded[r * size : (r + 1) * size, c * size : (c + 1) * size]
            x = (
                torch.from_numpy(prep(tile).transpose(2, 0, 1).astype("float32"))
                .unsqueeze(0)
                .to(DEVICE)
            )
            with torch.inference_mode():
                logits = model(x)
            out[r * size : (r + 1) * size, c * size : (c + 1) * size] = (
                logits.argmax(1)[0].cpu().numpy()
            )
    return out[:h, :w]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("check", choices=["kather", "bcss", "grandqc"])
    parser.add_argument("--backbones", nargs="+", default=["resnet18", "resnet50"])
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--tiger", default="tiger")
    parser.add_argument("--out")
    args = parser.parse_args()
    report = {"kather": kather, "bcss": bcss, "grandqc": grandqc}[args.check](args)
    report["device"] = DEVICE
    report["torch"] = torch.__version__
    text = json.dumps(report, indent=1)
    if args.out:
        Path(args.out).write_text(text)
    print(text[:3000])


if __name__ == "__main__":
    main()
