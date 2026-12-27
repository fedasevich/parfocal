from typing import Annotated

from pydantic import BaseModel, Field, model_validator

from parfocal_api.tables import CountWay
from parfocal_common.stain_counting import START_CUTOFF, START_UNDEFINED

StartCutoff = Annotated[float, Field(ge=0, le=3, allow_inf_nan=False)]
StartBand = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]


class CountSettings(BaseModel):
    way: CountWay = Field(description="One shared count per slide, or one count per person")
    cutoff: StartCutoff = START_CUTOFF
    undefined: StartBand = START_UNDEFINED


class TaskCountSettings(CountSettings):
    started: bool = Field(description="True once anyone changed or submitted a count")


class CountSettingsChange(BaseModel):
    way: CountWay | None = None
    cutoff: StartCutoff | None = None
    undefined: StartBand | None = None

    @model_validator(mode="after")
    def has_change(self) -> CountSettingsChange:
        if self.way is None and self.cutoff is None and self.undefined is None:
            raise ValueError("Change at least one thing")
        return self
