from typing import Any

from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.decision_styles import CountsAsChange
from parfocal_api.disagreement_queue import QueueRow, get_disagreement_queue
from parfocal_api.evaluation_report import EvaluationReport, get_evaluation_report
from parfocal_api.review_order import Results
from parfocal_api.review_tasks import task_of, task_row
from parfocal_api.tables import TaskKind


async def snapshot_of(
    connection: AsyncConnection, principal: Any, task: Any, results: Results
) -> dict[str, Any] | None:
    if task.kind != TaskKind.REVIEW:
        return None
    report = await get_evaluation_report(task.id, principal, connection, results)
    queue = await get_disagreement_queue(task.id, principal, connection, results)
    detail = task_of(await task_row(connection, task.id), 0, 0)
    return {
        "result_set_name": report.model,
        "report": report.model_dump(mode="json"),
        "queue": [row.model_dump(mode="json") for row in queue.rows],
        "counts_as_changes": [
            change.model_dump(mode="json") for change in detail.counts_as_changes
        ],
    }


def report_of(snapshot: dict[str, Any]) -> EvaluationReport:
    report = EvaluationReport.model_validate(snapshot["report"])
    return report.model_copy(update={"model": snapshot.get("result_set_name", report.model)})


def queue_of(snapshot: dict[str, Any]) -> list[QueueRow]:
    return [QueueRow.model_validate(row) for row in snapshot["queue"]]


def counts_as_changes_of(snapshot: dict[str, Any]) -> list[CountsAsChange]:
    return [CountsAsChange.model_validate(change) for change in snapshot["counts_as_changes"]]
