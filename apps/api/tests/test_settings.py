import json
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import pytest
from db_support import OWNER_URL, ApiAs, query, with_database
from workspace_support import make_folder, make_project, make_slide, make_workspace, owner

from parfocal_api.settings_catalogue import BY_KEY, TS_PATH, Layer, render
from parfocal_api.tables import Role

ME = "/api/me/setting-layers"
WORKSPACE = "/api/tenant/settings"
PEOPLE = {"admin": Role.RESEARCHER, "researcher": Role.RESEARCHER, "reviewer": Role.REVIEWER}


def problem(response: Any) -> tuple[int, str]:
    return response.status_code, response.json()["code"]


def test_the_typescript_catalogue_is_current() -> None:
    assert Path(TS_PATH).read_text() == render()


def test_the_tumor_share_result_is_a_lab_setting_off_for_sentinel_nodes() -> None:
    for key in (
        "tumor_share_cutoff",
        "tumor_share_result_sentinel_node",
        "tumor_share_result_pannuke",
    ):
        assert BY_KEY[key].layers == {Layer.LAB}
    assert BY_KEY["tumor_share_result_sentinel_node"].default is False
    assert BY_KEY["tumor_share_result_pannuke"].default is True
    assert BY_KEY["tumor_share_cutoff"].default == 20
    assert BY_KEY["tumor_share_cutoff"].problem(0) is not None
    assert BY_KEY["tumor_share_cutoff"].problem(30) is None


def test_the_home_layout_is_personal_and_follows_the_role_by_default() -> None:
    setting = BY_KEY["home_layout"]
    assert setting.layers == {Layer.PERSONAL}
    assert setting.default == "role"
    assert setting.problem("research") is None
    assert setting.problem("anything") is not None


def test_the_minimap_is_personal_and_shows_when_useful_by_default() -> None:
    setting = BY_KEY["minimap"]
    assert setting.layers == {Layer.PERSONAL}
    assert setting.default == "useful"
    for mode in ("useful", "always", "never"):
        assert setting.problem(mode) is None
    for stale in ("corner", "hidden"):
        assert setting.problem(stale) is not None


def test_the_minimap_corner_is_kept_per_person_for_the_viewer_and_for_cell_review() -> None:
    for key in ("minimap_corner", "minimap_corner_cells"):
        setting = BY_KEY[key]
        assert setting.layers == {Layer.PERSONAL}
        assert setting.default == "auto"
        for corner in ("auto", "br", "bl", "tr", "tl"):
            assert setting.problem(corner) is None
        assert setting.problem("centre") is not None


def test_confidence_wording_offers_frequency_and_keeps_words_by_default() -> None:
    setting = BY_KEY["confidence_wording"]
    assert setting.layers == {Layer.PERSONAL}
    assert setting.default == "words"
    for mode in ("words", "numbers", "frequency", "colour", "hidden"):
        assert setting.problem(mode) is None
    assert setting.problem("percent") is not None


SCREEN_ROWS: dict[str, tuple[object, object, object]] = {
    "language": ("en", "cs", "de"),
    "default_preset": (0, 3, 4),
    "side_panel_width": (340, 420, 100),
    "hide_side_panel": (False, True, 1),
    "panel_while_moving": ("pinned", "auto", "hidden"),
    "double_click": ("zoom", "toggle", "rotate"),
    "model_warnings": (True, False, None),
    "outline_mode": ("fade", "bands", "fill"),
    "tier_outline": ("best", "fast", "better"),
    "inspector_track_record": (True, False, "yes"),
    "inspector_calibration": (True, False, 0),
    "confidence_wording": ("words", "frequency", "percent"),
    "length_unit": ("auto", "um", "mm"),
    "tools": ("rail", "dock", "left"),
    "shortcut_preset": ("default", "qupath", "photoshop"),
    "shortcut_custom": ({}, {"ruler": ["R", "⇧R"]}, {"ruler": "R"}),
    "shortcut_single_letter": (True, False, "on"),
    "shortcut_by_position": (True, False, 0),
    "shortcut_whole_slide_key": ("both", "tap", "double"),
    "hints_seen": ([], ["settings.tools", "settings.theme"], [""]),
}


