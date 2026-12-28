import uuid
from typing import Any

import pytest
from chunk_support import put_chunk
from db_support import ApiAs
from saves_support import Record
from storage_support import ensure_bucket
from test_annotate_layer import POINT, SQUARE, WIDE, Layer, shared_layer
from test_annotations import make_slide
from test_decision_styles import answer
from test_home import judge
from test_model_runs import Lab, body, make_lab
from test_my_work import task
from test_review_tasks import Study, study
from test_reviewed_layer import Review, edit, review
from workspace_support import join_project, make_folder, make_project, make_workspace, owner
from workspace_support import make_slide as make_named_slide

from parfocal_api.tables import Role
from parfocal_common.result_imports import HEATMAP_FACTS, result_set_prefix
from parfocal_common.tumor_maps import MODEL as TUMOR_MODEL
from parfocal_common.tumor_maps import MODEL_VERSION as TUMOR_VERSION

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage")]

BOWTIE = {"type": "Polygon", "coordinates": [[[0, 0], [90, 90], [90, 0], [0, 90], [0, 0]]]}
REPLAYED = uuid.UUID("11111111-1111-4111-8111-111111111111")
FRESH = uuid.UUID("22222222-2222-4222-8222-222222222222")
UNKNOWN = uuid.UUID("33333333-3333-4333-8333-333333333333")


def tenant_of(database: str, project: uuid.UUID) -> uuid.UUID:
    found = owner(database, f"SELECT tenant_id FROM projects WHERE id = '{project}'")
    return uuid.UUID(str(found[0][0]))


def layer_record(database: str, layer: Layer) -> Record:
    record = Record(database, layer.tenant, layer.people)
    record.name(layer.project, "project")
    record.name(layer.slide, "slide")
    record.name(layer.task, "task")
    record.name(layer.result_set, "set")
    record.name(layer.tumor, "tumor")
    record.label(
        "SELECT id, 'annotation:' || kind || ':' || number AS label FROM annotations "
        f"WHERE task_id = '{layer.task}'"
    )
    record.table("annotations", f"SELECT * FROM annotations WHERE task_id = '{layer.task}'")
    record.table(
        "versions",
        "SELECT v.* FROM annotation_versions v JOIN annotations a ON a.id = v.annotation_id "
        f"WHERE a.task_id = '{layer.task}'",
    )
    record.table(
        "counters",
        f"SELECT letter, last FROM slide_counters WHERE slide_id = '{layer.slide}'",
    )
    record.table(
        "changes",
        "SELECT version, object_id, change, reason, changed_by_user_id FROM evaluation_changes "
        f"WHERE task_id = '{layer.task}'",
    )
    return record


