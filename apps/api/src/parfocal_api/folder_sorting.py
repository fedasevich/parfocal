import uuid
from dataclasses import dataclass
from enum import StrEnum
from typing import Annotated

from fastapi import APIRouter
from pydantic import AfterValidator, BaseModel, Field, StringConstraints, model_validator
from sqlalchemy import insert, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, record
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.folder_creation import (
    FolderNameTakenError,
    not_the_loose_marker,
)
from parfocal_api.folders import next_folder_position
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import MemberPrincipal, Principal
from parfocal_api.problems import BadRequestError
from parfocal_api.project_storage import ProjectRoom, room_of
from parfocal_api.projects import require_open_project, require_owner, visible
from parfocal_api.result_pairing import (
    MAX_FILES,
    DroppedFile,
    PairedSlide,
    ResultPairing,
    existing_slides,
    pairing_name,
    slide_of,
)
from parfocal_api.result_sets import require_uploading
from parfocal_api.slide_ingest import label_of
from parfocal_api.tables import folders, slides, uploads
from parfocal_api.uploads import Settings, paired_slide
from parfocal_common.pairing import (
    Certainty,
    FileKind,
    Outcome,
    PairBy,
    ResultFile,
    Rule,
    SlideCandidate,
    embedded_hint,
    kind_of,
    pair_results,
)
from parfocal_common.sorting import FolderGuess, FolderRule, FoldersFrom, sort_slides

type FolderName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=100),
    AfterValidator(not_the_loose_marker),
]


class SortedFile(DroppedFile):
    size: Annotated[int, Field(ge=1)] | None = None


class SlideDecision(BaseModel):
    path: str
    folder_name: FolderName | None = None
    in_project: bool = False
    keep: bool | None = None

    @model_validator(mode="after")
    def folder_or_project(self) -> SlideDecision:
        if self.folder_name is not None and self.in_project:
            raise ValueError("A slide goes to a folder or stays in the project, not both")
        return self


class ResultDecision(BaseModel):
    path: str
    slide_path: str | None = None
    slide_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def one_slide(self) -> ResultDecision:
        if self.slide_path is not None and self.slide_id is not None:
            raise ValueError("Name a dropped slide or a slide in the project, not both")
        return self


class SortingRequest(BaseModel):
    project_id: uuid.UUID
    folders: FoldersFrom = FoldersFrom.NAMES
    by: PairBy = PairBy.AUTO
    files: Annotated[list[SortedFile], Field(min_length=1, max_length=MAX_FILES)]
    slide_decisions: Annotated[list[SlideDecision], Field(max_length=MAX_FILES)] = []
    result_decisions: Annotated[list[ResultDecision], Field(max_length=MAX_FILES)] = []


class SlideOutcome(StrEnum):
    IN_FOLDER = "in-folder"
    IN_PROJECT = "in-project"
    LEFT_OUT = "left-out"


class SortedFolder(BaseModel):
    name: str
    folder_id: uuid.UUID | None


class SortedSlide(BaseModel):
    path: str
    outcome: SlideOutcome
    folder: SortedFolder | None
    rule: FolderRule | None
    duplicate_of: uuid.UUID | None


class Sorting(BaseModel):
    slides: list[SortedSlide]
    results: list[ResultPairing]
    others: list[str]
    new_folders: list[str]
    room: ProjectRoom


class NotADroppedSlideError(BadRequestError):
    code = "not-a-dropped-slide"
    title = "A result can only go to a slide in this drop that is kept, or to a project slide"


class NotADroppedFileError(BadRequestError):
    code = "not-a-dropped-file"
    title = "A decision names a file that is not in this drop"


@dataclass
class Draft:
    project_id: uuid.UUID
    tenant_id: uuid.UUID
    slides: list[SortedSlide]
    results: list[ResultPairing]
    others: list[str]
    sizes: dict[str, int | None]


router = APIRouter(prefix="/api/uploads", tags=["uploads"])


def guesses_of(
    request: SortingRequest, slide_paths: list[str], all_paths: list[str]
) -> dict[str, FolderGuess | None]:
    guesses = sort_slides(slide_paths, all_paths, request.folders)
    for decision in request.slide_decisions:
        if decision.folder_name is not None:
            guesses[decision.path] = FolderGuess(decision.folder_name, FolderRule.PICKED)
        elif decision.in_project:
            guesses[decision.path] = None
    return guesses


