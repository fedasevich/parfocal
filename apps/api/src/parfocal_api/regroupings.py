import uuid
from collections.abc import Collection
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel
from sqlalchemy import Boolean, Float, Integer, Text, Uuid, select, text, tuple_
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.outline_gaps import IN_FORCE, OPEN_TASKS_OF_PROJECTS, overlap_of
from parfocal_api.outlines_in_force import keeper_of, leaves_of
from parfocal_api.tables import disagreement_decisions, result_objects, review_task_slides
from parfocal_common.object_ids import Letter, ObjectId
from parfocal_common.object_lineage import Fate, Key, Retired

type TaskKey = tuple[uuid.UUID, uuid.UUID, str, int]


@dataclass(frozen=True)
class Shape:
    merged: frozenset[Key] = frozenset()
    pieces: int = 0
    leaves: int = 0


UNTOUCHED = Shape()
LIVE_PART = "e.kind = 'region' AND e.split <> '' AND NOT e.deleted AND e.retired IS NULL"


class Regrouping(BaseModel):
    user_id: uuid.UUID
    merged_with: list[str]
    parts: int


type Regroupings = dict[TaskKey, list[Regrouping]]


def regrouped_sql(tasks: str) -> str:
    return (
        "SELECT e.task_id, e.slide_id, e.user_id, e.number, e.split, e.deleted, e.retired, "
        "e.merged_into_number, e.merged_into_split, "
        "ARRAY(SELECT r.user_id FROM review_assignments r WHERE r.task_id = e.task_id "
        "AND r.slide_id = e.slide_id AND r.released_at IS NULL) AS reviewers "
        f"FROM review_edits e WHERE {tasks} AND e.kind = 'region' "
        f"AND (e.split <> '' OR e.retired IS NOT NULL) AND {IN_FORCE}"
    )


REGROUPED = text(regrouped_sql("e.task_id = ANY(:task_ids)")).columns(
    task_id=Uuid,
    slide_id=Uuid,
    user_id=Uuid,
    number=Integer,
    split=Text,
    deleted=Boolean,
    retired=Text,
    merged_into_number=Integer,
    merged_into_split=Text,
    reviewers=ARRAY(Uuid()),
)
OPEN_REGROUPED = text(regrouped_sql(f"e.task_id IN ({OPEN_TASKS_OF_PROJECTS})"))


