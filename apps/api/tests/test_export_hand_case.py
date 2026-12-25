import csv
import io
import json
import re
import uuid
import zipfile
from collections import Counter
from html import unescape
from typing import Any

import numpy as np
import pytest
import tifffile
from db_support import ApiAs
from hand_case_support import HandCase, answered, good, hand_case
from PIL import Image
from shapely.geometry import shape
from test_evaluation_exports import docx_text_of, text_of
from workspace_support import owner

from parfocal_api.training_exports import Manifest
from parfocal_ingest.patch_export import PatchWriter, source_of

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

type Expected = dict[str, tuple[str, tuple[float, float, float, float], float]]

FINAL: Expected = {
    "T1": ("Tumor", (0, 0, 100, 100), 625),
    "T2": ("=Stroma", (200, 0, 300, 100), 625),
    "T3": ("Tumor", (400, 0, 450, 100), 312.5),
    "T5": ("Tumor", (0, 200, 200, 300), 1250),
    "T7": ("=Stroma", (300, 200, 500, 300), 1250),
    "T8": ("Tumor", (600, 200, 700, 300), 625),
    "T9+": ("=Stroma", (800, 200, 850, 300), 312.5),
}
OTHER_SLIDE: Expected = {"T1": ("=Stroma", (10, 20, 60, 120), 1250)}
FIRST_LAYER: Expected = {
    "T1": FINAL["T1"],
    "T2": FINAL["T2"],
    "T3": ("Tumor", (400, 0, 500, 100), 625),
    "T5": FINAL["T5"],
    "T7a": ("=Stroma", (300, 200, 400, 300), 625),
    "T7b": ("=Stroma", (400, 200, 500, 300), 625),
    "T8": FINAL["T8"],
    "T9+": FINAL["T9+"],
}


@pytest.fixture
def case(api: ApiAs, database: str) -> HandCase:
    made = hand_case(api, database)
    answered(api, made)
    good(api(made.here.people["owner"]).post(f"/api/review-tasks/{made.here.task}/sign-off"))
    return made


def read(items: list[tuple[str, str | None, dict[str, Any]]], mpp: float) -> dict[str, Any]:
    assert len({name for name, _, _ in items}) == len(items)
    found = {name: (label, shape(geometry)) for name, label, geometry in items}
    return {
        name: (label, area.bounds, area.area * mpp * mpp) for name, (label, area) in found.items()
    }


def features(collection: dict[str, Any], mpp: float) -> dict[str, Any]:
    return read(
        [
            (
                item["properties"]["parfocal"]["id"],
                item["properties"].get("classification", {}).get("name"),
                item["geometry"],
            )
            for item in collection["features"]
        ],
        mpp,
    )


def objects(layer: dict[str, Any], mpp: float) -> dict[str, Any]:
    return read(
        [(item["source_id"], item.get("class"), item["geometry"]) for item in layer["objects"]], mpp
    )


def table(text: str) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(text)))


def test_the_consensus_files_match_the_hand_values(api: ApiAs, case: HandCase) -> None:
    head = api(case.here.people["owner"])
    for part, mpp, expected in ((case.here, 0.25, FINAL), (case.there, 0.5, OTHER_SLIDE)):
        url = f"{part.base}/export"
        assert features(good(head.get(url, params={"consensus": True})).json(), mpp) == expected
        native = good(head.get(url, params={"consensus": True, "format": "parfocal"})).json()
        assert objects(native, mpp) == expected
        rows = table(good(head.get(url, params={"consensus": True, "format": "csv"})).text)
        assert {row["object_id"]: row["final_class"].lstrip("'") for row in rows} == {
            name: label for name, (label, _, _) in expected.items()
        }
        assert not any(value.startswith("=") for row in rows for value in row.values())
    changed = {
        row["object_id"]: (row["model_class"], row["changed"])
        for row in table(
            good(
                head.get(f"{case.here.base}/export", params={"consensus": True, "format": "csv"})
            ).text
        )
    }
    assert changed["T2"] == ("Tumor", "retyped")
    assert changed["T3"] == ("Tumor", "reshaped")


