import asyncio
from collections.abc import Callable

FEW_OBJECTS = 50
SMALL_CHUNK_BYTES = 16_384


async def with_objects[**P, T](
    count: int, work: Callable[P, T], *given: P.args, **named: P.kwargs
) -> T:
    if count <= FEW_OBJECTS:
        return work(*given, **named)
    return await asyncio.to_thread(work, *given, **named)


async def with_chunk[T](data: bytes, work: Callable[[bytes], T]) -> T:
    if len(data) <= SMALL_CHUNK_BYTES:
        return work(data)
    return await asyncio.to_thread(work, data)
