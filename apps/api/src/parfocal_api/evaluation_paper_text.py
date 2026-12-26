from __future__ import annotations

from typing import TYPE_CHECKING

from parfocal_api.evaluation_paper import (
    ANSWER_WORDS,
    Bars,
    ChangeRows,
    Empty,
    Figure,
    Lead,
    Lines,
    Matrix,
    Note,
    ObjectsTable,
    Picture,
    Table,
    Tiles,
)

if TYPE_CHECKING:
    from parfocal_api.evaluation_paper import Paper, Part


def part_texts(part: Part) -> list[str]:
    match part:
        case Tiles():
            return [
                text
                for value, label, *rest in part.tiles
                for text in (value, *(item for item in rest if item), label)
            ]
        case Table():
            return [*part.head, *(cell for row in part.rows for cell in row)]
        case ObjectsTable():
            return [
                "ID",
                "Slide",
                "Object",
                *part.people,
                *(
                    text
                    for row in part.rows
                    for text in (*row[:3], *(ANSWER_WORDS.get(given, given) for given in row[3]))
                ),
            ]
        case Matrix():
            return [
                "Consensus of the reviewers",
                *part.classes,
                *(
                    text
                    for name, counts in zip(part.classes, part.counts, strict=True)
                    for text in (name, *map(str, counts))
                ),
                part.caption,
            ]
        case Bars():
            heading = [part.heading] if part.heading else []
            return [*heading, *(text for label, count in part.rows for text in (label, str(count)))]
        case Picture():
            return []
        case Lines():
            return list(part.lines)
        case Lead():
            return [part.text, part.under] if part.under else [part.text]
        case Note() | Empty():
            return [part.text]
        case Figure():
            return [part.caption] if part.caption else []
        case ChangeRows():
            return [cell for row in part.rows for cell in row]


def text_of(paper: Paper) -> list[list[str]]:
    pages: list[list[str]] = []
    for sheet in paper.sheets:
        texts = [sheet.header] if sheet.header else []
        if sheet.letterhead:
            head = sheet.letterhead
            texts += [head.lab_short, head.lab_name, head.kind, head.title, *head.lines]
            texts += [text for pair in sheet.facts for text in pair]
        for section in sheet.sections:
            texts += [section.title] if section.title else []
            texts += [text for part in section.parts for text in part_texts(part)]
        texts += [sheet.footer, *([sheet.numbering] if sheet.numbering else [])]
        pages.append(texts)
    return pages
