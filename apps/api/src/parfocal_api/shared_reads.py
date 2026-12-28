import asyncio
from collections.abc import AsyncGenerator, Awaitable, Coroutine, Mapping, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from inspect import isawaitable
from typing import Any, cast

from sqlalchemy import (
    Column,
    ColumnElement,
    Select,
    String,
    Subquery,
    Table,
    Text,
    TextualSelect,
    bindparam,
    false,
    func,
    literal,
    null,
    select,
    union_all,
)
from sqlalchemy import cast as sql_cast
from sqlalchemy.dialects import postgresql
from sqlalchemy.engine import IteratorResult, Result
from sqlalchemy.engine.result import SimpleResultMetaData
from sqlalchemy.ext.asyncio import AsyncConnection
from sqlalchemy.types import NullType, TypeEngine

type Later[T] = T | Awaitable[T]
type Slot = tuple[object, ...]

DIALECT = postgresql.dialect()
TURNS_TO_GATHER = 12


async def ready[T](value: Later[T]) -> T:
    return await value if isawaitable(value) else cast("T", value)


@dataclass(frozen=True)
class Ask:
    statement: Any
    parameters: Mapping[str, Any] | None
    answer: asyncio.Future[Result[Any]]

    @property
    def joinable(self) -> bool:
        statement: Any = self.statement
        return isinstance(statement, Select | TextualSelect) and not any(
            isinstance(column.type, NullType) for column in cast("Any", statement).selected_columns
        )

    def bound(self) -> Any:
        if not self.parameters:
            return self.statement
        given: list[Any] = [
            bindparam(name, value, type_=NullType(), unique=True)
            for name, value in self.parameters.items()
        ]
        return self.statement.bindparams(*given)


def shared_type(column: ColumnElement[Any]) -> TypeEngine[Any]:
    return Text() if isinstance(column.type, String) else column.type


def shape_of(column: ColumnElement[Any]) -> Slot:
    if isinstance(column.type, String):
        return (String,)
    return type(column.type), str(column.type.compile(dialect=DIALECT))


def of_a_table(column: Any) -> bool:
    return isinstance(column, Column) and isinstance(cast("Any", column).table, Table)


@dataclass
class Slots:
    types: list[TypeEngine[Any]] = field(default_factory=list[TypeEngine[Any]])
    of_tables: dict[Slot, list[int]] = field(default_factory=dict[Slot, list[int]])

    def add(self, kind: TypeEngine[Any]) -> int:
        self.types.append(kind)
        return len(self.types) - 1

    def place(self, columns: Sequence[ColumnElement[Any]]) -> list[int]:
        used: dict[Slot, int] = {}
        places: list[int] = []
        for column in columns:
            if not of_a_table(column):
                places.append(self.add(shared_type(column)))
                continue
            shape = shape_of(column)
            held = self.of_tables.setdefault(shape, [])
            taken = used.get(shape, 0)
            if taken == len(held):
                held.append(self.add(shared_type(column)))
            places.append(held[taken])
            used[shape] = taken + 1
        return places


def in_one_statement(statements: Sequence[Any]) -> tuple[Any, list[tuple[list[str], list[int]]]]:
    slots = Slots()
    sources: list[Subquery] = []
    parts: list[tuple[list[str], list[int]]] = []
    for number, statement in enumerate(statements):
        source = statement.subquery(f"read_{number}")
        sources.append(source)
        parts.append((list(source.c.keys()), slots.place(list(statement.selected_columns))))
    arms = [
        select(
            literal(-1).label("part"),
            literal(0).label("place"),
            *(
                sql_cast(null(), kind).label(f"slot_{place}")
                for place, kind in enumerate(slots.types)
            ),
        ).where(false())
    ]
    for number, (source, (_, places)) in enumerate(zip(sources, parts, strict=True)):
        filled = dict(zip(places, source.c, strict=True))
        arms.append(
            select(
                literal(number),
                func.row_number().over(),
                *(filled.get(place, null()) for place in range(len(slots.types))),
            ).select_from(source)
        )
    return union_all(*arms), parts