@pytest.mark.parametrize("variant", ["plain", "signed", "blind"])
def test_a_batch_on_the_shared_layer_does_what_it_did_row_by_row(
    api: ApiAs, database: str, variant: str
) -> None:
    layer = shared_layer(api, database)
    if variant == "blind":
        owner(
            database,
            "UPDATE review_tasks SET blind_first = true, blind_first_since = now() "
            f"WHERE id = '{layer.task}'",
        )
    first = api(layer.people["first"])
    assert first.post(f"{layer.base}/ai/T1/confirm", json={}).status_code == 201
    confirmed = first.post(f"{layer.base}/ai/C1/confirm", json={"geometry": SQUARE})
    assert confirmed.status_code == 201, confirmed.text
    assert first.delete(f"{layer.base}/ai/C1/confirm", params={"version": 1}).status_code == 204
    assert first.put(f"{layer.base}/ai/C2", json={"geometry": SQUARE}).status_code == 201
    drawn = first.post(f"{layer.base}/objects", json={"kind": "region", "geometry": SQUARE})
    assert drawn.status_code == 201, drawn.text
    replay = {"kind": "region", "geometry": WIDE, "client_id": str(REPLAYED)}
    assert first.post(f"{layer.base}/objects", json=replay).status_code == 201
    who, query = "first", ""
    if variant == "signed":
        owner(
            database,
            "UPDATE review_task_slides SET signed_off_at = now(), signed_off_by_user_id = "
            f"'{layer.people['owner'].user_id}' WHERE task_id = '{layer.task}'",
        )
        who, query = "owner", "?reason=Second+look"
    record = layer_record(database, layer)
    record.start()
    layer.live.published.clear()
    removed = drawn.json()["id"]
    tumor = str(layer.tumor)
    fresh = {"object": "T2", "class_id": tumor}

    def post(changes: list[dict[str, Any]], **more: Any) -> Any:
        return api(layer.people[who]).post(
            f"{layer.base}/ai-changes{query}", json={"changes": changes, **more}
        )

    def events() -> list[Any]:
        found = [[str(tenant), rooms, wire] for tenant, rooms, wire in layer.live.published]
        layer.live.published.clear()
        return found

    refusals: dict[str, tuple[list[dict[str, Any]], dict[str, Any]]] = {
        "stale": ([fresh, {"object": "T1", "version": 9}], {}),
        "no shape": ([fresh, {"object": "C3"}], {}),
        "bow tie": ([fresh, {"object": "C3", "geometry": BOWTIE}], {}),
        "point for a region": ([{"object": "T2", "geometry": POINT}], {}),
        "point for a region already copied": (
            [fresh, {"object": "T1", "geometry": POINT, "version": 1}],
            {},
        ),
        "bow tie on a copy": (
            [fresh, {"object": "T1", "geometry": BOWTIE, "version": 1}],
            {},
        ),
        "unknown object": ([fresh, {"object": "T9"}], {}),
        "not an object": ([fresh, {"object": "zz"}], {}),
        "unknown class": ([fresh, {"object": "C3", "class_id": str(UNKNOWN)}], {}),
        "stale before shape": ([{"object": "T1", "version": 9}, {"object": "C3"}], {}),
        "shape before stale": ([{"object": "C3"}, {"object": "T1", "version": 9}], {}),
        "bow tie before stale": (
            [{"object": "C3", "geometry": BOWTIE}, {"object": "T1", "version": 9}],
            {},
        ),
        "stale before bow tie": (
            [{"object": "T1", "version": 9}, {"object": "C3", "geometry": BOWTIE}],
            {},
        ),
        "the same object spelled twice": ([fresh, {"object": "t2"}], {}),
        "removed is stale": ([fresh], {"removed": [{"id": removed, "version": 9}]}),
        "removed is unknown": ([fresh], {"removed": [{"id": str(UNKNOWN), "version": 1}]}),
        "removed twice": ([fresh], {"removed": [{"id": removed, "version": 1}] * 2}),
        "added has an unknown class": (
            [fresh],
            {"added": [{"kind": "region", "geometry": SQUARE, "class_id": str(UNKNOWN)}]},
        ),
    }
    for name, (changes, more) in refusals.items():
        refused = post(changes, **more)
        assert refused.status_code >= 400, f"{name}: {refused.text}"
        record.take(name, status=refused.status_code, answer=refused.json(), events=events())
    batch = [
        {"object": "T1", "version": 1, "geometry": WIDE, "class_id": tumor},
        {"object": "C1", "geometry": SQUARE},
        {"object": "C2", "version": 1, "class_id": None},
        fresh,
        {"object": "C3", "geometry": SQUARE, "deleted": True},
    ]
    added = [replay, {"kind": "region", "geometry": SQUARE, "client_id": str(FRESH)}]
    saved = post(batch, added=added, removed=[{"id": removed, "version": 1}])
    record.answered("saved", saved, events=events())
    again = post(batch)
    record.take("sent again", status=again.status_code, answer=again.json(), events=events())
    unchanged = [
        {"object": "T2", "version": 1, "deleted": True},
        {"object": "C3", "version": 1},
        {"object": "T1", "version": 2},
        {"object": "c-2", "version": 2, "geometry": WIDE},
    ]
    if post([{"object": "c-2", "version": 2}]).status_code >= 400:
        unchanged = unchanged[:3]
    record.take("probe", events=events())
    record.answered("second round", post(unchanged[:3]), events=events())
    twice = [{"object": "T1", "version": 3}, {"object": "t1", "version": 4}]
    record.answered("one object twice", post(twice), events=events())
    record.matches(f"shared-layer-{variant}")


