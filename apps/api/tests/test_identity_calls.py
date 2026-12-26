import asyncio
import logging
import socket

import pytest

from parfocal_api.app import identity_http
from parfocal_api.zitadel_login import LoginClientError, ZitadelLogin

ANSWER = b'HTTP/1.1 200 OK\r\ncontent-length: 13\r\nconnection: close\r\n\r\n{"result":[]}'


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


async def answer(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    await reader.readuntil(b"\r\n\r\n")
    writer.write(ANSWER)
    await writer.drain()
    writer.close()


def login(port: int, http: object) -> ZitadelLogin:
    return ZitadelLogin(f"http://127.0.0.1:{port}", "client", "token", None, http)  # type: ignore[arg-type]


async def test_a_sign_in_waits_for_a_service_that_refuses_the_first_connection() -> None:
    port = free_port()

    async def come_up() -> asyncio.Server:
        await asyncio.sleep(0.2)
        return await asyncio.start_server(answer, "127.0.0.1", port)

    async with identity_http() as http:
        starting = asyncio.create_task(come_up())
        found = await login(port, http).find_user("somebody@example.test")
        (await starting).close()
    assert found is None


async def test_an_unanswered_call_names_its_step_and_no_person(
    caplog: pytest.LogCaptureFixture,
) -> None:
    async with identity_http() as http:
        with caplog.at_level(logging.WARNING), pytest.raises(LoginClientError):
            await login(free_port(), http).ok(
                "PATCH", "/v2/sessions/secret-session", {"email": "somebody@example.test"}
            )
    assert caplog.messages == ["sign-in service gave no answer to /v2/sessions: ConnectError"]
