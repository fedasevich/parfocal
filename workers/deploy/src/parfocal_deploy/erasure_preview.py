import argparse
import asyncio
import json
import os
import sys
from datetime import UTC, datetime
from typing import Any

import httpx2
from sqlalchemy import event

from parfocal_api.file_erasure import plan_erasure
from parfocal_common.db import create_engine
from parfocal_common.object_store import ObjectStore, StorageLocation
from parfocal_deploy import neon
from parfocal_deploy.environments import environment
from parfocal_deploy.reset import storage_location
from parfocal_deploy.tools import required

PREVIEW_SETTINGS = (
    "NEON_API_KEY",
    "NEON_PROJECT_ID",
    "CLOUDFLARE_ACCOUNT_ID",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
)


def read_only(connection: Any, _: Any) -> None:
    cursor = connection.cursor()
    cursor.execute("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY")
    cursor.close()


class ReadOnlyStore(ObjectStore):
    async def send(self, method: str, *arguments: Any, **options: Any) -> httpx2.Response:
        if method not in {"GET", "HEAD"}:
            raise PermissionError(f"the preview never sends {method}")
        return await super().send(method, *arguments, **options)


async def preview(database_url: str, location: StorageLocation) -> dict[str, Any]:
    engine = create_engine(database_url)
    event.listen(engine.sync_engine.pool, "connect", read_only)
    try:
        async with httpx2.AsyncClient(timeout=60) as http:
            store = ReadOnlyStore(location, http)
            return (await plan_erasure(engine, store, datetime.now(UTC))).totals()
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(prog="parfocal_deploy.erasure_preview")
    parser.add_argument("--env", default="production")
    target = environment(parser.parse_args().env)
    settings = required(os.environ, PREVIEW_SETTINGS)
    transport = neon.http_transport(settings["NEON_API_KEY"])
    project = settings["NEON_PROJECT_ID"]
    branch = neon.find_branch(transport, project, target.neon_branch)
    if branch is None:
        sys.exit(f"there is no Neon branch {target.neon_branch}")
    database = neon.first_database(transport, project, branch)
    uri = neon.engine_uri(neon.owner_uri(transport, project, branch, database, pooled=False))
    totals = asyncio.run(preview(uri, storage_location(target, settings)))
    sys.stdout.write(f"{json.dumps(totals, indent=2)}\n")


if __name__ == "__main__":
    main()
