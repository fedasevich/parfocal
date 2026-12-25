import json
import random
import uuid
from collections import defaultdict
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from itertools import pairwise

from chunk_support import chunk_bytes
from second_count import (
    UNCLASSIFIED,
    Answer,
    Assignment,
    Drawn,
    Found,
    Key,
    Opinion,
    Piece,
    Rect,
    Redraw,
    Ruling,
    Slide,
    TaskRows,
    asked,
    same_object,
)
from workspace_support import (
    join_project,
    make_project,
    make_workspace,
    owner,
)

from parfocal_api.principals import MemberPrincipal
from parfocal_api.tables import Role
from parfocal_common.object_ids import Letter
from parfocal_common.result_store import MissingObjectError
from parfocal_common.review_order import pack

AI_CLASSES = ("Tumor", "Stroma", "Other cells")
PROJECT_CLASSES = ("Tumor", "Stroma", "Immune")
PEOPLE = ("ada", "ben", "cyd")
STAND_IN = "dan"
START = datetime(2026, 3, 2, 8, tzinfo=UTC)
CELL = 2
QUESTIONS = [
    {"kind": "scale", "key": "usable", "label": "Usable?"},
    {
        "kind": "choice",
        "key": "error",
        "label": "Main error",
        "options": ["None", "Missed", "Wrong"],
    },
    {"kind": "yesno", "key": "sign", "label": "Sign as it is?"},
    {"kind": "text", "key": "comment", "label": "Comment"},
]
CERTAINTY = {"1": "disagree", "2": "disagree", "3": "unsure", "4": "agree", "5": "agree"}
REASONS = {
    ("disagree", "region"): ("not_class", "boundary_off", "two_regions", "artefact"),
    ("disagree", "cell"): ("not_a_cell", "wrong_class", "boundary_off", "artefact"),
    ("unsure", "region"): ("need_ihc", "need_second_look", "out_of_focus"),
    ("unsure", "cell"): ("need_ihc", "need_second_look", "out_of_focus"),
}


@dataclass
class Made:
    seed: int
    rows: TaskRows
    scope: str
    hidden_first: bool
    withdrawn: bool
    changes: str | None = None
    task: uuid.UUID = field(default_factory=uuid.uuid4)
    slides: dict[int, uuid.UUID] = field(default_factory=dict)


@dataclass
class Bench:
    people: dict[str, MemberPrincipal]
    project: uuid.UUID
    classes: dict[str, uuid.UUID]

    @property
    def names(self) -> dict[str, str]:
        return {str(who.user_id): name for name, who in self.people.items()}


class MemoryStore:
    def __init__(self) -> None:
        self.held: dict[str, bytes] = {}

    async def get(self, object_key: str) -> bytes:
        try:
            return self.held[object_key]
        except KeyError as error:
            raise MissingObjectError(object_key) from error

    async def get_packed(self, object_key: str) -> bytes:
        return await self.get(object_key)

    async def put(self, object_key: str, data: bytes) -> None:
        self.held[object_key] = data


def moved(shape: Rect, across: int, down: int, grown: int = 0) -> Rect:
    return shape[0] + across, shape[1] + down, shape[2] + across + grown, shape[3] + down


