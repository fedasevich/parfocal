import base64
import json
import logging
from uuid import UUID, uuid4

import pytest
from db_support import ApiAs
from storage_support import ensure_bucket, read_object, stored_keys, with_store
from workspace_support import Workspace, make_workspace, owner

from parfocal_api.feedback import BODY_LIMIT, PNG_SIGNATURE, feedback_key
from parfocal_api.principals import PlatformOperator
from parfocal_api.tables import Role

pytestmark = pytest.mark.db

SCREENSHOT = PNG_SIGNATURE + b"blurred pixels"
SECRET_TEXT = "The overlay hides the tumour margin on case 7"


def team(database: str) -> Workspace:
    return make_workspace(database, {"reader": Role.REVIEWER, "lead": Role.RESEARCHER})


def test_feedback_with_a_screenshot_is_stored_for_the_team_under_its_workspace(
    api: ApiAs, database: str, caplog: pytest.LogCaptureFixture
) -> None:
    ensure_bucket()
    w = team(database)
    caplog.set_level(logging.DEBUG)
    response = api(w.people["reader"]).post(
        "/api/feedback",
        json={
            "text": f"  {SECRET_TEXT}  ",
            "route": "/projects/$projectId/slides/$slideId",
            "app_version": "0.42.0",
            "viewport": [1440, 900],
            "screenshot_png": base64.b64encode(SCREENSHOT).decode(),
        },
    )
    assert response.status_code == 200, response.text
    sent = response.json()
    assert sent["screenshot"] is True
    tenant, sender = w.people["reader"].tenant_id, w.people["reader"].user_id
    feedback_id = UUID(sent["id"])
    assert read_object(feedback_key(tenant, sender, feedback_id, "screenshot.png")) == SCREENSHOT
    note = json.loads(read_object(feedback_key(tenant, sender, feedback_id, "feedback.json")))
    assert note["text"] == SECRET_TEXT
    assert note["route"] == "/projects/$projectId/slides/$slideId"
    assert note["user_id"] == str(w.people["reader"].user_id)
    assert sorted(stored_keys(f"feedback/{tenant}/{sender}/{feedback_id}/")) == [
        feedback_key(tenant, sender, feedback_id, "feedback.json"),
        feedback_key(tenant, sender, feedback_id, "screenshot.png"),
    ]
    assert owner(
        database,
        f"SELECT action, details FROM audit_events WHERE target_id = '{feedback_id}'",
    ) == [("feedback.sent", '{"screenshot":true}')]
    assert SECRET_TEXT not in caplog.text


def test_feedback_without_a_screenshot_stores_only_the_note(api: ApiAs, database: str) -> None:
    ensure_bucket()
    w = team(database)
    response = api(w.people["lead"]).post(
        "/api/feedback", json={"text": "Export is slow", "route": "/my-work"}
    )
    assert response.status_code == 200, response.text
    folder = (
        f"feedback/{w.people['lead'].tenant_id}/{w.people['lead'].user_id}/{response.json()['id']}"
    )
    assert stored_keys(f"{folder}/") == [f"{folder}/feedback.json"]


@pytest.mark.parametrize(
    "body",
    [
        {"text": "", "route": "/my-work"},
        {"text": "Hi", "route": "/search?q=Smith"},
        {"text": "Hi", "route": "https://elsewhere.example/x"},
        {"text": "Hi", "route": "/my-work", "screenshot_png": base64.b64encode(b"GIF89a").decode()},
        {"text": "Hi", "route": "/my-work", "screenshot_png": "not base64!"},
    ],
)
def test_feedback_refuses_empty_text_query_strings_and_images_that_are_not_png(
    api: ApiAs, database: str, body: dict[str, str]
) -> None:
    w = team(database)
    response = api(w.people["lead"]).post("/api/feedback", json=body)
    assert response.status_code in {400, 422}, response.text


def test_feedback_larger_than_the_cap_is_refused_before_its_body_is_read(
    api: ApiAs, database: str
) -> None:
    w = team(database)
    oversized = b"x" * (BODY_LIMIT + 1)
    response = api(w.people["lead"]).post(
        "/api/feedback", content=oversized, headers={"content-type": "application/json"}
    )
    assert response.status_code == 413, response.text
    assert response.json()["code"] == "feedback-too-large"


def send(api: ApiAs, w: Workspace, who: str, text: str) -> None:
    body = {
        "text": text,
        "route": "/my-work",
        "screenshot_png": base64.b64encode(SCREENSHOT).decode(),
    }
    sent = api(w.people[who]).post("/api/feedback", json=body)
    assert sent.status_code == 200, sent.text


def store_the_old_way(w: Workspace, who: str, text: str) -> None:
    person = w.people[who]
    folder = f"feedback/{person.tenant_id}/{uuid4()}"
    note = {"user_id": str(person.user_id), "text": text, "sent_at": "2026-11-01T08:00:00+00:00"}
    for name, body in {
        "screenshot.png": SCREENSHOT,
        "feedback.json": json.dumps(note).encode(),
    }.items():
        with_store(
            lambda store, key=f"{folder}/{name}", body=body: store.put_object(key, body, "x")
        )


def test_a_person_exports_the_feedback_they_sent_and_nobody_elses(
    api: ApiAs, database: str
) -> None:
    ensure_bucket()
    w = team(database)
    store_the_old_way(w, "reader", "old and mine")
    store_the_old_way(w, "lead", "old and theirs")
    send(api, w, "reader", "new and mine")
    send(api, w, "lead", "new and theirs")
    answer = api(w.people["reader"]).get("/api/me/personal-data")
    assert answer.status_code == 200, answer.text
    [workspace] = answer.json()["workspaces"]
    notes = workspace["records"]["feedback"]
    assert [note["text"] for note in notes] == ["old and mine", "new and mine"]
    assert {base64.b64decode(note["screenshot_png"]) for note in notes} == {SCREENSHOT}
    assert "theirs" not in answer.text


def test_erasing_a_person_deletes_the_feedback_they_sent(api: ApiAs, database: str) -> None:
    ensure_bucket()
    w = team(database)
    reader, tenant = w.people["reader"], w.people["reader"].tenant_id
    store_the_old_way(w, "reader", "old and mine")
    store_the_old_way(w, "lead", "old and theirs")
    send(api, w, "reader", "new and mine")
    send(api, w, "lead", "new and theirs")

    def left() -> list[str]:
        keys = [key for key in stored_keys(f"feedback/{tenant}/") if key.endswith(".json")]
        return sorted(json.loads(read_object(key))["text"] for key in keys)

    erase = f"/api/platform/users/{reader.user_id}/erase"
    assert api(PlatformOperator("eraser")).post(erase, json={"confirm": True}).status_code == 200
    assert left() == ["new and theirs", "old and theirs"]
    assert len(stored_keys(f"feedback/{tenant}/")) == 4
    store_the_old_way(w, "reader", "kept by an erasure before this one")
    assert api(PlatformOperator("eraser")).post(erase, json={"confirm": True}).status_code == 200
    assert left() == ["new and theirs", "old and theirs"]
