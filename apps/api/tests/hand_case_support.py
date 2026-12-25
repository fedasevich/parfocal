import uuid
from dataclasses import dataclass, replace
from typing import Any

from db_support import ApiAs
from submit_support import submitted
from test_annotations import make_slide
from test_reviewed_layer import Review
from workspace_support import join_project, make_project, make_workspace, owner

from parfocal_api.tables import Role

REVIEWERS = ("first", "second", "third")
NO = {"value": "disagree", "reasons": ["artefact"]}


def box(left: float, top: float, right: float, bottom: float) -> dict[str, Any]:
    ring = [[left, top], [right, top], [right, bottom], [left, bottom], [left, top]]
    return {"type": "Polygon", "coordinates": [ring]}


@dataclass(frozen=True)
class HandCase:
    here: Review
    there: Review
    stroma: uuid.UUID


FIRST_SLIDE = {
    1: (box(0, 0, 100, 100), 0),
    2: (box(200, 0, 300, 100), 0),
    3: (box(400, 0, 500, 100), 0),
    4: (box(600, 0, 700, 100), 0),
    5: (box(0, 200, 100, 300), 0),
    6: (box(100, 200, 200, 300), 0),
    7: (box(300, 200, 500, 300), 1),
    8: (box(600, 200, 700, 300), 0),
}
SECOND_SLIDE = {1: (box(10, 20, 60, 120), 1)}


def make_layer(
    database: str, tenant: uuid.UUID, project: uuid.UUID, regions: dict[int, Any], mpp: float
) -> tuple[uuid.UUID, uuid.UUID]:
    slide = make_slide(database, tenant, project)
    owner(
        database,
        f"UPDATE slides SET mpp_x = {mpp}, mpp_y = {mpp}, width = 1024, height = 768 "
        f"WHERE id = '{slide}'",
    )
    layer = uuid.UUID(
        str(
            owner(
                database,
                "INSERT INTO result_sets "
                "(tenant_id, project_id, slide_id, name, source, region_count, cell_count) "
                f"VALUES ('{tenant}', '{project}', '{slide}', 'Model', 'import', "
                f"{len(regions)}, 0) RETURNING id",
            )[0][0]
        )
    )
    for number, (shape, position) in regions.items():
        ring = ",".join(f"{x} {y}" for x, y in shape["coordinates"][0])
        owner(
            database,
            "INSERT INTO result_objects "
            "(tenant_id, result_set_id, kind, number, geometry, score, class_index) "
            f"VALUES ('{tenant}', '{layer}', 'region', {number}, "
            f"ST_GeomFromText('POLYGON(({ring}))', 0), 200, {position})",
        )
    owner(
        database,
        "INSERT INTO slide_counters (tenant_id, slide_id, letter, last) "
        f"VALUES ('{tenant}', '{slide}', 'T', {len(regions)}), ('{tenant}', '{slide}', 'C', 0)",
    )
    return slide, layer


def hand_case(api: ApiAs, database: str) -> HandCase:
    workspace = make_workspace(
        database,
        {"owner": Role.RESEARCHER, **dict.fromkeys(REVIEWERS, Role.REVIEWER)},
    )
    people, tenant = workspace.people, workspace.tenant_id
    project = make_project(database, tenant)
    join_project(database, project, people["owner"], "owner")
    for who in REVIEWERS:
        join_project(database, project, people[who], "reviewer")
    classes = [
        uuid.UUID(
            str(
                owner(
                    database,
                    "INSERT INTO project_classes (tenant_id, project_id, key, name, colour) "
                    f"VALUES ('{tenant}', '{project}', {key}, '{name}', '#f87171') RETURNING id",
                )[0][0]
            )
        )
        for key, name in ((1, "Tumor"), (2, "=Stroma"))
    ]
    layers = [
        make_layer(database, tenant, project, FIRST_SLIDE, 0.25),
        make_layer(database, tenant, project, SECOND_SLIDE, 0.5),
    ]
    for _, layer in layers:
        for position, (name, class_id) in enumerate(
            zip(("neoplastic", "connective"), classes, strict=True)
        ):
            owner(
                database,
                "INSERT INTO result_set_classes "
                "(tenant_id, project_id, result_set_id, position, source_name, class_id) "
                f"VALUES ('{tenant}', '{project}', '{layer}', {position}, '{name}', '{class_id}')",
            )
        owner(database, f"UPDATE result_sets SET status = 'ready' WHERE id = '{layer}'")
    task = api(people["owner"]).post(
        f"/api/projects/{project}/review-tasks",
        json={
            "name": "Hand case",
            "slide_ids": [str(slide) for slide, _ in layers],
            "result_sets": [
                {"slide_id": str(slide), "result_set_id": str(layer)} for slide, layer in layers
            ],
            "reviewer_ids": [str(people[who].user_id) for who in REVIEWERS],
            "split": "everyone",
            "scope": {"kind": "all-regions"},
            "decision": {"style": "agree"},
        },
    )
    assert task.status_code == 201, task.text
    here = Review(
        people, project, layers[0][0], layers[0][1], classes[0], uuid.UUID(task.json()["id"])
    )
    there = replace(here, slide=layers[1][0], result_set=layers[1][1])
    return HandCase(here, there, classes[1])


def good(response: Any, status: int = 200) -> Any:
    assert response.status_code == status, response.text
    return response


def answered(api: ApiAs, case: HandCase, also: frozenset[str] = frozenset()) -> None:
    r = case.here
    for who in REVIEWERS:
        for number in FIRST_SLIDE:
            against = number == 4 or (number == 8 and who != "first")
            given = NO if against else {"value": "agree"}
            good(api(r.people[who]).put(f"{r.base}/decisions/T{number}", json=given))
        good(api(r.people[who]).put(f"{case.there.base}/decisions/T1", json={"value": "agree"}))
    first = api(r.people["first"])
    good(first.put(f"{r.base}/edits/T2", json={"class_id": str(case.stroma)}))
    good(first.put(f"{r.base}/edits/T4", json={"deleted": True}))
    good(
        first.post(
            f"{r.base}/merges", json={"objects": ["T5", "T6"], "geometry": box(0, 200, 200, 300)}
        ),
        201,
    )
    halves = [{"geometry": box(300, 200, 400, 300)}, {"geometry": box(400, 200, 500, 300)}]
    good(first.post(f"{r.base}/edits/T7/split", json={"parts": halves}), 201)
    drawn = {"kind": "region", "geometry": box(800, 200, 850, 300), "class_id": str(case.stroma)}
    good(first.post(f"{r.base}/added", json=drawn), 201)
    second = api(r.people["second"])
    good(second.put(f"{r.base}/edits/T3", json={"geometry": box(400, 0, 450, 100)}))
    for who in REVIEWERS:
        for each in (case.here, case.there):
            good(submitted(api(r.people[who]), each.base))
    head = api(r.people["owner"])
    task = f"/api/review-tasks/{r.task}"
    queued = {item["object"] for item in good(head.get(f"{task}/disagreements")).json()}
    assert queued == {"T3", "T4", "T5", "T7", "T8"} | also
    for object_id in sorted(queued):
        answer = {"answer": "disagree" if object_id == "T4" else "agree"}
        good(head.put(f"{task}/disagreements/{r.slide}/{object_id}", json=answer))
