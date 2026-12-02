import re
from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum
from urllib.parse import quote, unquote


class Letter(StrEnum):
    REGION = "T"
    CELL = "C"
    ROI = "R"
    ZONE = "Z"
    MEASUREMENT = "M"
    ARROW = "A"
    TEXT = "N"


DISPLAY_SEPARATOR = "·"
ASCII_SEPARATOR = "."
DISPLAY_MARK = "⁺"
ASCII_MARK = "+"
LOOSE_FOLDER = "~"
SPLIT_LETTERS = "abcdefghijklmnopqrstuvwxyz"
PATTERN = re.compile(
    r"^(?:T(?P<region>[1-9]\d*)[·.])?"
    r"(?P<letter>[TCRZMAN])(?P<number>[1-9]\d*)(?P<split>[a-z]*)(?P<mark>[+⁺]?)$",
    re.IGNORECASE,
)


class ObjectIdError(ValueError):
    pass


@dataclass(frozen=True)
class ObjectId:
    letter: Letter
    number: int
    split: str = ""
    person: bool = False
    region: int | None = None

    def __post_init__(self) -> None:
        if self.number < 1:
            raise ObjectIdError("Numbers start at 1")
        if self.split and not (self.split.isalpha() and self.split.islower()):
            raise ObjectIdError("A split suffix is lowercase letters")
        if self.region is not None and (self.letter is not Letter.CELL or self.region < 1):
            raise ObjectIdError("Only a cell is written inside a region")

    def text(self, *, ascii: bool = False) -> str:
        separator = ASCII_SEPARATOR if ascii else DISPLAY_SEPARATOR
        mark = (ASCII_MARK if ascii else DISPLAY_MARK) if self.person else ""
        prefix = f"{Letter.REGION}{self.region}{separator}" if self.region is not None else ""
        return f"{prefix}{self.letter}{self.number}{self.split}{mark}"

    def __str__(self) -> str:
        return self.text()

    @property
    def key(self) -> tuple[Letter, int, str]:
        return self.letter, self.number, self.split


def parse(text: str) -> ObjectId:
    found = PATTERN.match(text.strip())
    if found is None:
        raise ObjectIdError(f"{text!r} is not an object ID")
    region = found["region"]
    return ObjectId(
        letter=Letter(found["letter"].upper()),
        number=int(found["number"]),
        split=found["split"].lower(),
        person=bool(found["mark"]),
        region=int(region) if region else None,
    )


@dataclass(frozen=True)
class ObjectPath:
    project: str
    folder: str | None
    slide: str
    object: ObjectId

    def text(self) -> str:
        if self.folder == LOOSE_FOLDER:
            raise ObjectIdError("A folder cannot be called ~")
        segments = [
            quote(self.project, safe=""),
            LOOSE_FOLDER if self.folder is None else quote(self.folder, safe=""),
            quote(self.slide, safe=""),
            quote(self.object.text(ascii=True), safe=ASCII_MARK),
        ]
        return "/".join(segments)

    def __str__(self) -> str:
        return self.text()


def parse_path(text: str) -> ObjectPath:
    segments = text.strip().split("/")
    if len(segments) != 4 or not all(segments):
        raise ObjectIdError("A path is project/folder/slide/object")
    project, folder, slide, item = segments
    return ObjectPath(
        project=unquote(project),
        folder=None if folder == LOOSE_FOLDER else unquote(folder),
        slide=unquote(slide),
        object=parse(unquote(item)),
    )


def split_into(parent: ObjectId, parts: int) -> list[ObjectId]:
    if parent.person:
        raise ObjectIdError("Only AI objects are split in a review")
    if not 2 <= parts <= len(SPLIT_LETTERS):
        raise ObjectIdError(f"A split makes 2 to {len(SPLIT_LETTERS)} parts")
    return [
        ObjectId(parent.letter, parent.number, parent.split + letter)
        for letter in SPLIT_LETTERS[:parts]
    ]


def merge_keeper(merged: Sequence[ObjectId]) -> ObjectId:
    if len(merged) < 2:
        raise ObjectIdError("A merge needs at least two objects")
    if len({item.letter for item in merged}) > 1:
        raise ObjectIdError("Only objects of one kind merge")
    if len({item.key for item in merged}) < len(merged):
        raise ObjectIdError("An object merges only once")
    if any(item.person for item in merged):
        raise ObjectIdError("Only AI objects are merged in a review")
    return min(merged, key=lambda item: (item.number, item.split))


def by_area(areas: Sequence[float], first: int) -> list[int]:
    order = sorted(range(len(areas)), key=lambda index: (-areas[index], index))
    numbers = [0] * len(areas)
    for offset, index in enumerate(order):
        numbers[index] = first + offset
    return numbers


def in_reading_order(centroids: Sequence[tuple[float, float]], first: int) -> list[int]:
    order = sorted(
        range(len(centroids)), key=lambda index: (centroids[index][1], centroids[index][0], index)
    )
    numbers = [0] * len(centroids)
    for offset, index in enumerate(order):
        numbers[index] = first + offset
    return numbers
