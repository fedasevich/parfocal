import argparse
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from parfocal_ml.instanseg_detector import OnnxInstanSeg

SIDE = 512
WHITE = 240.0
HEMATOXYLIN = np.array([0.650, 0.704, 0.286])
DAB = np.array([0.268, 0.570, 0.776])
BROWNEST = 0.15
MODEL_DIR = Path.home() / ".cache/parfocal/models/instanseg/v0.1.1"


def unmixer(hematoxylin=HEMATOXYLIN, dab=DAB):
    h = hematoxylin / np.linalg.norm(hematoxylin)
    d = dab / np.linalg.norm(dab)
    rest = np.cross(h, d)
    return np.linalg.inv(np.stack([h, d, rest / np.linalg.norm(rest)]))


UNMIX = unmixer()


def density(rgb):
    return -np.log10(np.clip(rgb.astype(np.float64), 1, None) / WHITE)


def truth_of(segmentation):
    red, green, blue = (segmentation[..., c].astype(int) for c in range(3))
    positive = (red > 128) & (green < 128) & (blue < 128)
    negative = (blue > 128) & (red < 128) & (green < 128)
    inside, count = ndimage.label(positive | negative)
    ids = np.arange(1, count + 1)
    if count == 0:
        return inside, np.zeros(0, bool)
    kept = ndimage.sum_labels(np.ones_like(inside), inside, ids) >= 20
    remap = np.zeros(count + 1, int)
    remap[1:][kept] = np.arange(1, kept.sum() + 1)
    share = ndimage.mean(positive, inside, ids)[kept]
    return remap[inside], share > 0.5


def features(rgb, labels, count):
    ids = np.arange(1, count + 1)
    if count == 0:
        return {name: np.zeros(0) for name in ("mean", "p85", "brownest", "blue")}
    od = density(rgb)
    mean = np.stack([ndimage.mean(od[..., c], labels, ids) for c in range(3)], 1)
    dab = (od @ UNMIX)[..., 1]
    p85 = ndimage.labeled_comprehension(
        dab, labels, ids, lambda v: float(np.percentile(v, 85)), float, 0
    )

    def top(index):
        rows, columns = index
        values = dab[rows, columns]
        take = max(1, round(len(values) * BROWNEST))
        chosen = np.argpartition(-values, take - 1)[:take]
        return od[rows[chosen], columns[chosen]].mean(0)

    slices = ndimage.find_objects(labels)
    tops = []
    slices += [None] * (count - len(slices))
    for label, box in enumerate(slices, 1):
        if box is None:
            tops.append(np.full(3, np.nan))
            continue
        rows, columns = np.nonzero(labels[box] == label)
        tops.append(top((rows + box[0].start, columns + box[1].start)))
    return {
        "mean": (mean @ UNMIX)[:, 1],
        "p85": p85,
        "brownest": (np.array(tops) @ UNMIX)[:, 1],
        "blue": (mean @ UNMIX)[:, 0],
    }


