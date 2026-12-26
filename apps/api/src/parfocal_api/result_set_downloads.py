import asyncio
import csv
import gzip
import io
import json
import re
import struct
import uuid
import zlib
from collections.abc import AsyncIterator, Iterable, Sequence
from dataclasses import dataclass, replace
from enum import StrEnum
from typing import Any

from fastapi import APIRouter, Response
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.annotation_exports import (
    RunNotReadyError,
    chunk_rows,
    confidence_of,
    probabilities_of,
)
from parfocal_api.audit import AuditAction
from parfocal_api.blinding import ai_shown_on, require_ai_shown
from parfocal_api.class_colours import colour_of, project_colours, rgb_of
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.csv_safe import cell_safe
from parfocal_api.outlines import cell_shape
from parfocal_api.permissions import Permission, require
from parfocal_api.result_sets import NoHeatmapError, audit, set_row
from parfocal_api.review_order import Results
from parfocal_api.tables import (
    ResultStatus,
    project_classes,
    result_objects,
    result_set_classes,
    slides,
)
from parfocal_common.chunk_store import Cell, read_chunk
from parfocal_common.object_ids import Letter, ObjectId
from parfocal_common.result_imports import HEATMAP_FACTS, HEATMAP_GRID, result_set_prefix
from parfocal_common.result_store import MissingObjectError, ResultStore

REGION_LETTERS = {"region": Letter.REGION, "zone": Letter.ZONE}
CSV_COLUMNS = ("id", "kind", "x", "y", "class", "confidence")
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
COORDINATES = "slide pixels at full resolution, x to the right and y down from the top left"


class ResultSetDownloadFormat(StrEnum):
    GEOJSON = "geojson"
    CSV = "csv"
    PNG = "png"


MEDIA_TYPES = {
    ResultSetDownloadFormat.GEOJSON: "application/geo+json",
    ResultSetDownloadFormat.CSV: "text/csv; charset=utf-8",
    ResultSetDownloadFormat.PNG: "image/png",
}


@dataclass(frozen=True)
class SetClass:
    name: str
    colour: str


@dataclass(frozen=True)
class Region:
    kind: str
    number: int
    class_index: int | None
    score: int | None
    geometry: dict[str, Any]
    centre: tuple[float, float]
    probabilities: list[int] | None = None


@dataclass(frozen=True)
class Download:
    about: dict[str, Any]
    stem: str
    classes: dict[int, SetClass]
    regions: list[Region]
    chunk_keys: list[str]
    count: int
    unscored: bool


router = APIRouter(prefix="/api/result-sets", tags=["result-sets"])


def stem_of(*parts: str | None) -> str:
    text = "-".join(part for part in parts if part)
    ascii_text = text.encode("ascii", "ignore").decode()
    slug = re.sub(r"[^A-Za-z0-9._]+", "-", ascii_text).strip("-.")
    return slug[:120] or "result-set"


def plain(text: str) -> str:
    return " ".join(text.split())


async def set_classes(
    connection: AsyncConnection, set_id: uuid.UUID, project_id: uuid.UUID
) -> dict[int, SetClass]:
    colours = await project_colours(connection, project_id)
    rows = await connection.execute(
        select(
            result_set_classes.c.position,
            func.coalesce(project_classes.c.name, result_set_classes.c.source_name).label("name"),
            project_classes.c.colour,
        )
        .select_from(result_set_classes)
        .outerjoin(project_classes, project_classes.c.id == result_set_classes.c.class_id)
        .where(result_set_classes.c.result_set_id == set_id)
    )
    found: dict[int, SetClass] = {}
    for row in rows:
        position = int(row.position)
        name = str(row.name)
        found[position] = SetClass(name, row.colour or colour_of(name, colours))
    return found


async def region_rows(connection: AsyncConnection, set_id: uuid.UUID) -> list[Region]:
    rows = await connection.execute(
        select(
            result_objects.c.kind,
            result_objects.c.number,
            result_objects.c.class_index,
            result_objects.c.score,
            result_objects.c.probabilities,
            func.ST_AsGeoJSON(result_objects.c.geometry).label("shape"),
            func.ST_X(func.ST_Centroid(result_objects.c.geometry)).label("x"),
            func.ST_Y(func.ST_Centroid(result_objects.c.geometry)).label("y"),
        )
        .where(result_objects.c.result_set_id == set_id)
        .order_by(result_objects.c.kind, result_objects.c.number)
    )
    return [
        Region(
            str(row.kind),
            row.number,
            row.class_index,
            row.score,
            json.loads(row.shape),
            (float(row.x), float(row.y)),
            row.probabilities,
        )
        for row in rows
    ]


