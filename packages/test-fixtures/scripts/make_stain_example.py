import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image
from scipy import ndimage

from parfocal_ml.instanseg_detector import OnnxInstanSeg, outlines_of

FOLDER = Path(__file__).parents[1] / "stain-example"
NAME = "Ki67-fields.tiff"
SOURCE = "https://doi.org/10.5281/zenodo.4751737"
MPP = 0.25
FIELD = 512
GAP = 64
ACROSS = 6
GLASS = 243
MOST_POINTS = 16
HEMATOXYLIN = (0.65, 0.704, 0.286)
DAB = (0.268, 0.57, 0.776)


def brown_of(pixels):
    stains = np.array([HEMATOXYLIN, DAB])
    stains /= np.linalg.norm(stains, axis=1, keepdims=True)
    density = -np.log10(np.clip(pixels.astype(np.float64), 1, None) / GLASS)
    return (density @ np.linalg.pinv(stains))[..., 1]


def field_of(path):
    sheet = np.asarray(Image.open(path).convert("RGB"))
    pixels, marked = sheet[:, :FIELD], sheet[:, -FIELD:].astype(int)
    positive = (marked[..., 0] > 128) & (marked[..., 1] < 128) & (marked[..., 2] < 128)
    negative = (marked[..., 2] > 128) & (marked[..., 0] < 128) & (marked[..., 1] < 128)
    inside, count = ndimage.label(positive | negative)
    ids = np.arange(1, count + 1)
    if count == 0:
        return None
    sizes = ndimage.sum_labels(np.ones_like(inside), inside, ids)
    share = ndimage.mean(positive, inside, ids)[sizes >= 20] > 0.5
    brown = ndimage.mean(brown_of(pixels), inside, ids)[sizes >= 20]
    if not 40 <= len(share) <= 170 or not 0.05 <= share.mean() <= 0.7:
        return None
    clear = brown[share].min(initial=1) > 0 and brown[share].mean() - brown[~share].mean() > 0.25
    return (path.stem, pixels, int(share.sum()), int((~share).sum())) if clear else None


def chosen(folder):
    mixed = {hashlib.sha256(path.stem.encode()).digest(): path for path in folder.rglob("*.png")}
    found = []
    for _, path in sorted(mixed.items()):
        field = field_of(path)
        if field is not None:
            found.append(field)
        if len(found) == ACROSS**2:
            return found
    raise SystemExit(f"Only {len(found)} clear fields")


def write_slide(path, image, mpp):
    per_centimetre = 10_000 / mpp
    levels = [image]
    while levels[-1].shape[0] > 512:
        last = levels[-1].astype(np.uint16)
        pooled = (last[::2, ::2] + last[1::2, ::2] + last[::2, 1::2] + last[1::2, 1::2] + 2) // 4
        levels.append(pooled.astype(np.uint8))
    with tifffile.TiffWriter(path) as tiff:
        for index, level in enumerate(levels):
            scale = per_centimetre / 2**index
            tiff.write(
                level,
                photometric="rgb",
                tile=(256, 256),
                compression="jpeg",
                compressionargs={"level": 85},
                resolution=(scale, scale),
                resolutionunit="CENTIMETER",
                subfiletype=0 if index == 0 else 1,
                metadata=None,
                description=f"36 fields of DeepLIIF, {SOURCE}, CC BY 4.0" if index == 0 else None,
            )


def nuclei_of(pixels, model, x, y):
    half = np.asarray(
        Image.fromarray(pixels).resize((FIELD // 2, FIELD // 2), Image.Resampling.BILINEAR)
    )
    return [
        (np.clip(np.rint(outline.ring * 2), 0, FIELD) + np.array([x, y]), outline.confidence)
        for outline in outlines_of(model.segment(half))
        if len(outline.ring) > 3
    ]


def feature(number, ring, confidence):
    kept = ring[:: max(1, -(-len(ring) // MOST_POINTS))]
    points = [[int(x), int(y)] for x, y in kept]
    return {
        "type": "Feature",
        "id": number,
        "geometry": {"type": "Polygon", "coordinates": [[*points, points[0]]]},
        "properties": {
            "objectType": "cell",
            "classification": {"name": "Nucleus"},
            "score": round(float(confidence), 2),
        },
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("fields", type=Path)
    parser.add_argument("models", type=Path)
    given = parser.parse_args()
    fields = chosen(given.fields)
    side = -(-(ACROSS * (FIELD + GAP) + GAP) // 512) * 512
    image = np.full((side, side, 3), GLASS, np.uint8)
    model = OnnxInstanSeg(given.models, ["CPUExecutionProvider"])
    nuclei = []
    for index, (_, pixels, _, _) in enumerate(fields):
        x = GAP + index % ACROSS * (FIELD + GAP)
        y = GAP + index // ACROSS * (FIELD + GAP)
        image[y : y + FIELD, x : x + FIELD] = pixels
        nuclei += nuclei_of(pixels, model, x, y)
    folder = FOLDER / "ki67-fields-tiff"
    folder.mkdir(parents=True, exist_ok=True)
    write_slide(FOLDER / NAME, image, MPP)
    features = [
        feature(number, ring, confidence)
        for number, (ring, confidence) in enumerate(nuclei, start=1)
    ]
    (folder / "cells.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":"))
    )
    positive = sum(field[2] for field in fields)
    negative = sum(field[3] for field in fields)
    run = {
        "source": SOURCE,
        "license": "CC BY 4.0",
        "fields": [field[0] for field in fields],
        "mpp": MPP,
        "side": side,
        "cells": len(features),
        "marked_positive": positive,
        "marked_negative": negative,
        "marked_share": round(positive / (positive + negative), 4),
        "sha256": hashlib.sha256((FOLDER / NAME).read_bytes()).hexdigest(),
    }
    (folder / "run.json").write_text(json.dumps(run, indent=2) + "\n")
    print(json.dumps({key: value for key, value in run.items() if key != "fields"}))


if __name__ == "__main__":
    main()