def test_recounting_decisions_does_what_it_did_row_by_row(api: ApiAs, database: str) -> None:
    r = review(api, database)
    created = api(r.people["owner"]).post(
        f"/api/projects/{r.project}/review-tasks",
        json={
            "name": "Certainty",
            "slide_ids": [str(r.slide)],
            "result_sets": [{"slide_id": str(r.slide), "result_set_id": str(r.result_set)}],
            "reviewer_ids": [str(r.people[label].user_id) for label in ("first", "second")],
            "split": "everyone",
            "scope": {"kind": "all-regions"},
            "decision": {"style": "certainty"},
        },
    )
    assert created.status_code == 201, created.text
    task_id = str(created.json()["id"])
    wrong = {"answer": "2", "reasons": ["wrong_class"], "reason_class_id": str(r.tumor)}
    given: list[tuple[str, str, dict[str, Any]]] = [
        ("first", "T1", {"answer": "4"}),
        ("first", "T2", {"answer": "2", "reasons": ["boundary_off"]}),
        ("first", "C1", {"answer": "3", "reasons": ["need_second_look"]}),
        ("first", "C2", wrong),
        ("first", "C3", {"answer": "1", "reasons": ["artefact"]}),
        ("second", "T1", {"answer": "2", "reasons": ["not_class"]}),
        ("second", "T2", {"answer": "1", "reasons": ["two_regions"]}),
        ("second", "C3", wrong),
        ("second", "C2", wrong),
        ("second", "C4", {"answer": "5"}),
    ]
    for who, object_id, pressed in given:
        saved = answer(api, r, task_id, object_id, pressed, who)
        assert saved.status_code == 200, saved.text
    owner(
        database,
        "UPDATE review_edits SET geometry = ST_GeomFromText('POLYGON((0 0,9 0,9 9,0 0))', 0) "
        f"WHERE task_id = '{task_id}' AND kind = 'cell' AND number = 3 "
        f"AND user_id = '{r.people['second'].user_id}'",
    )
    for position, number in ((2, 1), (3, 2)):
        owner(
            database,
            "INSERT INTO disagreement_decisions (tenant_id, project_id, task_id, slide_id, kind, "
            "number, decision, value, style, answer) SELECT tenant_id, id, "
            f"'{task_id}', '{r.slide}', 'region', {number}, NULL, 'disagree', 'certainty', "
            f"'{position}' FROM projects WHERE id = '{r.project}'",
        )
    tenant = tenant_of(database, r.project)
    record = Record(database, tenant, r.people)
    record.name(r.project, "project")
    record.name(r.slide, "slide")
    record.name(task_id, "task")
    record.name(r.result_set, "set")
    record.name(r.tumor, "tumor")
    where = f"WHERE task_id = '{task_id}'"
    for name in ("review_decisions", "review_edits", "disagreement_decisions"):
        record.table(name, f"SELECT * FROM {name} {where}")
    record.table(
        "task", f"SELECT counts_as, signed_off_at FROM review_tasks WHERE id = '{task_id}'"
    )
    record.start()

    def change(counts_as: list[str]) -> Any:
        response = api(r.people["owner"]).patch(
            f"/api/review-tasks/{task_id}",
            json={"decision": {"style": "certainty", "counts_as": counts_as}},
        )
        assert response.status_code < 500, response.text
        return response

    record.refused("unfit mapping", change(["agree"]))
    for step, mapping in (
        ("changed", ["disagree", "unsure", "agree", "agree", "agree"]),
        ("changed again", ["disagree", "disagree", "unsure", "agree", "agree"]),
        ("unchanged", ["disagree", "disagree", "unsure", "agree", "agree"]),
    ):
        response = change(mapping)
        assert response.status_code == 200, response.text
        record.take(step, status=200, counts=response.json()["counts_as_changes"])
    record.matches("recount")


def decision_record(database: str, r: Review) -> Record:
    record = Record(database, tenant_of(database, r.project), r.people)
    record.name(r.project, "project")
    record.name(r.slide, "slide")
    record.name(r.task, "task")
    record.name(r.result_set, "set")
    record.name(r.tumor, "tumor")
    where = f"WHERE task_id = '{r.task}'"
    for name in ("review_decisions", "review_edits", "review_skips"):
        record.table(name, f"SELECT * FROM {name} {where}")
    record.start()
    return record