class Maker:
    def __init__(self, seed: int) -> None:
        self.seed = seed
        self.r = random.Random(seed)
        self.changes = {0: "decision", 1: "version"}.get(seed % 12)
        self.people = list(PEOPLE[: self.r.choice((1, 2, 2, 3, 3))])
        self.style = (
            "agree" if self.changes else self.r.choice(("certainty", "agree", "yes-no", "blind"))
        )
        self.scope = self.r.choice(("all-regions", "random-cells", "inside-rois", "inside-rois"))
        self.only = self.r.choice(("agree", "disagree", "unsure")) if seed % 9 == 4 else None
        self.whole = self.changes == "version"
        if self.whole:
            self.people = list(PEOPLE[:2])
            self.scope = "inside-rois"
            self.only = None
        self.number = 0

    def chance(self, share: float) -> bool:
        return self.r.random() < share

    def make(self) -> Made:
        slides = [
            Slide(position, self.r.choice((None, 0.25, 0.5)))
            for position in range(self.r.randint(1, 4))
        ]
        rows = TaskRows(
            style=self.style,
            overlap=60,
            asks_regions=self.scope != "random-cells",
            slides=slides,
            assignments=[],
            found=[],
            questions={str(q["key"]): str(q["kind"]) for q in QUESTIONS},
        )
        hidden = self.chance(0.2) and not self.changes
        for slide in slides:
            self.objects(rows, slide)
            self.assign(rows, slide, hidden)
            for person in [a for a in rows.assignments if a.slide == slide.position]:
                self.work(rows, slide, person)
        self.rule(rows)
        return Made(
            self.seed,
            rows,
            self.scope,
            hidden,
            withdrawn=self.chance(0.05) and not self.changes,
            changes=self.changes,
        )

    def objects(self, rows: TaskRows, slide: Slide) -> None:
        for number in range(1, self.r.randint(0, 4) + 1):
            left, top = self.r.randrange(0, 300, 10), self.r.randrange(0, 200, 10)
            shape = (
                left,
                top,
                left + self.r.randrange(40, 160, 10),
                top + self.r.randrange(40, 160, 10),
            )
            asked = self.scope == "all-regions" or (
                self.scope == "inside-rois" and self.chance(0.7)
            )
            name = self.r.choice((*AI_CLASSES, "Tumor", UNCLASSIFIED))
            rows.found.append(Found(slide.position, "region", number, name, shape, asked))
        for number in range(1, self.r.randint(0, 9) + 1):
            x, y = 40 * number, 500
            asked = self.scope != "all-regions" and self.chance(0.8)
            name = self.r.choice((*AI_CLASSES, "Tumor", UNCLASSIFIED))
            shape = x - 1, y - 1, x + 1, y + 1
            rows.found.append(Found(slide.position, "cell", number, name, shape, asked))

    def assign(self, rows: TaskRows, slide: Slide, hidden: bool) -> None:
        for name in self.people:
            finished = self.whole or self.chance(0.8)
            if self.changes == "decision":
                finished = name != self.people[0]
            rows.assignments.append(
                Assignment(
                    slide.position,
                    name,
                    START + timedelta(hours=slide.position + 3, minutes=self.r.randint(0, 50))
                    if finished
                    else None,
                    first_read=START - timedelta(minutes=self.r.randint(1, 30))
                    if hidden and finished
                    else None,
                )
            )
        if not self.changes and self.chance(0.15):
            leaver = rows.assignments[-1]
            leaver.released = True
            leaver.submitted = None
            leaver.first_read = None
            if self.chance(0.6):
                rows.assignments.append(
                    Assignment(
                        slide.position, STAND_IN, START + timedelta(hours=slide.position + 4)
                    )
                )

    def work(self, rows: TaskRows, slide: Slide, person: Assignment) -> None:
        begun = START + timedelta(hours=slide.position, minutes=self.r.randint(0, 90))
        idle = not self.changes and self.chance(0.06)
        minute = 0

        def now() -> datetime:
            nonlocal minute
            minute += 1
            place = (*PEOPLE, STAND_IN).index(person.reviewer)
            return begun + timedelta(seconds=11 * minute, milliseconds=place)

        for item in [f for f in rows.found if f.slide == slide.position and f.in_scope]:
            if idle:
                break
            if not self.whole and self.chance(0.1):
                rows.skipped.append(
                    (slide.position, person.reviewer, item.kind, item.number, now())
                )
                continue
            rows.answers.append(self.answer(item, person.reviewer, now()))
            if item.kind == "region" and self.chance(0.3):
                wide = self.r.choice((-30, -10, 10, 60))
                rows.redraws.append(
                    Redraw(
                        slide.position,
                        person.reviewer,
                        "region",
                        item.number,
                        moved(item.shape, self.r.choice((0, 0, 20)), 0, wide),
                        now(),
                    )
                )
            elif item.kind == "region" and self.chance(
                0.8 if any(r.pieces for r in rows.redraws if r.key == item.key) else 0.3
            ):
                pieces = self.pieces(item, [r for r in rows.redraws if r.key == item.key])
                rows.redraws.append(
                    Redraw(
                        slide.position,
                        person.reviewer,
                        "region",
                        item.number,
                        item.shape,
                        now(),
                        pieces,
                    )
                )
        if not idle:
            self.draw(rows, slide, person.reviewer, now)
        if not idle and self.chance(0.8):
            given: dict[str, object] = {
                "usable": self.r.randint(1, 5),
                "error": self.r.choice(("None", "Missed", "Wrong")),
                "sign": self.chance(0.5),
                "comment": f"Words of {person.reviewer} on {slide.position}",
            }
            kept = {key: value for key, value in given.items() if self.chance(0.85)}
            rows.opinions.append(Opinion(slide.position, person.reviewer, kept))
            rows.opinion_at[slide.position, person.reviewer] = now()

    def pieces(self, item: Found, earlier: list[Redraw]) -> tuple[Piece, ...]:
        copied = next((one.pieces for one in earlier if one.pieces), None)
        if copied is not None and self.chance(0.6):
            step = self.r.choice((0, 2, 30))
            found = [replace(one, shape=moved(one.shape, step, 0)) for one in copied]
        else:
            left, top, right, bottom = item.shape
            cuts = sorted(self.r.sample(range(left + 10, right, 10), self.r.choice((1, 1, 2))))
            found = [
                Piece((one, top, other, bottom), self.r.choice((None, None, *PROJECT_CLASSES)))
                for one, other in pairwise((left, *cuts, right))
            ]
            if self.chance(0.2):
                found.pop()
        self.r.shuffle(found)
        return tuple(found)

    def answer(self, item: Found, reviewer: str, at: datetime) -> Answer:
        value = self.only or self.r.choice(("agree", "agree", "agree", "disagree", "unsure"))
        named: str | None = None
        other = [name for name in PROJECT_CLASSES if name != item.class_name]
        raw = value
        match self.style:
            case "certainty":
                raw = self.r.choice([step for step, counts in CERTAINTY.items() if counts == value])
                if value == "unsure" and self.chance(0.5):
                    raw = "unsure"
            case "yes-no":
                raw = "unsure" if value == "unsure" else self.r.choice(("yes", "no"))
            case "blind":
                if value == "agree" and item.class_name not in PROJECT_CLASSES:
                    value = "disagree"
                if value != "unsure":
                    raw = named = item.class_name if value == "agree" else self.r.choice(other)
                else:
                    raw = "unsure"
            case _:
                pass
        codes = REASONS.get((value, item.kind), ())
        reasons = sorted({code for code in codes if self.chance(0.35)})
        if self.style == "blind":
            reasons = [code for code in reasons if code != "wrong_class"]
        elif "wrong_class" in reasons:
            named = self.r.choice(other)
        return Answer(
            item.slide, reviewer, item.kind, item.number, value, raw, at, tuple(reasons), named
        )

    def draw(
        self, rows: TaskRows, slide: Slide, reviewer: str, now: Callable[[], datetime]
    ) -> None:
        def add(kind: str, name: str, shape: Rect) -> None:
            self.number += 1
            number = 100 + self.number
            rows.drawn.append(
                Drawn(slide.position, reviewer, kind, number, name, shape, self.chance(0.1))
            )
            rows.drawn_at[number] = now()

        others = [d for d in rows.drawn if d.slide == slide.position and d.reviewer != reviewer]
        for one in others:
            if self.chance(0.6):
                step = self.r.choice((0, 4, 8, 12, 16, 20))
                add(one.kind, one.class_name, moved(one.shape, step, 0))
        for _ in range(self.r.randint(0, 2)):
            name = self.r.choice((*PROJECT_CLASSES, UNCLASSIFIED))
            if self.chance(0.5):
                x, y = self.r.randrange(20, 600, 4), self.r.randrange(700, 760, 4)
                add("cell", name, (x - CELL, y - CELL, x + CELL, y + CELL))
                if self.chance(0.4):
                    beside = x + self.r.choice((6, 10))
                    add("cell", name, (beside - CELL, y - CELL, beside + CELL, y + CELL))
            else:
                x, y = self.r.randrange(0, 400, 20), self.r.randrange(0, 300, 20)
                add("region", name, (x, y, x + self.r.choice((40, 80)), y + 60))

    def rule(self, rows: TaskRows) -> None:
        by_key: dict[Key, list[Answer]] = defaultdict(list)
        for answer in rows.answers:
            by_key[answer.key].append(answer)
        redraws: dict[Key, list[Redraw]] = defaultdict(list)
        for redraw in rows.redraws:
            redraws[redraw.key].append(redraw)
        found = {item.key: item for item in rows.found}
        for key, given in sorted(by_key.items()):
            needed = asked(rows, found[key], given, redraws[key])
            if self.whole:
                if needed:
                    rows.rulings.append(Ruling(*key, self.r.choice(("agree", "disagree"))))
                    rows.rulings[-1].raw = rows.rulings[-1].value
                continue
            if self.chance(0.6 if needed else 0.15):
                rows.rulings.append(self.ruling(found[key], redraws[key]))

    def ruling(self, item: Found, redraws: list[Redraw]) -> Ruling:
        made = Ruling(*item.key, None)
        if item.kind == "region" and self.chance(0.4):
            made.outline = redraws[-1].shape if redraws else moved(item.shape, 5, 5)
        split = [redraw for redraw in redraws if redraw.pieces]
        if split and self.chance(0.6):
            picked = self.r.choice(split)
            made.outline, made.pieces = item.shape, picked.pieces
            made.picked_from = picked.reviewer
        kind = self.r.random()
        if kind < 0.12:
            made.left_open = True
        elif kind < 0.3:
            made.value = "disagree"
            made.kept_class = self.r.choice([n for n in PROJECT_CLASSES if n != item.class_name])
        elif kind < 0.9 or made.outline is None:
            given = self.answer(item, "", START)
            made.value, made.raw = given.value, given.raw
            made.named_class = given.named_class if self.style == "blind" else None
        return made


