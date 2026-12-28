import uuid

from fastapi import APIRouter

from parfocal_api.blinding import reviewer_sight_in
from parfocal_api.context import CurrentPrincipal, TenantConnection
from parfocal_api.permissions import Permission, require
from parfocal_api.review_states import TaskStates, states_for, states_of_many, user_of
from parfocal_api.review_tasks import listed_tasks
from parfocal_api.shared_reads import shared_reads
from parfocal_api.task_slide_listing import first_slides_of


class ListedTaskStates(TaskStates):
    first_slide_id: uuid.UUID | None = None
    first_result_set_id: uuid.UUID | None = None


router = APIRouter(prefix="/api/projects/{project_id}/review-task-states", tags=["review-tasks"])


@router.get("", operation_id="listReviewTaskStates", **require(Permission.SEE_SLIDES))
async def list_review_task_states(
    project_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> list[ListedTaskStates]:
    tasks, whole = await listed_tasks(connection, principal, project_id)
    if not tasks:
        return []
    task_ids = [task.id for task in tasks]
    async with shared_reads(connection) as reads:
        shared = reads.connection
        found = reads.start(states_of_many(shared, list(tasks)))
        first = reads.start(first_slides_of(shared, principal, task_ids, whole))
        sight = (
            None
            if whole
            else reads.start(reviewer_sight_in(shared, principal, project_id, task_ids))
        )
    states, firsts = found.result(), first.result()
    if sight is not None:
        sees, me = sight.result(), user_of(principal)
        states = {
            task.id: states_for(
                me,
                task,
                states[task.id],
                lambda slide_id, reviewer, task_id=task.id: sees(task_id, slide_id, reviewer),
            )
            for task in tasks
        }
    return [
        ListedTaskStates(
            **dict(states[task.id]),
            first_slide_id=firsts[task.id].slide_id if task.id in firsts else None,
            first_result_set_id=firsts[task.id].result_set_id if task.id in firsts else None,
        )
        for task in tasks
    ]