class SharedConnection:
    def __init__(self, connection: AsyncConnection) -> None:
        self.connection = connection
        self.waiting: list[Ask] = []
        self.sending: asyncio.Task[None] | None = None

    async def execute(
        self, statement: Any, parameters: Mapping[str, Any] | None = None
    ) -> Result[Any]:
        ask = Ask(statement, parameters, asyncio.get_running_loop().create_future())
        self.waiting.append(ask)
        if self.sending is None or self.sending.done():
            self.sending = asyncio.create_task(self.send_waiting())
        return await ask.answer

    async def scalar(self, statement: Any, parameters: Mapping[str, Any] | None = None) -> Any:
        return (await self.execute(statement, parameters)).scalar()

    async def scalars(self, statement: Any, parameters: Mapping[str, Any] | None = None) -> Any:
        return (await self.execute(statement, parameters)).scalars()

    async def send_waiting(self) -> None:
        while self.waiting:
            for _ in range(TURNS_TO_GATHER):
                await asyncio.sleep(0)
            asked = [ask for ask in self.waiting if not ask.answer.done()]
            self.waiting = []
            together = [ask for ask in asked if ask.joinable]
            alone = [ask for ask in asked if not ask.joinable]
            if len(together) == 1:
                alone, together = [*together, *alone], []
            for group in [together, *([ask] for ask in alone)]:
                if group:
                    await self.send(group)

    async def send(self, asked: Sequence[Ask]) -> None:
        try:
            answers = await self.answers_to(asked)
        except Exception as error:
            for ask in asked:
                if not ask.answer.done():
                    ask.answer.set_exception(error)
            return
        for ask, answer in zip(asked, answers, strict=True):
            if not ask.answer.done():
                ask.answer.set_result(answer)

    async def answers_to(self, asked: Sequence[Ask]) -> list[Result[Any]]:
        if len(asked) == 1:
            [only] = asked
            return [await self.connection.execute(only.statement, only.parameters)]
        statement, parts = in_one_statement([ask.bound() for ask in asked])
        rows: list[list[Any]] = [[] for _ in parts]
        for row in await self.connection.execute(statement):
            rows[row[0]].append(row)
        return [
            IteratorResult(
                SimpleResultMetaData(names),
                iter(
                    [
                        tuple(row[2 + place] for place in places)
                        for row in sorted(found, key=lambda row: row[1])
                    ]
                ),
            )
            for (names, places), found in zip(parts, rows, strict=True)
        ]

    async def finish(self, *, at_once: bool) -> None:
        if self.sending is None:
            return
        if at_once:
            self.sending.cancel()
        await asyncio.gather(self.sending, return_exceptions=True)


class SharedReads:
    def __init__(self, shared: SharedConnection) -> None:
        self.connection = cast("AsyncConnection", shared)
        self.started: list[asyncio.Task[Any]] = []

    def start[T](self, work: Coroutine[Any, Any, T]) -> asyncio.Task[T]:
        task = asyncio.create_task(work)
        self.started.append(task)
        return task

    async def stop(self) -> None:
        for task in self.started:
            task.cancel()
        await asyncio.gather(*self.started, return_exceptions=True)


@asynccontextmanager
async def shared_reads(connection: AsyncConnection) -> AsyncGenerator[SharedReads]:
    outer = cast("Any", connection)
    joined = isinstance(outer, SharedConnection)
    shared = outer if joined else SharedConnection(connection)
    reads = SharedReads(shared)
    at_once = True
    try:
        yield reads
        for task in reads.started:
            await task
        at_once = False
    except Exception:
        at_once = False
        raise
    finally:
        await reads.stop()
        if not joined:
            await shared.finish(at_once=at_once)
