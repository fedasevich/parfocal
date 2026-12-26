import csv
import io
import json
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any, cast

import numpy as np
import pytest
import shapely
from chunk_support import ring
from db_support import ApiAs, api_as
from PIL import Image
from shapely.geometry.base import BaseGeometry
from storage_support import with_store
from test_result_set_downloads import GRID_HEIGHT, GRID_WIDTH, region_set
from test_result_sets import DRAFT, Lab, in_tenant, lab
from workspace_support import owner

from parfocal_api.class_colours import fallback_colour, rgb_of
from parfocal_api.result_sets import (
    MAX_CLASSES,
    ChunkRow,
    RegionRow,
    add_chunks,
    add_regions,
    finish,
)
from parfocal_api.tables import AnnotationKind, ResultObjectKind
from parfocal_api.training_exports import DatasetOrigin, Shape, qupath_feature
from parfocal_common.chunk_store import Cell, build_cells, write_cells
from parfocal_common.object_ids import Letter, ObjectId
from parfocal_common.result_store import ObjectResultStore
from parfocal_common.results_schema import validate
from parfocal_ingest.cell_import import scaled
from parfocal_ingest.import_checks import SlideFrame, heatmap_values
from parfocal_ingest.mask_import import RasterKind, mask_objects, raster_kind
from parfocal_ingest.patch_export import Painter, Tile, labelled_of
from parfocal_ingest.result_import import Parsed, read_checked
from parfocal_ingest.results import ObjectKind

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

HOLED = (
    "POLYGON((100 100,500 100,500 500,100 500,100 100),(200 200,200 300,300 300,300 200,200 200))"
)
PARTED = (
    "MULTIPOLYGON(((600 100,700 100,700 200,600 200,600 100)),((800 100,900 100,900 250,800 100)))"
)
ZONE = "POLYGON((0 0,1000 0,1000 800,0 800,0 0))"
FORMULA = "=2+3, žluč"
CLASSES = ["tumor", FORMULA]
SHOWN = ["Tumor", FORMULA]
FRAME = SlideFrame(1000, 800, 1, 0.25, 0.25)
RUN_AT = "2026-10-01T09:00:00+02:00"
CELLS = [
    Cell(1, tuple(ring(150, 150)), 0, 204, probs=[204, 51]),
    Cell(2, tuple(ring(650, 150)), 1, 1, probs=[3, 252]),
    Cell(3, (850.5, 120.25), 1, 255, probs=[0, 255]),
]
ROI = {"type": "Polygon", "coordinates": [[[0, 0], [50, 0], [50, 50], [0, 50], [0, 0]]]}

type Seen = tuple[str, str | None, int | None, tuple[int, ...] | None, BaseGeometry]


@dataclass(frozen=True)
class Stored:
    lab: Lab
    set_id: uuid.UUID
    heatmap: uuid.UUID


def stored_run(api: ApiAs, database: str, lb: Lab) -> uuid.UUID:
    made = api(lb.people["owner"]).post(
        lb.sets, json={**DRAFT, "classes": CLASSES, "produced_at": RUN_AT}
    )
    assert made.status_code == 201, made.text
    set_id = uuid.UUID(made.json()["id"])
    built = build_cells(lb.tenant_id, lb.slide, set_id, CELLS, len(CLASSES))
    entries = with_store(lambda store: write_cells(ObjectResultStore(store), built))

    async def rows(connection: Any) -> None:
        await add_regions(
            connection,
            set_id,
            [
                RegionRow(ResultObjectKind.REGION, 1, HOLED, 0, 230, [230, 25]),
                RegionRow(ResultObjectKind.REGION, 2, PARTED, 1, 128, [127, 128]),
                RegionRow(ResultObjectKind.ZONE, 1, ZONE),
            ],
        )
        await add_chunks(connection, set_id, [ChunkRow.of(entry) for entry in entries])
        await finish(connection, set_id)

    in_tenant(database, lb.tenant_id, rows)
    for drawn in (
        {"kind": "roi", "geometry": ROI},
        {"kind": "text", "geometry": {"type": "Point", "coordinates": [5, 5]}, "text": "Ü"},
        {"kind": "arrow", "geometry": {"type": "LineString", "coordinates": [[1, 1], [9, 9]]}},
    ):
        added = api(lb.people["owner"]).post(f"/api/slides/{lb.slide}/annotations", json=drawn)
        assert added.status_code == 201, added.text
    return set_id


