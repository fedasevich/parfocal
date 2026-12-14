import asyncio
import uuid
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass, field
from typing import Any

import pytest
from db_support import APP_URL, ApiAs, with_database
from sqlalchemy.exc import DBAPIError
from test_annotations import make_class
from test_blinding import make_result_set
from workspace_support import join_project, make_project, make_slide, make_workspace, owner

from parfocal_api.model_catalogue import calibration_of
from parfocal_api.model_runs import SHARED_QUEUE_MINUTES
from parfocal_api.principals import MemberPrincipal
from parfocal_api.tables import Role
from parfocal_common.db import create_engine
from parfocal_common.jobs import (
    JobControl,
    JobStatus,
    JobStoppedError,
    StepFailedError,
    StepPausedError,
    StepRun,
    finish,
    move,
    run_job,
)
from parfocal_common.model_runs import (
    STAGES,
    ClaimedRun,
    RunScopeKind,
    claim_model_run,
    run_model_run,
    workflow,
)

pytestmark = pytest.mark.db

DETECTOR = {"name": "hovernet", "version": "v0.9"}
TYPER = {"name": "hovernet", "version": "v0.9"}
SQUARE = {"type": "Polygon", "coordinates": [[[0, 0], [90, 0], [90, 90], [0, 90], [0, 0]]]}
BOWTIE = {"type": "Polygon", "coordinates": [[[0, 0], [90, 90], [90, 0], [0, 90], [0, 0]]]}


@dataclass(frozen=True)
class Lab:
    people: dict[str, MemberPrincipal]
    tenant: uuid.UUID
    project: uuid.UUID
    slides: list[uuid.UUID]
    task: uuid.UUID

    @property
    def runs(self) -> str:
        return f"/api/projects/{self.project}/model-runs"


def ok(response: Any) -> Any:
    assert 200 <= response.status_code < 300, response.text
    return response.json()


def problem(response: Any) -> tuple[int, str]:
    return response.status_code, response.json()["code"]


def make_lab(
    api: ApiAs, database: str, *, hidden: bool = False, admins: tuple[str, ...] = ()
) -> Lab:
    workspace = make_workspace(
        database,
        {
            "owner": Role.RESEARCHER,
            "viewer": Role.RESEARCHER,
            "outsider": Role.RESEARCHER,
            "colleague": Role.RESEARCHER,
            "reader": Role.REVIEWER,
            "stranger": Role.REVIEWER,
        },
        admins=admins,
    )
    people, tenant = workspace.people, workspace.tenant_id
    project = make_project(database, tenant)
    join_project(database, project, people["owner"], "owner")
    join_project(database, project, people["viewer"], "viewer")
    join_project(database, project, people["colleague"], "reviewer")
    join_project(database, project, people["reader"], "reviewer")
    join_project(database, project, people["stranger"], "reviewer")
    slides = [make_slide(database, tenant, project, f"Slide {uuid.uuid4().hex[:8]}") for _ in "abc"]
    make_class(database, tenant, project)
    result_set = make_result_set(database, tenant, project, slides[0])
    owner(
        database,
        "INSERT INTO slide_counters (tenant_id, slide_id, letter, last) "
        f"VALUES ('{tenant}', '{slides[0]}', 'T', 2), ('{tenant}', '{slides[0]}', 'C', 5)",
    )
    task = ok(
        api(people["owner"]).post(
            f"/api/projects/{project}/review-tasks",
            json={
                "name": "Model run task",
                "slide_ids": [str(slides[0])],
                "result_sets": [{"slide_id": str(slides[0]), "result_set_id": result_set}],
                "reviewer_ids": [str(people["reader"].user_id)],
                "split": "everyone",
                "scope": {"kind": "all-regions"},
                "blinded": False,
                "ai_hidden_first_read": hidden,
            },
        )
    )["id"]
    return Lab(people, tenant, project, slides, uuid.UUID(task))


@pytest.fixture
def lab(api: ApiAs, database: str) -> Lab:
    return make_lab(api, database)


def body(slides: list[uuid.UUID], **changes: Any) -> dict[str, Any]:
    return {
        "slide_ids": [str(slide) for slide in slides],
        "scope": {"kind": "slide"},
        "parameters": {"detector": DETECTOR},
        **changes,
    }


def start(api: ApiAs, lab: Lab, slides: list[uuid.UUID] | None = None, **changes: Any) -> Any:
    return api(lab.people["owner"]).post(lab.runs, json=body(slides or lab.slides[:1], **changes))


def started(api: ApiAs, lab: Lab, slides: list[uuid.UUID] | None = None, **changes: Any) -> Any:
    response = start(api, lab, slides, **changes)
    assert response.status_code == 201, response.text
    return response.json()


def one_run(api: ApiAs, lab: Lab, **changes: Any) -> dict[str, Any]:
    return started(api, lab, **changes)[0]


def read(api: ApiAs, lab: Lab, run: Mapping[str, Any], who: str = "owner") -> Any:
    return api(lab.people[who]).get(f"{lab.runs}/{run['id']}")


def control(api: ApiAs, lab: Lab, run: Mapping[str, Any], action: str, who: str = "owner") -> Any:
    return api(lab.people[who]).post(f"{lab.runs}/{run['id']}/{action}")


