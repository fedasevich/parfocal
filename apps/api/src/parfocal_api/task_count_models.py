import uuid
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Self

from pydantic import BaseModel, Field, StringConstraints, model_validator

from parfocal_api.stain_counts import MAX_CELL, CellStainState
from parfocal_api.tables import CountEditKind, CountWay
from parfocal_common.stain_counting import Mark

MAX_CORNERS = 400
MIN_CORNERS = 3
MAX_MERGED = 20

Coordinate = Annotated[float, Field(ge=0, le=10_000_000, allow_inf_nan=False)]
CellNumber = Annotated[int, Field(ge=1, le=MAX_CELL)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class EditedState(StrEnum):
    POSITIVE = "positive"
    NEGATIVE = "negative"


class CountingPerson(BaseModel):
    user_id: uuid.UUID
    submitted_at: datetime | None


class TaskCountState(CellStainState):
    way: CountWay
    result_set_id: uuid.UUID
    user_id: uuid.UUID | None = Field(
        description="Whose count this is. Null for a shared count, and for someone who has none"
    )
    submitted_at: datetime | None
    submitted_by: uuid.UUID | None
    waiting_for: list[uuid.UUID] = Field(description="People who have not submitted this slide")
    people: list[CountingPerson]
    inside: list[str] | None = Field(
        description="Regions of interest the count stays inside. Null for the whole slide"
    )
    not_countable: str | None = Field(description="Why the slide cannot be counted")


class CountSubmission(BaseModel):
    not_countable: Reason | None = None


class CountedCell(BaseModel):
    cell: int
    mark: Mark | None = Field(description="Null when the cutoff decides")
    marked_by: uuid.UUID | None
    marked_at: datetime | None


class CountEditDraft(BaseModel):
    kind: CountEditKind
    outline: Annotated[
        list[Coordinate],
        Field(
            min_length=2 * MIN_CORNERS,
            max_length=2 * MAX_CORNERS,
            description="Corners as x, y, x, y in pixels of the full slide",
        ),
    ]
    hides: Annotated[list[CellNumber], Field(max_length=MAX_MERGED)] = Field(
        default=[], description="The model's cells that this one replaces"
    )
    state: EditedState

    @model_validator(mode="after")
    def fits_kind(self) -> Self:
        if len(self.outline) % 2:
            raise ValueError("Every corner has an x and a y")
        if len(set(self.hides)) != len(self.hides):
            raise ValueError("A cell appears once")
        replaced = len(self.hides)
        if self.kind is CountEditKind.ADD and replaced:
            raise ValueError("An added cell replaces nothing")
        if self.kind is CountEditKind.RESHAPE and replaced != 1:
            raise ValueError("A reshaped cell replaces one cell")
        if self.kind is CountEditKind.MERGE and replaced < 2:
            raise ValueError("A merged cell replaces two cells or more")
        return self


class CountEditChange(BaseModel):
    state: EditedState


class CountEdit(BaseModel):
    id: uuid.UUID
    kind: CountEditKind
    outline: list[float]
    hides: list[int]
    state: EditedState
    darkness: float | None = Field(description="Null until the server has measured it")
    inside: bool = Field(description="False when it lies outside the regions the count stays in")
    by: uuid.UUID | None
    at: datetime


class InsideCells(BaseModel):
    cells: list[int] | None = Field(
        description="The model's cells inside the regions. Null when the whole slide counts"
    )


class PersonCounted(BaseModel):
    user_id: uuid.UUID
    positive: int
    negative: int
    undefined: int
    left_out: int
    positive_share: float | None
    share_low: float | None = Field(description="The share if every undefined cell were negative")
    share_high: float | None = Field(description="The share if every undefined cell were positive")
    not_countable: str | None


class PairNumbers(BaseModel):
    cells: int = Field(description="The model's cells the two people are compared on")
    same_share: float | None = Field(description="0 to 1. Null when there are no cells")
    kappa: float | None = Field(
        description="Cohen's kappa over positive, negative and left out. "
        "Cells that either person left undefined are not in it. Null when it is not defined"
    )
    kappa_cells: int


class CountPair(BaseModel):
    first_user_id: uuid.UUID
    second_user_id: uuid.UUID
    all: PairNumbers
    doubtful: PairNumbers = Field(
        description="Only the cells that anyone set by hand or that lie within an undefined band"
    )


class CountAgreement(BaseModel):
    people: list[PersonCounted] = Field(description="As each person first submitted")
    mean_share: float | None
    lowest_share: float | None
    highest_share: float | None
    pairs: list[CountPair] = Field(description="Without the people who could not count the slide")


class FinishedCount(BaseModel):
    task_id: uuid.UUID
    task_code: str
    task_name: str
    way: CountWay
    user_id: uuid.UUID | None = Field(description="Null for a shared count")
    submitted_at: datetime
    not_countable: str | None
    positive: int
    negative: int
    undefined: int
    positive_share: float | None
    share_low: float | None
    share_high: float | None