@dataclass(frozen=True)
class Box:
    shape: Rect


@dataclass(frozen=True)
class Codes:
    codes: tuple[str, ...]


def quoted(value: object) -> str:
    match value:
        case None:
            return "NULL"
        case bool() | int() | float():
            return str(value)
        case datetime():
            return f"'{value.isoformat()}'"
        case dict() | list():
            return "'" + json.dumps(value).replace("'", "''") + "'::jsonb"
        case Box():
            left, top, right, bottom = value.shape
            return f"ST_MakeEnvelope({left}, {top}, {right}, {bottom}, 0)"
        case Codes():
            return "ARRAY[" + ", ".join(quoted(code) for code in value.codes) + "]::varchar[]"
        case bytes():
            return f"'\\x{value.hex()}'::bytea"
        case _:
            return "'" + str(value).replace("'", "''") + "'"


class Bulk:
    def __init__(self, shared: Mapping[str, object]) -> None:
        self.shared = shared
        self.tables: dict[str, list[dict[str, object]]] = {}

    def add(self, table: str, **row: object) -> None:
        self.tables.setdefault(table, []).append({**self.shared, **row})

    def write(self, database: str, size: int = 5000) -> None:
        for table, rows in self.tables.items():
            columns = list(rows[0])
            for start in range(0, len(rows), size):
                values = ",\n".join(
                    "(" + ", ".join(quoted(row[name]) for name in columns) + ")"
                    for row in rows[start : start + size]
                )
                owner(database, f"INSERT INTO {table} ({', '.join(columns)}) VALUES {values}")