async def folder_ids(
    connection: AsyncConnection, project_id: uuid.UUID, names: set[str]
) -> dict[str, uuid.UUID]:
    if not names:
        return {}
    rows = await connection.execute(
        select(folders.c.name, folders.c.id).where(
            folders.c.project_id == project_id,
            folders.c.name.in_(names),
            folders.c.deleted_at.is_(None),
        )
    )
    return {row.name: row.id for row in rows}


async def duplicates(
    connection: AsyncConnection,
    project_id: uuid.UUID,
    places: dict[str, uuid.UUID | None],
    sizes: dict[str, int | None],
) -> dict[str, uuid.UUID]:
    labels = {label_of(path) for path in places}
    if not labels:
        return {}
    rows = await connection.execute(
        select(
            slides.c.id,
            slides.c.folder_id,
            slides.c.label,
            slides.c.file_bytes,
            uploads.c.file_name,
        )
        .outerjoin(uploads, uploads.c.id == slides.c.upload_id)
        .where(slides.c.project_id == project_id, slides.c.deleted_at.is_(None))
    )
    held = {(row.folder_id, name): row for row in rows if (name := pairing_name(row)) in labels}
    found: dict[str, uuid.UUID] = {}
    for path, folder_id in places.items():
        row = held.get((folder_id, label_of(path)))
        if row is None:
            continue
        size = sizes.get(path)
        if size is not None and row.file_bytes is not None and size != row.file_bytes:
            continue
        found[path] = row.id
    return found


def sorted_slide(
    path: str, guess: FolderGuess | None, known: dict[str, uuid.UUID], copy: uuid.UUID | None
) -> SortedSlide:
    folder = SortedFolder(name=guess.name, folder_id=known.get(guess.name)) if guess else None
    return SortedSlide(
        path=path,
        outcome=SlideOutcome.IN_FOLDER if guess else SlideOutcome.IN_PROJECT,
        folder=folder,
        rule=guess.rule if guess else None,
        duplicate_of=copy,
    )


async def draft_of(
    connection: AsyncConnection, principal: Principal, request: SortingRequest
) -> Draft:
    project = await visible(connection, principal, request.project_id)
    await require_uploading(connection, principal, project.id, project.archived_at is not None)
    kinds = {item.path: item.kind or kind_of(item.path) for item in request.files}
    slide_paths = [path for path, kind in kinds.items() if kind is FileKind.SLIDE]
    named = {decision.path for decision in request.slide_decisions} | {
        decision.path for decision in request.result_decisions
    }
    if not named <= kinds.keys():
        raise NotADroppedFileError
    guesses = guesses_of(request, slide_paths, list(kinds))
    known = await folder_ids(
        connection, project.id, {guess.name for guess in guesses.values() if guess is not None}
    )
    places = {
        path: known.get(guess.name) if guess is not None else None
        for path, guess in guesses.items()
        if guess is None or guess.name in known
    }
    sizes = {item.path: item.size for item in request.files}
    copies = await duplicates(connection, project.id, places, sizes)
    keep = {decision.path: decision.keep for decision in request.slide_decisions}
    sorted_slides: list[SortedSlide] = []
    for path in slide_paths:
        entry = sorted_slide(path, guesses[path], known, copies.get(path))
        wanted = keep.get(path)
        if wanted is False or (wanted is None and entry.duplicate_of is not None):
            entry.outcome = SlideOutcome.LEFT_OUT
        sorted_slides.append(entry)
    kept = [entry.path for entry in sorted_slides if entry.outcome is not SlideOutcome.LEFT_OUT]
    candidates = [
        *(SlideCandidate(key=path, name=path, path=path) for path in kept),
        *await existing_slides(connection, project.id, None),
    ]
    results = [
        ResultFile(item.path, embedded_hint(item.head, item.path) if item.head else None)
        for item in request.files
        if kinds[item.path] is FileKind.RESULT
    ]
    pairings = [
        ResultPairing(
            path=pairing.path,
            outcome=pairing.outcome,
            slide=slide_of(pairing.slide) if pairing.slide is not None else None,
            rule=pairing.rule,
            certainty=pairing.certainty,
            candidates=[slide_of(key) for key in pairing.candidates],
        )
        for pairing in pair_results(results, candidates, request.by)
    ]
    return Draft(
        project_id=project.id,
        tenant_id=project.tenant_id,
        slides=sorted_slides,
        results=pairings,
        others=[path for path, kind in kinds.items() if kind is FileKind.OTHER],
        sizes=sizes,
    )