def run_async[T](database: str, work_on: Callable[[Any], Awaitable[T]]) -> T:
    async def go() -> T:
        engine = create_engine(with_database(APP_URL, database))
        try:
            return await work_on(engine)
        finally:
            await engine.dispose()

    return asyncio.run(go())


def claim(database: str, lab: Lab, plan: Any, worker: str = "worker-1") -> ClaimedRun:
    async def go(engine: Any) -> ClaimedRun:
        claimed = await claim_model_run(engine, worker, plan, lab.tenant)
        assert claimed is not None
        return claimed

    return run_async(database, go)


def execute(database: str, claimed: ClaimedRun, worker: str = "worker-1") -> None:
    async def go(engine: Any) -> None:
        await run_job(engine, claimed.job, claimed.workflow, worker)

    run_async(database, go)


@dataclass
class Tiles:
    total: int = 4
    fail_at: int | None = None
    pause_at: int | None = None
    cancel_at: int | None = None
    crash_at: int | None = None
    processed: list[int] = field(default_factory=list[int])

    def plan(self) -> Any:
        async def quick(step: StepRun) -> Mapping[str, Any]:
            await step.set_total(1)
            done = await step.done_units()
            async with step.transaction() as connection:
                if 0 not in done:
                    await step.mark_unit(connection, 0)
            return {"units": 1}

        async def model(step: StepRun) -> Mapping[str, Any]:
            await step.set_total(self.total)
            done = await step.done_units()
            for unit in range(self.total):
                if unit in done:
                    continue
                if unit == self.cancel_at:
                    self.cancel_at = None
                    async with step.transaction() as connection:
                        await move(connection, step.job_id, JobControl.CANCEL)
                if await step.should_stop():
                    raise JobStoppedError
                if unit == self.crash_at:
                    raise RuntimeError("worker died")
                if unit == self.fail_at:
                    self.fail_at = None
                    raise StepFailedError("gpu-lost")
                if unit == self.pause_at:
                    self.pause_at = None
                    raise StepPausedError("lab-endpoint-unreachable")
                async with step.transaction() as connection:
                    await step.mark_unit(connection, unit)
                self.processed.append(unit)
            return {"tiles": self.total}

        return workflow({name: model if name == "model-running" else quick for name in STAGES})


def stage(run: Mapping[str, Any], name: str) -> dict[str, Any]:
    return next(item for item in run["stages"] if item["name"] == name)


def expire_lease(database: str, run: Mapping[str, Any]) -> None:
    owner(
        database,
        f"UPDATE jobs SET lease_until = now() - interval '1 second' WHERE id = '{run['id']}'",
    )


def test_starting_a_run_queues_one_job_per_slide_with_every_stage(
    api: ApiAs, database: str, lab: Lab
) -> None:
    runs = started(
        api,
        lab,
        lab.slides[:2],
        parameters={
            "detector": DETECTOR,
            "typer": TYPER,
            "test_time_views": 8,
            "ordering": "tumor-first",
        },
    )
    assert [run["slide_id"] for run in runs] == [str(slide) for slide in lab.slides[:2]]
    assert len({run["batch_id"] for run in runs}) == 1
    first = runs[0]
    assert first["status"] == "queued"
    assert first["scope"] == {"kind": "slide"}
    assert first["parameters"] == {
        "detector": DETECTOR,
        "typer": TYPER,
        "test_time_views": 8,
        "ordering": "tumor-first",
        "tier": None,
    }
    assert first["started_by_user_id"] == str(lab.people["owner"].user_id)
    assert first["actions"] == ["cancel"]
    assert [item["name"] for item in first["stages"]] == list(STAGES)
    assert {
        (item["status"], item["units_done"], item["units_total"]) for item in first["stages"]
    } == {("pending", 0, None)}
    actions = owner(
        database,
        "SELECT action, details FROM audit_events "
        f"WHERE target_type = 'model-run' AND target_id = '{first['id']}'",
    )
    assert [row[0] for row in actions] == ["model-run.started"]
    assert '"detector":"hovernet@v0.9"' in str(actions[0][1])
    listed = ok(api(lab.people["owner"]).get(lab.runs, params={"batch_id": first["batch_id"]}))
    assert {run["id"] for run in listed} == {run["id"] for run in runs}
    job = ok(api(lab.people["owner"]).get(f"/api/projects/{lab.project}/jobs/{first['id']}"))
    assert (job["kind"], job["status"]) == ("model-run", "queued")


def test_a_view_and_a_selection_are_stored_as_given(api: ApiAs, lab: Lab) -> None:
    view = {"kind": "view", "x": 100, "y": 200, "width": 512, "height": 256}
    assert one_run(api, lab, scope=view)["scope"] == view
    shape = {"kind": "selection", "geometry": SQUARE}
    assert one_run(api, lab, scope=shape)["scope"] == {
        **shape,
        "objects": None,
        "tumor_areas": None,
    }
    picked = one_run(
        api, lab, scope={"kind": "selection", "objects": ["T2", "t2·c145", "C7", "T2"]}
    )
    assert picked["scope"] == {
        "kind": "selection",
        "geometry": None,
        "objects": ["T2", "T2.C145", "C7"],
        "tumor_areas": None,
    }


