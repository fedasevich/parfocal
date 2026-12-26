import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.tables import project_classes

ENGINE_COLOURS = {
    "tumor": "#f87171",
    "stroma": "#6ee7b7",
    "immune": "#c084fc",
    "other": "#fbbf24",
}
FALLBACK_PALETTE = (
    "#e6194b",
    "#3cb44b",
    "#4363d8",
    "#f58231",
    "#911eb4",
    "#42d4f4",
    "#f032e6",
    "#bfef45",
    "#fabed4",
    "#469990",
    "#dcbeff",
    "#9a6324",
)
HASH_START = 2166136261
HASH_PRIME = 16777619


def name_hash(name: str) -> int:
    found = HASH_START
    for char in name.lower():
        found = ((found ^ ord(char)) * HASH_PRIME) & 0xFFFFFFFF
    return found


def fallback_colour(name: str) -> str:
    known = ENGINE_COLOURS.get(name.lower())
    return known or FALLBACK_PALETTE[name_hash(name) % len(FALLBACK_PALETTE)]


def colour_of(name: str, colours: dict[str, str]) -> str:
    return colours.get(name.lower()) or fallback_colour(name)


def rgb_of(colour: str) -> list[int]:
    return [int(colour[index : index + 2], 16) for index in (1, 3, 5)]


def classification_in(name: str | None, colours: dict[str, str] | None) -> dict[str, Any]:
    if not name:
        return {}
    painted = {} if colours is None else {"color": rgb_of(colour_of(name, colours))}
    return {"classification": {"name": name, **painted}}


async def project_colours(connection: AsyncConnection, project_id: uuid.UUID) -> dict[str, str]:
    rows = await connection.execute(
        select(project_classes.c.name, project_classes.c.colour).where(
            project_classes.c.project_id == project_id
        )
    )
    return {row.name.lower(): row.colour for row in rows}
