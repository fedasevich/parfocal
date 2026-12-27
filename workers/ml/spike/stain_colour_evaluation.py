import argparse
import json
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from stain_evaluation import SIDE, density, truth_of

HEMATOXYLIN = np.array([0.65, 0.704, 0.286])
DAB = np.array([0.268, 0.57, 0.776])
CUTOFFS = (0.15, 0.2, 0.25, 0.3)
PICKS = 40
FEWEST_NUCLEI = 100


def nuclei_of(path):
    sheet = np.asarray(Image.open(path).convert("RGB"))
    labels, positive = truth_of(sheet[:, -SIDE:])
    if len(positive) == 0:
        return path.stem, np.zeros((0, 3)), positive
    od = density(sheet[:, :SIDE])
    ids = np.arange(1, len(positive) + 1)
    means = np.stack([ndimage.mean(od[..., channel], labels, ids) for channel in range(3)], 1)
    return path.stem, means, positive


def darkness(means, blue, brown):
    stains = np.stack([blue / np.linalg.norm(blue), brown / np.linalg.norm(brown)])
    return (means @ np.linalg.pinv(stains))[:, 1]


def picked(means, random):
    dark = darkness(means, HEMATOXYLIN, DAB)
    total = means.sum(1)
    brown = np.flatnonzero(dark >= np.quantile(dark, 0.95))
    pale = dark <= np.quantile(dark, 0.5)
    blue = np.flatnonzero(pale & (total >= np.median(total[pale])))
    return means[random.choice(blue)], means[random.choice(brown)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    given = parser.parse_args()
    fields = defaultdict(list)
    with ProcessPoolExecutor(6) as pool:
        for stem, means, positive in pool.map(
            nuclei_of, sorted(given.folder.rglob("*.png")), chunksize=8
        ):
            fields["_".join(stem.split("_")[:3])].append((means, positive))
    random = np.random.default_rng(7)
    errors = defaultdict(list)
    spread = defaultdict(list)
    used = 0
    for parts in fields.values():
        means = np.concatenate([part[0] for part in parts])
        truth = np.concatenate([part[1] for part in parts])
        if len(truth) < FEWEST_NUCLEI:
            continue
        used += 1
        usual = darkness(means, HEMATOXYLIN, DAB)
        choices = [darkness(means, *picked(means, random)) for _ in range(PICKS)]
        for cutoff in CUTOFFS:
            errors["usual", cutoff].append(100 * ((usual >= cutoff).mean() - truth.mean()))
            shares = [100 * (choice >= cutoff).mean() for choice in choices]
            errors["picked", cutoff].append(np.mean(np.abs(np.array(shares) - 100 * truth.mean())))
            spread[cutoff].append(np.std(shares))
    told = {
        "fields": used,
        "nuclei": sum(len(part[1]) for parts in fields.values() for part in parts),
    }
    for cutoff in CUTOFFS:
        told[str(cutoff)] = {
            "usual_mean_error": round(float(np.mean(np.abs(errors["usual", cutoff]))), 2),
            "picked_mean_error": round(float(np.mean(errors["picked", cutoff])), 2),
            "fields_better": int(
                np.sum(np.array(errors["picked", cutoff]) < np.abs(errors["usual", cutoff]))
            ),
            "spread_between_picks": round(float(np.mean(spread[cutoff])), 2),
        }
    print(json.dumps(told, indent=1))


if __name__ == "__main__":
    main()