def test_a_batch_of_decisions_does_what_it_did_row_by_row(api: ApiAs, database: str) -> None:
    r = review(api, database)
    first = api(r.people["first"])
    wrong = {"value": "disagree", "reasons": ["wrong_class"], "reason_class_id": str(r.tumor)}
    for object_id, pressed in (
        ("C2", {"value": "disagree", "reasons": ["not_a_cell"]}),
        ("C3", wrong),
        ("C5", wrong),
        ("T1", {"value": "disagree", "reasons": ["boundary_off"]}),
    ):
        assert first.put(f"{r.base}/decisions/{object_id}", json=pressed).status_code == 200
    owner(
        database,
        "UPDATE review_edits SET geometry = ST_GeomFromText('POLYGON((0 0,9 0,9 9,0 0))', 0) "
        f"WHERE task_id = '{r.task}' AND kind = 'cell' AND number = 3",
    )
    record = decision_record(database, r)

    def save(who: str, objects: list[str]) -> Any:
        return api(r.people[who]).post(
            f"{r.base}/decisions/batch",
            json={"decisions": [{"object": item, "value": "agree"} for item in objects]},
        )

    def clear(who: str, objects: list[str]) -> Any:
        return api(r.people[who]).post(f"{r.base}/decisions/batch-clear", json={"objects": objects})

    cells = ["C4", "C1", "C2", "C3", "T2", "T1"]
    record.refused("unknown object", save("first", ["C1", "C99", "T9"]))
    record.refused("unknown region", save("first", ["C1", "T9"]))
    record.refused("unknown cell first", save("first", ["C99", "C1", "C98"]))
    record.refused("not assigned", save("viewer", ["C1"]))
    record.answered("saved", save("first", cells))
    record.answered("sent again", save("first", cells))
    record.answered("cleared", clear("first", ["T1", "C3", "C1", "C5", "T2"]))
    record.answered("cleared again", clear("first", ["T1", "C3"]))
    record.matches("decision-batch")


def unguarded(database: str, statement: str) -> None:
    owner(
        database,
        "DO $do$ BEGIN PERFORM set_config('session_replication_role', 'replica', true); "
        f"{statement}; END $do$",
    )


def regions_for(database: str, s: Study, slide: uuid.UUID) -> None:
    for number in (1, 2):
        unguarded(
            database,
            "INSERT INTO result_objects (tenant_id, result_set_id, kind, number, geometry, score) "
            f"VALUES ('{s.tenant_id}', '{s.sets[slide]}', 'region', {number}, "
            f"ST_GeomFromText('POLYGON(({number}000 0,{number}100 0,{number}100 50,{number}000 0))'"
            ", 0), 200)",
        )
    owner(
        database,
        "INSERT INTO slide_counters (tenant_id, slide_id, letter, last) "
        f"VALUES ('{s.tenant_id}', '{slide}', 'T', 2)",
    )