def make_bench(database: str) -> Bench:
    roles = {"owner": Role.RESEARCHER, **dict.fromkeys((*PEOPLE, STAND_IN), Role.REVIEWER)}
    workspace = make_workspace(database, roles)
    project = make_project(database, workspace.tenant_id)
    for name, who in workspace.people.items():
        join_project(database, project, who, "owner" if name == "owner" else "reviewer")
    classes = {name: uuid.uuid4() for name in PROJECT_CLASSES}
    bulk = Bulk({"tenant_id": workspace.tenant_id, "project_id": project})
    for key, name in enumerate(PROJECT_CLASSES, 1):
        bulk.add("project_classes", id=classes[name], key=key, name=name, colour="#112233")
    bulk.add("opinion_forms", version=2, questions=QUESTIONS)
    bulk.write(database)
    return Bench(workspace.people, project, classes)


def box(shape: Rect | None) -> object:
    return None if shape is None else Box(shape)


def stored_pieces(bench: Bench, pieces: Sequence[Piece]) -> list[dict[str, object]]:
    return [
        {
            "split": "abc"[place],
            "class_id": str(bench.classes[piece.class_name]) if piece.class_name else None,
            "geometry": {
                "type": "Polygon",
                "coordinates": [
                    [[left, top], [right, top], [right, bottom], [left, bottom], [left, top]]
                ],
            },
        }
        for place, piece in enumerate(pieces)
        for left, top, right, bottom in [piece.shape]
    ]


