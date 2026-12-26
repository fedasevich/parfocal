import hashlib
import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from enum import StrEnum

from pydantic import BaseModel, ConfigDict

from parfocal_api.training_examples import TrainingExample

HELD_OUT_SHARE = 0.2
BUCKETS = 2**64


class SplitSide(StrEnum):
    TRAINING = "training"
    VALIDATION = "validation"


class SplitBy(StrEnum):
    SLIDE = "slide"
    FOLDER = "folder"


class SplitChoice(StrEnum):
    NONE = "none"
    FOLDER = "folder"


class SplitCounts(BaseModel):
    model_config = ConfigDict(extra="forbid")

    training: int
    validation: int
    held_out_share: float = HELD_OUT_SHARE
    split_by: SplitBy = SplitBy.SLIDE


def side_of(tenant_id: uuid.UUID, slide_id: uuid.UUID, share: float = HELD_OUT_SHARE) -> SplitSide:
    return SplitSide.VALIDATION if is_held_out(tenant_id, slide_id, share) else SplitSide.TRAINING


def counted(sides: Iterable[SplitSide | None], split_by: SplitBy = SplitBy.FOLDER) -> SplitCounts:
    listed = list(sides)
    return SplitCounts(
        training=listed.count(SplitSide.TRAINING),
        validation=listed.count(SplitSide.VALIDATION),
        split_by=split_by,
    )


@dataclass(frozen=True)
class PlacedSlide:
    id: uuid.UUID
    folder_id: uuid.UUID | None
    sha256: str | None


def split_groups(placed: Iterable[PlacedSlide]) -> dict[uuid.UUID, uuid.UUID]:
    parent: dict[object, object] = {}

    def root(item: object) -> object:
        parent.setdefault(item, item)
        while parent[item] != item:
            parent[item] = parent[parent[item]]
            item = parent[item]
        return item

    listed = list(placed)
    for slide in listed:
        for shared in (slide.folder_id, slide.sha256):
            if shared is not None:
                parent[root(shared)] = root(slide.id)
    keys: dict[object, tuple[bool, str, uuid.UUID]] = {}
    for slide in listed:
        named = slide.folder_id or slide.id
        key = (slide.folder_id is None, str(named), named)
        keys[root(slide.id)] = min(keys.get(root(slide.id), key), key)
    return {slide.id: keys[root(slide.id)][2] for slide in listed}


@dataclass(frozen=True)
class ValidationSplit:
    training: tuple[TrainingExample, ...]
    validation: tuple[TrainingExample, ...]


def slide_bucket(tenant_id: uuid.UUID, slide_id: uuid.UUID) -> int:
    digest = hashlib.sha256(b"parfocal.validation-split:" + tenant_id.bytes + slide_id.bytes)
    return int.from_bytes(digest.digest()[:8], "big")


def is_held_out(tenant_id: uuid.UUID, slide_id: uuid.UUID, share: float = HELD_OUT_SHARE) -> bool:
    if not 0.0 <= share <= 1.0:
        raise ValueError("share must be between 0 and 1")
    return slide_bucket(tenant_id, slide_id) < share * BUCKETS


def split_examples(
    examples: Sequence[TrainingExample], share: float = HELD_OUT_SHARE
) -> ValidationSplit:
    training: list[TrainingExample] = []
    validation: list[TrainingExample] = []
    for example in examples:
        side = validation if is_held_out(example.tenant_id, example.slide_id, share) else training
        side.append(example)
    return ValidationSplit(training=tuple(training), validation=tuple(validation))