def halved(image, nearest=False):
    how = Image.Resampling.NEAREST if nearest else Image.Resampling.BILINEAR
    return np.asarray(Image.fromarray(image).resize((SIDE // 2, SIDE // 2), how))


def one(path):
    sheet = np.asarray(Image.open(path).convert("RGB"))
    rgb, segmentation = sheet[:, :SIDE], sheet[:, -SIDE:]
    truth, positive = truth_of(segmentation)
    count = len(positive)
    small = halved(rgb)
    small_truth = halved(truth.astype(np.int32), nearest=True)
    model = OnnxInstanSeg(MODEL_DIR, ["CPUExecutionProvider"])
    known, packed = np.unique(model.segment(small).labels, return_inverse=True)
    found = packed.reshape(small.shape[:2]) + (0 if known[0] == 0 else 1)
    number = int(found.max())
    full = np.asarray(
        Image.fromarray(found.astype(np.int32)).resize((SIDE, SIDE), Image.Resampling.NEAREST)
    )
    centres = np.array(ndimage.center_of_mass(truth > 0, truth, np.arange(1, count + 1))).reshape(
        -1, 2
    )
    hit = full[centres[:, 0].astype(int), centres[:, 1].astype(int)] if count else np.zeros(0, int)
    grown = ndimage.grey_dilation(truth, size=3)
    pairs = np.zeros((count + 1, number + 1), int)
    np.add.at(pairs, (grown.ravel(), full.ravel()), 1)
    unions = pairs.sum(1, keepdims=True) + pairs.sum(0, keepdims=True) - pairs
    overlap = (
        (pairs / np.maximum(unions, 1))[1:, 1:].max(1) if number and count else np.zeros(count)
    )
    truth_share = (
        pairs[1:, 1:].max(0) / np.maximum(pairs[:, 1:].sum(0), 1) if count else np.zeros(number)
    )
    owner = pairs[1:, 1:].argmax(0) if count and number else np.zeros(number, int)
    return {
        "name": path.stem,
        "positive": positive,
        "truth_full": features(rgb, truth, count),
        "truth_half": features(small, small_truth, count),
        "found_half": features(small, found, number),
        "hit": hit > 0,
        "overlap": overlap,
        "found_truth": np.where(truth_share > 0.3, positive[owner] if count else 0, -1).astype(int),
    }


def auc(score, truth):
    score, truth = np.nan_to_num(score), truth.astype(bool)
    order = np.argsort(score, kind="stable")
    ranks = np.empty(len(score))
    ranks[order] = np.arange(1, len(score) + 1)
    p, n = truth.sum(), (~truth).sum()
    return float((ranks[truth].sum() - p * (p + 1) / 2) / (p * n))


def best_cutoff(score, truth):
    grid = np.linspace(-0.05, 0.8, 171)
    balanced = [((score >= c)[truth].mean() + (score < c)[~truth].mean()) / 2 for c in grid]
    return float(grid[int(np.argmax(balanced))])


def joined(rows, part, name):
    return np.concatenate([row[part][name] for row in rows])


def report(rows, cutoffs=None):
    truth = np.concatenate([row["positive"] for row in rows])
    out = {"images": len(rows), "nuclei": len(truth), "positive": int(truth.sum()), "auc": {}}
    chosen = {}
    for part in ("truth_full", "truth_half"):
        for name in ("mean", "p85", "brownest"):
            score = np.nan_to_num(joined(rows, part, name))
            out["auc"][f"{part}.{name}"] = round(auc(score, truth), 4)
            if part == "truth_half":
                chosen[name] = best_cutoff(score, truth)
    hit = np.concatenate([row["hit"] for row in rows])
    overlap = np.concatenate([row["overlap"] for row in rows])
    out["found"] = {
        "positive by centre": round(float(hit[truth].mean()), 4),
        "negative by centre": round(float(hit[~truth].mean()), 4),
        "positive at half overlap": round(float((overlap >= 0.5)[truth].mean()), 4),
        "negative at half overlap": round(float((overlap >= 0.5)[~truth].mean()), 4),
    }
    matched = np.concatenate([row["found_truth"] for row in rows])
    out["found cells without a truth nucleus"] = round(float((matched < 0).mean()), 4)
    used = cutoffs or chosen
    out["cutoffs"] = {name: round(value, 3) for name, value in used.items()}
    out["share"] = {}
    real = np.array([row["positive"].mean() if len(row["positive"]) else np.nan for row in rows])
    for name, cutoff in used.items():
        mine = np.array(
            [
                (row["found_half"][name] >= cutoff).mean()
                if len(row["found_half"][name])
                else np.nan
                for row in rows
            ]
        )
        error = mine - real
        error = error[~np.isnan(error)]
        score = np.nan_to_num(joined(rows, "truth_half", name))
        out["share"][name] = {
            "pooled found": round(float((joined(rows, "found_half", name) >= cutoff).mean()), 4),
            "pooled truth": round(float(truth.mean()), 4),
            "mean difference per image": round(float(error.mean()), 4),
            "mean absolute difference per image": round(float(np.abs(error).mean()), 4),
            "worst": round(float(np.abs(error).max()), 4),
            "sensitivity": round(float((score >= cutoff)[truth].mean()), 4),
            "specificity": round(float((score < cutoff)[~truth].mean()), 4),
        }
    return out, chosen


def fewest_wrong(score, truth):
    grid = np.linspace(-0.05, 0.8, 171)
    return float(grid[int(np.argmin([((score >= c) != truth).sum() for c in grid]))])


GROUPS = {
    "image": lambda name: name,
    "field": lambda name: "_".join(name.split("_")[:3]),
    "tissue": lambda name: name.split("_")[0],
    "all": lambda name: "all",
}


def by_group(rows, key, band=0.03):
    groups = {}
    for row in rows:
        groups.setdefault(key(row["name"]), []).append(row)
    errors, cutoffs, inside = [], [], []
    for members in groups.values():
        truth = np.concatenate([row["positive"] for row in members])
        found = joined(members, "found_half", "mean")
        found = found[~np.isnan(found)]
        if len(truth) < 20 or not len(found):
            continue
        cutoff = fewest_wrong(np.nan_to_num(joined(members, "truth_half", "mean")), truth)
        errors.append((found >= cutoff).mean() - truth.mean())
        cutoffs.append(cutoff)
        low, high = (found >= cutoff + band).mean(), (found >= cutoff - band).mean()
        inside.append(low <= truth.mean() <= high)
    return {
        "groups": len(errors),
        "mean difference": round(float(np.mean(errors)), 4),
        "mean absolute difference": round(float(np.mean(np.abs(errors))), 4),
        "95th percentile": round(float(np.percentile(np.abs(errors), 95)), 4),
        "cutoffs 5, 50, 95": np.percentile(cutoffs, [5, 50, 95]).round(3).tolist(),
        "truth inside the undefined range": round(float(np.mean(inside)), 3),
    }


def run(folder, limit):
    paths = sorted(folder.rglob("*.png"))[:limit]
    with ProcessPoolExecutor(6) as pool:
        return list(pool.map(one, paths))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--choose-on", type=Path, required=True)
    parser.add_argument("--test-on", type=Path)
    parser.add_argument("--limit", type=int)
    parser.add_argument("--out", type=Path)
    arguments = parser.parse_args()
    first, cutoffs = report(run(arguments.choose_on, arguments.limit))
    result = {"validation": first}
    if arguments.test_on:
        rows = run(arguments.test_on, arguments.limit)
        result["test"] = report(rows, cutoffs)[0]
        result["own cutoff per"] = {name: by_group(rows, key) for name, key in GROUPS.items()}
    print(json.dumps(result, indent=1))
    if arguments.out:
        arguments.out.write_text(json.dumps(result, indent=1))
