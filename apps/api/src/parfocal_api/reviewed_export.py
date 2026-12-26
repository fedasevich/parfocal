import csv
import io
import json
import uuid
from dataclasses import dataclass
from enum import StrEnum
from typing import Any

from fastapi import APIRouter
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.blinding import (
    OtherReviewerError,
    claim_hidden_on,
    require_ai_shown,
    require_seeing_reviewer,
    user_of,
)
from parfocal_api.class_colours import classification_in, project_colours
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.csv_safe import safe_row
from parfocal_api.decision_styles import told_decision
from parfocal_api.evaluation import (
    UNCLASSIFIED,
    ai_objects,
    class_names,
    first_of_each_match,
    region_classes,
)
from parfocal_api.outlines_in_force import Facts, Key, left_of, swallowed, task_facts
from parfocal_api.permissions import Permission, require
from parfocal_api.problems import BadRequestError
from parfocal_api.project_access import project_grant, reads_whole
from parfocal_api.projects import code_of
from parfocal_api.queue_rulings import Rulings, rulings_in_force
from parfocal_api.review_locks import drawn_in_force
from parfocal_api.review_objects import ai_claims
from parfocal_api.review_order import Results
from parfocal_api.reviewed_layer import review_slide
from parfocal_api.tables import (
    annotations,
    folders,
    projects,
    result_objects,
    result_set_classes,
    result_sets,
    review_decisions,
    review_edits,
    slides,
)
from parfocal_common import evaluation as engine
from parfocal_common.object_ids import Letter, ObjectId, ObjectPath
from parfocal_common.result_store import ResultStore

OBJECT_TYPES = {"region": "annotation", "cell": "cell"}
LETTERS = {"region": Letter.REGION, "cell": Letter.CELL}


class ExportFormat(StrEnum):
    GEOJSON = "geojson"
    PARFOCAL = "parfocal"
    CSV = "csv"


class ConsensusForOwnersError(OtherReviewerError):
    code = "consensus-for-owners"
    title = "Only project owners and viewers export the consensus"


CLASS_COLUMNS = ("object_id", "path", "kind", "model_class", "final_class", "changed")

router = APIRouter(
    prefix="/api/review-tasks/{task_id}/slides/{slide_id}/export", tags=["review-tasks"]
)


def shape(value: str) -> dict[str, Any]:
    return json.loads(value)


async def path_parts(
    connection: AsyncConnection, slide_id: uuid.UUID
) -> tuple[str, str | None, str]:
    row = (
        await connection.execute(
            select(projects.c.number, folders.c.name.label("folder"), slides.c.label)
            .join(projects, projects.c.id == slides.c.project_id)
            .outerjoin(folders, folders.c.id == slides.c.folder_id)
            .where(slides.c.id == slide_id)
        )
    ).one()
    return code_of(row.number), row.folder, row.label


def item(
    kind: str,
    number: int,
    geometry: dict[str, Any],
    class_name: str | None,
    where: tuple[str, str | None, str],
    details: dict[str, Any],
    *,
    person: bool = False,
    split: str = "",
) -> dict[str, Any]:
    object_id = ObjectId(LETTERS[kind], number, split, person=person)
    path = ObjectPath(where[0], where[1], where[2], object_id)
    return {
        "kind": kind,
        "id": object_id.text(ascii=True),
        "geometry": geometry,
        "class": class_name,
        "parfocal": {"id": object_id.text(ascii=True), "path": path.text(), **details},
    }


def called_class(
    class_id: uuid.UUID | None, source_name: str | None, names: dict[uuid.UUID, str]
) -> str:
    unmapped = source_name or UNCLASSIFIED
    return names.get(class_id, unmapped) if class_id is not None else unmapped


