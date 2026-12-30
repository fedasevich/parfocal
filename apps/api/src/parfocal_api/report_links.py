import secrets
import uuid
from datetime import datetime, timedelta
from typing import Any

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel
from sqlalchemy import and_, exists, false, func, insert, or_, select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.adjudications import letter_at, letters_of
from parfocal_api.audit import Actor, AuditAction, AuditTarget, actor_of, record
from parfocal_api.auth import AUTH_SCOPE, auth_state, digest
from parfocal_api.context import CurrentPrincipal, TenantConnection, engine_of
from parfocal_api.count_report import SharedCount, shared_count
from parfocal_api.evaluation import (
    ClassMetrics,
    DecisionCounts,
    Evaluation,
    KappaOut,
)
from parfocal_api.evaluation_exports import evaluation_shown
from parfocal_api.evaluation_rates import IntervalOut, RateOut
from parfocal_api.evaluation_versions import (
    last_signed,
    stored_evaluation,
    version_row,
    versions_of,
)
from parfocal_api.permissions import Permission, require
from parfocal_api.principals import Principal
from parfocal_api.problems import NotFoundError, ProblemError, TooManyRequestsError
from parfocal_api.projects import kept_row_of, owned
from parfocal_api.rate_limits import report_link_wait
from parfocal_api.review_order import result_store
from parfocal_api.review_tasks import readable_task
from parfocal_api.tables import (
    ActorKind,
    TaskKind,
    TenantStatus,
    memberships,
    projects,
    report_links,
    review_tasks,
    tenants,
)
from parfocal_api.task_kinds import TaskWithdrawnError
from parfocal_common.agreement import BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED
from parfocal_common.db import DatabaseScope, scoped_transaction
from parfocal_common.result_store import ResultStore

LINK_LIFETIME = timedelta(days=30)
SHARED_PATH = "/shared-reports"
LINK_ACTOR = Actor(ActorKind.SYSTEM)


class ReportLinkDraft(BaseModel):
    version: int | None = None


class ReportLink(BaseModel):
    id: uuid.UUID
    task_id: uuid.UUID
    version: int | None = None
    created_by: uuid.UUID | None
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None
    expired: bool
    opened_count: int
    last_opened_at: datetime | None


class CreatedReportLink(ReportLink):
    token: str
    url: str


class SharedKappa(BaseModel):
    first: str
    second: str
    value: float | None
    objects: int
    interval: IntervalOut | None = None


class SharedOpinion(BaseModel):
    key: str
    count: int
    mean: float | None
    spread: float | None
    counts: dict[str, int]
    alpha: float | None = None
    alpha_interval: IntervalOut | None = None


class SharedEvaluation(BaseModel):
    sample: bool
    rules: int = 1
    ai_result: bool = True
    decisions: DecisionCounts
    classes: list[ClassMetrics]
    overall: list[ClassMetrics]
    dice: dict[str, RateOut]
    overall_dice: RateOut | None = None
    kappa: list[SharedKappa]
    mean_kappa: float | None
    mean_kappa_interval: IntervalOut | None = None
    fleiss_kappa: float | None
    fleiss_kappa_interval: IntervalOut | None = None
    bootstrap_seed: int = BOOTSTRAP_SEED
    bootstrap_resamples: int = BOOTSTRAP_RESAMPLES
    cell_agreement_with_ai: RateOut
    cell_agreement_between_reviewers: RateOut
    reasons: list[tuple[str, int]]
    opinions: list[SharedOpinion]


class SharedReport(BaseModel):
    project_name: str
    task_name: str
    expires_at: datetime
    pinned: bool = False
    version: int | None = None
    signed_at: datetime | None = None
    evaluation: SharedEvaluation | None = None
    count: SharedCount | None = None


class ReportLinkGoneError(ProblemError):
    status = 410
    code = "report-link-gone"
    title = "This report link was revoked or has expired"


CREATOR_LEFT = and_(
    report_links.c.created_by_user_id.is_not(None),
    ~exists().where(
        memberships.c.tenant_id == report_links.c.tenant_id,
        memberships.c.user_id == report_links.c.created_by_user_id,
        memberships.c.deactivated_at.is_(None),
    ),
)
EXPIRED = or_(report_links.c.expires_at <= func.now(), CREATOR_LEFT).label("expired")

router = APIRouter(prefix="/api/review-tasks/{task_id}/evaluation/links", tags=["review-tasks"])
public_router = APIRouter(prefix="/api/shared-reports", tags=["shared-reports"])


def link_of(row: Any) -> ReportLink:
    return ReportLink(
        id=row.id,
        task_id=row.task_id,
        version=row.version,
        created_by=row.created_by_user_id,
        created_at=row.created_at,
        expires_at=row.expires_at,
        revoked_at=row.revoked_at,
        expired=row.expired,
        opened_count=row.opened_count,
        last_opened_at=row.last_opened_at,
    )