@pytest.fixture(scope="module")
def stored(database: str, storage: object) -> Iterator[Stored]:
    assert storage
    lb = lab(database)
    owner(
        database,
        "UPDATE slides SET width = 1000, height = 800, mpp_x = 0.25, mpp_y = 0.25 "
        f"WHERE id = '{lb.slide}'",
    )
    with api_as(database) as acting:
        yield Stored(lb, stored_run(acting, database, lb), region_set(acting, database, lb))


def file_of(api: ApiAs, s: Stored, path: str, format: str, **more: str) -> bytes:
    response = api(s.lab.people["owner"]).get(path, params={"format": format, **more})
    assert response.status_code == 200, response.text[:500]
    return response.content


def slide_file(api: ApiAs, s: Stored, format: str) -> bytes:
    path = f"/api/slides/{s.lab.slide}/export"
    return file_of(api, s, path, format, result_set_id=str(s.set_id))


def set_file(api: ApiAs, s: Stored, format: str) -> bytes:
    return file_of(api, s, f"/api/result-sets/{s.set_id}/download", format)


def bytes_in(values: dict[str, float] | None) -> tuple[int, ...] | None:
    return None if values is None else tuple(scaled(values.get(name, 0.0)) or 0 for name in SHOWN)


def outline(points: Any) -> BaseGeometry:
    pairs = list(zip(points[::2], points[1::2], strict=True))
    return shapely.Point(pairs[0]) if len(pairs) == 1 else shapely.Polygon(pairs)


def seen_in(parsed: Parsed) -> list[Seen]:
    found: list[Seen] = [
        (
            item.kind.value,
            item.class_name,
            scaled(item.score),
            bytes_in(item.probabilities),
            item.geometry,
        )
        for item in parsed.shapes
    ]
    cells = parsed.cells
    for index, points in enumerate(cells.outlines.rings):
        mine = cells.probability_owner == index
        shares: dict[str, int] = {
            cells.probability_names.names[name]: int(value)
            for name, value in zip(
                cells.probability_name[mine], cells.probability_scaled[mine], strict=True
            )
        }
        found.append(
            (
                "cell",
                cells.class_names.names[int(cells.class_ids[index])],
                int(cells.scores[index]),
                tuple(shares.get(name, 0) for name in SHOWN) if shares else None,
                outline(points),
            )
        )
    return found


def in_the_database() -> list[Seen]:
    return [
        ("region", SHOWN[0], 230, (230, 25), shapely.from_wkt(HOLED)),
        ("region", SHOWN[1], 128, (127, 128), shapely.from_wkt(PARTED)),
        ("zone", None, None, None, shapely.from_wkt(ZONE)),
        *(
            (
                "cell",
                SHOWN[cell.class_index],
                cell.score,
                tuple(cell.probs or ()),
                outline(cell.ring),
            )
            for cell in CELLS
        ),
    ]


def assert_same(found: list[Seen], expected: list[Seen]) -> None:
    assert [item[:4] for item in found] == [item[:4] for item in expected]
    for ours, theirs in zip(found, expected, strict=True):
        assert ours[4].geom_type == theirs[4].geom_type
        assert ours[4].equals_exact(theirs[4], tolerance=1e-3, normalize=True)


@pytest.mark.parametrize(
    ("write", "written_as", "read_as", "left_out"),
    [
        (slide_file, "parfocal", "parfocal-json", 3),
        (slide_file, "geojson", "geojson", 3),
        (set_file, "geojson", "geojson", 0),
    ],
    ids=["parfocal-json", "slide-geojson", "result-set-geojson"],
)
def test_an_exported_run_comes_back_the_same(
    api: ApiAs,
    stored: Stored,
    tmp_path: Path,
    write: Any,
    written_as: str,
    read_as: str,
    left_out: int,
) -> None:
    path = tmp_path / "export"
    path.write_bytes(write(api, stored, written_as))
    parsed, tally = read_checked(path, read_as, FRAME)
    assert_same(seen_in(parsed), in_the_database())
    assert (parsed.unreadable, tally.unreadable.count) == (False, left_out)
    assert tally.scores.unit.count == tally.probabilities.unit.count == 0


@pytest.mark.parametrize("mark", [",", "\t"], ids=["csv", "tsv"])
def test_an_exported_table_brings_its_cells_back_at_their_centres(
    api: ApiAs, stored: Stored, tmp_path: Path, mark: str
) -> None:
    note, _, table = set_file(api, stored, "csv").decode().partition("\n")
    assert note.startswith("# Parfocal result set")
    out = io.StringIO()
    csv.writer(out, delimiter=mark, lineterminator="\n").writerows(csv.reader(io.StringIO(table)))
    path = tmp_path / "export.csv"
    path.write_text(f"{note}\n{out.getvalue()}", encoding="utf-8")
    parsed, tally = read_checked(path, "csv", FRAME)
    expected = [
        (kind, name, score, None, shapely.Point(np.mean(geometry_points(shape), axis=0)))
        for kind, name, score, _, shape in in_the_database()
        if kind == "cell"
    ]
    found = seen_in(parsed)
    assert [item[:4] for item in found] == [item[:4] for item in expected]
    for ours, theirs in zip(found, expected, strict=True):
        assert ours[4].distance(theirs[4]) < 0.01
    assert tally.unreadable.names == ["row 2", "row 3", "row 4"]


