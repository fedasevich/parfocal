from pydantic import BaseModel

from parfocal_common import evaluation as engine
from parfocal_common.agreement import Interval


class IntervalOut(BaseModel):
    low: float
    high: float


class RateOut(BaseModel):
    value: float | None
    numerator: int
    denominator: int
    interval: IntervalOut | None = None


def interval_out(found: Interval | None) -> IntervalOut | None:
    return None if found is None else IntervalOut(low=found.low, high=found.high)


def rate(found: engine.Ratio) -> RateOut:
    return RateOut(
        value=found.value,
        numerator=found.numerator,
        denominator=found.denominator,
        interval=interval_out(found.interval),
    )