def store_tasks(
    database: str, bench: Bench, made: Sequence[Made], store: MemoryStore, first_number: int = 1
) -> None:
    tenant = bench.people["owner"].tenant_id
    here = {"tenant_id": tenant, "project_id": bench.project}
    whole, plain = Bulk(here), Bulk({"tenant_id": tenant})
    user = {name: who.user_id for name, who in bench.people.items()}
    for offset, one in enumerate(made):
        rows, number = one.rows, first_number + offset
        cells_asked = one.scope == "random-cells"
        whole.add(
            "review_tasks",
            id=one.task,
            number=number,
            name=f"Random {one.seed}",
            split="everyone",
            scope=one.scope,
            scope_count=5 if cells_asked else None,
            scope_seed=7 if cells_asked else None,
            opinion_form_version=2,
            ai_hidden_first_read=one.hidden_first,
            start_mode="viewer",
            decision_style=rows.style,
            outline_overlap=rows.overlap,
            withdrawn_at=START if one.withdrawn else None,
        )
        task = {"task_id": one.task}
        for slide in rows.slides:
            slide_id, set_id = uuid.uuid4(), uuid.uuid4()
            one.slides[slide.position] = slide_id
            place = {**task, "slide_id": slide_id}
            found = [item for item in rows.found if item.slide == slide.position]
            regions = [item for item in found if item.kind == "region"]
            cells = [item for item in found if item.kind == "cell"]
            whole.add(
                "slides",
                id=slide_id,
                label=f"S{number}-{slide.position}",
                mpp_x=slide.microns,
                mpp_y=slide.microns,
            )
            whole.add(
                "result_sets",
                id=set_id,
                slide_id=slide_id,
                name="Random AI",
                source="import",
                cell_count=len(cells),
                region_count=len(regions),
            )
            for position, name in enumerate(AI_CLASSES):
                whole.add(
                    "result_set_classes",
                    result_set_id=set_id,
                    position=position,
                    source_name=name if name not in bench.classes else name.upper(),
                    class_id=bench.classes.get(name),
                )
            index = {name: position for position, name in enumerate(AI_CLASSES)}
            for item in regions:
                plain.add(
                    "result_objects",
                    result_set_id=set_id,
                    kind="region",
                    number=item.number,
                    geometry=box(item.shape),
                    class_index=index.get(item.class_name),
                )
            if cells:
                key = f"random/{set_id}"
                store.held[key] = chunk_bytes(
                    [
                        (
                            c.number,
                            index.get(c.class_name, 255),
                            100,
                            c.shape[0] + 1.0,
                            c.shape[1] + 1.0,
                        )
                        for c in cells
                    ],
                    None,
                    len(AI_CLASSES),
                )
                plain.add(
                    "result_chunks",
                    result_set_id=set_id,
                    chunk=0,
                    x=0,
                    y=0,
                    width=2048,
                    height=2048,
                    cell_count=len(cells),
                    vertex_count=4 * len(cells),
                    object_key=key,
                )
            for letter, last in (("T", 500), ("C", 500)):
                plain.add("slide_counters", slide_id=slide_id, letter=letter, last=last)
            whole.add("review_task_slides", **place, position=slide.position, result_set_id=set_id)
            asked = [item for item in found if item.in_scope]
            whole.add(
                "review_order",
                **place,
                seed=1,
                count=len(asked),
                objects=pack(
                    (Letter.REGION if item.kind == "region" else Letter.CELL, item.number)
                    for item in asked
                ),
            )
        slides = one.slides
        for a in rows.assignments:
            plain.add(
                "review_assignments",
                **task,
                slide_id=slides[a.slide],
                user_id=user[a.reviewer],
                submitted_at=a.submitted,
                assigned_at=START - timedelta(days=9),
                released_at=START if a.released else None,
                first_read_at=a.first_read,
                first_read={"form_version": 2, "answers": {"usable": 1}, "added": []}
                if a.first_read
                else None,
            )
        for answer in rows.answers:
            named = bench.classes.get(answer.named_class or "")
            blind = rows.style == "blind" and answer.value != "unsure"
            whole.add(
                "review_decisions",
                **task,
                slide_id=slides[answer.slide],
                user_id=user[answer.reviewer],
                kind=answer.kind,
                number=answer.number,
                value=answer.value,
                style=rows.style,
                answer="class" if blind else answer.raw,
                answer_class_id=named if blind else None,
                reasons=Codes(answer.reasons),
                reason_class_id=None if blind else named,
                created_at=answer.at,
                updated_at=answer.at + timedelta(seconds=5),
            )
        for slide_at, reviewer, kind, object_number, at in rows.skipped:
            whole.add(
                "review_skips",
                **task,
                slide_id=slides[slide_at],
                user_id=user[reviewer],
                kind=kind,
                number=object_number,
                created_at=at,
                updated_at=at,
            )
        for redraw in rows.redraws:
            whole.add(
                "review_edits",
                **task,
                slide_id=slides[redraw.slide],
                user_id=user[redraw.reviewer],
                kind=redraw.kind,
                number=redraw.number,
                geometry=box(redraw.shape),
                retired="split" if redraw.pieces else None,
                split="",
                class_id=None,
                created_at=redraw.at,
                updated_at=redraw.at,
            )
            for place, piece in enumerate(redraw.pieces):
                whole.add(
                    "review_edits",
                    **task,
                    slide_id=slides[redraw.slide],
                    user_id=user[redraw.reviewer],
                    kind=redraw.kind,
                    number=redraw.number,
                    geometry=box(piece.shape),
                    retired=None,
                    split="abc"[place],
                    class_id=bench.classes.get(piece.class_name or ""),
                    created_at=redraw.at,
                    updated_at=redraw.at,
                )
        for ruling in rows.rulings:
            blind = rows.style == "blind" and ruling.named_class is not None
            whole.add(
                "disagreement_decisions",
                **task,
                slide_id=slides[ruling.slide],
                kind=ruling.kind,
                number=ruling.number,
                style=rows.style if ruling.raw else None,
                answer="class" if blind else ruling.raw,
                answer_class_id=bench.classes[ruling.named_class or ""] if blind else None,
                kept_class_id=bench.classes.get(ruling.kept_class or ""),
                value=ruling.value,
                left_open=ruling.left_open,
                decided_by_user_id=user["owner"],
                outline=box(ruling.outline),
                outline_from_user_id=user.get(ruling.picked_from or ""),
                outline_parts=stored_pieces(bench, ruling.pieces) or None,
                outline_at=None if ruling.outline is None else START,
            )
        for item in rows.drawn:
            at = rows.drawn_at[item.number]
            whole.add(
                "annotations",
                **task,
                slide_id=slides[item.slide],
                kind=item.kind,
                number=item.number,
                geometry=box(item.shape),
                class_id=bench.classes.get(item.class_name),
                created_by_user_id=user[item.reviewer],
                created_at=at,
                updated_at=at,
                deleted_at=at if item.deleted else None,
            )
        for opinion in rows.opinions:
            at = rows.opinion_at[opinion.slide, opinion.reviewer]
            whole.add(
                "opinions",
                **task,
                slide_id=slides[opinion.slide],
                user_id=user[opinion.reviewer],
                form_version=2,
                answers=opinion.answers,
                created_at=at,
                updated_at=at,
            )
    order = ("slides", "result_sets")
    whole.tables = {
        **{name: whole.tables.pop(name) for name in order},
        **{"review_tasks": whole.tables.pop("review_tasks")},
        **{"review_task_slides": whole.tables.pop("review_task_slides")},
        **{"review_assignments": plain.tables.pop("review_assignments")},
        **whole.tables,
        **plain.tables,
    }
    whole.write(database)
    owner(
        database,
        f"UPDATE result_sets SET status = 'ready' WHERE project_id = '{bench.project}' "
        "AND status = 'importing'",
    )