async def ai_regions(connection: AsyncConnection, set_id: uuid.UUID) -> list[Any]:
    return list(
        (
            await connection.execute(
                select(
                    result_objects.c.number,
                    func.ST_AsGeoJSON(result_objects.c.geometry).label("geojson"),
                    result_set_classes.c.source_name,
                )
                .outerjoin(
                    result_set_classes,
                    (result_set_classes.c.result_set_id == result_objects.c.result_set_id)
                    & (result_set_classes.c.position == result_objects.c.class_index),
                )
                .where(result_objects.c.result_set_id == set_id, result_objects.c.kind == "region")
                .order_by(result_objects.c.number)
            )
        ).all()
    )


async def layer_items(
    connection: AsyncConnection,
    store: ResultStore,
    row: Any,
    reviewer: uuid.UUID,
    names: dict[uuid.UUID, str],
    *,
    claim_shown: bool,
) -> list[dict[str, Any]]:
    where = await path_parts(connection, row.slide_id)
    classes = await region_classes(connection, row.task_id, names) if claim_shown else {}
    rows = (
        await connection.execute(
            select(
                review_edits.c.kind,
                review_edits.c.number,
                review_edits.c.split,
                review_edits.c.class_id,
                review_edits.c.deleted,
                review_edits.c.retired,
                review_edits.c.merged_into_number,
                review_edits.c.merged_into_split,
                func.ST_AsGeoJSON(review_edits.c.geometry).label("geojson"),
            )
            .where(
                review_edits.c.task_id == row.task_id,
                review_edits.c.slide_id == row.slide_id,
                review_edits.c.user_id == reviewer,
            )
            .order_by(review_edits.c.number, review_edits.c.split)
        )
    ).all()
    edits = {(edit.kind, edit.number): edit for edit in rows if not edit.split}
    aliases: dict[tuple[int, str], list[str]] = {}
    for edit in rows:
        if edit.merged_into_number is not None:
            into = (edit.merged_into_number, edit.merged_into_split)
            alias = ObjectId(LETTERS[edit.kind], edit.number, edit.split).text(ascii=True)
            aliases.setdefault(into, []).append(alias)
    given = {
        (decision.kind, decision.number): decision
        for decision in await connection.execute(
            select(review_decisions).where(
                review_decisions.c.task_id == row.task_id,
                review_decisions.c.slide_id == row.slide_id,
                review_decisions.c.user_id == reviewer,
            )
        )
    }
    out: list[dict[str, Any]] = []
    for region in await ai_regions(connection, row.result_set_id):
        edit = edits.get(("region", region.number))
        if edit is not None and (edit.deleted or edit.retired):
            continue
        decision = given.get(("region", region.number))
        ai_class = (
            classes.get((row.slide_id, region.number))
            if decision is None or not claim_shown
            else called_class(decision.ai_class_id, region.source_name, names)
        )
        told = (
            told_decision(decision.value, decision.answer, claim_shown=claim_shown)
            if decision
            else None
        )
        changed: list[str] = []
        if edit is not None and edit.class_id is not None:
            changed.append("retyped")
        if edit is not None and edit.geojson is not None:
            changed.append("reshaped")
        out.append(
            item(
                "region",
                region.number,
                shape(edit.geojson) if edit is not None and edit.geojson else shape(region.geojson),
                names.get(edit.class_id) if edit is not None and edit.class_id else ai_class,
                where,
                {
                    "ai_class": ai_class,
                    "changed": changed,
                    "decision": told.value if told else None,
                    "reasons": list(decision.reasons) if decision and told and told.reasons else [],
                    "aliases": aliases.get((region.number, ""), []),
                },
            )
        )
    for part in rows:
        if part.kind == "region" and part.split and not part.retired and not part.deleted:
            out.append(
                item(
                    "region",
                    part.number,
                    shape(part.geojson),
                    names.get(part.class_id)
                    if part.class_id
                    else classes.get((row.slide_id, part.number)),
                    where,
                    {
                        "ai_class": classes.get((row.slide_id, part.number)),
                        "changed": ["split"],
                        "aliases": aliases.get((part.number, part.split), []),
                    },
                    split=part.split,
                )
            )
    cells = {
        number: edit
        for (kind, number), edit in sorted(edits.items())
        if kind == "cell" and not edit.deleted
    }
    claims = await ai_claims(
        connection,
        store,
        row.result_set_id,
        row.slide_id,
        [(Letter.CELL, number) for number in cells],
    )
    for number, edit in cells.items():
        claim = claims.get((Letter.CELL, number))
        geometry = shape(edit.geojson) if edit.geojson else (claim.place if claim else None)
        if geometry is None:
            continue
        ai_class = claim.class_name if claim and claim_shown else None
        out.append(
            item(
                "cell",
                number,
                geometry,
                names.get(edit.class_id) if edit.class_id else ai_class,
                where,
                {
                    "ai_class": ai_class,
                    "changed": [
                        *(["reshaped"] if edit.geojson else []),
                        *(["retyped"] if edit.class_id else []),
                    ],
                },
            )
        )
    for added in await connection.execute(
        select(
            annotations.c.kind,
            annotations.c.number,
            annotations.c.class_id,
            func.ST_AsGeoJSON(annotations.c.geometry).label("geojson"),
        )
        .where(
            annotations.c.task_id == row.task_id,
            annotations.c.slide_id == row.slide_id,
            annotations.c.created_by_user_id == reviewer,
            annotations.c.deleted_at.is_(None),
            annotations.c.kind.in_(["region", "cell"]),
        )
        .order_by(annotations.c.kind, annotations.c.number)
    ):
        out.append(
            item(
                added.kind,
                added.number,
                shape(added.geojson),
                names.get(added.class_id) if added.class_id else None,
                where,
                {"changed": ["added"]},
                person=True,
            )
        )
    return out


