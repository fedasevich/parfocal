import re
import uuid

import pytest
from db_support import ApiAs
from test_adjudications import queued, send
from test_home import judge
from test_my_work import submit, task
from test_review_tasks import MODEL, Study, add_set, insert_id, study
from test_reviewed_layer import Review
from workspace_support import join_project, make_project, owner

pytestmark = pytest.mark.db

ROUTES = ("/api/me/home", "/api/me/review-tasks", "/api/me/notification-preferences")
LIMITS = {"/api/me/home": 10, "/api/me/review-tasks": 4, "/api/me/notification-preferences": 3}
SLIDES_PAGE = 7


def queries(api: ApiAs, s: Study | Review, who: str, route: str) -> int:
    response = api(s.people[who]).get(route)
    assert response.status_code == 200, response.text
    found = re.search(r'queries;desc="(\d+)"', response.headers["server-timing"])
    assert found is not None
    return int(found.group(1))


def counts(api: ApiAs, s: Study) -> dict[tuple[str, str], int]:
    return {
        (who, route): queries(api, s, who, route) for who in ("owner", "first") for route in ROUTES
    }


def disputed_round(api: ApiAs, database: str, s: Study, name: str) -> None:
    both = [s.user("first"), s.user("second")]
    created = task(api, s, name=name, folder_ids=[], reviewer_ids=both)
    judge(database, s, created["id"], "first", s.slides[0], 1, "agree")
    judge(database, s, created["id"], "second", s.slides[0], 1, "disagree")
    submit(api, s, "first", created["id"], s.slides[0])
    submit(api, s, "second", created["id"], s.slides[0])


def another_project(database: str, s: Study) -> None:
    project = make_project(database, s.tenant_id)
    join_project(database, project, s.people["owner"], "owner")
    join_project(database, project, s.people["first"], "reviewer")


