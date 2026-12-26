import argparse
import sys
from collections.abc import Collection
from typing import Any

from parfocal_deploy.environments import Environment, environment
from parfocal_deploy.modal_app import ERASURE_SECRET
from parfocal_deploy.tools import Tools, fetch, read, run, sql, write_modal_secret

ERASE_DELETED_FILES = "ERASE_DELETED_FILES"
STATES = {"on": "true", "off": "false"}


class ErasureNotConfirmedError(Exception):
    def __init__(self, name: str) -> None:
        super().__init__(
            f"erased files cannot be brought back, so add --confirm {name} to switch it on"
        )


def no_neon(method: str, path: str, body: dict[str, Any] | None) -> dict[str, Any]:
    raise AssertionError(f"the erasure switch never calls Neon, but asked {method} {path}")


def set_erasure(target: Environment, tools: Tools, state: str, confirm: str | None) -> None:
    if state == "on" and confirm != target.name:
        raise ErasureNotConfirmedError(target.name)
    values = {ERASE_DELETED_FILES: STATES[state]}
    write_modal_secret(tools, target.modal_environment, ERASURE_SECRET, values, overwrite=True)


def ensure_erasure_secret(target: Environment, tools: Tools, found: Collection[str]) -> bool:
    if ERASURE_SECRET in found:
        return False
    values = {ERASE_DELETED_FILES: STATES["off"]}
    write_modal_secret(tools, target.modal_environment, ERASURE_SECRET, values, overwrite=False)
    return True


def main() -> None:
    parser = argparse.ArgumentParser(prog="parfocal_deploy.erasure_switch")
    parser.add_argument("state", choices=sorted(STATES))
    parser.add_argument("--env", default="production")
    parser.add_argument("--confirm")
    arguments = parser.parse_args()
    target = environment(arguments.env)
    tools = Tools(run=run, read=read, sql=sql, neon=no_neon, fetch=fetch)
    try:
        set_erasure(target, tools, arguments.state, arguments.confirm)
    except ErasureNotConfirmedError as error:
        sys.exit(str(error))
    sys.stdout.write(
        f"{ERASURE_SECRET} in {target.modal_environment} says {arguments.state}. "
        "Redeploy so new containers read it\n"
    )


if __name__ == "__main__":
    main()
