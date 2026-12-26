import csv
import gzip
import io
import json
import struct
import uuid
import zlib
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

import pytest
from chunk_support import ring
from db_support import ApiAs, api_as
from storage_support import with_store
from test_blinding import step_to, study
from test_result_sets import DRAFT, SQUARE, Lab, in_tenant, lab
from workspace_support import owner

from parfocal_api.result_sets import ChunkRow, RegionRow, add_chunks, add_regions, finish
from parfocal_api.tables import ResultObjectKind
from parfocal_common.chunk_store import Cell, build_cells, write_cells
from parfocal_common.result_imports import HEATMAP_FACTS, HEATMAP_GRID, result_set_prefix
from parfocal_common.result_store import ObjectResultStore

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

COLUMNS = 60
CELLS = 3_000
SPACING = 50
REGIONS = 3
ZONES = 1
GRID_WIDTH = 40
GRID_HEIGHT = 30


@dataclass(frozen=True)
class Seeded:
    lab: Lab
    cells: uuid.UUID
    regions: uuid.UUID
    label: str


def outline(index: int) -> tuple[float, ...]:
    x, y = 5 + SPACING * (index % COLUMNS), 5 + SPACING * (index // COLUMNS)
    return (float(x), float(y)) if index == CELLS - 1 else tuple(ring(x, y))


def spread_cells() -> list[Cell]:
    return [
        Cell(
            index + 1,
            outline(index),
            index % 2,
            index % 256,
        )
        for index in range(CELLS)
    ]


def new_set(api: ApiAs, lb: Lab, name: str) -> uuid.UUID:
    created = api(lb.people["owner"]).post(lb.sets, json={**DRAFT, "name": name})
    assert created.status_code == 201, created.text
    return uuid.UUID(created.json()["id"])


def cell_set(api: ApiAs, database: str, lb: Lab) -> uuid.UUID:
    set_id = new_set(api, lb, "PathoSAM + HoVer-NeXt")
    built = build_cells(lb.tenant_id, lb.slide, set_id, spread_cells(), len(DRAFT["classes"]))
    assert len(built.entries) > 1
    entries = with_store(lambda store: write_cells(ObjectResultStore(store), built))

    async def rows(connection: Any) -> None:
        await add_chunks(connection, set_id, [ChunkRow.of(entry) for entry in entries])
        await finish(connection, set_id)

    in_tenant(database, lb.tenant_id, rows)
    return set_id


def region_set(api: ApiAs, database: str, lb: Lab, level: int | None = 2) -> uuid.UUID:
    set_id = new_set(api, lb, "Tumor map")

    async def rows(connection: Any) -> None:
        await add_regions(
            connection,
            set_id,
            [
                *(RegionRow(ResultObjectKind.REGION, n, SQUARE, 0, 204) for n in range(1, 4)),
                RegionRow(ResultObjectKind.ZONE, 1, SQUARE),
            ],
        )
        await finish(connection, set_id)

    in_tenant(database, lb.tenant_id, rows)
    prefix = result_set_prefix(lb.tenant_id, lb.slide, set_id)
    grid = bytes((index * 7) % 256 for index in range(GRID_WIDTH * GRID_HEIGHT))
    facts = {
        "width": GRID_WIDTH,
        "height": GRID_HEIGHT,
        "dtype": "uint8",
        "object_key": f"{prefix}{HEATMAP_GRID}",
        "level": level,
        "downsample": 64.0,
        "mpp": 16.0,
    }

    async def store(storage: Any) -> None:
        await storage.put_object(
            f"{prefix}{HEATMAP_FACTS}", json.dumps(facts).encode(), "application/json"
        )
        await storage.put_object(
            f"{prefix}{HEATMAP_GRID}", gzip.compress(grid), "application/octet-stream"
        )

    with_store(store)
    return set_id


@pytest.fixture(scope="module")
def seeded(database: str, storage: object) -> Iterator[Seeded]:
    assert storage
    lb = lab(database)
    label = str(owner(database, f"SELECT label FROM slides WHERE id = '{lb.slide}'")[0][0])
    with api_as(database) as acting:
        yield Seeded(lb, cell_set(acting, database, lb), region_set(acting, database, lb), label)


def download(api: ApiAs, s: Seeded, set_id: uuid.UUID, format: str) -> Any:
    response = api(s.lab.people["owner"]).get(
        f"/api/result-sets/{set_id}/download", params={"format": format}
    )
    assert response.status_code == 200, response.text[:500]
    assert response.headers["content-disposition"].startswith('attachment; filename="')
    assert response.headers["content-disposition"].endswith(f'.{format}"')
    return response


def test_the_geojson_of_a_cell_set_reads_back_every_cell(api: ApiAs, seeded: Seeded) -> None:
    document = download(api, seeded, seeded.cells, "geojson").json()
    about = document["properties"]
    assert about["model"] == "PathoSAM + HoVer-NeXt"
    assert about["model_version"] == "1.2"
    assert about["slide"] == seeded.label
    assert about["run_date"].startswith("2026-10-01")
    features = document["features"]
    assert len(features) == CELLS
    assert Counter(f["properties"]["objectType"] for f in features) == {"detection": CELLS}
    first = next(f for f in features if f["properties"]["name"] == "C1")
    assert first["properties"]["classification"]["name"] == "Tumor"
    assert len(first["properties"]["classification"]["color"]) == 3
    assert first["properties"]["measurements"] == {"Confidence": 0.0}
    ring_points = first["geometry"]["coordinates"][0]
    assert ring_points[0] == ring_points[-1]
    [marked] = [f for f in features if f["geometry"]["type"] == "Point"]
    assert marked["properties"]["name"] == f"C{CELLS}"
    assert marked["geometry"]["coordinates"] == list(outline(CELLS - 1))


def test_the_geojson_of_a_region_set_reads_back_regions_and_zones(
    api: ApiAs, seeded: Seeded
) -> None:
    features = download(api, seeded, seeded.regions, "geojson").json()["features"]
    assert Counter(f["properties"]["kind"] for f in features) == {"region": REGIONS, "zone": ZONES}
    region = next(f for f in features if f["properties"]["kind"] == "region")
    assert region["properties"]["objectType"] == "annotation"
    assert region["properties"]["measurements"] == {"Confidence": 0.8}


def csv_of(text: str) -> tuple[str, list[dict[str, str]]]:
    comment, rest = text.split("\n", 1)
    return comment, list(csv.DictReader(io.StringIO(rest)))


def test_the_csv_of_a_cell_set_lists_each_centre(api: ApiAs, seeded: Seeded) -> None:
    comment, rows = csv_of(download(api, seeded, seeded.cells, "csv").text)
    assert comment.startswith("# Parfocal result set, model PathoSAM + HoVer-NeXt 1.2")
    assert seeded.label in comment
    assert len(rows) == CELLS
    first = next(row for row in rows if row["id"] == "C1")
    assert (first["kind"], float(first["x"]), float(first["y"])) == ("cell", 5.0, 5.0)
    assert first["class"] == "Tumor"
    second = next(row for row in rows if row["id"] == "C2")
    assert second["class"] == "Lymphocyte"
    last = next(row for row in rows if row["id"] == f"C{CELLS}")
    assert float(last["confidence"]) == round(((CELLS - 1) % 256) / 255, 4)


def test_the_csv_of_a_region_set_lists_regions_and_zones(api: ApiAs, seeded: Seeded) -> None:
    _, rows = csv_of(download(api, seeded, seeded.regions, "csv").text)
    assert Counter(row["kind"] for row in rows) == {"region": REGIONS, "zone": ZONES}
    assert all(0 <= float(row["x"]) <= 100 and 0 <= float(row["y"]) <= 100 for row in rows)


def png_chunks(data: bytes) -> list[tuple[bytes, bytes]]:
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    found: list[tuple[bytes, bytes]] = []
    at = 8
    while at < len(data):
        (length,) = struct.unpack(">I", data[at : at + 4])
        kind = data[at + 4 : at + 8]
        body = data[at + 8 : at + 8 + length]
        (crc,) = struct.unpack(">I", data[at + 8 + length : at + 12 + length])
        assert crc == zlib.crc32(kind + body) & 0xFFFFFFFF
        found.append((kind, body))
        at += 12 + length
    return found


def test_the_heatmap_downloads_as_a_grey_png_with_its_scale(api: ApiAs, seeded: Seeded) -> None:
    response = download(api, seeded, seeded.regions, "png")
    assert response.headers["content-type"] == "image/png"
    chunks = png_chunks(response.content)
    header = next(body for kind, body in chunks if kind == b"IHDR")
    assert struct.unpack(">IIBB", header[:10]) == (GRID_WIDTH, GRID_HEIGHT, 8, 0)
    texts = {
        body.split(b"\x00", 1)[0].decode(): body.split(b"\x00\x00\x00\x00\x00", 1)[1].decode()
        for kind, body in chunks
        if kind == b"iTXt"
    }
    assert texts["parfocal:downsample"] == "64"
    assert texts["parfocal:level"] == "2"
    assert "64 by 64 slide pixels" in texts["Comment"]
    assert texts["Source"] == seeded.label
    assert texts["Title"] == "Tumor map 1.2"
    physical = next(body for kind, body in chunks if kind == b"pHYs")
    assert struct.unpack(">IIB", physical) == (62_500, 62_500, 1)
    pixels = zlib.decompress(b"".join(body for kind, body in chunks if kind == b"IDAT"))
    assert len(pixels) == GRID_HEIGHT * (GRID_WIDTH + 1)
    assert pixels[1 + GRID_WIDTH + 1 + 1] == (GRID_WIDTH + 1) * 7 % 256


def test_a_heatmap_stored_without_a_level_names_it_unknown_in_the_png(
    api: ApiAs, database: str, seeded: Seeded
) -> None:
    set_id = region_set(api, database, seeded.lab, level=None)
    response = download(api, seeded, set_id, "png")
    texts = {
        body.split(b"\x00", 1)[0].decode(): body.split(b"\x00\x00\x00\x00\x00", 1)[1].decode()
        for kind, body in png_chunks(response.content)
        if kind == b"iTXt"
    }
    assert texts["parfocal:level"] == "unknown"


def test_a_set_without_a_heatmap_has_no_png(api: ApiAs, seeded: Seeded) -> None:
    response = api(seeded.lab.people["owner"]).get(
        f"/api/result-sets/{seeded.cells}/download", params={"format": "png"}
    )
    assert (response.status_code, response.json()["code"]) == (404, "no-heatmap")


def test_each_download_is_audited(api: ApiAs, database: str, seeded: Seeded) -> None:
    download(api, seeded, seeded.cells, "csv")
    details = owner(
        database,
        "SELECT details::jsonb->>'format', details::jsonb->>'objects' FROM audit_events "
        f"WHERE target_id = '{seeded.cells}' AND action = 'result-set.downloaded'",
    )
    assert ("csv", str(CELLS)) in details


def test_a_stranger_cannot_download(api: ApiAs, seeded: Seeded) -> None:
    response = api(seeded.lab.people["outsider"]).get(f"/api/result-sets/{seeded.cells}/download")
    assert response.status_code == 404


def test_a_reader_kept_blind_to_the_ai_cannot_download(api: ApiAs, database: str) -> None:
    s = study(api, database, blinded=True, hidden=True)
    step_to(api, s, "before-first-read")
    response = api(s.people["first"]).get(f"/api/result-sets/{s.result_set}/download")
    assert (response.status_code, response.json()["code"]) == (403, "ai-hidden")
