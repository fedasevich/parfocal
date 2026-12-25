import json

import pytest
from db_support import ApiAs
from hand_case_support import good
from test_regrouped_regions import answered, merge
from test_reviewed_layer import review
from workspace_support import owner

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]


@pytest.mark.parametrize("merged", [True, False])
def test_a_layer_from_before_the_merge_fix_asks_to_be_built_again(
    api: ApiAs, database: str, merged: bool
) -> None:
    r = review(api, database)
    if merged:
        merge(api, r, "first")
        merge(api, r, "second")
    answered(api, r)
    head = api(r.people["owner"])
    task = f"/api/review-tasks/{r.task}"
    good(head.post(f"{task}/sign-off"))
    summary = f"{task}/dataset"
    assert good(head.get(summary)).json()["final_layer"]["current"] is True
    old = json.dumps({"confirmed": 2, "edited": 0, "rejected": 0, "added": 0, "unsure": 0})
    owner(database, f"UPDATE final_layers SET counts = '{old}' WHERE task_id = '{r.task}'")
    found = head.get(summary)
    if merged:
        assert (found.status_code, found.json()["code"]) == (409, "final-layer-missing")
    else:
        assert good(found).json()["final_layer"]["current"] is True
    good(head.post(f"{task}/final-layer"))
    assert good(head.get(summary)).json()["final_layer"]["current"] is True
