import asyncio
import re
import uuid
from dataclasses import dataclass, replace
from functools import cache

import pytest
from db_support import OWNER_URL, ApiAs, with_database
from sqlalchemy import insert
from sqlalchemy.ext.asyncio import create_async_engine
from test_permissions import (
    WORKSPACE_CALLS,
    Workspace,
    add_person,
    allow_tour_switch,
    answer_view_maps,
    fake_study_seed,
    seed,
    trust_link_site,
)

from parfocal_api.app import create_app
from parfocal_api.openapi import PLACEHOLDER_SETTINGS
from parfocal_api.principals import MemberPrincipal
from parfocal_api.route_access_doc import DOC_PATH, RouteAccess, render, route_access
from parfocal_api.tables import ProjectRole, Role, project_members
from parfocal_common.db import async_database_url

PROJECT_IDS = re.compile(
    r"\{(project|task|slide|folder|result_set|thread|upload|annotation|painted_map|run|"
    r"adjudication|launch)_id\}"
)

WITHOUT_A_PROJECT_CHECK = {
    **dict.fromkeys(
        (
            "getProjectWebhook",
            "createWebhookSecret",
            "retireWebhookSecret",
            "listEventTargets",
            "saveEventTarget",
            "deleteEventTarget",
            "listEventDeliveries",
            "replayEvent",
            "stopWatchingSource",
            "addLabModelProject",
            "removeLabModelProject",
        ),
        "integrations belong to admin rights in every project",
    ),
    "declineAdjudication": "only the named adjudicator",
    "getUploadStatus": "only the person who uploads",
    "getImportProblems": "only the person who uploads",
    "downloadImportProblems": "only the person who uploads",
    "getRemoteTile": "a signed tile token for one slide",
}

INTEGRATIONS = {
    name for name, why in WITHOUT_A_PROJECT_CHECK.items() if why.startswith("integrations")
}
ASKS_FOR_ACCESS = {"getProjectAccess", "requestProjectAccess"}
ADMIN_DELETES_A_TASK = {"getReviewTaskDeletion", "deleteReviewTask"}
EMPTY_LISTS = {"listFolders"}

VIEWER_READS_WITH_A_BODY = {
    "embedSlideView",
    "scoreViewMapTile",
    "typeOutlines",
    "warmSlideEmbedder",
}
VIEWER_KEEPS_THEIR_OWN = {"recordSlideCoverage", "reportHighPowerFailure"}
VIEWER_EXPORTS = {"startPatchExport"}

REVIEWER_WITHOUT_A_TASK = {
    *ASKS_FOR_ACCESS,
    *EMPTY_LISTS,
    "getModelRunDefaults",
    "getOpinionForm",
    "getOpinionFormVersion",
    "getProject",
    "getProjectJob",
    "listClassMappings",
    "listModelRuns",
    "listOpinionFormVersions",
    "listProjectClasses",
    "listProjectLabModels",
    "listProjectModels",
    "listProjectResultSets",
    "listProjectSlides",
    "listReviewTaskStates",
    "listReviewTasks",
    "resolveClassNames",
}


@cache
def served() -> tuple[RouteAccess, ...]:
    return tuple(route_access(create_app(PLACEHOLDER_SETTINGS)))


def aimed() -> dict[str, RouteAccess]:
    return {route.operation: route for route in served() if PROJECT_IDS.search(route.path)}


def without_tables(page: str) -> list[str]:
    return [line.rsplit("|", 2)[0] for line in page.splitlines()]


def test_the_page_of_routes_names_who_may_call_each_one() -> None:
    assert without_tables(DOC_PATH.read_text()) == without_tables(render(list(served())))


def test_every_route_on_project_data_reaches_a_project_check_or_says_why_not() -> None:
    unchecked = {name for name, route in aimed().items() if not route.project_checks}
    assert unchecked == set(WITHOUT_A_PROJECT_CHECK)


@dataclass(frozen=True)
class Person:
    role: Role
    project_role: ProjectRole | None
    may_call: set[str]
    writes_only: bool = False


PEOPLE = {
    "an admin outside the project": Person(
        Role.RESEARCHER,
        None,
        INTEGRATIONS | ASKS_FOR_ACCESS | ADMIN_DELETES_A_TASK | EMPTY_LISTS,
    ),
    "a viewer who writes": Person(
        Role.RESEARCHER,
        ProjectRole.VIEWER,
        INTEGRATIONS
        | ASKS_FOR_ACCESS
        | ADMIN_DELETES_A_TASK
        | VIEWER_READS_WITH_A_BODY
        | VIEWER_KEEPS_THEIR_OWN
        | VIEWER_EXPORTS,
        writes_only=True,
    ),
    "a reviewer without a task": Person(
        Role.REVIEWER, ProjectRole.REVIEWER, REVIEWER_WITHOUT_A_TASK
    ),
}


async def joined(database: str, workspace: Workspace, person: Person) -> MemberPrincipal:
    engine = create_async_engine(async_database_url(with_database(OWNER_URL, database)))
    subject = f"route-access-{uuid.uuid4()}"
    admin_rights = person.role is Role.RESEARCHER
    try:
        async with engine.begin() as connection:
            user_id = await add_person(
                connection, workspace.tenant_id, subject, person.role, admin_rights=admin_rights
            )
            if person.project_role is not None:
                await connection.execute(
                    insert(project_members).values(
                        tenant_id=workspace.tenant_id,
                        project_id=workspace.project,
                        user_id=user_id,
                        role=person.project_role,
                    )
                )
    finally:
        await engine.dispose()
    return MemberPrincipal(subject, workspace.tenant_id, user_id, person.role, admin_rights)


@pytest.mark.db
@pytest.mark.usefixtures("storage")
@pytest.mark.parametrize("who", sorted(PEOPLE))
def test_a_colleague_reaches_only_the_project_routes_named_here(
    api: ApiAs, database: str, monkeypatch: pytest.MonkeyPatch, who: str
) -> None:
    trust_link_site(api, monkeypatch)
    answer_view_maps(api, monkeypatch)
    allow_tour_switch(api, monkeypatch)
    fake_study_seed(api, monkeypatch)
    person = PEOPLE[who]
    workspace = asyncio.run(seed(database))
    caller = asyncio.run(joined(database, workspace, person))
    answers: dict[str, int] = {}
    for operation in sorted(set(aimed()) & set(WORKSPACE_CALLS)):
        call = WORKSPACE_CALLS[operation](
            replace(workspace, invitations=list(workspace.invitations))
        )
        if person.writes_only and call.method == "GET":
            continue
        answers[operation] = api(caller).request(call.method, call.path, json=call.body).status_code
    reached = {name for name, status in answers.items() if status not in {403, 404}}
    assert {name: answers[name] for name in reached - person.may_call} == {}
    assert person.may_call & set(answers) == reached
