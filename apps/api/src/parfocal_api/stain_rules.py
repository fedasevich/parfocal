from typing import Annotated, Self

from pydantic import BaseModel, Field, model_validator

from parfocal_api.problems import NotFoundError
from parfocal_common.stain_counting import (
    DAB,
    GRADES,
    HEMATOXYLIN,
    START_CUTOFF,
    START_UNDEFINED,
    CountRules,
)

Density = Annotated[float, Field(ge=0, le=3, allow_inf_nan=False)]
Part = Annotated[float, Field(ge=-1, le=3, allow_inf_nan=False)]
StainColour = Annotated[list[Part], Field(min_length=3, max_length=3)]


class StainNotMeasuredError(NotFoundError):
    code = "stain-not-measured"
    title = "The stain of these cells is not measured yet"


class StainRules(BaseModel):
    cutoffs: Annotated[list[Density], Field(min_length=1, max_length=3)] = [START_CUTOFF]
    undefined: Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)] = START_UNDEFINED
    hematoxylin: StainColour = list(HEMATOXYLIN)
    dab: StainColour = list(DAB)
    classes_left_out: Annotated[
        list[Annotated[int, Field(ge=0, le=255)]], Field(max_length=256)
    ] = []

    @model_validator(mode="after")
    def fits_together(self) -> Self:
        if len(self.cutoffs) == 2:
            raise ValueError("A count has one cutoff or three")
        if any(low >= high for low, high in zip(self.cutoffs, self.cutoffs[1:], strict=False)):
            raise ValueError("Each cutoff is higher than the one before")
        if len(self.cutoffs) == len(GRADES) and self.undefined > 0:
            raise ValueError("A count with three cutoffs has no undefined band")
        return self

    def rules(self) -> CountRules:
        return CountRules(
            tuple(self.cutoffs),
            self.undefined,
            (self.hematoxylin[0], self.hematoxylin[1], self.hematoxylin[2]),
            (self.dab[0], self.dab[1], self.dab[2]),
            frozenset(self.classes_left_out),
        )