def test_the_task_files_keep_two_slides_apart(api: ApiAs, case: HandCase) -> None:
    head = api(case.here.people["owner"])
    exports = f"/api/review-tasks/{case.here.task}/evaluation/exports"
    collection = good(head.get(f"{exports}/annotations.geojson")).json()
    ids = [item["id"] for item in collection["features"]]
    assert len(set(ids)) == len(ids) == len(FINAL) + len(OTHER_SLIDE)
    for part, mpp, expected in ((case.here, 0.25, FINAL), (case.there, 0.5, OTHER_SLIDE)):
        mine = [
            item
            for item in collection["features"]
            if item["properties"]["parfocal"]["slide_id"] == str(part.slide)
        ]
        assert features({"features": mine}, mpp) == expected
    layers = good(head.get(f"{exports}/annotations.json")).json()["slides"]
    read_back = [objects(layer, 0.25) for layer in layers]
    assert sorted(map(len, read_back)) == [len(OTHER_SLIDE), len(FINAL)]
    rows = table(good(head.get(f"{exports}/objects.csv")).text)
    assert len(rows) == 10
    assert not any(value.startswith("=") for row in rows for value in row.values())
    counted = {
        (row["slide_id"], row["object_id"].rsplit("/", 1)[-1]): (
            row["agree"],
            row["disagree"],
            row["consensus"],
        )
        for row in rows
    }
    assert counted[(str(case.here.slide), "T8")] == ("1", "2", "agree")
    assert counted[(str(case.here.slide), "T4")] == ("0", "3", "disagree")
    assert len(table(good(head.get(f"{exports}/decisions.csv")).text)) == 27


def test_a_reviewed_layer_holds_the_split_the_merge_and_the_changed_type(
    api: ApiAs, case: HandCase
) -> None:
    first = api(case.here.people["first"])
    url = f"{case.here.base}/export"
    assert features(good(first.get(url)).json(), 0.25) == FIRST_LAYER
    native = good(first.get(url, params={"format": "parfocal"})).json()
    assert objects(native, 0.25) == FIRST_LAYER
    slide_url = f"/api/slides/{case.here.slide}/export"
    run = good(first.get(slide_url, params={"result_set_id": str(case.here.result_set)})).json()
    names = {name: label for name, (label, _, _) in features(run, 0.25).items()}
    assert (names["T1"], names["T7"]) == ("Tumor", "=Stroma")


def test_the_dataset_and_its_masks_hold_the_hand_values(
    api: ApiAs, case: HandCase, tmp_path: Any
) -> None:
    head = api(case.here.people["owner"])
    task = f"/api/review-tasks/{case.here.task}"
    version = good(head.post(f"{task}/dataset-versions", json={}), 201).json()
    layer = version["counts"]["final_layer"]["counts"]
    assert {name: count for name, count in layer.items() if count} == {
        "confirmed": 4,
        "edited": 3,
        "rejected": 1,
        "added": 1,
        "merged": 1,
    }
    content = good(head.get(f"{task}/dataset-versions/1")).content
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        manifest = Manifest.model_validate_json(archive.read("manifest.json"))
        stored = {
            entry.slide_id: (entry, archive.read(entry.file.path)) for entry in manifest.slides
        }
    entry, geojson = stored[case.here.slide]
    assert features(json.loads(geojson), entry.mpp_x or 0) == FINAL
    other, other_geojson = stored[case.there.slide]
    assert features(json.loads(other_geojson), other.mpp_x or 0) == OTHER_SLIDE
    picture = tmp_path / "slide.tiff"
    pixels = np.full((768, 1024, 3), 200, dtype=np.uint8)
    tifffile.imwrite(picture, pixels, tile=(256, 256), photometric="rgb")
    source = source_of(uuid.UUID(str(case.here.slide)), picture, geojson)
    assert source is not None
    target = io.BytesIO()
    writer = PatchWriter(target, 0, 512)
    writer.add(source, entry.split)
    writer.finish(manifest.task, manifest.classes, manifest.dataset_version)
    painted = np.zeros((768, 1024), dtype=np.uint8)
    with zipfile.ZipFile(target) as archive:
        for row in table(archive.read("index.csv").decode()):
            mask = np.asarray(Image.open(io.BytesIO(archive.read(row["mask"]))))
            x, y = int(row["x"]), int(row["y"])
            painted[y : y + mask.shape[0], x : x + mask.shape[1]] = mask
    by_hand = np.zeros((768, 1024), dtype=np.uint8)
    for label, (left, top, right, bottom), _ in FINAL.values():
        by_hand[int(top) : int(bottom), int(left) : int(right)] = 1 if label == "Tumor" else 2
    assert np.array_equal(painted, by_hand)
    assert (int((painted == 1).sum()), int((painted == 2).sum())) == (45_000, 35_000)


