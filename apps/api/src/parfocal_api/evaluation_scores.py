import uuid
from collections.abc import Sequence

from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.drawn_sources import drawn_task_slides
from parfocal_api.evaluation_rates import RateOut, rate
from parfocal_api.model_catalogue import BAND_CUTOFFS, ConfidenceBand
from parfocal_api.tables import ResultSource, result_sets, review_task_slides
from parfocal_api.track_record import MIN_CHECKS, Tally, band_split
from parfocal_common import evaluation as engine
from parfocal_common.score_quality import ScoredGroup, scored_groups

SCORES_MEANING = (
    "How good the AI's scores are against the consensus. Null for a version signed before "
    "the app measured it."
)
KEPT_MEANING = (
    "objects with at least each score, from 0.00 to 1.00 in steps of 0.01. Empty until at "
    "least 20 objects have a clear answer."
)
REAL_MEANING = (
    "Objects the reviewers confirmed or added. A right object below the cutoff counts as "
    "missed, so sensitivity at a cutoff is kept_right divided by real."
)
BANDS_MEANING = (
    "How often the AI was right per score band. The share is null until the band has at "
    "least 5 objects. Empty until at least 20 objects have a clear answer."
)
LEFT_OUT_MEANING = "Objects whose consensus is not sure or undecided, in no other number here"


class BandQuality(BaseModel):
    band: ConfidenceBand
    lowest: float
    judged: int
    right: int
    share: RateOut | None


class GroupQuality(BaseModel):
    kind: str
    class_name: str
    judged: int = Field(description="Objects with an AI score and a clear consensus")
    needed: int = MIN_CHECKS
    real: int = Field(description=REAL_MEANING)
    kept_right: list[int] = Field(description=f"Right {KEPT_MEANING}")
    kept_wrong: list[int] = Field(description=f"Wrong {KEPT_MEANING}")
    bands: list[BandQuality] = Field(description=BANDS_MEANING)


class ScoreCoverage(BaseModel):
    kind: str
    found: int = Field(description="Every object of this kind in the task's AI results")
    judged: int
    left_out: int = Field(description=LEFT_OUT_MEANING)
    without_score: int = Field(description="Judged AI objects that carry no score")


class ScoreQuality(BaseModel):
    overall: list[GroupQuality]
    classes: list[GroupQuality]
    coverage: list[ScoreCoverage]


def band_quality(lowest: float, band: ConfidenceBand, tally: Tally) -> BandQuality:
    return BandQuality(
        band=band,
        lowest=lowest,
        judged=tally.checked,
        right=tally.kept,
        share=None if tally.share is None else rate(engine.ratio(tally.kept, tally.checked)),
    )


def group_quality(group: ScoredGroup) -> GroupQuality:
    enough = group.judged >= MIN_CHECKS
    calls = [
        *((score, True, 1) for score in group.right),
        *((score, False, 1) for score in group.wrong),
    ]
    tallies = band_split(None, calls)
    return GroupQuality(
        kind=group.kind,
        class_name=group.class_name,
        judged=group.judged,
        real=group.real,
        kept_right=group.kept_right() if enough else [],
        kept_wrong=group.kept_wrong() if enough else [],
        bands=[
            band_quality(lowest, band, tallies[band])
            for band, lowest in (BAND_CUTOFFS if enough else ())
        ],
    )


def coverage_of(kind: str, found: int, objects: Sequence[engine.AiObject]) -> ScoreCoverage:
    clear = (engine.Consensus.AGREE, engine.Consensus.DISAGREE)
    judged = [item for item in objects if item.kind == kind and item.decisions]
    settled = [item for item in judged if engine.consensus(item) in clear]
    return ScoreCoverage(
        kind=kind,
        found=found,
        judged=sum(item.score is not None for item in settled),
        left_out=len(judged) - len(settled),
        without_score=sum(item.score is None for item in settled),
    )


async def score_quality(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    objects: Sequence[engine.AiObject],
    added: Sequence[engine.Added],
) -> ScoreQuality:
    totals = (
        await connection.execute(
            select(
                func.coalesce(func.sum(result_sets.c.region_count), 0).label("region"),
                func.coalesce(func.sum(result_sets.c.cell_count), 0).label("cell"),
            )
            .join(review_task_slides, review_task_slides.c.result_set_id == result_sets.c.id)
            .where(
                review_task_slides.c.task_id == task_id,
                result_sets.c.source != ResultSource.DRAWN,
            )
        )
    ).one()
    by_hand = {str(slide) for _, slide in await drawn_task_slides(connection, [task_id])}
    found = [item for item in objects if item.slide not in by_hand]
    groups = scored_groups(found, [item for item in added if item.slide not in by_hand])
    wholes = {group.kind for group in groups}
    each = [group_quality(group) for group in groups]
    return ScoreQuality(
        overall=each[: len(wholes)],
        classes=[group for group in each[len(wholes) :] if group.judged],
        coverage=[
            coverage_of("region", int(totals.region), found),
            coverage_of("cell", int(totals.cell), found),
        ],
    )