def kept_types(facts: Facts) -> dict[Key, uuid.UUID]:
    return {
        key: class_id
        for key, ruling in facts.adjudicated.items()
        if ruling.value == engine.DISAGREE
        and (class_id := ruling.kept_class_id or ruling.answer_class_id) is not None
    }


def agreed_types(facts: Facts, agreed: set[Key]) -> dict[Key, uuid.UUID]:
    found: dict[Key, uuid.UUID] = {}
    for key in agreed:
        ruling = facts.adjudicated.get(key)
        retype = facts.retype(key, facts.upheld(key))
        class_id = (
            (ruling.answer_class_id or ruling.kept_class_id) if ruling is not None else None
        ) or (retype.class_id if retype is not None else None)
        if class_id is not None:
            found[key] = class_id
    return found


def consensus_details(
    key: Key,
    changed: list[str],
    kept: dict[Key, uuid.UUID],
    ai_class: str | None,
    final_class: str | None,
) -> dict[str, Any]:
    if key not in kept:
        if final_class == ai_class:
            return {"consensus": "agree", "changed": changed}
        return {"consensus": "agree", "changed": ["retyped", *changed], "ai_class": ai_class}
    return {"consensus": "disagree", "changed": ["retyped", *changed], "ai_class": ai_class}


@dataclass(frozen=True)
class TaskConsensus:
    classes: dict[tuple[uuid.UUID, int], str]
    agreed: dict[uuid.UUID, set[Key]]
    rulings: Rulings
    added: dict[uuid.UUID, list[Any]]


async def task_consensus(
    connection: AsyncConnection, task_id: uuid.UUID, names: dict[uuid.UUID, str]
) -> TaskConsensus:
    rulings = await rulings_in_force(connection, task_id)
    agreed: dict[uuid.UUID, set[Key]] = {}
    for found in await ai_objects(connection, task_id, names, rulings=rulings):
        if engine.consensus(found) is engine.Consensus.AGREE:
            agreed.setdefault(uuid.UUID(found.slide), set()).add((found.kind, found.number))
    return TaskConsensus(
        await region_classes(connection, task_id, names),
        agreed,
        rulings,
        await added_once(connection, task_id),
    )