async def picked_slide(
    connection: AsyncConnection, draft: Draft, decision: ResultDecision
) -> PairedSlide | None:
    if decision.slide_id is not None:
        await paired_slide(connection, draft.project_id, decision.slide_id)
        return PairedSlide(path=None, slide_id=decision.slide_id)
    if decision.slide_path is None:
        return None
    kept = {entry.path for entry in draft.slides if entry.outcome is not SlideOutcome.LEFT_OUT}
    if decision.slide_path not in kept:
        raise NotADroppedSlideError
    return PairedSlide(path=decision.slide_path, slide_id=None)


async def decide_results(
    connection: AsyncConnection, draft: Draft, decisions: list[ResultDecision]
) -> list[ResultPairing]:
    chosen = {decision.path: decision for decision in decisions}
    decided: list[ResultPairing] = []
    for pairing in draft.results:
        decision = chosen.get(pairing.path)
        if decision is None:
            decided.append(pairing)
            continue
        slide = await picked_slide(connection, draft, decision)
        decided.append(
            ResultPairing(
                path=pairing.path,
                outcome=Outcome.PAIRED if slide else Outcome.UNMATCHED,
                slide=slide,
                rule=Rule.PICKED if slide else None,
                certainty=Certainty.SURE if slide else None,
                candidates=[],
            )
        )
    return decided


def missing_folders(draft: Draft) -> list[str]:
    return sorted(
        {
            entry.folder.name
            for entry in draft.slides
            if entry.folder is not None
            and entry.folder.folder_id is None
            and entry.outcome is not SlideOutcome.LEFT_OUT
        }
    )


def needed_bytes(draft: Draft, results: list[ResultPairing]) -> int:
    kept = [entry.path for entry in draft.slides if entry.outcome is not SlideOutcome.LEFT_OUT]
    paired = [pairing.path for pairing in results if pairing.slide is not None]
    return sum(draft.sizes.get(path) or 0 for path in [*kept, *paired])


async def sorting_of(
    connection: AsyncConnection, draft: Draft, request: SortingRequest, allowance: int | None
) -> Sorting:
    results = await decide_results(connection, draft, request.result_decisions)
    return Sorting(
        slides=draft.slides,
        results=results,
        others=draft.others,
        new_folders=missing_folders(draft),
        room=await room_of(connection, draft.project_id, needed_bytes(draft, results), allowance),
    )


async def create_folders(
    connection: AsyncConnection, principal: Principal, draft: Draft, names: list[str]
) -> dict[str, uuid.UUID]:
    author = principal.user_id if isinstance(principal, MemberPrincipal) else None
    await require_owner(connection, principal, draft.project_id)
    await require_open_project(connection, draft.project_id)
    created = {name: uuid.uuid4() for name in names}
    first_position = await connection.scalar(select(next_folder_position(draft.project_id)))
    try:
        async with connection.begin_nested():
            await connection.execute(
                insert(folders),
                [
                    {
                        "id": folder_id,
                        "tenant_id": draft.tenant_id,
                        "project_id": draft.project_id,
                        "name": name,
                        "position": (first_position or 1) + place,
                        "created_by_user_id": author,
                    }
                    for place, (name, folder_id) in enumerate(created.items())
                ],
            )
    except IntegrityError as error:
        raise FolderNameTakenError from error
    for folder_id in created.values():
        await record(
            connection,
            actor_of(principal),
            AuditAction.FOLDER_CREATED,
            AuditTarget.FOLDER,
            folder_id,
            tenant_id=draft.tenant_id,
        )
    return created


def placed(draft: Draft, created: dict[str, uuid.UUID]) -> None:
    for entry in draft.slides:
        if entry.folder is not None and entry.folder.folder_id is None:
            entry.folder.folder_id = created.get(entry.folder.name)


@router.post(
    "/sorting",
    operation_id="sortDroppedFiles",
    **require(Permission.UPLOAD_SLIDES, write=True),
)
async def sort_dropped_files(
    request: SortingRequest,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    settings: Settings,
) -> Sorting:
    draft = await draft_of(connection, principal, request)
    return await sorting_of(connection, draft, request, settings.project_storage_allowance_bytes)


@router.post(
    "/sorting/apply",
    operation_id="applyDroppedFiles",
    **require(Permission.UPLOAD_SLIDES, write=True),
)
async def apply_dropped_files(
    request: SortingRequest,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    settings: Settings,
) -> Sorting:
    draft = await draft_of(connection, principal, request)
    names = missing_folders(draft)
    created: dict[str, uuid.UUID] = (
        await create_folders(connection, principal, draft, names) if names else {}
    )
    placed(draft, created)
    sorting = await sorting_of(connection, draft, request, settings.project_storage_allowance_bytes)
    return sorting.model_copy(update={"new_folders": names})