PIECES = text(
    "WITH pieces AS (SELECT w.task_id, w.slide_id, w.number, r.user_id, p.split, p.class_id, "
    "p.geometry FROM unnest(CAST(:tasks AS uuid[]), CAST(:slides AS uuid[]), "
    "CAST(:numbers AS integer[])) AS w(task_id, slide_id, number) "
    "JOIN review_assignments r ON r.task_id = w.task_id AND r.slide_id = w.slide_id "
    "AND r.released_at IS NULL "
    "JOIN review_task_slides ts ON ts.task_id = w.task_id AND ts.slide_id = w.slide_id "
    "JOIN result_objects o ON o.result_set_id = ts.result_set_id AND o.kind = 'region' "
    "AND o.number = w.number "
    "LEFT JOIN result_set_classes c ON c.result_set_id = o.result_set_id "
    "AND c.position = o.class_index "
    "LEFT JOIN review_edits k ON k.task_id = w.task_id AND k.slide_id = w.slide_id "
    "AND k.user_id = r.user_id AND k.kind = 'region' AND k.number = w.number AND k.split = '' "
    "AND NOT k.deleted AND k.retired IS NULL "
    "JOIN LATERAL (SELECT e.split, COALESCE(e.class_id, c.class_id) AS class_id, e.geometry "
    f"FROM review_edits e WHERE {LIVE_PART} AND e.task_id = w.task_id "
    "AND e.slide_id = w.slide_id AND e.user_id = r.user_id AND e.number = w.number "
    "UNION ALL SELECT '', COALESCE(k.class_id, c.class_id), COALESCE(k.geometry, o.geometry) "
    f"WHERE NOT EXISTS (SELECT 1 FROM review_edits e WHERE {LIVE_PART} "
    "AND e.task_id = w.task_id AND e.slide_id = w.slide_id AND e.user_id = r.user_id "
    "AND e.number = w.number)) p ON true) "
    "SELECT a.task_id, a.slide_id, a.number, a.user_id AS first, b.user_id AS second, "
    "a.split AS first_part, b.split AS second_part, "
    f"{overlap_of('a.geometry', 'b.geometry')} AS overlap, "
    "a.class_id IS NOT DISTINCT FROM b.class_id AS same_class, t.outline_overlap AS needed "
    "FROM pieces a JOIN pieces b ON b.task_id = a.task_id AND b.slide_id = a.slide_id "
    "AND b.number = a.number AND a.user_id < b.user_id JOIN review_tasks t ON t.id = a.task_id"
).columns(
    task_id=Uuid,
    slide_id=Uuid,
    number=Integer,
    first=Uuid,
    second=Uuid,
    first_part=Text,
    second_part=Text,
    overlap=Float,
    same_class=Boolean,
    needed=Integer,
)
SPLIT_OUTLINES = text(
    "SELECT e.task_id, e.slide_id, e.number, e.user_id, "
    "array_agg(ST_AsGeoJSON(e.geometry) ORDER BY e.split) AS parts, "
    "ST_AsGeoJSON(ST_Union(e.geometry)) AS whole "
    f"FROM review_edits e WHERE e.task_id = ANY(:task_ids) AND {LIVE_PART} AND {IN_FORCE} "
    "GROUP BY e.task_id, e.slide_id, e.number, e.user_id ORDER BY e.user_id"
).columns(
    task_id=Uuid,
    slide_id=Uuid,
    number=Integer,
    user_id=Uuid,
    parts=ARRAY(Text()),
    whole=Text,
)


def shapes_of(fates: dict[Key, Fate]) -> dict[int, Shape]:
    merged: dict[int, set[Key]] = {}
    for key, fate in fates.items():
        if fate.retired is Retired.MERGED:
            keeper = keeper_of(fates, key)
            if keeper[0] != key[0]:
                merged.setdefault(keeper[0], set()).add(key)
    split = {
        number: [key for key in leaves_of(fates, number) if not fates[key].deleted]
        for number in {key[0] for key, fate in fates.items() if fate.retired is Retired.SPLIT}
    }
    return {
        number: Shape(
            frozenset(merged.get(number, ())),
            sum(fates[key].retired is None for key in split.get(number, [])),
            len(leaves_of(fates, number)) if split.get(number) else 0,
        )
        for number in merged.keys() | split.keys()
    }


def name_of(key: Key) -> str:
    return ObjectId(Letter.REGION, *key).text(ascii=True)


async def split_apart(
    connection: AsyncConnection, wanted: dict[tuple[uuid.UUID, uuid.UUID, int], int]
) -> set[tuple[uuid.UUID, uuid.UUID, int]]:
    if not wanted:
        return set()
    pairs: dict[Any, list[Any]] = {}
    for row in await connection.execute(
        PIECES,
        {
            "tasks": [key[0] for key in wanted],
            "slides": [key[1] for key in wanted],
            "numbers": [key[2] for key in wanted],
        },
    ):
        place = (row.task_id, row.slide_id, row.number)
        pairs.setdefault((place, row.first, row.second), []).append(row)
    apart: set[tuple[uuid.UUID, uuid.UUID, int]] = set()
    for (place, _, _), rows in pairs.items():
        first: set[str] = set()
        second: set[str] = set()
        for row in sorted(rows, key=lambda row: (-row.overlap, row.first_part, row.second_part)):
            fits = row.same_class and row.overlap * 100 >= row.needed
            if fits and row.first_part not in first and row.second_part not in second:
                first.add(row.first_part)
                second.add(row.second_part)
        if len(first) < wanted[place]:
            apart.add(place)
    return apart


