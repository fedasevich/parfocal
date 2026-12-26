import io
import json
import struct
import zipfile
from dataclasses import dataclass
from typing import Any

import shapely
from shapely.geometry import MultiPolygon, Polygon, shape
from shapely.geometry.base import BaseGeometry

GEOMETRY_NAMES = {1: "Point", 2: "LineString", 3: "Polygon", 6: "MultiPolygon"}


@dataclass(frozen=True)
class Read:
    name: str
    class_name: str | None
    origin: str
    geometry: BaseGeometry


def by_name(found: list[Read]) -> dict[str, Read]:
    names = [item.name for item in found]
    assert len(names) == len(set(names)), names
    return {item.name: item for item in found}


def class_of(properties: dict[str, Any]) -> str | None:
    named: dict[str, Any] | None = properties.get("classification")
    return named["name"] if named else None


def read_features(document: dict[str, Any]) -> dict[str, Read]:
    return by_name(
        [
            Read(
                item["properties"]["parfocal"]["id"],
                class_of(item["properties"]),
                item["properties"]["parfocal"]["origin"],
                shape(item["geometry"]),
            )
            for item in document["features"]
        ]
    )


def read_dataset(content: bytes, slide: str) -> dict[str, Read]:
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        return read_features(json.loads(archive.read(f"slides/{slide}.geojson")))


def read_own_json(document: dict[str, Any]) -> dict[str, Read]:
    return by_name(
        [
            Read(
                item["source_id"],
                item.get("class"),
                item["properties"]["parfocal"]["origin"],
                shape(item["geometry"]),
            )
            for item in document["objects"]
        ]
    )


def number(kind: str, data: bytes, at: int) -> int:
    return int(struct.unpack_from(f"<{kind}", data, at)[0])


class Table:
    def __init__(self, data: bytes, at: int) -> None:
        self.data = data
        self.at = at
        self.fields = at - number("i", data, at)

    def slot(self, field: int) -> int | None:
        entry = 4 + 2 * field
        if entry >= number("H", self.data, self.fields):
            return None
        offset = number("H", self.data, self.fields + entry)
        return self.at + offset if offset else None

    def vector(self, field: int) -> tuple[int, int]:
        slot = self.slot(field)
        if slot is None:
            return 0, 0
        start = slot + number("I", self.data, slot)
        return start + 4, number("I", self.data, start)

    def child(self, field: int) -> Table:
        slot = self.slot(field)
        assert slot is not None
        return Table(self.data, slot + number("I", self.data, slot))

    def children(self, field: int) -> list[Table]:
        start, count = self.vector(field)
        places = [start + 4 * index for index in range(count)]
        return [Table(self.data, at + number("I", self.data, at)) for at in places]


def flat_geometry(table: Table, kind: int = 0) -> BaseGeometry:
    slot = table.slot(6)
    name = GEOMETRY_NAMES[kind or (0 if slot is None else table.data[slot])]
    if name == "MultiPolygon":
        parts = [flat_geometry(part, 3) for part in table.children(7)]
        return MultiPolygon([part for part in parts if isinstance(part, Polygon)])
    start, count = table.vector(1)
    values = struct.unpack_from(f"<{count}d", table.data, start)
    points = list(zip(values[::2], values[1::2], strict=True))
    if name == "Point":
        return shapely.Point(points[0])
    if name == "LineString":
        return shapely.LineString(points)
    start, count = table.vector(0)
    ends = struct.unpack_from(f"<{count}I", table.data, start) or (len(points),)
    rings = [points[a:b] for a, b in zip((0, *ends[:-1]), ends, strict=True)]
    return Polygon(rings[0], rings[1:])


def read_flatgeobuf(content: bytes) -> dict[str, Read]:
    assert content[:4] == b"fgb\x03"
    at = 8
    at += 4 + number("I", content, at)
    found: list[Read] = []
    while at < len(content):
        size = number("I", content, at)
        body = content[at + 4 : at + 4 + size]
        table = Table(body, number("I", body, 0))
        start, count = table.vector(1)
        words: dict[int, str] = {}
        place = start
        while place < start + count:
            column = number("H", body, place)
            if column == 4:
                place += 6
                continue
            length = number("I", body, place + 2)
            words[column] = body[place + 6 : place + 6 + length].decode()
            place += 6 + length
        found.append(Read(words[0], words.get(2), words[3], flat_geometry(table.child(0))))
        at += 4 + size
    return by_name(found)