async def owned_task(connection: AsyncConnection, principal: Principal, task_id: uuid.UUID) -> Any:
    task, _ = await readable_task(connection, principal, task_id)
    await owned(connection, principal, task.project_id)
    return task


def user_of(principal: Principal) -> uuid.UUID | None:
    user_id = getattr(principal, "user_id", None)
    return user_id if isinstance(user_id, uuid.UUID) else None


async def pinned_version(
    connection: AsyncConnection, task_id: uuid.UUID, asked: int | None
) -> int | None:
    if asked is not None:
        stored_evaluation(await version_row(connection, task_id, asked))
        return asked
    signed = last_signed(await versions_of(connection, task_id))
    return signed.number if signed is not None and signed.evaluation is not None else None


@router.post(
    "",
    operation_id="createReportLink",
    status_code=201,
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def create_report_link(
    task_id: uuid.UUID,
    request: Request,
    principal: CurrentPrincipal,
    connection: TenantConnection,
    draft: ReportLinkDraft | None = None,
) -> CreatedReportLink:
    task = await owned_task(connection, principal, task_id)
    if task.withdrawn_at is not None:
        raise TaskWithdrawnError
    pinned = await pinned_version(connection, task.id, draft.version if draft else None)
    token = secrets.token_urlsafe(32)
    row = (
        await connection.execute(
            insert(report_links)
            .values(
                tenant_id=task.tenant_id,
                task_id=task.id,
                version=pinned,
                token_hash=digest(token),
                created_by_user_id=user_of(principal),
                expires_at=func.now() + LINK_LIFETIME,
            )
            .returning(*report_links.c, false().label("expired"))
        )
    ).one()
    await record(
        connection,
        actor_of(principal),
        AuditAction.REPORT_LINK_CREATED,
        AuditTarget.REPORT_LINK,
        row.id,
        tenant_id=task.tenant_id,
        details={
            "task_id": str(task.id),
            "expires_at": row.expires_at.isoformat(),
            "version": pinned,
        },
    )
    url = f"{auth_state(request).public_origin}{SHARED_PATH}/{token}"
    return CreatedReportLink(**link_of(row).model_dump(), token=token, url=url)


@router.get("", operation_id="listReportLinks", **require(Permission.EDIT_PROJECTS))
async def list_report_links(
    task_id: uuid.UUID, principal: CurrentPrincipal, connection: TenantConnection
) -> list[ReportLink]:
    task = await owned_task(connection, principal, task_id)
    rows = await connection.execute(
        select(*report_links.c, EXPIRED)
        .where(report_links.c.task_id == task.id)
        .order_by(report_links.c.created_at, report_links.c.id)
    )
    return [link_of(row) for row in rows]


@router.delete(
    "/{link_id}",
    operation_id="revokeReportLink",
    status_code=204,
    **require(Permission.EDIT_PROJECTS, write=True),
)
async def revoke_report_link(
    task_id: uuid.UUID,
    link_id: uuid.UUID,
    principal: CurrentPrincipal,
    connection: TenantConnection,
) -> Response:
    task = (
        await connection.execute(select(review_tasks).where(review_tasks.c.id == task_id))
    ).one_or_none()
    if task is None:
        raise NotFoundError("Review task not found")
    await kept_row_of(connection, principal, task.project_id)
    found = await connection.scalar(
        select(report_links.c.revoked_at.is_(None)).where(
            report_links.c.id == link_id, report_links.c.task_id == task.id
        )
    )
    if found is None:
        raise NotFoundError("Report link not found")
    if found:
        await connection.execute(
            update(report_links).where(report_links.c.id == link_id).values(revoked_at=func.now())
        )
        await record(
            connection,
            actor_of(principal),
            AuditAction.REPORT_LINK_REVOKED,
            AuditTarget.REPORT_LINK,
            link_id,
            tenant_id=task.tenant_id,
            details={"task_id": str(task.id)},
        )
    return Response(status_code=204)


def with_every_reader(
    letters: dict[uuid.UUID, str], evaluation: Evaluation
) -> dict[uuid.UUID, str]:
    readers = {person for pair in evaluation.kappa for person in (pair.first, pair.second)}
    unused = (
        letter
        for place in range(len(letters) + len(readers))
        if (letter := letter_at(place)) not in letters.values()
    )
    return letters | dict(zip(sorted(readers - letters.keys()), unused, strict=False))


def shared_pair(pair: KappaOut, letters: dict[uuid.UUID, str]) -> SharedKappa:
    first, second = sorted((letters[pair.first], letters[pair.second]), key=lambda x: (len(x), x))
    return SharedKappa(
        first=f"Reviewer {first}",
        second=f"Reviewer {second}",
        value=pair.value,
        objects=pair.objects,
        interval=pair.interval,
    )


def shared_of(evaluation: Evaluation, letters: dict[uuid.UUID, str]) -> SharedEvaluation:
    return SharedEvaluation(
        sample=evaluation.sample,
        rules=evaluation.rules,
        ai_result=evaluation.ai_result,
        decisions=evaluation.decisions,
        classes=evaluation.classes,
        overall=evaluation.overall,
        dice=evaluation.dice,
        overall_dice=evaluation.overall_dice,
        mean_kappa=evaluation.mean_kappa,
        mean_kappa_interval=evaluation.mean_kappa_interval,
        fleiss_kappa=evaluation.fleiss_kappa,
        fleiss_kappa_interval=evaluation.fleiss_kappa_interval,
        bootstrap_seed=evaluation.bootstrap_seed,
        bootstrap_resamples=evaluation.bootstrap_resamples,
        cell_agreement_with_ai=evaluation.cell_agreement_with_ai,
        cell_agreement_between_reviewers=evaluation.cell_agreement_between_reviewers,
        reasons=evaluation.reasons,
        kappa=[shared_pair(pair, letters) for pair in evaluation.kappa],
        opinions=[
            SharedOpinion(
                key=item.key,
                count=item.count,
                mean=item.mean,
                spread=item.spread,
                counts=item.counts,
                alpha=item.alpha,
                alpha_interval=item.alpha_interval,
            )
            for item in evaluation.opinions
        ],
    )


@public_router.get("/{token}", operation_id="getSharedReport")
async def get_shared_report(token: str, request: Request) -> SharedReport:
    engine = engine_of(request)
    hashed = digest(token)
    async with scoped_transaction(engine, AUTH_SCOPE) as connection:
        found = (
            await connection.execute(
                select(report_links.c.id, report_links.c.tenant_id).where(
                    report_links.c.token_hash == hashed
                )
            )
        ).one_or_none()
        wait = (
            None
            if found is None
            else await report_link_wait(connection, found.id, auth_state(request).limits)
        )
    if found is None:
        raise NotFoundError("Report link not found")
    if wait is not None:
        raise TooManyRequestsError(wait)
    tenant_id = found.tenant_id
    async with scoped_transaction(engine, DatabaseScope(tenant_id=tenant_id)) as connection:
        link = (
            await connection.execute(
                select(*report_links.c, EXPIRED).where(report_links.c.token_hash == hashed)
            )
        ).one()
        status = await connection.scalar(select(tenants.c.status).where(tenants.c.id == tenant_id))
        if status == TenantStatus.SUSPENDED:
            raise NotFoundError("Report link not found")
        gone_with = (
            await connection.execute(
                select(
                    projects.c.deleted_at, review_tasks.c.withdrawn_at, review_tasks.c.archived_at
                )
                .select_from(review_tasks)
                .join(projects, projects.c.id == review_tasks.c.project_id)
                .where(review_tasks.c.id == link.task_id)
            )
        ).one()
        gone = (
            link.revoked_at is not None
            or link.expired
            or gone_with.deleted_at is not None
            or gone_with.withdrawn_at is not None
            or gone_with.archived_at is not None
        )
        shared = None if gone else await shared_report(connection, link, result_store(request))
        await record(
            connection,
            LINK_ACTOR,
            AuditAction.REPORT_LINK_OPENED,
            AuditTarget.REPORT_LINK,
            link.id,
            tenant_id=tenant_id,
            details={"task_id": str(link.task_id), "refused": gone},
        )
    if shared is None:
        raise ReportLinkGoneError
    return shared


async def count_opening(connection: AsyncConnection, link: Any) -> None:
    await connection.execute(
        update(report_links)
        .where(report_links.c.id == link.id)
        .values(opened_count=report_links.c.opened_count + 1, last_opened_at=func.now())
    )


async def shared_report(
    connection: AsyncConnection, link: Any, store: ResultStore | None
) -> SharedReport:
    task = (
        await connection.execute(select(review_tasks).where(review_tasks.c.id == link.task_id))
    ).one()
    project_name = await connection.scalar(
        select(projects.c.name).where(projects.c.id == task.project_id)
    )
    if task.kind == TaskKind.COUNT:
        count = await shared_count(connection, task)
        await count_opening(connection, link)
        return SharedReport(
            project_name=str(project_name),
            task_name=task.name,
            expires_at=link.expires_at,
            count=count,
        )
    pinned = None if link.version is None else await version_row(connection, task.id, link.version)
    evaluation = (
        await evaluation_shown(connection, task, store)
        if pinned is None
        else stored_evaluation(pinned)
    )
    await count_opening(connection, link)
    return SharedReport(
        project_name=str(project_name),
        task_name=task.name,
        expires_at=link.expires_at,
        pinned=pinned is not None,
        version=None if pinned is None else pinned.number,
        signed_at=None if pinned is None else pinned.signed_at,
        evaluation=shared_of(
            evaluation, with_every_reader(await letters_of(connection, task.id), evaluation)
        ),
    )
