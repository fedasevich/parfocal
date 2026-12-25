import uuid
from collections.abc import Collection
from typing import Any

from pydantic import BaseModel
from sqlalchemy import select, text, tuple_
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.outline_gaps import IN_FORCE, OPEN_TASKS_OF_PROJECTS
from parfocal_api.tables import disagreement_decisions, result_objects, review_task_slides
from parfocal_common.object_ids import Letter, ObjectId
from parfocal_common.object_lineage import Fate, Key, Retired, current, descendants

type TaskKey = tuple[uuid.UUID, uuid.UUID, str, int]
type Shape = tuple[frozenset[Key], frozenset[Key]]

UNTOUCHED: Shape = (frozenset(), frozenset())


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


REGROUPED = text(regrouped_sql("e.task_id = ANY(:task_ids)"))
OPEN_REGROUPED = text(regrouped_sql(f"e.task_id IN ({OPEN_TASKS_OF_PROJECTS})"))


def shapes_of(fates: dict[Key, Fate]) -> dict[int, Shape]:
    merged: dict[int, set[Key]] = {}
    split: dict[int, set[Key]] = {}
    for key, fate in fates.items():
        if fate.retired is Retired.MERGED:
            keeper = key
            while (into := fates.get(keeper)) is not None and into.merged_into is not None:
                keeper = into.merged_into
            if keeper[0] != key[0]:
                merged.setdefault(keeper[0], set()).add(key)
        elif fate.retired is Retired.SPLIT and key[1] == "":
            live = set(current(fates, key))
            if len(live) != 1 or any(fates[part].deleted for part in descendants(fates, key)):
                split[key[0]] = live
    return {
        number: (frozenset(merged.get(number, ())), frozenset(split.get(number, ())))
        for number in merged.keys() | split.keys()
    }


def name_of(key: Key) -> str:
    return ObjectId(Letter.REGION, *key).text(ascii=True)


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
    found: Regroupings = {}
    for place, by_user in fates.items():
        shapes = {user_id: shapes_of(edits) for user_id, edits in by_user.items()}
        for number in {number for made in shapes.values() for number in made}:
            given_by = {
                user_id: shapes.get(user_id, {}).get(number, UNTOUCHED)
                for user_id in reviewers[place]
            }
            if len(set(given_by.values())) > 1:
                found[(*place, "region", number)] = [
                    Regrouping(
                        user_id=user_id,
                        merged_with=[name_of(key) for key in sorted(merged)],
                        parts=len(parts),
                    )
                    for user_id, (merged, parts) in sorted(given_by.items())
                    if (merged, parts) != UNTOUCHED
                ]
    return found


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