def cases_in(one: Made) -> set[str]:
    rows = one.rows
    released = {(a.slide, a.reviewer) for a in rows.assignments if a.released}
    active = [a for a in rows.assignments if not a.released]
    open_slides = {a.slide for a in active if a.submitted is None}
    staffed = {a.slide for a in active}
    given: dict[Key, list[Answer]] = defaultdict(list)
    for answer in rows.answers:
        if (answer.slide, answer.reviewer) not in released:
            given[answer.key].append(answer)
    redraws: dict[Key, list[Redraw]] = defaultdict(list)
    for redraw in rows.redraws:
        if (redraw.slide, redraw.reviewer) not in released:
            redraws[redraw.key].append(redraw)
    ai_classes = {item.class_name for item in rows.found}
    values = {answer.value for found in given.values() for answer in found}
    drawn = [d for d in rows.drawn if not d.deleted and (d.slide, d.reviewer) not in released]
    microns = {slide.position: slide.microns for slide in rows.slides}
    close = {
        microns[a.slide] is not None
        for a in drawn
        for b in drawn
        if same_object(a, b, microns[a.slide])
    }
    scoped = [item for item in rows.found if item.kind == "region" and not item.in_scope]
    found = {item.key: item for item in rows.found}
    in_force = [
        r
        for r in rows.rulings
        if r.slide not in open_slides
        and r.key in given
        and asked(rows, found[r.key], given[r.key], redraws[r.key])
    ]
    moot = [
        r
        for r in rows.rulings
        if r.slide not in open_slides
        and r.key in given
        and not asked(rows, found[r.key], given[r.key], redraws[r.key])
    ]
    named = {a.named_class for a in rows.answers if a.value == "disagree"}
    told = {
        f"{len({a.reviewer for a in active})} reviewers": bool(active),
        f"style {rows.style}": bool(rows.answers),
        "unsure answers": "unsure" in values,
        "skipped object": bool(rows.skipped),
        "withdrawn task": one.withdrawn,
        "slide without a reviewer left": bool({s.position for s in rows.slides} - staffed),
        "reopened slide with a queue decision": any(r.slide in open_slides for r in rows.rulings),
        "moot queue decision": bool(moot),
        "queue decision in force": bool(in_force),
        "left open": any(r.left_open for r in in_force),
        "kept type": any(r.kept_class for r in in_force),
        "settled outline": any(r.outline for r in in_force if r.value == "agree"),
        "settled split": any(r.pieces for r in in_force if r.value == "agree"),
        "same split by everyone": any(
            len(cut) > 1
            and all(one.pieces for one in cut)
            and not asked(rows, found[key], given[key], cut)
            for key, cut in redraws.items()
            if key in given and len(cut) == len({a.reviewer for a in active if a.slide == key[0]})
        ),
        "split by one reviewer alone": any(
            len(cut) == 1 and cut[0].pieces and len([a for a in active if a.slide == key[0]]) == 1
            for key, cut in redraws.items()
        ),
        "outlines differ": any(
            len({a.value for a in given[r.key]}) == 1
            and given[r.key][0].value == "agree"
            and len(redraws[r.key]) > 1
            for r in in_force
        ),
        "handed over with answers": any((a.slide, a.reviewer) in released for a in rows.answers),
        "added twice with a scale": True in close,
        "added twice without a scale": False in close,
        "added close together by one reviewer": any(
            a.reviewer == b.reviewer
            and a.number < b.number
            and same_object(a, replace(b, reviewer=""), microns[a.slide])
            for a in drawn
            for b in drawn
        ),
        "deleted added object": any(d.deleted for d in rows.drawn),
        "class without AI objects": bool((named & {"Immune"}) and "Immune" not in ai_classes),
        "only one category": len(values) == 1 and sum(map(len, given.values())) > 3,
        "blind first read": any(a.first_read for a in active),
        "region outside the scope": bool(scoped),
        "decision changed and cleared": one.changes == "decision",
        "second evaluation version": one.changes == "version",
        "reviewer who did nothing": any(
            a.submitted is not None
            and not any(x.slide == a.slide and x.reviewer == a.reviewer for x in rows.answers)
            for a in active
        ),
    }
    return {name for name, seen in told.items() if seen}


ALL_CASES = frozenset(
    {
        "1 reviewers",
        "2 reviewers",
        "3 reviewers",
        "style certainty",
        "style agree",
        "style yes-no",
        "style blind",
        "unsure answers",
        "skipped object",
        "withdrawn task",
        "slide without a reviewer left",
        "reopened slide with a queue decision",
        "moot queue decision",
        "queue decision in force",
        "left open",
        "kept type",
        "settled outline",
        "settled split",
        "same split by everyone",
        "split by one reviewer alone",
        "outlines differ",
        "handed over with answers",
        "added twice with a scale",
        "added twice without a scale",
        "added close together by one reviewer",
        "deleted added object",
        "class without AI objects",
        "only one category",
        "blind first read",
        "region outside the scope",
        "decision changed and cleared",
        "second evaluation version",
        "reviewer who did nothing",
    }
)


def random_task(seed: int) -> Made:
    return Maker(seed).make()