def geometry_points(shape: BaseGeometry) -> Any:
    points = shapely.get_coordinates(shape)
    return points[:-1] if len(points) > 1 else points


def test_a_heatmap_png_comes_back_value_for_value(
    api: ApiAs, stored: Stored, tmp_path: Path
) -> None:
    path = tmp_path / "heatmap.png"
    path.write_bytes(file_of(api, stored, f"/api/result-sets/{stored.heatmap}/download", "png"))
    values = heatmap_values(path, path.name)
    assert raster_kind(values, path.name) is RasterKind.HEATMAP
    grid = np.array([(index * 7) % 256 for index in range(GRID_WIDTH * GRID_HEIGHT)])
    assert np.array_equal(values, grid.reshape(GRID_HEIGHT, GRID_WIDTH))


def test_a_patch_mask_comes_back_with_its_holes_parts_and_classes(tmp_path: Path) -> None:
    features = [
        {
            "geometry": shapely.geometry.mapping(shapely.from_wkt(wkt)),
            "properties": {"parfocal": {"kind": "region", "class_key": key}},
        }
        for key, wkt in ((1, HOLED), (2, PARTED))
    ]
    shapes, _ = labelled_of(features)
    path = tmp_path / "class-mask.png"
    Image.fromarray(Painter(shapes, 2).mask(Tile(0, 0, 500, 400))).save(path)
    values = heatmap_values(path, path.name)
    kind = raster_kind(values, path.name)
    found = mask_objects(values, kind, 2.0, dict(enumerate(SHOWN, start=1))).objects
    assert {item.kind for item in found} == {ObjectKind.REGION}
    for name, wkt in zip(SHOWN, (HOLED, PARTED), strict=True):
        whole = shapely.union_all([item.geometry for item in found if item.class_name == name])
        drawn = shapely.from_wkt(wkt)
        assert whole.symmetric_difference(drawn).area < drawn.length * 2
        assert len(shapely.get_parts(whole)) == len(shapely.get_parts(drawn))


def test_our_own_json_follows_its_own_schema_and_names_the_run(api: ApiAs, stored: Stored) -> None:
    text = slide_file(api, stored, "parfocal").decode()
    assert validate(text) == []
    head = json.loads(text)
    assert head["model"] == {
        "name": DRAFT["name"],
        "version": DRAFT["model_version"],
        "run_at": "2026-10-01T07:00:00+00:00",
    }
    assert {name: head["slide"][name] for name in ("slide_id", "width", "height", "mpp")} == {
        "slide_id": str(stored.lab.slide),
        "width": 1000,
        "height": 800,
        "mpp": 0.25,
    }
    assert head["classes"] == [
        {"name": "Tumor", "color": "#f87171"},
        {"name": FORMULA, "color": fallback_colour(FORMULA)},
    ]


@pytest.mark.parametrize("write", [slide_file, set_file])
def test_a_class_has_the_colour_the_viewer_paints(api: ApiAs, stored: Stored, write: Any) -> None:
    painted = {
        item["properties"]["classification"]["name"]: item["properties"]["classification"]["color"]
        for item in json.loads(write(api, stored, "geojson"))["features"]
        if "classification" in item["properties"]
    }
    assert painted == {"Tumor": [248, 113, 113], FORMULA: rgb_of(fallback_colour(FORMULA))}


def test_the_fallback_colours_are_the_ones_of_the_viewer() -> None:
    names = ("Lymphocyte", "Žlučník", "🧬 cell", "Necrosis", "Stroma")
    assert [fallback_colour(name) for name in names] == [
        "#3cb44b",
        "#469990",
        "#469990",
        "#9a6324",
        "#6ee7b7",
    ]


def test_a_dataset_gives_a_class_outside_the_project_its_colour() -> None:
    shape = Shape(
        str(uuid.uuid4()),
        AnnotationKind.REGION,
        ObjectId(Letter.REGION, 1),
        ROI,
        None,
        "Lymphocyte",
        DatasetOrigin.AI_CONFIRMED,
        None,
        None,
        None,
        1,
        None,
    )
    written = qupath_feature(shape, ("P01", None, "A1"), {})["properties"]["classification"]
    assert written == {"name": "Lymphocyte", "color": [60, 180, 75]}