def test_home_and_my_lists_read_a_handful_of_queries_however_much_work_there_is(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    task(api, s, name="Mine", folder_ids=[], reviewer_ids=[s.user("owner")])
    disputed_round(api, database, s, "Round 1")
    small = counts(api, s)
    for name in ("Round 2", "Round 3", "Round 4"):
        disputed_round(api, database, s, name)
    for _ in range(3):
        another_project(database, s)
    large = counts(api, s)
    assert large == small
    assert all(found <= LIMITS[route] for (_, route), found in large.items()), large


def many_slides(database: str, s: Study, count: int, status: str = "ready") -> list[uuid.UUID]:
    made = [
        insert_id(
            database,
            "INSERT INTO slides (tenant_id, project_id, label) "
            f"VALUES ('{s.tenant_id}', '{s.project}', 'bulk-{index}') RETURNING id",
        )
        for index in range(count)
    ]
    for slide in made:
        add_set(database, s.tenant_id, s.project, slide, MODEL, status)
    return made


def test_my_slides_reads_a_handful_of_queries_however_many_tasks_the_page_touches(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    bulk = [str(slide) for slide in many_slides(database, s, 46)]
    pair = [s.user("first"), s.user("second")]
    for name in ("One", "Two", "Three"):
        task(api, s, name=name, slide_ids=bulk[:10], folder_ids=[], reviewer_ids=pair)
    few = queries(api, s, "owner", "/api/me/slides?limit=50")
    for index in range(5):
        chosen = bulk[10 + index * 5 : 15 + index * 5]
        task(api, s, name=f"More {index}", slide_ids=chosen, folder_ids=[], reviewer_ids=pair)
    many = queries(api, s, "owner", "/api/me/slides?limit=50")
    rows = api(s.people["owner"]).get("/api/me/slides", params={"limit": 50}).json()["slides"]
    assert len(rows) == 50
    assert many == few
    assert many <= SLIDES_PAGE


PROJECTS_PAGE = 6
NEIGHBOURS = 5


def test_project_list_reads_a_fixed_number_of_queries_however_many_projects_there_are(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    few = queries(api, s, "owner", "/api/projects")
    for _ in range(5):
        another_project(database, s)
    many = queries(api, s, "owner", "/api/projects")
    assert len(api(s.people["owner"]).get("/api/projects").json()) >= 6
    assert many == few
    assert many <= PROJECTS_PAGE


def test_one_project_reads_no_more_queries_than_the_list(api: ApiAs, database: str) -> None:
    s = study(database)
    one = queries(api, s, "owner", f"/api/projects/{s.project}")
    assert one <= PROJECTS_PAGE


OVERVIEW = 7


def test_a_project_overview_reads_a_fixed_number_of_queries_and_counts_in_one_of_them(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    route = f"/api/projects/{s.project}/overview"
    few = queries(api, s, "owner", route)
    before = api(s.people["owner"]).get(route).json()
    made = many_slides(database, s, 20)
    first = f"status = 'importing' AND slide_id = '{made[0]}'"
    counts = "region_count = 2, cell_count = 3, zone_count = 4"
    add_set(database, s.tenant_id, s.project, made[0], MODEL, "importing")
    owner(database, f"UPDATE result_sets SET {counts} WHERE {first}")
    owner(database, f"UPDATE result_sets SET status = 'ready' WHERE {first}")
    add_set(database, s.tenant_id, s.project, made[1], MODEL, "importing")
    owner(database, f"UPDATE result_sets SET {counts} WHERE status = 'importing'")
    owner(database, f"UPDATE slides SET file_bytes = 500000000 WHERE id = '{made[0]}'")
    many = queries(api, s, "owner", route)
    after = api(s.people["owner"]).get(route).json()
    assert many == few
    assert many <= OVERVIEW
    assert after["result_sets"] == before["result_sets"] + 22
    assert after["objects"] == before["objects"] + 9
    assert after["storage"]["used_gb"] == before["storage"]["used_gb"] + 0.5
    assert after["folders"] == len(after["folder_groups"]) == before["folders"]


def test_neighbours_of_all_slides_reads_a_fixed_number_of_queries_however_many_slides(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    route = f"/api/slides/{s.slides[0]}/neighbours?from=all-slides"
    few = queries(api, s, "owner", route)
    many_slides(database, s, 30)
    many = queries(api, s, "owner", route)
    assert many == few
    assert many <= NEIGHBOURS


REPORT_ROUTES = {"evaluation": 7, "evaluation-report": 6, "disagreement-queue": 7}


def test_a_report_reads_a_fixed_number_of_queries_however_many_slides_the_task_has(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    both = [s.user("first"), s.user("second")]

    def disputed(name: str, chosen: list[uuid.UUID]) -> str:
        slide_ids = [str(slide) for slide in chosen]
        made = task(api, s, name=name, slide_ids=slide_ids, folder_ids=[], reviewer_ids=both)
        for slide in chosen:
            judge(database, s, made["id"], "first", slide, 1, "agree")
            judge(database, s, made["id"], "second", slide, 1, "disagree")
            judge(database, s, made["id"], "first", slide, 2, "agree")
            judge(database, s, made["id"], "second", slide, 2, "agree")
            submit(api, s, "first", made["id"], slide)
            submit(api, s, "second", made["id"], slide)
        return str(made["id"])

    made = many_slides(database, s, 8, "importing")
    owner(
        database,
        "INSERT INTO result_objects (tenant_id, result_set_id, kind, number, geometry, score) "
        "SELECT tenant_id, id, 'region', number, "
        "ST_GeomFromText('POLYGON((0 0,100 0,100 50,0 50,0 0))', 0), 200 "
        "FROM result_sets, generate_series(1, 2) AS number WHERE status = 'importing'",
    )
    owner(database, "UPDATE result_sets SET status = 'ready' WHERE status = 'importing'")
    few, many = disputed("Few", made[:2]), disputed("Many", made[2:])
    for route, limit in REPORT_ROUTES.items():
        small = queries(api, s, "owner", f"/api/review-tasks/{few}/{route}")
        large = queries(api, s, "owner", f"/api/review-tasks/{many}/{route}")
        assert large == small, route
        assert large <= limit, route
    queue = api(s.people["owner"]).get(f"/api/review-tasks/{many}/disagreement-queue").json()
    assert len(queue["rows"]) == 6


def test_a_reviewer_reads_a_task_with_a_fixed_number_of_queries_however_many_slides(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    both = [s.user("first"), s.user("second")]

    def read(name: str, slides: list[uuid.UUID]) -> list[int]:
        made = task(
            api,
            s,
            name=name,
            folder_ids=[],
            slide_ids=[str(slide) for slide in slides],
            reviewer_ids=both,
        )
        base = f"/api/review-tasks/{made['id']}"
        return [queries(api, s, "first", route) for route in (base, f"{base}/states")]

    slides = many_slides(database, s, 11)
    small = read("Small", slides[:2])
    large = read("Large", slides[2:])
    assert large == small


def test_the_tasks_i_assigned_read_a_fixed_number_of_queries_however_many_there_are(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    disputed_round(api, database, s, "Round 1")
    small = queries(api, s, "owner", "/api/me/assigned-tasks")
    for name in ("Round 2", "Round 3"):
        disputed_round(api, database, s, name)
    assert queries(api, s, "owner", "/api/me/assigned-tasks") == small


PROJECT_ROUTES = {"overview": 8, "models": 5, "review-tasks": 5, "review-task-states": 6}
TASK_ROUTES = {"": 5, "/states": 6}
SLIDE_ROUTES = {"objects": 6, "result-stats": 7, "edits/T1/history": 6}
ADJUDICATIONS = 6


def test_the_busy_pages_read_a_handful_of_queries(api: ApiAs, database: str) -> None:
    r, task_route = queued(api, database)
    assert send(api, r, task_route, "third", ["T1", "T2"]).status_code == 201
    limits = {
        **{f"/api/projects/{r.project}/{name}": most for name, most in PROJECT_ROUTES.items()},
        **{f"{task_route}{name}": most for name, most in TASK_ROUTES.items()},
        **{f"{r.base}/{name}": most for name, most in SLIDE_ROUTES.items()},
    }
    for who in ("owner", "first"):
        found = {
            route: queries(api, r, who, route)
            for route in limits
            if who == "owner" or not route.endswith("/overview")
        }
        assert {route: n for route, n in found.items() if n > limits[route]} == {}
    assert len(api(r.people["third"]).get("/api/adjudications").json()) == 1
    assert queries(api, r, "third", "/api/adjudications") <= ADJUDICATIONS


def test_a_reviewer_lists_the_tasks_of_a_project_with_a_fixed_number_of_queries(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    routes = [
        f"/api/projects/{s.project}/{name}" for name in ("review-tasks", "review-task-states")
    ]
    disputed_round(api, database, s, "Round 1")
    small = [queries(api, s, "first", route) for route in routes]
    for name in ("Round 2", "Round 3"):
        disputed_round(api, database, s, name)
    assert [queries(api, s, "first", route) for route in routes] == small


def test_my_adjudications_read_a_fixed_number_of_queries_however_many_tasks(
    api: ApiAs, database: str
) -> None:
    s = study(database)
    route = "/api/adjudications"

    def ask(name: str) -> None:
        disputed_round(api, database, s, name)
        base = f"/api/projects/{s.project}/review-tasks"
        [made] = [one for one in api(s.people["owner"]).get(base).json() if one["name"] == name]
        body = {
            "adjudicator_user_id": s.user("third"),
            "objects": [{"slide_id": str(s.slides[0]), "object": "T1"}],
        }
        sent = api(s.people["owner"]).post(
            f"/api/review-tasks/{made['id']}/disagreements/adjudications", json=body
        )
        assert sent.status_code == 201, sent.text

    ask("Round 1")
    small = queries(api, s, "third", route)
    ask("Round 2")
    ask("Round 3")
    assert len(api(s.people["third"]).get(route).json()) == 3
    assert queries(api, s, "third", route) == small