@pytest.mark.parametrize(
    "changes",
    [
        {"parameters": {"detector": DETECTOR, "temperature": 1.5}},
        {"parameters": {"detector": {**DETECTOR, "weights": "x"}}},
        {"parameters": {"detector": DETECTOR, "test_time_views": 8}},
        {"parameters": {"detector": DETECTOR, "typer": TYPER, "test_time_views": 4}},
        {"parameters": {"detector": DETECTOR, "typer": TYPER, "test_time_views": True}},
        {"parameters": {"detector": DETECTOR, "ordering": "random"}},
        {"parameters": {"detector": {"name": " ", "version": "1"}}},
        {"scope": {"kind": "slide", "x": 1}},
        {"scope": {"kind": "view", "x": 0, "y": 0, "width": 0, "height": 10}},
        {"scope": {"kind": "view", "x": "0", "y": 0, "width": 10, "height": 10}},
        {"scope": {"kind": "selection"}},
        {"scope": {"kind": "selection", "geometry": SQUARE, "objects": ["T1"]}},
        {"scope": {"kind": "selection", "objects": ["M1"]}},
        {"scope": {"kind": "selection", "objects": ["not an id"]}},
        {"scope": {"kind": "everything"}},
        {"priority": "high"},
    ],
)
def test_unknown_or_bad_parameters_are_refused(
    api: ApiAs, lab: Lab, changes: dict[str, Any]
) -> None:
    response = start(api, lab, **changes)
    assert problem(response) == (422, "validation")
    assert response.headers["content-type"].startswith("application/problem+json")


def test_slides_must_fit_the_scope_the_project_and_the_task(
    api: ApiAs, database: str, lab: Lab
) -> None:
    view = {"kind": "view", "x": 0, "y": 0, "width": 10, "height": 10}
    assert problem(start(api, lab, lab.slides[:2], scope=view)) == (422, "validation")
    assert problem(start(api, lab, [lab.slides[0], lab.slides[0]])) == (422, "validation")
    other = make_project(database, lab.tenant)
    elsewhere = make_slide(database, lab.tenant, other, "Elsewhere")
    assert problem(start(api, lab, [elsewhere])) == (400, "slide-not-in-project")
    in_task = start(api, lab, lab.slides[:1], task_id=str(lab.task))
    assert in_task.status_code == 201
    assert in_task.json()[0]["task_id"] == str(lab.task)
    assert problem(start(api, lab, lab.slides[1:2], task_id=str(lab.task))) == (
        400,
        "slide-not-in-task",
    )
    assert problem(start(api, lab, task_id=str(uuid.uuid4()))) == (400, "task-not-in-project")
    owner(database, f"UPDATE review_tasks SET archived_at = now() WHERE id = '{lab.task}'")
    assert problem(start(api, lab, task_id=str(lab.task))) == (409, "task-archived")
    bowtie = {"kind": "selection", "geometry": BOWTIE}
    assert problem(start(api, lab, scope=bowtie)) == (400, "selection-invalid")