async def download_of(
    connection: AsyncConnection, principal: CurrentPrincipal, set_id: uuid.UUID
) -> tuple[Any, Download]:
    row = await set_row(connection, principal, set_id)
    await require_ai_shown(connection, principal, row.project_id, row.slide_id)
    if row.status != ResultStatus.READY:
        raise RunNotReadyError
    label = str(await connection.scalar(select(slides.c.label).where(slides.c.id == row.slide_id)))
    run_date = row.produced_at or row.created_at
    about = {
        "model": row.name,
        "model_version": row.model_version,
        "slide": label,
        "run_date": run_date.isoformat(),
        "result_set_id": str(set_id),
        "coordinates": COORDINATES,
    }
    regions = await region_rows(connection, set_id)
    shown = await ai_shown_on(connection, principal, row.project_id, row.slide_id)
    if not shown.confidence:
        regions = [replace(region, score=None, probabilities=None) for region in regions]
    chunks = await chunk_rows(connection, set_id)
    return row, Download(
        about,
        stem_of(label, row.name, row.model_version),
        await set_classes(connection, set_id, row.project_id) if shown.claim else {},
        regions,
        [chunk.object_key for chunk in chunks],
        len(regions) + sum(chunk.cell_count for chunk in chunks),
        not shown.confidence,
    )


def classification(classes: dict[int, SetClass], index: int | None) -> dict[str, Any]:
    found = None if index is None else classes.get(index)
    if found is None:
        return {}
    return {"classification": {"name": found.name, "color": rgb_of(found.colour)}}


def measurements(score: int | None) -> dict[str, Any]:
    confidence = confidence_of(score)
    return {} if confidence is None else {"measurements": {"Confidence": confidence}}


def shares(stored: Sequence[int] | None, classes: dict[int, SetClass]) -> dict[str, Any]:
    names = {position: item.name for position, item in classes.items()}
    found = probabilities_of(stored, names)
    return {"probabilities": found} if found else {}


def cell_name(cell: Cell) -> str:
    return ObjectId(Letter.CELL, cell.number, region=cell.region or None).text(ascii=True)


def region_name(region: Region) -> str:
    return ObjectId(REGION_LETTERS[region.kind], region.number).text(ascii=True)


def cell_centre(cell: Cell) -> tuple[float, float]:
    xs, ys = cell.ring[0::2], cell.ring[1::2]
    return sum(xs) / len(xs), sum(ys) / len(ys)


def cell_feature(cell: Cell, download: Download) -> dict[str, Any]:
    return {
        "type": "Feature",
        "geometry": cell_shape(cell.ring),
        "properties": {
            "objectType": "detection",
            "name": cell_name(cell),
            "kind": "cell",
            **classification(download.classes, cell.class_index),
            **measurements(None if download.unscored else cell.score),
            **shares(None if download.unscored else cell.probs, download.classes),
        },
    }


def region_feature(region: Region, classes: dict[int, SetClass]) -> dict[str, Any]:
    return {
        "type": "Feature",
        "geometry": region.geometry,
        "properties": {
            "objectType": "annotation",
            "name": region_name(region),
            "kind": region.kind,
            **classification(classes, region.class_index),
            **measurements(region.score),
            **shares(region.probabilities, classes),
        },
    }


def joined(features: Iterable[dict[str, Any]], first: bool) -> bytes:
    parts = [json.dumps(item, separators=(",", ":"), ensure_ascii=False) for item in features]
    if not parts:
        return b""
    return (("" if first else ",") + ",".join(parts)).encode()


async def geojson_body(download: Download, store: ResultStore) -> AsyncIterator[bytes]:
    head = {"type": "FeatureCollection", "properties": download.about}
    yield json.dumps(head, ensure_ascii=False)[:-1].encode() + b',"features":['
    written = bool(download.regions)
    yield joined((region_feature(region, download.classes) for region in download.regions), True)
    for key in download.chunk_keys:
        cells = await read_chunk(store, key)
        yield joined((cell_feature(cell, download) for cell in cells), not written)
        written = written or bool(cells)
    yield b"]}"


def class_name(classes: dict[int, SetClass], index: int | None) -> str:
    found = None if index is None else classes.get(index)
    return "" if found is None else cell_safe(found.name)


def csv_rows(rows: Sequence[Sequence[Any]]) -> bytes:
    out = io.StringIO()
    csv.writer(out, lineterminator="\n").writerows(rows)
    return out.getvalue().encode()


def csv_comment(about: dict[str, Any]) -> str:
    version = f" {about['model_version']}" if about["model_version"] else ""
    return plain(
        f"Parfocal result set, model {about['model']}{version}, slide {about['slide']}, "
        f"run {about['run_date']}, {about['coordinates']}"
    )


def number(value: float) -> str:
    return f"{value:.2f}"


def confidence_text(score: int | None) -> str:
    confidence = confidence_of(score)
    return "" if confidence is None else str(confidence)


