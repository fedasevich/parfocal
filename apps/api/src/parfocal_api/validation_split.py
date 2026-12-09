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


class SplitCounts(BaseModel):
    model_config = ConfigDict(extra="forbid")

    training: int
    validation: int
    held_out_share: float = HELD_OUT_SHARE


def side_of(tenant_id: uuid.UUID, slide_id: uuid.UUID, share: float = HELD_OUT_SHARE) -> SplitSide:
    return SplitSide.VALIDATION if is_held_out(tenant_id, slide_id, share) else SplitSide.TRAINING


def counted(sides: Iterable[SplitSide | None]) -> SplitCounts:
    listed = list(sides)
    return SplitCounts(
        training=listed.count(SplitSide.TRAINING), validation=listed.count(SplitSide.VALIDATION)
    )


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