async def added_once(connection: AsyncConnection, task_id: uuid.UUID) -> dict[uuid.UUID, list[Any]]:
    rows = (
        await connection.execute(
            select(
                annotations.c.id,
                annotations.c.slide_id,
                annotations.c.kind,
                annotations.c.number,
                annotations.c.class_id,
                func.ST_AsGeoJSON(annotations.c.geometry).label("geojson"),
            )
            .where(
                annotations.c.task_id == task_id,
                annotations.c.deleted_at.is_(None),
                annotations.c.kind.in_(["region", "cell"]),
                drawn_in_force(),
            )
            .order_by(annotations.c.created_at, annotations.c.id)
        )
    ).all()
    first = await first_of_each_match(connection, task_id, [added.id for added in rows])
    found: dict[uuid.UUID, list[Any]] = {}
    for added in rows:
        if added.id in first:
            found.setdefault(added.slide_id, []).append(added)
    return found


async def consensus_items(
    connection: AsyncConnection,
    store: ResultStore,
    row: Any,
    names: dict[uuid.UUID, str],
    whole: TaskConsensus,
) -> list[dict[str, Any]]:
    where = await path_parts(connection, row.slide_id)
    agreed = whole.agreed.get(row.slide_id, set())
    facts = (await task_facts(connection, row.task_id, whole.rulings, row.slide_id))[row.slide_id]
    kept = kept_types(facts)
    drawings = {
        key: drawing
        for key in agreed | kept.keys()
        if (drawing := facts.agreed_drawing(key) if key in agreed else facts.settled(key))
    }
    gone = swallowed(facts.merges, drawings)
    wanted = {
        (kind, number)
        for kind, number in agreed | kept.keys()
        if kind != "region" or (number, "") not in gone
    }

    def drawn_as(key: Key) -> tuple[str | None, list[str]]:
        drawing = drawings.get(key)
        if drawing is None:
            return None, []
        change = "split" if drawing.parts else "reshaped"
        return drawing.geometry, [change, *(["settled"] if facts.settled(key) else [])]

    types = agreed_types(facts, agreed) | kept
    out: list[dict[str, Any]] = []
    for region in await ai_regions(connection, row.result_set_id):
        key = ("region", region.number)
        if key not in wanted:
            continue
        drawing = drawings.get(key)
        found, changed = drawn_as(key)
        ai_class = whole.classes.get((row.slide_id, region.number))
        pieces = (
            [(part.split, part.geometry, part.class_id) for part in left_of(key[1], drawing, gone)]
            if drawing is not None and drawing.parts
            else [("", found or region.geojson, None)]
        )
        for split, geometry, own_class in pieces:
            class_id = own_class or types.get(key)
            final_class = names.get(class_id, ai_class or UNCLASSIFIED) if class_id else ai_class
            out.append(
                item(
                    "region",
                    region.number,
                    shape(geometry),
                    final_class,
                    where,
                    consensus_details(key, changed, kept, ai_class, final_class),
                    split=split,
                )
            )
    cells = sorted(number for kind, number in wanted if kind == "cell")
    claims = await ai_claims(
        connection,
        store,
        row.result_set_id,
        row.slide_id,
        [(Letter.CELL, number) for number in cells],
    )
    for number in cells:
        key = ("cell", number)
        claim = claims.get((Letter.CELL, number))
        found, changed = drawn_as(key)
        geometry = shape(found) if found else (claim.place if claim else None)
        if geometry is None:
            continue
        ai_class = (claim.class_name if claim else "") or UNCLASSIFIED
        final_class = names.get(types[key], ai_class) if key in types else ai_class
        out.append(
            item(
                "cell",
                number,
                geometry,
                final_class,
                where,
                consensus_details(key, changed, kept, ai_class, final_class),
            )
        )
    out.extend(
        item(
            added.kind,
            added.number,
            shape(added.geojson),
            names.get(added.class_id) if added.class_id else None,
            where,
            {"consensus": "added", "changed": ["added"]},
            person=True,
        )
        for added in whole.added.get(row.slide_id, [])
    )
    return out