@pytest.mark.parametrize("key", sorted(SCREEN_ROWS))
def test_every_settings_screen_row_is_personal_with_its_default_and_values(key: str) -> None:
    default, other, wrong = SCREEN_ROWS[key]
    setting = BY_KEY[key]
    assert setting.layers == {Layer.PERSONAL}
    stored_default = (
        list(setting.default) if isinstance(setting.default, tuple) else setting.default
    )
    assert stored_default == default
    assert setting.problem(default) is None
    assert setting.problem(other) is None
    assert setting.problem(wrong) is not None


def test_names_and_keys_refuse_empty_long_and_too_many_entries() -> None:
    hints = BY_KEY["hints_seen"]
    assert hints.problem([""]) is not None
    assert hints.problem(["x" * 61]) is not None
    assert hints.problem([3]) is not None
    custom = BY_KEY["shortcut_custom"]
    assert custom.problem({"": ["R"]}) is not None
    assert custom.problem({"ruler": ["R", "S", "T", "U", "V"]}) is not None
    assert custom.problem({f"action-{index}": ["R"] for index in range(201)}) is not None
    assert custom.problem(["R"]) is not None


@pytest.mark.db
def test_the_screen_rows_save_and_come_back_from_the_personal_layer(
    api: ApiAs, database: str
) -> None:
    people = make_workspace(database, PEOPLE).people
    reviewer = api(people["reviewer"])
    values = {key: other for key, (_, other, _) in SCREEN_ROWS.items()}
    saved = reviewer.put(ME, json={"values": values})
    assert saved.status_code == 200, saved.text
    assert reviewer.get(ME).json()["personal"] == values
    wrong = reviewer.put(ME, json={"values": {"shortcut_custom": {"ruler": "R"}}})
    assert problem(wrong) == (400, "invalid-setting")


@pytest.mark.db
def test_personal_settings_are_kept_per_person_and_cleared_with_null(
    api: ApiAs, database: str
) -> None:
    people = make_workspace(database, PEOPLE, admins={"admin"}).people
    reviewer = api(people["reviewer"])
    assert reviewer.get(ME).json() == {"lab": {"values": {}, "locked": []}, "personal": {}}
    saved = reviewer.put(ME, json={"values": {"density": "compact", "notify_replies": False}})
    assert saved.status_code == 200, saved.text
    assert saved.json()["personal"] == {"density": "compact", "notify_replies": False}
    cleared = reviewer.put(ME, json={"values": {"density": None}}).json()
    assert cleared["personal"] == {"notify_replies": False}
    assert api(people["researcher"]).get(ME).json()["personal"] == {}


@pytest.mark.db
@pytest.mark.parametrize(
    ("values", "code"),
    [
        ({"theme": "dark"}, "unknown-setting"),
        ({"decision_cutoff": 10}, "unknown-setting"),
        ({"nonsense": 1}, "unknown-setting"),
        ({"density": "huge"}, "invalid-setting"),
        ({"side_panel_width": 9000}, "invalid-setting"),
        ({"slide_strip": "yes"}, "invalid-setting"),
    ],
)
def test_device_lab_unknown_and_mistyped_personal_values_are_refused(
    api: ApiAs, database: str, values: dict[str, object], code: str
) -> None:
    people = make_workspace(database, PEOPLE).people
    assert problem(api(people["researcher"]).put(ME, json={"values": values})) == (400, code)


@pytest.mark.db
def test_a_locked_workspace_value_refuses_a_personal_one_and_is_audited(
    api: ApiAs, database: str
) -> None:
    workspace = make_workspace(database, PEOPLE, admins={"admin"})
    people = workspace.people
    body = {
        "values": {"decision_cutoff": 70},
        "locked": ["decision_cutoff"],
    }
    assert api(people["researcher"]).put(WORKSPACE, json=body).status_code == 403
    saved = api(people["admin"]).put(WORKSPACE, json=body)
    assert saved.status_code == 200, saved.text
    assert saved.json() == {
        "values": {"decision_cutoff": 70},
        "locked": ["decision_cutoff"],
    }
    assert api(people["reviewer"]).get(ME).json()["lab"]["locked"] == ["decision_cutoff"]
    unknown_lock = api(people["admin"]).put(WORKSPACE, json={"values": {}, "locked": ["theme"]})
    assert problem(unknown_lock) == (400, "unknown-setting")
    personal_only = api(people["admin"]).put(WORKSPACE, json={"values": {"density": "compact"}})
    assert problem(personal_only) == (400, "unknown-setting")
    audited = owner(
        database,
        "SELECT details FROM audit_events "
        f"WHERE tenant_id = '{workspace.tenant_id}' AND action = 'tenant.settings-changed'",
    )
    assert len(audited) == 1