async def found_in(connection: AsyncConnection, query: Any, given: dict[str, Any]) -> Regroupings:
    fates: dict[tuple[uuid.UUID, uuid.UUID], dict[uuid.UUID, dict[Key, Fate]]] = {}
    reviewers: dict[tuple[uuid.UUID, uuid.UUID], list[uuid.UUID]] = {}
    for row in await connection.execute(query, given):
        place = (row.task_id, row.slide_id)
        reviewers[place] = row.reviewers
        fates.setdefault(place, {}).setdefault(row.user_id, {})[(row.number, row.split)] = Fate(
            deleted=row.deleted,
            retired=Retired(row.retired) if row.retired else None,
            merged_into=None
            if row.merged_into_number is None
            else (row.merged_into_number, row.merged_into_split),
        )
    made: dict[tuple[uuid.UUID, uuid.UUID, int], dict[uuid.UUID, Shape]] = {}
    for place, by_user in fates.items():
        shapes = {user_id: shapes_of(edits) for user_id, edits in by_user.items()}
        for number in {number for shape in shapes.values() for number in shape}:
            made[(*place, number)] = {
                user_id: shapes.get(user_id, {}).get(number, UNTOUCHED)
                for user_id in reviewers[place]
            }
    same_count = {
        key: max(shape.pieces, 1)
        for key, by_user in made.items()
        for shape in [next(iter(by_user.values()))]
        if len(by_user) > 1
        and any(item.leaves for item in by_user.values())
        and len({item.merged for item in by_user.values()}) == 1
        and len({max(item.pieces, 1) for item in by_user.values()}) == 1
    }
    apart = await split_apart(connection, same_count)
    return {
        (key[0], key[1], "region", key[2]): [
            Regrouping(
                user_id=user_id,
                merged_with=[name_of(item) for item in sorted(shape.merged)],
                parts=shape.leaves,
            )
            for user_id, shape in sorted(by_user.items())
            if shape != UNTOUCHED
        ]
        for key, by_user in made.items()
        if (key in apart if key in same_count else len(set(by_user.values())) > 1)
    }


async def regroupings(connection: AsyncConnection, task_ids: list[uuid.UUID]) -> Regroupings:
    return await found_in(connection, REGROUPED, {"task_ids": task_ids})


async def open_regroupings(
    connection: AsyncConnection, project_ids: list[uuid.UUID]
) -> Regroupings:
    return await found_in(connection, OPEN_REGROUPED, {"project_ids": project_ids})


async def settled_keys(
    connection: AsyncConnection, keys: Collection[TaskKey]
) -> dict[TaskKey, tuple[bool, bool]]:
    if not keys:
        return {}
    decided = disagreement_decisions.c
    rows = await connection.execute(
        select(
            decided.task_id,
            decided.slide_id,
            decided.kind,
            decided.number,
            decided.value,
            decided.left_open,
        ).where(
            tuple_(decided.task_id, decided.slide_id, decided.kind, decided.number).in_(list(keys))
        )
    )
    found = {
        (row.task_id, row.slide_id, row.kind, row.number): (row.value is not None, row.left_open)
        for row in rows
    }
    return {key: found.get(key, (False, False)) for key in keys}


def ai_region(task_id: uuid.UUID, slide_id: uuid.UUID, number: int) -> Any:
    return (
        select(result_objects.c.geometry)
        .join(
            review_task_slides,
            review_task_slides.c.result_set_id == result_objects.c.result_set_id,
        )
        .where(
            review_task_slides.c.task_id == task_id,
            review_task_slides.c.slide_id == slide_id,
            result_objects.c.kind == "region",
            result_objects.c.number == number,
        )
        .scalar_subquery()
    )