def as_geojson(
    items: list[dict[str, Any]], colours: dict[str, str] | None = None
) -> dict[str, Any]:
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": entry["id"],
                "geometry": entry["geometry"],
                "properties": {
                    "objectType": OBJECT_TYPES[entry["kind"]],
                    "name": entry["id"],
                    **classification_in(entry["class"], colours),
                    "parfocal": entry["parfocal"],
                },
            }
            for entry in items
        ],
    }


def as_parfocal(items: list[dict[str, Any]], model: str, slide_label: str) -> dict[str, Any]:
    return {
        "format": "parfocal-results",
        "version": 1,
        "slide": {"file_name": slide_label[:255]},
        "model": {"name": model[:120]},
        "objects": [
            {
                "kind": entry["kind"],
                "source_id": entry["id"],
                **({"class": entry["class"]} if entry["class"] else {}),
                "geometry": entry["geometry"],
                "properties": {"parfocal": entry["parfocal"]},
            }
            for entry in items
        ],
    }


def as_class_csv(items: list[dict[str, Any]]) -> str:
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=CLASS_COLUMNS, lineterminator="\n")
    writer.writeheader()
    for entry in items:
        details = entry["parfocal"]
        model_class = details.get(
            "ai_class", entry["class"] if details.get("consensus") == "agree" else None
        )
        writer.writerow(
            safe_row(
                {
                    "object_id": entry["id"],
                    "path": details["path"],
                    "kind": entry["kind"],
                    "model_class": model_class or "",
                    "final_class": entry["class"] or "",
                    "changed": ";".join(details["changed"]),
                }
            )
        )
    return out.getvalue()


@router.get(
    "",
    operation_id="exportReviewedLayer",
    response_model=dict[str, Any],
    **require(Permission.SEE_SLIDES),
)
async def export_reviewed_layer(
    task_id: uuid.UUID,
    slide_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    results: Results,
    format: ExportFormat = ExportFormat.GEOJSON,
    reviewer_id: uuid.UUID | None = None,
    consensus: bool = False,
) -> Any:
    row = await review_slide(connection, principal, task_id, slide_id)
    whole = reads_whole(
        await project_grant(connection, principal, row.project_id, Permission.SEE_SLIDES)
    )
    names = await class_names(connection, row.project_id)
    set_name = await connection.scalar(
        select(result_sets.c.name).where(result_sets.c.id == row.result_set_id)
    )
    if consensus:
        if not whole:
            raise ConsensusForOwnersError
        whole_task = await task_consensus(connection, task_id, names)
        items = await consensus_items(connection, results, row, names, whole_task)
        model = f"{set_name} consensus"
    else:
        reviewer = reviewer_id or user_of(principal)
        if reviewer is None:
            raise BadRequestError("Name the reviewer")
        await require_seeing_reviewer(
            connection, principal, row.project_id, task_id, slide_id, reviewer
        )
        await require_ai_shown(connection, principal, row.project_id, slide_id)
        hidden = await claim_hidden_on(connection, principal, row.project_id, slide_id)
        items = await layer_items(connection, results, row, reviewer, names, claim_shown=not hidden)
        model = f"{set_name} reviewed"
    if format is ExportFormat.CSV:
        return Response(
            as_class_csv(items),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="reviewed-classes.csv"'},
        )
    if format is ExportFormat.GEOJSON:
        return as_geojson(items, await project_colours(connection, row.project_id))
    _, _, slide_label = await path_parts(connection, slide_id)
    return as_parfocal(items, model, slide_label)