@pytest.mark.db
def test_another_workspace_sees_none_of_the_settings(api: ApiAs, database: str) -> None:
    first = make_workspace(database, PEOPLE, admins={"admin"}).people
    second = make_workspace(database, PEOPLE, admins={"admin"}).people
    api(first["admin"]).put(WORKSPACE, json={"values": {"decision_cutoff": 60}})
    api(first["researcher"]).put(ME, json={"values": {"tools": "dock"}})
    assert api(second["researcher"]).get(ME).json() == {
        "lab": {"values": {}, "locked": []},
        "personal": {},
    }


@pytest.mark.db
def test_only_researchers_with_admin_rights_save_workspace_defaults(
    api: ApiAs, database: str
) -> None:
    people = make_workspace(database, PEOPLE, admins={"admin"}).people
    body = {"values": {"decision_cutoff": 60, "default_classes": "pannuke"}}
    assert api(people["researcher"]).put(WORKSPACE, json=body).status_code == 403
    assert api(people["reviewer"]).put(WORKSPACE, json=body).status_code == 403
    assert api(people["admin"]).get(ME).json()["lab"]["values"] == {}
    saved = api(people["admin"]).put(WORKSPACE, json=body)
    assert saved.status_code == 200, saved.text
    assert saved.json()["values"] == body["values"]
    assert api(people["reviewer"]).get(ME).json()["lab"]["values"] == body["values"]


