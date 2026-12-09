from typing import Any

import pytest
from db_support import ApiAs
from test_model_runs import Lab, body, make_lab
from workspace_support import owner

pytestmark = pytest.mark.db


@pytest.fixture
def lab(api: ApiAs, database: str) -> Lab:
    return make_lab(api, database)


def start_keyed(api: ApiAs, lab: Lab, key: str | None, who: str = "owner") -> Any:
    return api(lab.people[who]).post(
        lab.runs, json=body(lab.slides[:2]), headers={"Idempotency-Key": key} if key else {}
    )


def queued(database: str) -> int:
    return int(str(owner(database, "SELECT count(*) FROM model_runs")[0][0]))


def test_two_requests_with_one_key_start_one_run(api: ApiAs, database: str, lab: Lab) -> None:
    before = queued(database)
    first = start_keyed(api, lab, "submit-1")
    second = start_keyed(api, lab, "submit-1")
    assert (first.status_code, second.status_code) == (201, 201)
    assert {run["id"] for run in first.json()} == {run["id"] for run in second.json()}
    assert queued(database) == before + 2


def test_another_key_or_no_key_starts_new_runs(api: ApiAs, database: str, lab: Lab) -> None:
    before = queued(database)
    assert start_keyed(api, lab, "a").status_code == 201
    assert start_keyed(api, lab, "b").status_code == 201
    assert start_keyed(api, lab, None).status_code == 201
    assert start_keyed(api, lab, None).status_code == 201
    assert queued(database) == before + 8


def test_a_key_that_is_too_long_is_refused(api: ApiAs, lab: Lab) -> None:
    refused = start_keyed(api, lab, "k" * 201)
    assert (refused.status_code, refused.json()["code"]) == (400, "idempotency-key-invalid")