def test_building_the_final_layer_does_what_it_did_slide_by_slide(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    slides = s.slides[:3]
    for slide in slides:
        regions_for(database, s, slide)
    created = task(
        api,
        s,
        slide_ids=[str(slide) for slide in slides],
        folder_ids=[],
        reviewer_ids=[s.user("first"), s.user("second")],
    )
    task_id = created["id"]
    unguarded(database, f"UPDATE result_sets SET source = 'drawn' WHERE id = '{s.sets[slides[2]]}'")
    unguarded(
        database,
        f"UPDATE result_objects SET drawn_by_user_id = '{s.people['first'].user_id}', "
        f"tool = 'hand' WHERE result_set_id = '{s.sets[slides[2]]}'",
    )
    for slide in slides[:2]:
        judge(database, s, task_id, "first", slide, 1, "agree")
        judge(database, s, task_id, "second", slide, 1, "agree")
        judge(database, s, task_id, "first", slide, 2, "disagree")
    judge(database, s, task_id, "first", slides[2], 1, "agree")
    base = f"/api/review-tasks/{task_id}/slides"
    for who, slide, shape in (
        ("first", slides[0], SQUARE),
        ("second", slides[0], WIDE),
        ("first", slides[2], SQUARE),
    ):
        added = api(s.people[who]).post(
            f"{base}/{slide}/added", json={"kind": "region", "geometry": shape}
        )
        assert added.status_code == 201, added.text
    changed = edit(
        api,
        Review(s.people, s.project, slides[1], s.sets[slides[1]], s.sets[slides[1]], task_id),
        "first",
        "T2",
        {"geometry": WIDE},
    )
    assert changed.status_code == 200, changed.text
    record = Record(database, s.tenant_id, s.people)
    record.name(s.project, "project")
    record.name(task_id, "task")
    for position, slide in enumerate(slides):
        record.name(slide, f"slide:{position}")
        record.name(s.sets[slide], f"set:{position}")
    record.label(
        "SELECT id, 'annotation:' || slide_id || ':' || number AS label FROM annotations "
        f"WHERE task_id = '{task_id}'"
    )
    record.table("final_layers", f"SELECT * FROM final_layers WHERE task_id = '{task_id}'")
    record.start()

    def build(who: str) -> Any:
        return api(s.people[who]).post(f"/api/review-tasks/{task_id}/final-layer")

    record.refused("not signed off", build("owner"))
    owner(
        database,
        f"UPDATE review_tasks SET signed_off_at = now() WHERE id = '{task_id}'",
    )
    record.start()
    record.refused("not the owner", build("first"))
    record.answered("built", build("owner"))
    record.answered("built again", build("owner"))
    order = owner(
        database,
        "SELECT details FROM audit_events WHERE action = 'review.final-layer-built' "
        f"AND target_id = '{task_id}' ORDER BY seq",
    )
    assert len(order) == 2
    record.matches("final-layer")


def test_ordering_and_deleting_folders_does_what_it_did_row_by_row(
    api: ApiAs, database: str
) -> None:
    workspace = make_workspace(database, {"owner": Role.RESEARCHER, "viewer": Role.RESEARCHER})
    people, tenant = workspace.people, workspace.tenant_id
    project = make_project(database, tenant)
    join_project(database, project, people["owner"], "owner")
    join_project(database, project, people["viewer"], "viewer")
    folder_ids = {name: make_folder(database, tenant, project, name) for name in "ABCD"}
    case = folder_ids["A"]
    inside = {
        name: make_named_slide(database, tenant, project, name, case)
        for name in ("s1", "s2", "s3", "s4", "s5")
    }
    loose = {
        name: make_named_slide(database, tenant, project, name) for name in ("s2", "s4", "s4 (2)")
    }
    record = Record(database, tenant, people)
    record.name(project, "project")
    for name, identifier in folder_ids.items():
        record.name(identifier, f"folder:{name}")
    for name, identifier in inside.items():
        record.name(identifier, f"slide:{name}")
    for name, identifier in loose.items():
        record.name(identifier, f"loose:{name}")
    record.table(
        "slides",
        "SELECT id, folder_id, position, label, updated_at, deleted_at FROM slides "
        f"WHERE project_id = '{project}'",
    )
    record.table(
        "folders",
        "SELECT id, position, name, updated_at, deleted_at FROM folders "
        f"WHERE project_id = '{project}'",
    )
    record.start()
    base = f"/api/projects/{project}/folders"
    as_owner = api(people["owner"])
    ordered = [str(folder_ids[name]) for name in "DBAC"]
    record.refused("stale folders", as_owner.put(f"{base}/order", json={"folder_ids": ordered[:2]}))
    record.refused(
        "doubled folder",
        as_owner.put(f"{base}/order", json={"folder_ids": [*ordered, ordered[0]]}),
    )
    record.answered("folders", as_owner.put(f"{base}/order", json={"folder_ids": ordered}))
    record.answered("folders again", as_owner.put(f"{base}/order", json={"folder_ids": ordered}))
    as_owner = api(people["owner"])
    order_path = f"{base}/{case}/slide-order"

    def ordering(*names: str) -> dict[str, list[str]]:
        return {"slide_ids": [str(inside[name]) for name in names]}

    record.refused("doubled slide", as_owner.put(order_path, json=ordering("s1", "s1")))
    record.refused(
        "outside slide", as_owner.put(order_path, json={"slide_ids": [str(loose["s2"])]})
    )
    record.refused("viewer", api(people["viewer"]).put(order_path, json=ordering("s2")))
    as_owner = api(people["owner"])
    record.answered("slides", as_owner.put(order_path, json=ordering("s4", "s2", "s5")))
    record.answered("slides again", as_owner.put(order_path, json=ordering("s4", "s2", "s5")))
    record.answered("no slides named", as_owner.put(order_path, json=ordering()))
    record.answered("folder deleted", as_owner.delete(f"{base}/{case}"))
    record.refused("deleted again", as_owner.delete(f"{base}/{case}"))
    record.answered("empty folder deleted", as_owner.delete(f"{base}/{folder_ids['B']}"))
    record.matches("folders")


def run_record(database: str, lab: Lab, slides: list[uuid.UUID]) -> Record:
    record = Record(database, lab.tenant, lab.people)
    record.name(lab.project, "project")
    record.name(lab.task, "task")
    for position, slide in enumerate(slides):
        record.name(slide, f"slide:{position}")
    record.label(
        "SELECT job_id AS id, 'job:' || slide_id || ':' || detector AS label FROM model_runs "
        f"WHERE project_id = '{lab.project}'"
    )
    record.label(
        "SELECT batch_id AS id, 'batch' AS label FROM model_runs "
        f"WHERE project_id = '{lab.project}'"
    )
    record.label(
        "SELECT id, 'set:' || slide_id || ':' || name AS label FROM result_sets "
        f"WHERE project_id = '{lab.project}'"
    )
    project = f"WHERE project_id = '{lab.project}'"
    record.table("jobs", f"SELECT * FROM jobs {project}")
    record.table(
        "job_steps",
        f"SELECT s.* FROM job_steps s JOIN jobs j ON j.id = s.job_id WHERE j.{project[6:]}",
    )
    for name in ("model_runs", "result_sets", "result_set_classes", "ai_run_names"):
        record.table(name, f"SELECT * FROM {name} {project}")
    record.start()
    return record


def test_starting_runs_does_what_it_did_slide_by_slide(api: ApiAs, database: str) -> None:
    lab = make_lab(api, database)
    slides = lab.slides
    maps = [uuid.uuid4() for _ in slides]
    ensure_bucket()
    for position, (slide, set_id) in enumerate(zip(slides, maps, strict=True)):
        owner(
            database,
            "INSERT INTO result_sets (id, tenant_id, project_id, slide_id, name, source, status) "
            f"VALUES ('{set_id}', '{lab.tenant}', '{lab.project}', '{slide}', 'Map {position}', "
            "'import', 'ready')",
        )
    for slide, set_id in list(zip(slides, maps, strict=True))[:2]:
        put_chunk(f"{result_set_prefix(lab.tenant, slide, set_id)}{HEATMAP_FACTS}", b"{}")
    stranger = make_slide(database, lab.tenant, make_project(database, lab.tenant))
    record = run_record(database, lab, slides)
    everyone = [slides[2], slides[0], slides[1]]

    def everyone_at(run: dict[str, Any]) -> int:
        return everyone.index(uuid.UUID(run["slide_id"]))

    def start(chosen: list[uuid.UUID], key: str | None = None, **changes: Any) -> Any:
        headers = {} if key is None else {"Idempotency-Key": key}
        return api(lab.people["owner"]).post(
            lab.runs, json=body(chosen, **changes), headers=headers
        )

    record.refused("a slide of another project", start([slides[0], stranger]))
    record.refused("a task without the slide", start([slides[0], slides[1]], task_id=str(lab.task)))
    record.answered("named", start(everyone, "one", name="Night run"))
    replayed = start(everyone, "one", name="Night run")
    assert replayed.status_code == 201, replayed.text
    record.take("replayed", runs=sorted(replayed.json(), key=everyone_at))
    record.answered("in a task", start([slides[0]], task_id=str(lab.task)))
    record.answered(
        "tumor maps",
        start(everyone, parameters={"detector": {"name": TUMOR_MODEL, "version": TUMOR_VERSION}}),
    )
    areas: dict[str, Any] = {"kind": "selection", "tumor_areas": {}}
    detector = {"name": "pathosam-hovernext", "version": "v1.0"}
    record.refused(
        "one slide has no tumor map",
        start(everyone, scope=areas, parameters={"detector": detector}),
    )
    record.answered(
        "on tumor maps",
        start([slides[1], slides[0]], scope=areas, parameters={"detector": detector}),
    )
    record.matches("model-runs")