async def csv_body(download: Download, store: ResultStore) -> AsyncIterator[bytes]:
    yield f"# {csv_comment(download.about)}\n".encode()
    yield csv_rows([CSV_COLUMNS])
    yield csv_rows(
        [
            (
                region_name(region),
                region.kind,
                number(region.centre[0]),
                number(region.centre[1]),
                class_name(download.classes, region.class_index),
                confidence_text(region.score),
            )
            for region in download.regions
        ]
    )
    for key in download.chunk_keys:
        cells = await read_chunk(store, key)
        yield csv_rows(
            [
                (
                    cell_name(cell),
                    "cell",
                    *(number(value) for value in cell_centre(cell)),
                    class_name(download.classes, cell.class_index),
                    confidence_text(None if download.unscored else cell.score),
                )
                for cell in cells
            ]
        )


def png_chunk(kind: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + kind
        + data
        + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    )


def png_text(keyword: str, text: str) -> bytes:
    return png_chunk(b"iTXt", keyword.encode("latin-1") + b"\x00\x00\x00\x00\x00" + text.encode())


def heatmap_scale(facts: dict[str, Any]) -> str:
    downsample = float(facts.get("downsample") or 1)
    line = (
        f"Each pixel covers {downsample:g} by {downsample:g} slide pixels at full resolution, "
        "starting at the top left corner of the slide."
    )
    mpp = facts.get("mpp")
    if mpp:
        line += f" Each pixel is {float(mpp):g} micrometres wide."
    return line + " Values run from 0 to 255, the heatmap score scaled to one byte."


def png_of(grid: bytes, facts: dict[str, Any], about: dict[str, Any]) -> bytes:
    width, height = int(facts["width"]), int(facts["height"])
    rows = b"".join(b"\x00" + grid[line * width : (line + 1) * width] for line in range(height))
    texts = [
        ("Title", f"{about['model']} {about['model_version'] or ''}".strip()),
        ("Source", about["slide"]),
        ("Creation Time", about["run_date"]),
        ("Comment", heatmap_scale(facts)),
        ("parfocal:downsample", f"{float(facts.get('downsample') or 1):g}"),
        ("parfocal:level", "unknown" if facts.get("level") is None else str(facts["level"])),
        ("parfocal:mpp", "" if not facts.get("mpp") else f"{float(facts['mpp']):g}"),
        ("parfocal:result_set_id", about["result_set_id"]),
    ]
    physical = b""
    if facts.get("mpp"):
        per_metre = round(1_000_000 / float(facts["mpp"]))
        physical = png_chunk(b"pHYs", struct.pack(">IIB", per_metre, per_metre, 1))
    return b"".join(
        [
            PNG_SIGNATURE,
            png_chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0)),
            physical,
            *(png_text(keyword, text) for keyword, text in texts),
            png_chunk(b"IDAT", zlib.compress(rows, 6)),
            png_chunk(b"IEND", b""),
        ]
    )


async def heatmap_png(row: Any, download: Download, store: ResultStore) -> bytes:
    if download.unscored:
        raise NoHeatmapError
    prefix = result_set_prefix(row.tenant_id, row.slide_id, row.id)
    try:
        facts = json.loads(await store.get(f"{prefix}{HEATMAP_FACTS}"))
        packed = await store.get_packed(f"{prefix}{HEATMAP_GRID}")
    except MissingObjectError as error:
        raise NoHeatmapError from error
    grid = await asyncio.to_thread(gzip.decompress, packed)
    if len(grid) < int(facts["width"]) * int(facts["height"]):
        raise NoHeatmapError
    return await asyncio.to_thread(png_of, grid, facts, download.about)


def disposition(download: Download, format: ResultSetDownloadFormat) -> dict[str, str]:
    return {
        "Content-Disposition": f'attachment; filename="{download.stem}.{format.value}"',
        "X-Content-Type-Options": "nosniff",
    }


@router.get(
    "/{result_set_id}/download",
    operation_id="downloadResultSet",
    response_class=StreamingResponse,
    responses={
        200: {
            "description": "The result set as GeoJSON, a CSV of object centres or a heatmap PNG",
            "content": {
                media: {"schema": {"type": "string", "format": "binary"}}
                for media in MEDIA_TYPES.values()
            },
        }
    },
    **require(Permission.SEE_SLIDES),
)
async def download_result_set(
    result_set_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
    format: ResultSetDownloadFormat = ResultSetDownloadFormat.GEOJSON,
) -> Response:
    row, download = await download_of(connection, principal, result_set_id)
    image = (
        await heatmap_png(row, download, results) if format is ResultSetDownloadFormat.PNG else None
    )
    await audit(
        connection,
        principal,
        AuditAction.RESULT_SET_DOWNLOADED,
        row.tenant_id,
        result_set_id,
        {"slide_id": str(row.slide_id), "format": format.value, "objects": download.count},
    )
    headers = disposition(download, format)
    if image is not None:
        return Response(image, media_type=MEDIA_TYPES[format], headers=headers)
    body = geojson_body if format is ResultSetDownloadFormat.GEOJSON else csv_body
    return StreamingResponse(
        body(download, results),
        media_type=MEDIA_TYPES[format],
        headers={**headers, "X-Object-Count": str(download.count)},
    )
