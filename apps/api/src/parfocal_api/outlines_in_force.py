import json
import uuid
from collections import Counter, defaultdict
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import Text, func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.review_locks import answers_in_force
from parfocal_api.shared_reads import Later, ready, shared_reads
from parfocal_api.tables import review_decisions, review_edit_versions, review_edits
from parfocal_common import evaluation as engine
from parfocal_common.object_lineage import Fate, Retired
from parfocal_common.object_lineage import Key as Place

type Key = tuple[str, int]
type Merges = dict[tuple[uuid.UUID, Place], Place]


@dataclass(frozen=True)
class Part:
    split: str
    geometry: str
    class_id: uuid.UUID | None

    def stored(self) -> dict[str, Any]:
        return {
            "split": self.split,
            "class_id": None if self.class_id is None else str(self.class_id),
            "geometry": json.loads(self.geometry),
        }


@dataclass(frozen=True)
class Redraw:
    geometry: str | None
    user_id: uuid.UUID | None
    parts: tuple[Part, ...] = ()
    picked_from: uuid.UUID | None = None


@dataclass(frozen=True)
class Retype:
    class_id: uuid.UUID
    user_id: uuid.UUID | None


@dataclass(frozen=True)
class Facts:
    decisions: dict[Key, list[Any]] = field(default_factory=dict[Key, list[Any]])
    adjudicated: dict[Key, Any] = field(default_factory=dict[Key, Any])
    redraws: dict[Key, list[Redraw]] = field(default_factory=dict[Key, list[Redraw]])
    retypes: dict[Key, list[Retype]] = field(default_factory=dict[Key, list[Retype]])
    merges: Merges = field(default_factory=dict[tuple[uuid.UUID, Place], Place])

    def redraw(self, key: Key, by: Collection[uuid.UUID | None] | None = None) -> Redraw | None:
        return next((d for d in self.redraws.get(key, []) if by is None or d.user_id in by), None)

    def retype(self, key: Key, by: Collection[uuid.UUID | None] | None = None) -> Retype | None:
        return next((r for r in self.retypes.get(key, []) if by is None or r.user_id in by), None)

    def settled(self, key: Key) -> Redraw | None:
        ruling = self.adjudicated.get(key)
        if ruling is None or ruling.outline_geojson is None:
            return None
        return Redraw(
            ruling.outline_geojson,
            ruling.outline_from_user_id or ruling.outline_by_user_id,
            tuple(
                Part(
                    part["split"],
                    json.dumps(part["geometry"]),
                    None if part["class_id"] is None else uuid.UUID(part["class_id"]),
                )
                for part in ruling.outline_parts or ()
            ),
            ruling.outline_from_user_id,
        )

    def upheld(self, key: Key) -> set[uuid.UUID | None] | None:
        ruling = self.adjudicated.get(key)
        if ruling is None or ruling.value is None:
            return None
        return {row.user_id for row in self.decisions.get(key, []) if row.value == engine.AGREE}

    def agreed_drawing(self, key: Key) -> Redraw | None:
        return self.settled(key) or self.redraw(key, self.upheld(key))


def keeper_of(fates: Mapping[Place, Fate], place: Place) -> Place:
    while (fate := fates.get(place)) is not None and fate.merged_into is not None:
        place = fate.merged_into
    return place


def leaves_of(fates: Mapping[Place, Fate], number: int) -> list[Place]:
    return sorted(
        place
        for place, fate in fates.items()
        if place[0] == number
        and place[1]
        and fate.retired is not Retired.SPLIT
        and (fate.retired is None or keeper_of(fates, place)[0] != number)
    )


def absorbed(fates: Mapping[Place, Fate]) -> dict[int, int]:
    found: dict[int, int] = {}
    for number, split in fates:
        retired = None if split else fates[(number, split)].retired
        if retired is None:
            continue
        left = (
            [(number, "")]
            if retired is Retired.MERGED
            else [place for place in leaves_of(fates, number) if not fates[place].deleted]
        )
        keepers = [keeper_of(fates, place)[0] for place in left]
        if keepers and number not in keepers:
            found[number] = keepers[0]
    return found


def swallowed(merges: Merges, drawings: Mapping[Key, Redraw]) -> set[Place]:
    found: set[Place] = set()
    for user_id, place in sorted(merges, key=lambda merge: merge[1]):
        keeper = place
        while (user_id, keeper) in merges:
            keeper = merges[(user_id, keeper)]
        if keeper[0] == place[0] or (keeper[0], "") in found:
            continue
        drawing = drawings.get(("region", keeper[0]))
        if drawing is None or drawing.picked_from != user_id:
            continue
        if keeper[1] and not any(part.split.startswith(keeper[1]) for part in drawing.parts):
            continue
        own = drawings.get(("region", place[0]))
        if place[1] and (own is None or own.picked_from != user_id):
            continue
        found.add(place)
    return found


