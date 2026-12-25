import json
from typing import Any

import pytest
from db_support import ApiAs
from test_adjudications import send
from test_results_reread import decide, submit
from test_reviewed_layer import Review, edit, review
from workspace_support import owner

from parfocal_api.adjudications import letter_at

pytestmark = pytest.mark.db

EVERYONE = ("first", "second", "third")
DISAGREE = {"value": "disagree", "reasons": ["not_class"]}
QUARTER = {"type": "Polygon", "coordinates": [[[0, 0], [25, 0], [25, 50], [0, 50], [0, 0]]]}


def letters(database: str, r: Review) -> dict[str, str]:
    numbers = {
        str(user): letter_at(int(str(number)) - 1)
        for user, number in owner(
            database,
            "SELECT DISTINCT user_id, reviewer_number FROM review_assignments "
            f"WHERE task_id = '{r.task}'",
        )
    }
    return {
        who: numbers[str(person.user_id)]
        for who, person in r.people.items()
        if str(person.user_id) in numbers
    }


def asked(api: ApiAs, r: Review, *objects: str) -> dict[str, dict[str, Any]]:
    sent = send(api, r, f"/api/review-tasks/{r.task}", "viewer", list(objects))
    assert sent.status_code == 201, sent.text
    return mine(api, r)


def mine(api: ApiAs, r: Review) -> dict[str, dict[str, Any]]:
    found = api(r.people["viewer"]).get(f"/api/review-tasks/{r.task}/adjudication")
    assert found.status_code == 200, found.text
    for person in r.people.values():
        if person is not r.people["owner"]:
            assert str(person.user_id) not in json.dumps(found.json())
    return {item["object"]: item for item in found.json()["objects"]}


def given(item: dict[str, Any]) -> dict[str, str]:
    return {answer["reviewer"]: answer["raw"] for answer in item["reviewers"]}


@pytest.mark.parametrize("count", [1, 2, 3])
def test_the_adjudicator_sees_every_answer_under_its_letter(
    api: ApiAs, database: str, count: int
) -> None:
    people = EVERYONE[:count]
    r = review(api, database, reviewers=people)
    for who in people:
        decide(api, r, who, "T1", DISAGREE if who == people[-1] else {"value": "agree"})
        decide(api, r, who, "T2", DISAGREE)
    submit(api, r, *people)
    shown = asked(api, r, "T1", "T2")
    by = letters(database, r)
    assert sorted(by.values()) == ["A", "B", "C"][:count]
    assert [answer["reviewer"] for answer in shown["T1"]["reviewers"]] == sorted(by.values())
    assert given(shown["T1"]) == {
        by[who]: "disagree" if who == people[-1] else "agree" for who in people
    }
    assert given(shown["T2"]) == {by[who]: "disagree" for who in people}


def test_a_letter_stays_with_its_reviewer_when_others_leave_or_come_back(
    api: ApiAs, database: str
) -> None:
    r = review(api, database, reviewers=EVERYONE)
    before = letters(database, r)
    for who in ("second", "third"):
        decide(api, r, who, "T1", DISAGREE if who == "third" else {"value": "agree"})
    submit(api, r, "second", "third")
    owner(
        database,
        "UPDATE review_assignments SET released_at = now() "
        f"WHERE task_id = '{r.task}' AND user_id = '{r.people['first'].user_id}'",
    )
    shown = asked(api, r, "T1")
    assert given(shown["T1"]) == {before["second"]: "agree", before["third"]: "disagree"}
    owner(
        database,
        "UPDATE review_assignments SET assigned_at = now() + interval '1 day' "
        f"WHERE task_id = '{r.task}' AND user_id = '{r.people['second'].user_id}'",
    )
    owner(
        database,
        f"DELETE FROM review_assignments WHERE task_id = '{r.task}' "
        f"AND user_id = '{r.people['first'].user_id}'",
    )
    assert given(mine(api, r)["T1"]) == {before["second"]: "agree", before["third"]: "disagree"}


def test_the_adjudicator_picks_the_outline_of_the_third_reviewer(api: ApiAs, database: str) -> None:
    r = review(api, database, reviewers=EVERYONE)
    assert edit(api, r, "third", "T1", {"geometry": QUARTER}).status_code == 200
    for who in EVERYONE:
        decide(api, r, who, "T1", {"value": "agree"})
    submit(api, r, *EVERYONE)
    letter = letters(database, r)["third"]
    shown = asked(api, r, "T1")["T1"]
    assert [drawn["reviewer"] for drawn in shown["outlines"]] == [letter]
    url = f"/api/review-tasks/{r.task}/adjudication/{r.slide}/T1/outline"
    picked = api(r.people["viewer"]).put(url, json={"reviewer": letter})
    assert picked.status_code == 200, picked.text
    assert picked.json()["settled_outline"]["from_reviewer"] == letter
    other = next(mark for mark in "ABC" if mark != letter)
    refused = api(r.people["viewer"]).put(url, json={"reviewer": other})
    assert refused.status_code == 400