def test_our_own_json_may_name_as_many_classes_as_a_result_set_holds() -> None:
    def file_with(count: int) -> str:
        return json.dumps(
            {
                "format": "parfocal-results",
                "version": 1,
                "model": {"name": "m"},
                "classes": [{"name": f"class {index}"} for index in range(count)],
                "objects": [],
            }
        )

    assert validate(file_with(MAX_CLASSES)) == []
    assert len(validate(file_with(MAX_CLASSES + 1))) == 1


QUPATH_EXPORT = (
    Path(__file__).parents[3] / "workers/ingest/tests/fixtures/results/qupath-0.7-cells.geojson"
)
QUPATH_TYPES = {"annotation", "detection", "cell", "tile"}


def qupath_problems(feature: dict[str, Any]) -> list[str]:
    properties = feature["properties"]
    found: list[str] = []
    if feature["type"] != "Feature" or feature["geometry"]["type"] not in {
        "Point",
        "Polygon",
        "MultiPolygon",
    }:
        found.append("feature")
    if properties.get("objectType") not in QUPATH_TYPES:
        found.append("objectType")
    if not isinstance(properties.get("name", ""), str):
        found.append("name")
    classed = properties.get("classification")
    if classed is not None and not (
        set(classed) == {"name", "color"}
        and isinstance(classed["name"], str)
        and len(classed["color"]) == 3
        and all(type(value) is int and 0 <= value <= 255 for value in classed["color"])
    ):
        found.append("classification")
    measured: Any = properties.get("measurements", {})
    if not isinstance(measured, dict) or not all(
        type(value) in (int, float) for value in cast("dict[str, Any]", measured).values()
    ):
        found.append("measurements")
    return found


def test_the_result_set_geojson_has_the_fields_qupath_reads(api: ApiAs, stored: Stored) -> None:
    theirs = json.loads(QUPATH_EXPORT.read_bytes())
    ours = json.loads(set_file(api, stored, "geojson"))
    assert ours["type"] == theirs["type"] == "FeatureCollection"
    assert [
        qupath_problems(feature) for feature in theirs["features"] if qupath_problems(feature)
    ] == []
    assert [qupath_problems(feature) for feature in ours["features"]] == [[]] * 6
    read = [
        (
            item["properties"]["objectType"],
            item["properties"].get("classification"),
            item["properties"].get("measurements"),
        )
        for item in ours["features"]
    ]
    tumor = {"name": "Tumor", "color": [248, 113, 113]}
    other = {"name": FORMULA, "color": rgb_of(fallback_colour(FORMULA))}
    assert read == [
        ("annotation", tumor, {"Confidence": 0.902}),
        ("annotation", other, {"Confidence": 0.502}),
        ("annotation", None, None),
        ("detection", tumor, {"Confidence": 0.8}),
        ("detection", other, {"Confidence": 0.0039}),
        ("detection", other, {"Confidence": 1.0}),
    ]


def test_the_slide_geojson_shows_names_and_scores_in_qupath(api: ApiAs, stored: Stored) -> None:
    ours = json.loads(slide_file(api, stored, "geojson"))
    read = [
        (item["id"], item["properties"]["name"], item["properties"].get("measurements"))
        for item in ours["features"]
        if item["properties"]["parfocal"]["origin"] == "ai"
    ]
    assert all(number == name for number, name, _ in read)
    assert [measured for _, _, measured in read] == [
        {"Confidence": 0.902},
        {"Confidence": 0.502},
        None,
        {"Confidence": 0.8},
        {"Confidence": 0.0039},
        {"Confidence": 1.0},
    ]


def test_a_file_saved_again_by_qupath_keeps_scores_and_classes(
    api: ApiAs, stored: Stored, tmp_path: Path
) -> None:
    ours = json.loads(slide_file(api, stored, "geojson"))
    kept = {"objectType", "name", "classification", "measurements"}
    features = [
        {
            **item,
            "id": str(uuid.uuid4()),
            "properties": {k: v for k, v in item["properties"].items() if k in kept},
        }
        for item in ours["features"]
        if "measurements" in item["properties"]
    ]
    path = tmp_path / "export"
    path.write_text(json.dumps({"type": "FeatureCollection", "features": features}))
    parsed, _ = read_checked(path, "geojson", FRAME)
    assert [seen[:3] for seen in seen_in(parsed)] == [
        seen[:3] for seen in in_the_database() if seen[2] is not None
    ]
