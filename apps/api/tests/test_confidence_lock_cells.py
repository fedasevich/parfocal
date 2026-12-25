import uuid
from typing import Any

import pytest
from db_support import ApiAs
from test_result_chunks import stored_set
from test_result_sets import Lab, lab
from workspace_support import owner

from parfocal_common.cell_chunks import decode

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

REASON = "Read the shapes before the score"


def ok(response: Any) -> Any:
    assert response.is_success, response.text
    return response


def task_on(api: ApiAs, lb: Lab, set_id: uuid.UUID, display: dict[str, Any]) -> uuid.UUID:
    boss = api(lb.people["owner"])
    created = ok(
        boss.post(
            f"/api/projects/{lb.project}/review-tasks",
            json={
                "name": "Confidence task",
                "slide_ids": [str(lb.slide)],
                "result_sets": [{"slide_id": str(lb.slide), "result_set_id": str(set_id)}],
                "reviewer_ids": [str(lb.people["reviewer"].user_id)],
                "split": "everyone",
                "scope": {"kind": "all-regions"},
                "blinded": False,
                "ai_hidden_first_read": False,
                "decision": {"style": "agree"},
            },
        )
    )
    task = uuid.UUID(created.json()["id"])
    ok(boss.patch(f"/api/review-tasks/{task}", json={"display": display}))
    return task


def files(api: ApiAs, lb: Lab, who: str, set_id: uuid.UUID) -> dict[str, Any]:
    paths = ("cell-summary", "cell-chunks/0")
    return {
        path: ok(api(lb.people[who]).get(f"/api/result-sets/{set_id}/{path}")) for path in paths
    }


def scores_told(response: Any) -> bool:
    header, arrays = decode(response.content)
    blank = not any(arrays["score"]) and not any(arrays["flags"])
    assert header.get("scores_hidden", False) is blank
    assert blank is ("probs" not in arrays and "alt_class" not in arrays and blank)
    return not blank


def test_a_locked_hidden_confidence_keeps_the_scores_from_the_reviewer(
    api: ApiAs, database: str
) -> None:
    lb = lab(database)
    set_id, _ = stored_set(api, database, lb)
    locked = {"defaults": {"confidence": "hidden"}, "locks": {"confidence": REASON}}
    task = task_on(api, lb, set_id, locked)
    before = files(api, lb, "owner", set_id)
    seen = files(api, lb, "reviewer", set_id)
    for path, response in seen.items():
        assert scores_told(before[path]), path
        assert not scores_told(response), path
        assert response.headers["cache-control"] == "no-store"
        _, mine = decode(response.content)
        _, whole = decode(before[path].content)
        assert bytes(mine["class"]) == bytes(whole["class"])
    owner(
        database,
        f"UPDATE review_assignments SET submitted_at = now() WHERE task_id = '{task}'",
    )
    assert all(scores_told(item) for item in files(api, lb, "reviewer", set_id).values())


@pytest.mark.parametrize(
    "display",
    [
        {"defaults": {"confidence": "hidden"}, "locks": {}},
        {"defaults": {"confidence": "word"}, "locks": {"confidence": REASON}},
    ],
)
def test_a_free_or_shown_confidence_keeps_the_scores(
    api: ApiAs, database: str, display: dict[str, Any]
) -> None:
    lb = lab(database)
    set_id, _ = stored_set(api, database, lb)
    task_on(api, lb, set_id, display)
    assert all(scores_told(item) for item in files(api, lb, "reviewer", set_id).values())