@pytest.mark.db
def test_the_default_study_template_must_be_the_workspaces_and_changes_are_audited(
    api: ApiAs, database: str
) -> None:
    workspace = make_workspace(database, PEOPLE, admins={"admin"})
    admin = api(workspace.people["admin"])
    template = admin.get("/api/study-templates").json()[0]["id"]
    nowhere = "00000000-0000-4000-8000-000000000000"
    unknown = admin.put(WORKSPACE, json={"values": {"default_study_template": nowhere}})
    assert problem(unknown) == (400, "unknown-study-template")
    malformed = admin.put(WORKSPACE, json={"values": {"default_study_template": "latest"}})
    assert problem(malformed) == (400, "invalid-setting")
    unknown_mode = admin.put(WORKSPACE, json={"values": {"default_privacy_mode": "open"}})
    assert problem(unknown_mode) == (400, "unknown-setting")
    saved = admin.put(
        WORKSPACE,
        json={"values": {"default_study_template": template, "default_classes": "none"}},
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["values"]["default_study_template"] == template
    cleared = admin.put(WORKSPACE, json={"values": {"default_study_template": None}})
    assert "default_study_template" not in cleared.json()["values"]
    audited = owner(
        database,
        "SELECT details FROM audit_events "
        f"WHERE tenant_id = '{workspace.tenant_id}' AND action = 'tenant.settings-changed' "
        "ORDER BY seq",
    )
    assert len(audited) == 2
    assert json.loads(str(audited[0][0]))["keys"] == ["default_classes", "default_study_template"]


@pytest.mark.db
def test_every_console_write_needs_admin_rights_and_is_audited(api: ApiAs, database: str) -> None:
    workspace = make_workspace(database, PEOPLE, admins={"admin"})
    people = workspace.people
    writes = [
        ("put", "/api/tenant/session-policy", {"idle_lock_minutes": 30, "session_hours": 8}),
        ("put", "/api/tenant/model-tiers/tumor/good", {"name": "camelyon-tumor"}),
        ("post", "/api/announcements", {"kind": "change", "text": "Rounds move to 09:00"}),
    ]
    for method, path, body in writes:
        for who in ("researcher", "reviewer"):
            refused = getattr(api(people[who]), method)(path, json=body)
            assert refused.status_code == 403, (path, who)
        allowed = getattr(api(people["admin"]), method)(path, json=body)
        assert allowed.status_code in (200, 201), (path, allowed.text)
    actions = owner(
        database,
        f"SELECT action FROM audit_events WHERE tenant_id = '{workspace.tenant_id}' ORDER BY seq",
    )
    assert {row[0] for row in actions} >= {
        "tenant.session-policy-changed",
        "model-tier.set",
        "announcement.posted",
    }


@pytest.mark.db
def test_the_decision_cutoff_is_the_labs_and_a_pathologist_cannot_change_it(
    api: ApiAs, database: str
) -> None:
    assert BY_KEY["decision_cutoff"].layers == {Layer.LAB}
    workspace = make_workspace(database, PEOPLE, admins={"admin"})
    people = workspace.people
    saved = api(people["admin"]).put(WORKSPACE, json={"values": {"decision_cutoff": 65}})
    assert saved.status_code == 200
    assert api(people["reviewer"]).get(ME).json()["lab"]["values"] == {"decision_cutoff": 65}
    own = api(people["reviewer"]).put(ME, json={"values": {"decision_cutoff": 10}})
    assert problem(own) == (400, "unknown-setting")
    attempt = {"values": {"decision_cutoff": 10}}
    assert api(people["reviewer"]).put(WORKSPACE, json=attempt).status_code == 403
    assert api(people["researcher"]).put(WORKSPACE, json=attempt).status_code == 403
    too_high = api(people["admin"]).put(WORKSPACE, json={"values": {"decision_cutoff": 101}})
    assert too_high.status_code == 400
    assert api(people["reviewer"]).get(ME).json()["lab"]["values"] == {"decision_cutoff": 65}


@pytest.mark.db
def test_an_admin_requires_two_factors_and_reads_it_back(api: ApiAs, database: str) -> None:
    workspace = make_workspace(database, PEOPLE, admins={"admin"})
    people = workspace.people
    body = {"values": {"two_factor_required": True}}
    assert api(people["researcher"]).put(WORKSPACE, json=body).status_code == 403
    wrong = api(people["admin"]).put(WORKSPACE, json={"values": {"two_factor_required": 1}})
    assert problem(wrong) == (400, "invalid-setting")
    saved = api(people["admin"]).put(WORKSPACE, json=body)
    assert saved.status_code == 200, saved.text
    lab = api(people["reviewer"]).get(ME).json()["lab"]
    assert lab["values"] == {"two_factor_required": True}
    off = api(people["admin"]).put(WORKSPACE, json={"values": {"two_factor_required": False}})
    assert off.status_code == 200, off.text
    audited = owner(
        database,
        "SELECT details FROM audit_events "
        f"WHERE tenant_id = '{workspace.tenant_id}' AND action = 'tenant.settings-changed' "
        "ORDER BY seq",
    )
    switched = [json.loads(str(row[0])).get("two_factor_required") for row in audited]
    assert switched == [True, False]


def aligned(left: uuid.UUID, right: uuid.UUID, **extra: object) -> dict[str, Any]:
    return {f"{left}:{right}": {"x": 12.5, "y": -3, "zoom": 0.25, "rotation": 15, **extra}}


def test_a_compare_alignment_is_a_personal_map_of_slide_pairs_to_a_numeric_offset() -> None:
    setting = BY_KEY["compare_alignments"]
    assert setting.layers == {Layer.PERSONAL}
    left, right = uuid.uuid4(), uuid.uuid4()
    assert setting.problem(aligned(left, right)) is None
    assert setting.problem({}) is None
    assert setting.problem({"one": aligned(left, right)[f"{left}:{right}"]}) is not None
    assert setting.problem({f"{left}:{right}": {"x": 1, "y": 2, "zoom": 0}}) is not None
    assert setting.problem(aligned(left, right, x="far")) is not None
    assert setting.problem(aligned(left, right, x=float("inf"))) is not None
    assert setting.problem(aligned(left, right, extra=1)) is not None
    assert setting.problem(aligned(left, right, fingerprint="x" * 141)) is not None
    many = {
        f"{uuid.uuid4()}:{uuid.uuid4()}": {"x": 0, "y": 0, "zoom": 0, "rotation": 0}
        for _ in range(201)
    }
    assert setting.problem(many) is not None
    assert setting.problem(["a"]) is not None


@pytest.mark.db
def test_an_alignment_is_saved_read_and_cleared_when_either_slide_is_replaced(
    api: ApiAs, database: str
) -> None:
    workspace = make_workspace(database, PEOPLE)
    people = workspace.people
    project = make_project(database, workspace.tenant_id)
    case = make_folder(database, workspace.tenant_id, project, "S26-09001")
    he = make_slide(database, workspace.tenant_id, project, "A1", case)
    ck = make_slide(database, workspace.tenant_id, project, "A2", case)
    other = make_slide(database, workspace.tenant_id, project, "A3", case)

    saved = api(people["reviewer"]).put(
        ME, json={"values": {"compare_alignments": {**aligned(he, ck), **aligned(he, other)}}}
    )
    assert saved.status_code == 200, saved.text
    stored = saved.json()["personal"]["compare_alignments"]
    assert set(stored) == {f"{he}:{ck}", f"{he}:{other}"}
    assert stored[f"{he}:{ck}"]["rotation"] == 15
    assert stored[f"{he}:{ck}"]["fingerprint"]
    assert api(people["reviewer"]).get(ME).json()["personal"]["compare_alignments"] == stored
    assert api(people["researcher"]).get(ME).json()["personal"] == {}

    owner(database, f"UPDATE slides SET sha256 = repeat('b', 64) WHERE id = '{ck}'")
    after_replace = api(people["reviewer"]).get(ME).json()["personal"]["compare_alignments"]
    assert set(after_replace) == {f"{he}:{other}"}

    owner(database, f"UPDATE slides SET deleted_at = now() WHERE id = '{he}'")
    assert api(people["reviewer"]).get(ME).json()["personal"] == {}

    kept = api(people["reviewer"]).put(
        ME, json={"values": {"compare_alignments": aligned(ck, other)}}
    )
    assert set(kept.json()["personal"]["compare_alignments"]) == {f"{ck}:{other}"}
    reset = api(people["reviewer"]).put(ME, json={"values": {"compare_alignments": None}})
    assert reset.json()["personal"] == {}
    assert api(people["reviewer"]).get(ME).json()["personal"] == {}


@pytest.mark.db
def test_changes_sent_at_the_same_moment_are_all_kept(api: ApiAs, database: str) -> None:
    reviewer = make_workspace(database, PEOPLE, admins={"admin"}).people["reviewer"]
    changes: list[dict[str, Any]] = [
        {"density": "compact"},
        {"length_unit": "um"},
        {"tools": "dock"},
        {"minimap": "never"},
        {"double_click": "toggle"},
        {"hints_seen": ["settings.density"]},
    ]
    clients = [api(reviewer) for _ in changes]
    every = {key: value for change in changes for key, value in change.items()}

    def send(index: int) -> None:
        clients[index].put(ME, json={"values": changes[index]})

    with ThreadPoolExecutor(len(changes)) as pool:
        for _ in range(5):
            clients[0].put(ME, json={"values": dict.fromkeys(every)})
            list(pool.map(send, range(len(changes))))
            assert clients[0].get(ME).json()["personal"] == every


@pytest.mark.db
def test_a_saved_value_of_a_removed_setting_is_ignored(api: ApiAs, database: str) -> None:
    reviewer = api(make_workspace(database, PEOPLE, admins={"admin"}).people["reviewer"])
    assert reviewer.put(ME, json={"values": {"density": "compact"}}).status_code == 200
    query(
        with_database(OWNER_URL, database),
        "UPDATE personal_settings SET values = values || "
        """'{"signature_block": false, "slide_submitted_notice": "email", "presets": ["A"]}'""",
    )
    assert reviewer.get(ME).json()["personal"] == {"density": "compact"}
    assert reviewer.put(ME, json={"values": {"tools": "dock"}}).status_code == 200
    assert reviewer.get(ME).json()["personal"] == {"density": "compact", "tools": "dock"}