def test_an_archived_project_starts_and_controls_nothing(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    owner(database, f"UPDATE projects SET archived_at = now() WHERE id = '{lab.project}'")
    assert problem(start(api, lab)) == (409, "project-archived")
    assert problem(control(api, lab, run, "cancel")) == (409, "project-archived")
    assert read(api, lab, run).json()["actions"] == []


def test_cancel_resume_and_retry_follow_the_state_machine(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    assert problem(control(api, lab, run, "resume")) == (409, "model-run-not-resumable")
    assert problem(control(api, lab, run, "retry")) == (409, "model-run-not-retryable")
    cancelled = ok(control(api, lab, run, "cancel"))
    assert (cancelled["status"], cancelled["actions"]) == ("cancelled", ["resume"])
    assert cancelled["finished_at"] is not None
    refused = control(api, lab, run, "cancel")
    assert problem(refused) == (409, "model-run-not-cancellable")
    assert refused.json()["detail"] == "The run is cancelled"
    resumed = ok(control(api, lab, run, "resume"))
    assert (resumed["status"], resumed["finished_at"]) == ("queued", None)
    actions = owner(
        database,
        "SELECT action FROM audit_events "
        f"WHERE target_type = 'model-run' AND target_id = '{run['id']}' ORDER BY seq",
    )
    assert [row[0] for row in actions] == [
        "model-run.started",
        "model-run.cancelled",
        "model-run.resumed",
    ]


def test_a_failed_run_keeps_its_finished_work_when_retried(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    tiles = Tiles(fail_at=2)
    plan = tiles.plan()
    claimed = claim(database, lab, plan)
    assert claimed.slide_id == lab.slides[0]
    assert claimed.settings.scope_kind is RunScopeKind.SLIDE
    assert claimed.settings.detector == DETECTOR["name"]
    execute(database, claimed)
    failed = ok(read(api, lab, run))
    assert (failed["status"], failed["error_code"], failed["actions"]) == (
        "failed",
        "gpu-lost",
        ["retry"],
    )
    model = stage(failed, "model-running")
    assert (model["status"], model["units_done"], model["units_total"]) == ("failed", 2, 4)
    assert stage(failed, "tiles-read")["status"] == "done"
    assert stage(failed, "ids-given")["status"] == "pending"
    retried = ok(control(api, lab, run, "retry"))
    assert (retried["status"], retried["error_code"]) == ("queued", None)
    assert stage(retried, "model-running")["status"] == "pending"
    assert stage(retried, "model-running")["units_done"] == 2
    execute(database, claim(database, lab, plan, "worker-2"), "worker-2")
    finished = ok(read(api, lab, run))
    assert (finished["status"], finished["attempts"], finished["actions"]) == ("done", 2, [])
    assert tiles.processed == [0, 1, 2, 3]
    assert stage(finished, "tiles-read")["runs"] == 1
    assert stage(finished, "model-running")["runs"] == 2
    assert {item["status"] for item in finished["stages"]} == {"done"}


def test_a_paused_run_says_why_and_resumes_where_it_stopped(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    tiles = Tiles(pause_at=3)
    plan = tiles.plan()
    execute(database, claim(database, lab, plan))
    paused = ok(read(api, lab, run))
    assert (paused["status"], paused["pause_reason"], paused["finished_at"]) == (
        "paused",
        "lab-endpoint-unreachable",
        None,
    )
    assert paused["actions"] == ["cancel", "resume"]
    assert stage(paused, "model-running")["status"] == "pending"
    assert problem(control(api, lab, run, "retry")) == (409, "model-run-not-retryable")
    assert ok(control(api, lab, run, "resume"))["pause_reason"] is None
    execute(database, claim(database, lab, plan))
    assert ok(read(api, lab, run))["status"] == "done"
    assert tiles.processed == [0, 1, 2, 3]


def test_a_paused_run_moves_to_the_parfocal_gpu_and_picks_up_where_it_stopped(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    moving = f"{lab.runs}/{run['id']}/move"
    gpu = {"server": "Parfocal GPU"}

    def owner_of() -> Any:
        return api(lab.people["owner"])

    assert problem(owner_of().post(moving, json=gpu)) == (409, "model-run-not-movable")
    tiles = Tiles(pause_at=3)
    plan = tiles.plan()
    execute(database, claim(database, lab, plan))
    assert owner_of().post(moving, json={"server": "Elsewhere"}).status_code == 422
    assert problem(api(lab.people["viewer"]).post(moving, json=gpu)) == (
        403,
        "running-models-not-allowed",
    )
    moved = ok(owner_of().post(moving, json=gpu))
    assert (moved["status"], moved["pause_reason"]) == ("queued", None)
    execute(database, claim(database, lab, plan))
    assert ok(read(api, lab, run))["status"] == "done"
    assert tiles.processed == [0, 1, 2, 3]
    missing = f"{lab.runs}/{uuid.uuid4()}/move"
    assert problem(owner_of().post(missing, json=gpu)) == (404, "model-run-not-found")


def test_cancelling_a_running_run_waits_for_the_worker_to_stop(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    claimed = claim(database, lab, Tiles().plan())
    assert ok(read(api, lab, run))["status"] == "running"
    cancelling = ok(control(api, lab, run, "cancel"))
    assert (cancelling["status"], cancelling["actions"]) == ("cancelling", [])
    assert cancelling["finished_at"] is None
    assert problem(control(api, lab, run, "resume")) == (409, "model-run-not-resumable")
    execute(database, claimed)
    cancelled = ok(read(api, lab, run))
    assert (cancelled["status"], cancelled["actions"]) == ("cancelled", ["resume"])
    assert {item["status"] for item in cancelled["stages"]} == {"pending"}


def test_a_cancel_in_the_middle_of_a_stage_keeps_the_finished_tiles(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    tiles = Tiles(cancel_at=1)
    plan = tiles.plan()
    execute(database, claim(database, lab, plan))
    cancelled = ok(read(api, lab, run))
    assert cancelled["status"] == "cancelled"
    model = stage(cancelled, "model-running")
    assert (model["status"], model["units_done"], model["units_total"]) == ("pending", 1, 4)
    assert stage(cancelled, "tiles-read")["status"] == "done"
    ok(control(api, lab, run, "resume"))
    execute(database, claim(database, lab, plan))
    assert ok(read(api, lab, run))["status"] == "done"
    assert tiles.processed == [0, 1, 2, 3]


def test_a_cancel_after_the_worker_died_ends_at_once(api: ApiAs, database: str, lab: Lab) -> None:
    run = one_run(api, lab)
    claim(database, lab, Tiles().plan())
    expire_lease(database, run)
    assert ok(control(api, lab, run, "cancel"))["status"] == "cancelled"


def test_a_cancel_whose_worker_dies_is_settled_by_the_next_claim(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    claim(database, lab, Tiles().plan())
    assert ok(control(api, lab, run, "cancel"))["status"] == "cancelling"
    expire_lease(database, run)

    async def go(engine: Any) -> ClaimedRun | None:
        return await claim_model_run(engine, "worker-2", Tiles().plan(), lab.tenant)

    assert run_async(database, go) is None
    assert ok(read(api, lab, run))["status"] == "cancelled"


def test_a_worker_that_lost_its_lease_cannot_end_the_run(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    plan = Tiles().plan()
    first = claim(database, lab, plan, "worker-1")
    expire_lease(database, run)
    second = claim(database, lab, plan, "worker-2")
    assert second.job.job_id == first.job.job_id

    async def go(engine: Any) -> JobStatus | None:
        return await finish(engine, first.job, "worker-1", JobStatus.DONE)

    assert run_async(database, go) is None
    assert ok(read(api, lab, run))["status"] == "running"
    execute(database, second, "worker-2")
    assert ok(read(api, lab, run))["status"] == "done"


def test_a_run_whose_worker_dies_three_times_fails_on_the_next_claim(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    tiles = Tiles(crash_at=1)
    plan = tiles.plan()
    for worker in ("worker-1", "worker-2", "worker-3"):
        with pytest.raises(RuntimeError, match="worker died"):
            execute(database, claim(database, lab, plan, worker), worker)
        expire_lease(database, run)
    assert stage(ok(read(api, lab, run)), "model-running")["status"] == "running"

    async def go(engine: Any) -> ClaimedRun | None:
        return await claim_model_run(engine, "worker-4", plan, lab.tenant)

    assert run_async(database, go) is None
    failed = ok(read(api, lab, run))
    assert (failed["status"], failed["error_code"], failed["attempts"], failed["actions"]) == (
        "failed",
        "too-many-claims",
        3,
        ["retry"],
    )
    assert stage(failed, "model-running")["status"] == "failed"
    assert "running" not in {item["status"] for item in failed["stages"]}
    assert ok(control(api, lab, run, "retry"))["status"] == "queued"
    tiles.crash_at = None
    execute(database, claim(database, lab, plan, "worker-5"), "worker-5")
    assert ok(read(api, lab, run))["status"] == "done"


def test_a_run_that_finishes_within_three_claims_is_unchanged(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    plan = Tiles().plan()
    for worker in ("worker-1", "worker-2"):
        claim(database, lab, plan, worker)
        expire_lease(database, run)
    execute(database, claim(database, lab, plan, "worker-3"), "worker-3")
    finished = ok(read(api, lab, run))
    assert (finished["status"], finished["error_code"], finished["attempts"]) == ("done", None, 3)


def test_a_worker_must_give_every_stage() -> None:
    with pytest.raises(ValueError, match="stages"):
        workflow({"tiles-read": Tiles().plan().steps[0].run})


def test_only_owners_start_and_control_runs(api: ApiAs, database: str, lab: Lab) -> None:
    run = one_run(api, lab)
    for who in ("reader", "stranger"):
        assert problem(start_as(api, lab, who)) == (403, "forbidden")
        assert problem(control(api, lab, run, "cancel", who)) == (403, "forbidden")
    for who in ("viewer", "colleague"):
        assert problem(start_as(api, lab, who)) == (403, "running-models-not-allowed")
    refused = control(api, lab, run, "cancel", "viewer")
    assert problem(refused) == (403, "running-models-not-allowed")
    assert problem(control(api, lab, run, "cancel", "colleague")) == (404, "not-found")
    assert problem(start_as(api, lab, "outsider")) == (404, "not-found")
    assert problem(control(api, lab, run, "cancel", "outsider")) == (404, "not-found")
    assert ok(read(api, lab, run, "viewer"))["actions"] == []
    assert ok(read(api, lab, run))["status"] == "queued"


def start_as(api: ApiAs, lab: Lab, who: str) -> Any:
    return api(lab.people[who]).post(lab.runs, json=body(lab.slides[:1]))


def listed(api: ApiAs, lab: Lab, who: str) -> set[str]:
    return {run["id"] for run in ok(api(lab.people[who]).get(lab.runs))}


def test_reviewers_see_only_the_runs_on_their_task_slides(api: ApiAs, lab: Lab) -> None:
    mine, other = started(api, lab, lab.slides[:2])
    assert listed(api, lab, "owner") == {mine["id"], other["id"]}
    assert listed(api, lab, "viewer") == {mine["id"], other["id"]}
    assert listed(api, lab, "reader") == {mine["id"]}
    assert listed(api, lab, "stranger") == set()
    assert ok(read(api, lab, mine, "reader"))["actions"] == []
    assert read(api, lab, other, "reader").status_code == 404
    assert read(api, lab, mine, "stranger").status_code == 404
    assert read(api, lab, mine, "outsider").status_code == 404
    job = api(lab.people["stranger"]).get(f"/api/projects/{lab.project}/jobs/{mine['id']}")
    assert job.status_code == 404


def test_a_reviewer_whose_first_read_is_open_sees_no_run(api: ApiAs, database: str) -> None:
    lab = make_lab(api, database, hidden=True)
    run = one_run(api, lab)
    assert listed(api, lab, "reader") == set()
    assert read(api, lab, run, "reader").status_code == 404
    base = f"/api/review-tasks/{lab.task}/slides/{lab.slides[0]}"
    ok(api(lab.people["reader"]).post(f"{base}/first-read"))
    assert listed(api, lab, "reader") == {run["id"]}


def test_lists_filter_by_status_slide_and_task(api: ApiAs, lab: Lab) -> None:
    first, second = started(api, lab, lab.slides[:2])
    ok(control(api, lab, second, "cancel"))
    by_status = api(lab.people["owner"]).get(lab.runs, params={"status": ["cancelled"]})
    assert [run["id"] for run in ok(by_status)] == [second["id"]]
    by_slide = api(lab.people["owner"]).get(lab.runs, params={"slide_id": str(lab.slides[0])})
    assert [run["id"] for run in ok(by_slide)] == [first["id"]]
    tasked = one_run(api, lab, task_id=str(lab.task))
    by_task = api(lab.people["owner"]).get(lab.runs, params={"task_id": str(lab.task)})
    assert [run["id"] for run in ok(by_task)] == [tasked["id"]]
    newest = api(lab.people["owner"]).get(lab.runs, params={"limit": 1})
    assert [run["id"] for run in ok(newest)] == [tasked["id"]]


def test_another_workspace_sees_and_controls_nothing(api: ApiAs, database: str, lab: Lab) -> None:
    run = one_run(api, lab)
    other = make_lab(api, database)
    stranger = other.people["owner"]
    assert api(stranger).get(f"{lab.runs}/{run['id']}").status_code == 404
    assert api(stranger).post(f"{lab.runs}/{run['id']}/cancel").status_code == 404
    assert api(stranger).get(f"{other.runs}/{run['id']}").status_code == 404
    assert api(stranger).post(f"{other.runs}/{run['id']}/cancel").status_code == 404
    assert ok(read(api, lab, run))["status"] == "queued"


def test_each_slide_gets_a_new_result_set_from_its_run(api: ApiAs, database: str, lab: Lab) -> None:
    runs = started(api, lab, lab.slides[:2])
    sets = {run["result_set_id"] for run in runs}
    assert len(sets) == 2
    assert None not in sets
    for run in runs:
        listed = ok(api(lab.people["owner"]).get(f"/api/slides/{run['slide_id']}/result-sets"))
        mine = next(item for item in listed if item["id"] == run["result_set_id"])
        assert (mine["source"], mine["status"], mine["model_version"]) == (
            "run",
            "importing",
            "v0.9",
        )
        assert mine["name"] == "HoVer-Net v0.9"
    rows = owner(
        database,
        "SELECT r.job_id FROM result_sets r "
        f"WHERE r.id IN ('{runs[0]['result_set_id']}', '{runs[1]['result_set_id']}')",
    )
    assert {str(row[0]) for row in rows} == {run["id"] for run in runs}
    again = started(api, lab, lab.slides[:1])[0]
    assert again["result_set_id"] not in sets
    assert ok(read(api, lab, runs[0]))["result_set_id"] == runs[0]["result_set_id"]


def test_a_model_without_a_version_runs_its_latest_version(
    api: ApiAs, database: str, lab: Lab
) -> None:
    models = ok(api(lab.people["owner"]).get(f"/api/projects/{lab.project}/models"))
    latest = next(model for model in models if model["name"] == "hovernet")
    run = one_run(api, lab, parameters={"detector": {"name": "hovernet"}})
    assert run["parameters"]["detector"] == {"name": "hovernet", "version": latest["version"]}
    listed = ok(api(lab.people["owner"]).get(f"/api/slides/{lab.slides[0]}/result-sets"))
    mine = next(item for item in listed if item["id"] == run["result_set_id"])
    assert (mine["name"], mine["model_version"]) == (
        f"HoVer-Net {latest['version']}",
        latest["version"],
    )
    actions = owner(
        database,
        f"SELECT details FROM audit_events WHERE target_id = '{run['id']}'",
    )
    assert f'"detector":"hovernet@{latest["version"]}"' in str(actions[0][0])
    assert problem(start(api, lab, parameters={"detector": {"name": "no-such-model"}})) == (
        400,
        "model-not-found",
    )


def finish_run(database: str, run: Mapping[str, Any], minutes: int) -> None:
    owner(
        database,
        f"UPDATE job_steps SET status = 'done', started_at = now() - interval '{minutes} minutes', "
        f"finished_at = now(), runs = 1 WHERE job_id = '{run['id']}'",
    )
    detector = run["parameters"]["detector"]
    owner(
        database,
        "INSERT INTO stage_throughput (tenant_id, job_id, ordinal, run, kind, stage, model, "
        "model_version, machine, worker, units, seconds) "
        f"SELECT tenant_id, job_id, ordinal, 1, 'model-run', name, '{detector['name']}', "
        f"'{detector['version']}', 'test', 'test', 0, {minutes * 60} / 6.0 "
        f"FROM job_steps WHERE job_id = '{run['id']}'",
    )
    owner(
        database,
        f"UPDATE jobs SET status = 'done', finished_at = now() WHERE id = '{run['id']}'",
    )


def quiet_shared_gpu(database: str, lab: Lab) -> None:
    owner(
        database,
        "UPDATE jobs SET status = 'cancelled', finished_at = now() "
        f"WHERE tenant_id <> '{lab.tenant}' AND status IN ('queued', 'running')",
    )


def models_of(api: ApiAs, lab: Lab, who: str = "owner") -> dict[str, dict[str, Any]]:
    listed = ok(api(lab.people[who]).get(f"/api/projects/{lab.project}/models"))
    return {model["name"]: model for model in listed}


def test_the_estimate_is_nominal_until_runs_are_measured(
    api: ApiAs, database: str, lab: Lab
) -> None:
    quiet_shared_gpu(database, lab)
    empty = models_of(api, lab)
    assert {name: model["measured"] for name, model in empty.items()} == {
        "camelyon-tumor": False,
        "pathosam-hovernext": False,
        "instanseg": False,
        "hovernet": False,
        "grandqc-artefacts": False,
        "kather-resnet18": False,
        "hovernext-lizard": False,
    }
    assert empty["hovernet"]["minutes_per_slide"] == 9
    assert (empty["hovernet"]["runs_ahead"], empty["hovernet"]["queue_minutes"]) == (0, 0)
    assert (empty["hovernet"]["host"], empty["hovernet"]["latency_ms"]) == ("parfocal", None)
    version = empty["hovernet"]["version"]
    detector = {"name": "hovernet", "version": version}
    runs = started(api, lab, lab.slides, parameters={"detector": detector})
    for run, minutes in zip(runs[:2], (2, 3), strict=True):
        finish_run(database, run, minutes)
    assert models_of(api, lab)["hovernet"]["measured"] is False
    finish_run(database, runs[2], 4)
    measured = models_of(api, lab)
    assert (measured["hovernet"]["measured"], measured["hovernet"]["minutes_per_slide"]) == (
        True,
        3,
    )
    assert measured["camelyon-tumor"]["measured"] is False
    assert models_of(api, lab, "viewer")["hovernet"]["minutes_per_slide"] == 3


def test_the_estimate_adds_the_runs_queued_ahead(api: ApiAs, database: str, lab: Lab) -> None:
    quiet_shared_gpu(database, lab)
    started(api, lab, lab.slides[:2], parameters={"detector": {"name": "pathosam-hovernext"}})
    running = started(api, lab, lab.slides[2:], parameters={"detector": {"name": "hovernet"}})[0]
    owner(
        database,
        f"UPDATE jobs SET status = 'running', lease_until = now() + interval '1 minute' "
        f"WHERE id = '{running['id']}'",
    )
    owner(
        database,
        "UPDATE job_steps SET status = 'running', started_at = now() - interval '5 minutes' "
        f"WHERE job_id = '{running['id']}' AND ordinal = 0",
    )
    models = models_of(api, lab)
    assert {model["runs_ahead"] for model in models.values()} == {3}
    assert models["camelyon-tumor"]["queue_minutes"] == 17 + 17 + (9 - 5)
    control(api, lab, running, "cancel")
    owner(database, f"UPDATE jobs SET status = 'cancelled' WHERE id = '{running['id']}'")
    assert models_of(api, lab)["hovernet"]["runs_ahead"] == 2


def test_the_estimate_counts_other_tenants_runs_on_the_shared_gpu_as_one_number(
    api: ApiAs, database: str, lab: Lab
) -> None:
    quiet_shared_gpu(database, lab)
    other = make_lab(api, database)
    queued = started(api, other, other.slides[:2], parameters={"detector": {"name": "hovernet"}})
    running = started(api, other, other.slides[2:], parameters={"detector": {"name": "hovernet"}})
    owner(database, f"UPDATE jobs SET status = 'running' WHERE id = '{running[0]['id']}'")
    owner(
        database,
        "UPDATE job_steps SET status = 'running', started_at = now() - interval '5 minutes' "
        f"WHERE job_id = '{running[0]['id']}' AND ordinal = 0",
    )
    response = api(lab.people["owner"]).get(f"/api/projects/{lab.project}/models")
    models = {model["name"]: model for model in ok(response)}
    assert {model["runs_ahead"] for model in models.values()} == {0}
    assert {model["queue_minutes"] for model in models.values()} == {9 + 9 + (9 - 5)}
    for leaked in (other.tenant, other.project, *other.slides, *(run["id"] for run in queued)):
        assert str(leaked) not in response.text
    theirs = models_of(api, other)
    assert theirs["hovernet"]["runs_ahead"] == 3
    assert theirs["hovernet"]["queue_minutes"] == 9 + 9 + (9 - 5)


def test_the_shared_queue_needs_a_tenant_scope(database: str) -> None:
    async def go(engine: Any) -> None:
        async with engine.connect() as connection:
            await connection.execute(SHARED_QUEUE_MINUTES, {"minutes": "{}"})

    with pytest.raises(DBAPIError, match="needs a tenant scope"):
        run_async(database, go)


def test_only_a_model_with_a_worker_reads_as_served(api: ApiAs, lab: Lab) -> None:
    listed = ok(api(lab.people["owner"]).get(f"/api/projects/{lab.project}/models"))
    assert {model["name"]: model["serving"] for model in listed} == {
        "camelyon-tumor": "ready",
        "pathosam-hovernext": "ready",
        "instanseg": "ready",
        "hovernet": "not-served",
        "grandqc-artefacts": "ready",
        "kather-resnet18": "ready",
        "hovernext-lizard": "ready",
    }


def test_a_run_reads_the_gpu_seconds_its_workers_recorded(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    assert ok(read(api, lab, run))["gpu_seconds"] == 0
    assert ok(read(api, lab, run))["cost_dollars"] is None
    owner(
        database,
        "INSERT INTO gpu_usage (tenant_id, job_id, kind, worker, seconds, gpu, usd_per_hour) "
        f"VALUES ('{lab.tenant}', '{run['id']}', 'model-run', 'w', 40.25, 'L4', 0.8), "
        f"('{lab.tenant}', '{run['id']}', 'model-run', 'w', 18.4, 'L4', 0.8)",
    )
    assert ok(read(api, lab, run))["gpu_seconds"] == 58.6
    listed = ok(api(lab.people["owner"]).get(lab.runs))
    assert [item["gpu_seconds"] for item in listed if item["id"] == run["id"]] == [58.6]
    assert ok(read(api, lab, run))["cost_dollars"] == round(58.65 * 0.8 / 3600, 4)


def test_a_finished_area_run_reads_its_kept_and_dropped_cells_from_the_model_step(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    owner(
        database,
        'UPDATE job_steps SET result = \'{"kept_cells": 1949, "dropped_cells": 35141}\' '
        f"WHERE job_id = '{run['id']}' AND name = 'model-running'",
    )
    stages = {item["name"]: item for item in ok(read(api, lab, run))["stages"]}
    assert stages["model-running"]["kept_cells"] == 1949
    assert stages["model-running"]["dropped_cells"] == 35141
    assert stages["tiles-read"]["kept_cells"] is None


def run_notices(database: str, lab: Lab) -> list[tuple[object, ...]]:
    return owner(
        database,
        "SELECT user_id, target_id, payload->>'status', payload->>'reason', payload->>'title' "
        f"FROM notifications WHERE tenant_id = '{lab.tenant}' AND kind = 'model-run-finished' "
        "ORDER BY created_at",
    )


def settle(database: str, claimed: ClaimedRun) -> None:
    async def go(engine: Any) -> None:
        await run_model_run(engine, claimed, "worker-1")

    run_async(database, go)


def test_the_starter_hears_when_a_run_is_done_and_when_it_fails(
    api: ApiAs, database: str, lab: Lab
) -> None:
    done, failed = started(api, lab, lab.slides[:2])
    owner(
        database,
        f"UPDATE model_runs SET started_by_user_id = '{lab.people['owner'].user_id}' "
        f"WHERE job_id IN ('{done['id']}', '{failed['id']}')",
    )
    settle(database, claim(database, lab, Tiles().plan()))
    settle(database, claim(database, lab, Tiles(fail_at=1).plan()))
    starter = lab.people["owner"].user_id
    assert [
        (str(user), str(target), status, reason, title)
        for user, target, status, reason, title in run_notices(database, lab)
    ] == [
        (str(starter), done["id"], "done", None, "Model run finished"),
        (str(starter), failed["id"], "failed", "gpu-lost", "Model run failed"),
    ]


def test_the_run_notice_names_the_model_as_every_other_screen_does(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    owner(
        database,
        f"UPDATE model_runs SET started_by_user_id = '{lab.people['owner'].user_id}', "
        f"detector = 'pathosam-hovernext', detector_version = 'v1.2' WHERE job_id = '{run['id']}'",
    )
    settle(database, claim(database, lab, Tiles().plan()))
    (detail,) = owner(
        database,
        "SELECT payload->>'detail' FROM notifications "
        f"WHERE tenant_id = '{lab.tenant}' AND kind = 'model-run-finished'",
    )
    assert detail[0] == "PathoSAM + HoVer-NeXt v1.2 finished on its slide."


def test_a_cancelled_run_and_a_turned_off_notice_send_nothing(
    api: ApiAs, database: str, lab: Lab
) -> None:
    run = one_run(api, lab)
    starter = lab.people["owner"].user_id
    owner(
        database,
        f"UPDATE model_runs SET started_by_user_id = '{starter}' WHERE job_id = '{run['id']}'",
    )
    owner(
        database,
        "INSERT INTO notification_preferences (tenant_id, user_id, kind, in_app, email, realtime) "
        f"VALUES ('{lab.tenant}', '{starter}', 'model-run-finished', false, false, false)",
    )
    settle(database, claim(database, lab, Tiles().plan()))
    assert run_notices(database, lab) == []
    other = one_run(api, lab)
    owner(
        database,
        f"DELETE FROM notification_preferences WHERE tenant_id = '{lab.tenant}'",
    )
    settle(database, claim(database, lab, Tiles(cancel_at=1).plan()))
    assert ok(read(api, lab, other))["status"] == "cancelled"
    assert run_notices(database, lab) == []


def test_a_cell_run_sends_its_typer_or_null_for_outlines_only(api: ApiAs, lab: Lab) -> None:
    cells = {"name": "pathosam-hovernext"}
    outlines = one_run(api, lab, parameters={"detector": cells, "typer": None})
    typed = one_run(api, lab, parameters={"detector": cells, "typer": cells})
    assert outlines["parameters"]["typer"] is None
    assert typed["parameters"]["typer"] == {"name": "pathosam-hovernext", "version": "v1.2"}
    assert calibration_of("pathosam-hovernext", "v1.2", 1) is not None


def test_each_model_says_what_it_makes_and_what_was_measured_on_which_data(
    api: ApiAs, lab: Lab
) -> None:
    listed = models_of(api, lab)
    outputs = {
        name: [(item["output"], item["measured"] is not None) for item in model["outputs"]]
        for name, model in listed.items()
    }
    assert outputs == {
        "camelyon-tumor": [("tumor-regions", True)],
        "pathosam-hovernext": [("cell-outlines", True), ("cell-types", True)],
        "instanseg": [("cell-outlines", True)],
        "hovernet": [("cell-outlines", False), ("cell-types", False)],
        "grandqc-artefacts": [("scan-quality", True)],
        "kather-resnet18": [("tissue-types", True)],
        "hovernext-lizard": [("cell-types", True)],
    }
    run = one_run(api, lab, parameters={"detector": {"name": "instanseg"}, "typer": None})
    assert run["parameters"]["detector"] == {"name": "instanseg", "version": "v0.1.1"}
    assert run["parameters"]["typer"] is None
    instanseg = listed["instanseg"]["outputs"][0]
    assert instanseg["data"] == "CryoNuSeg, 30 frozen-section images held out from its training"
    assert instanseg["result"] == "docs/results/2026-11-28-instanseg-server-detector.md"
    types = listed["pathosam-hovernext"]["outputs"][1]
    assert types["measured"].startswith("83.0% of nuclei typed right")
    assert types["data"] == "PanNuke test split, 12,928 nuclei from 18 tissue sites, lung left out"
