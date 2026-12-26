import secrets
from typing import Any, cast

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction
from parfocal_api.blinding import task_started
from parfocal_api.check_options import resolved, stored_check, stored_score
from parfocal_api.decision_styles import DecisionSettings
from parfocal_api.principals import Principal
from parfocal_api.review_task_errors import TaskTypeLockedError, TaskTypeNeedsResultsError
from parfocal_api.review_tasks import (
    Scope,
    TaskChange,
    audit,
    decision_values,
    rois_of,
    scope_fits,
    stored_parts,
    zones_of,
)
from parfocal_api.tables import TaskKind, TaskScope, review_task_slides, review_tasks
from parfocal_api.taxonomy import classes_of


async def switch_kind(
    connection: AsyncConnection, principal: Principal, row: Any, change: TaskChange
) -> None:
    target = cast(TaskKind, change.kind)
    slide_rows = (
        await connection.execute(
            select(review_task_slides.c.result_set_id, review_task_slides.c.signed_off_at).where(
                review_task_slides.c.task_id == row.id
            )
        )
    ).all()
    if (
        row.signed_off_at is not None
        or any(slide.signed_off_at is not None for slide in slide_rows)
        or await task_started(connection, row.id)
    ):
        raise TaskTypeLockedError
    if target is TaskKind.REVIEW and any(slide.result_set_id is None for slide in slide_rows):
        raise TaskTypeNeedsResultsError
    scope_fits(target, change.scope, change.extra_scopes or [])
    values: dict[str, Any] = {"kind": target, "blind_first": False, "blind_first_since": None}
    values |= decision_values(DecisionSettings())
    if target is TaskKind.ANNOTATE:
        values |= {
            "class_snapshot": [
                item.model_dump(mode="json")
                for item in await classes_of(connection, row.project_id)
            ],
            "scope": TaskScope.WHOLE_SLIDE,
            "scope_count": None,
            "scope_seed": None,
            "scope_score": None,
            "extra_scopes": [],
            "scope_zones": None,
            "scope_inside": None,
            "check_options": stored_check(resolved(change.preset, change.check), None),
        }
    else:
        first = change.scope or Scope(kind=TaskScope.ALL_REGIONS)
        values |= {
            "class_snapshot": None,
            "scope": first.kind,
            "scope_count": first.count,
            "scope_seed": secrets.randbits(62) if first.kind is TaskScope.RANDOM_CELLS else None,
            "scope_score": None if first.score is None else stored_score(first.score),
            "extra_scopes": stored_parts(change.extra_scopes or [], []),
            "scope_zones": zones_of([first, *(change.extra_scopes or [])]),
            "scope_inside": rois_of(change.only_inside),
            "check_options": None,
        }
    changed = (
        update(review_tasks)
        .where(review_tasks.c.id == row.id)
        .values(**values)
        .returning(review_tasks.c.id)
        .cte("changed_task")
    )
    reslotted: dict[str, Any] = {"kind": target}
    if target is TaskKind.REVIEW:
        reslotted["run_set_ids"] = []
    await connection.execute(
        update(review_task_slides)
        .where(review_task_slides.c.task_id == row.id)
        .values(**reslotted)
        .add_cte(changed)
    )
    await audit(
        connection,
        principal,
        AuditAction.TASK_KIND_CHANGED,
        row.tenant_id,
        row.id,
        {"from": TaskKind(row.kind).value, "to": target.value, "slides": len(slide_rows)},
    )
