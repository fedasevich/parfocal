from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum

from parfocal_common.object_ids import LOOSE_FOLDER
from parfocal_common.pairing import clean_path

FOLDER_NAME_LENGTH = 100


class FolderRule(StrEnum):
    FOLDER = "folder"
    PICKED = "picked"


class FoldersFrom(StrEnum):
    NAMES = "names"
    NONE = "none"


@dataclass(frozen=True)
class FolderGuess:
    name: str
    rule: FolderRule


def usable(name: str) -> str | None:
    cleaned = name.strip()
    if not cleaned or cleaned == LOOSE_FOLDER or len(cleaned) > FOLDER_NAME_LENGTH:
        return None
    return cleaned


def folders_of(path: str) -> tuple[str, ...]:
    return clean_path(path).parent.parts


def drop_root(paths: Sequence[str]) -> tuple[str, ...]:
    if not paths:
        return ()
    shared = list(folders_of(paths[0]))
    for path in paths[1:]:
        folders = folders_of(path)
        length = 0
        while length < min(len(shared), len(folders)) and shared[length] == folders[length]:
            length += 1
        del shared[length:]
    return tuple(shared)


def folder_of(path: str, root: Sequence[str]) -> FolderGuess | None:
    folders = folders_of(path)
    below = folders[len(root) :] if folders[: len(root)] == tuple(root) else folders
    if not below:
        return None
    name = usable(below[-1])
    return FolderGuess(name, FolderRule.FOLDER) if name is not None else None


def sort_slides(
    slides: Sequence[str],
    dropped: Sequence[str] = (),
    folders_from: FoldersFrom = FoldersFrom.NAMES,
) -> dict[str, FolderGuess | None]:
    if folders_from is FoldersFrom.NONE:
        return dict.fromkeys(slides)
    root = drop_root([*slides, *dropped])
    if root and all(folders_of(path) == root for path in slides):
        root = root[:-1]
    return {path: folder_of(path, root) for path in slides}