def left_of(number: int, drawing: Redraw, gone: Collection[Place]) -> list[Part]:
    return [part for part in drawing.parts if (number, part.split) not in gone]


async def edit_rows(connection: AsyncConnection, where: list[Any]) -> Sequence[Any]:
    return (
        await connection.execute(
            select(
                review_edits.c.slide_id,
                review_edits.c.user_id,
                review_edits.c.kind,
                review_edits.c.number,
                review_edits.c.split,
                review_edits.c.class_id,
                review_edits.c.deleted,
                review_edits.c.retired,
                review_edits.c.merged_into_number,
                review_edits.c.merged_into_split,
                func.ST_AsGeoJSON(review_edits.c.geometry, type_=Text()).label("geojson"),
            )
            .where(*where, answers_in_force(review_edits))
            .order_by(review_edits.c.created_at, review_edits.c.user_id)
        )
    ).all()


def edits_into(rows: Sequence[Any], facts: dict[uuid.UUID, Facts]) -> None:
    fates: dict[tuple[uuid.UUID, uuid.UUID], dict[Place, Fate]] = defaultdict(dict)
    drawn: dict[tuple[uuid.UUID, uuid.UUID, Place], Any] = {}
    for row in rows:
        if row.kind != "region":
            continue
        place = (row.number, row.split)
        into = (
            None
            if row.merged_into_number is None
            else (row.merged_into_number, row.merged_into_split)
        )
        fates[(row.slide_id, row.user_id)][place] = Fate(
            row.deleted, Retired(row.retired) if row.retired else None, into
        )
        drawn[(row.slide_id, row.user_id, place)] = row
        if into is not None:
            facts[row.slide_id].merges[(row.user_id, place)] = into
    for row in rows:
        if row.split:
            continue
        on_slide = facts[row.slide_id]
        key = (row.kind, row.number)
        if row.retired == Retired.SPLIT:
            mine = fates[(row.slide_id, row.user_id)]
            parts = tuple(
                Part(place[1], shape.geojson, shape.class_id)
                for place in leaves_of(mine, row.number)
                if not mine[place].deleted
                for shape in [drawn[(row.slide_id, row.user_id, place)]]
            )
            if parts:
                on_slide.redraws.setdefault(key, []).append(
                    Redraw(None, row.user_id, parts, row.user_id)
                )
        elif row.retired is None and not row.deleted:
            if row.geojson is not None:
                on_slide.redraws.setdefault(key, []).append(
                    Redraw(row.geojson, row.user_id, picked_from=row.user_id)
                )
            if row.class_id is not None:
                on_slide.retypes.setdefault(key, []).append(Retype(row.class_id, row.user_id))


async def task_facts(
    connection: AsyncConnection,
    task_id: uuid.UUID,
    rulings: Later[Mapping[tuple[uuid.UUID, str, int], Any]],
    slide_id: uuid.UUID | None = None,
    kind: str | None = None,
) -> dict[uuid.UUID, Facts]:
    def on(table: Any) -> list[Any]:
        return [
            table.c.task_id == task_id,
            *([] if slide_id is None else [table.c.slide_id == slide_id]),
            *([] if kind is None else [table.c.kind == kind]),
        ]

    async with shared_reads(connection) as reads:
        decided = reads.start(
            reads.connection.execute(
                select(review_decisions)
                .where(*on(review_decisions), answers_in_force(review_decisions))
                .order_by(review_decisions.c.created_at, review_decisions.c.user_id)
            )
        )
        edited = reads.start(edit_rows(reads.connection, on(review_edits)))
        ruled = await ready(rulings)
    found: dict[uuid.UUID, Facts] = defaultdict(Facts)
    for row in decided.result():
        found[row.slide_id].decisions.setdefault((row.kind, row.number), []).append(row)
    for (on_slide, of_kind, number), ruling in ruled.items():
        if slide_id in (None, on_slide) and kind in (None, of_kind):
            found[on_slide].adjudicated[(of_kind, number)] = ruling
    edits_into(edited.result(), found)
    return found


async def edit_versions_by_slide(
    connection: AsyncConnection, task_id: uuid.UUID, slide_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, Counter[tuple[str, int, str]]]:
    versions = review_edit_versions.c
    found: dict[uuid.UUID, Counter[tuple[str, int, str]]] = defaultdict(Counter)
    for row in await connection.execute(
        select(versions.slide_id, versions.kind, versions.number, versions.split).where(
            versions.task_id == task_id, versions.slide_id.in_(slide_ids)
        )
    ):
        found[row.slide_id][(row.kind, row.number, row.split)] += 1
    return found