NUMBER = re.compile(r"\d+(?:\.\d+)?")


LAYOUT = {
    "blocks": [
        {
            "kind": "headline-numbers",
            "title": "Numbers",
            "metrics": ["sensitivity", "precision", "f1", "dice", "kappa"],
        },
        {"kind": "reviewer-agreement", "title": "Agreement", "parts": ["regions"]},
    ],
    "format": {},
}


def test_the_printed_reports_and_the_shared_page_say_what_the_evaluation_says(
    api: ApiAs, database: str
) -> None:
    case = hand_case(api, database)
    answered(api, case)
    r = case.here
    owner(
        database,
        f"UPDATE review_tasks SET report_layout = '{json.dumps(LAYOUT)}' WHERE id = '{r.task}'",
    )
    head = api(r.people["owner"])
    task = f"/api/review-tasks/{r.task}"
    good(head.post(f"{task}/sign-off"))
    evaluation = good(head.get(f"{task}/evaluation")).json()
    overall = next(item for item in evaluation["overall"] if item["kind"] == "region")
    assert (overall["true_positives"], overall["false_positives"]) == (8, 1)
    assert (overall["false_negatives"], overall["undecided"]) == (1, 0)
    exports = f"{task}/evaluation/exports"
    web = unescape(
        re.sub(r"<style>.*?</style>|<[^>]+>", " ", good(head.get(f"{exports}/report.html")).text)
    )
    word = docx_text_of(good(head.get(f"{exports}/report.docx")).content)
    paper = text_of(good(head.get(f"{exports}/report.pdf")).content)
    for shown in (web, word, paper):
        printed = {float(found) for found in NUMBER.findall(shown)}
        dice = [found["value"] for found in evaluation["dice"].values()]
        for value in (
            overall["sensitivity"]["value"],
            overall["precision"]["value"],
            overall["f1"],
            sum(dice) / len(dice),
            evaluation["mean_kappa"],
            evaluation["fleiss_kappa"],
        ):
            assert round(value + 1e-9, 2) in printed, value
    counted = [
        Counter(NUMBER.findall(re.split(r"Checksum", shown)[0])) for shown in (web, word, paper)
    ]
    assert set(counted[0]) == set(counted[1])
    link = good(head.post(f"{task}/evaluation/links", json={}), 201).json()
    shared = good(head.get(f"/api/shared-reports/{link['token']}")).json()["evaluation"]
    assert shared["overall"] == evaluation["overall"]
    letters = {
        str(user): "ABC"[int(str(number)) - 1]
        for user, number in owner(
            database,
            "SELECT DISTINCT user_id, reviewer_number FROM review_assignments "
            f"WHERE task_id = '{r.task}'",
        )
    }
    assert {(p["first"], p["second"]): p["value"] for p in shared["kappa"]} == {
        tuple(sorted(f"Reviewer {letters[pair[side]]}" for side in ("first", "second"))): pair[
            "value"
        ]
        for pair in evaluation["kappa"]
    }
