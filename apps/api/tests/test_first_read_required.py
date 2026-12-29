from __future__ import annotations

import pytest
from db_support import ApiAs
from test_blinding import ok, study, task_on_form

pytestmark = pytest.mark.db

FORM = {
    "questions": [
        {
            "kind": "choice",
            "key": "blind_call",
            "label": "What do you see without the AI?",
            "options": ["Tumour", "No tumour"],
            "required": True,
            "asked": "first-read",
        },
        {"kind": "yesno", "key": "sure", "label": "Are you sure?", "required": True},
        {
            "kind": "scale",
            "key": "acceptable",
            "label": "Is the AI acceptable?",
            "required": True,
            "asked": "aided",
        },
        {"kind": "text", "key": "comment", "label": "Comment"},
    ]
}


def test_a_first_read_without_its_required_answers_is_refused(api: ApiAs, database: str) -> None:
    s = study(api, database, blinded=True, hidden=True)
    base = task_on_form(api, s, FORM, hidden=True)
    first = api(s.people["first"])
    refused = first.post(f"{base}/first-read")
    body = refused.json()
    assert (refused.status_code, body["code"]) == (409, "review-not-done"), refused.text
    assert body["current"] == {"open_objects": [], "unanswered_questions": ["blind_call", "sure"]}
    assert body["title"] == "Answer the required questions before you record your first read"
    ok(first.put(f"{base}/opinion", json={"answers": {"blind_call": "Tumour"}}))
    assert first.post(f"{base}/first-read").json()["current"]["unanswered_questions"] == ["sure"]
    assert ok(first.get(f"{base}/opinion")).json()["read"] == "first-read"
    ok(first.put(f"{base}/opinion", json={"answers": {"sure": False}}))
    recorded = ok(first.post(f"{base}/first-read")).json()
    assert recorded["answers"] == {"blind_call": "Tumour", "sure": False}
