from bisect import bisect_left
from collections.abc import Iterable
from dataclasses import dataclass

from parfocal_common.evaluation import (
    Added,
    AiObject,
    Consensus,
    Counts,
    confusion,
    consensus,
    overall,
)

TOP_SCORE = 255
STEPS = 100


def shown_score(score: int) -> float:
    return round(score / TOP_SCORE, 4)


LOWEST_KEPT = tuple(
    next(score for score in range(TOP_SCORE + 1) if shown_score(score) >= step / STEPS)
    for step in range(STEPS + 1)
)
EVERY_CLASS = "all"


@dataclass(frozen=True)
class ScoredGroup:
    kind: str
    class_name: str
    right: tuple[int, ...]
    wrong: tuple[int, ...]
    counts: Counts

    @property
    def judged(self) -> int:
        return len(self.right) + len(self.wrong)

    @property
    def real(self) -> int:
        return self.counts.true_positives + self.counts.false_negatives

    def kept_right(self) -> list[int]:
        return kept(self.right)

    def kept_wrong(self) -> list[int]:
        return kept(self.wrong)


def kept(scores: tuple[int, ...]) -> list[int]:
    return [len(scores) - bisect_left(scores, lowest) for lowest in LOWEST_KEPT]


def scored_groups(objects: Iterable[AiObject], added: Iterable[Added]) -> list[ScoredGroup]:
    scored = [(item, item.score) for item in objects if item.score is not None]
    table = confusion([item for item, _ in scored], added)
    scores: dict[tuple[str, str | None, Consensus], list[int]] = {}
    for item, score in scored:
        found = consensus(item)
        for name in (item.class_name, None):
            scores.setdefault((item.kind, name, found), []).append(score)

    def group(kind: str, name: str | None, counts: Counts) -> ScoredGroup:
        return ScoredGroup(
            kind,
            EVERY_CLASS if name is None else name,
            tuple(sorted(scores.get((kind, name, Consensus.AGREE), ()))),
            tuple(sorted(scores.get((kind, name, Consensus.DISAGREE), ()))),
            counts,
        )

    kinds = sorted({item.kind for item, _ in scored}, reverse=True)
    return [
        *(group(kind, None, overall(table, kind)) for kind in kinds),
        *(
            group(kind, name, counts)
            for (kind, name), counts in sorted(table.items(), key=lambda row: row[0])
            if kind in kinds
        ),
    ]
