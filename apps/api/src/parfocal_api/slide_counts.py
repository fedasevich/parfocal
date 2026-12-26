from typing import Any

from sqlalchemy import and_, exists

from parfocal_api.tables import ResultSource, result_sets, review_assignments, review_tasks

MODEL_SET = and_(result_sets.c.deleted_at.is_(None), result_sets.c.source != ResultSource.DRAWN)


def finished(submitted: Any) -> Any:
    waiting = review_assignments.alias("waiting")
    return and_(
        submitted.c.released_at.is_(None),
        submitted.c.submitted_at.is_not(None),
        exists().where(
            review_tasks.c.id == submitted.c.task_id,
            review_tasks.c.archived_at.is_(None),
        ),
        ~exists().where(
            waiting.c.task_id == submitted.c.task_id,
            waiting.c.slide_id == submitted.c.slide_id,
            waiting.c.released_at.is_(None),
            waiting.c.submitted_at.is_(None),
        ),
    )


def reviewed(slide_column: Any) -> Any:
    submitted = review_assignments.alias("submitted")
    return exists().where(submitted.c.slide_id == slide_column, finished(submitted))
