import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Request, status
from fastapi.encoders import jsonable_encoder
from geoalchemy2 import Geometry
from pydantic import BaseModel
from sqlalchemy import (
    Column,
    ColumnElement,
    LargeBinary,
    Table,
    case,
    delete,
    func,
    or_,
    select,
    update,
)
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection

from parfocal_api.audit import AuditAction, AuditTarget, actor_of, forget, record
from parfocal_api.auth import AUTH_SCOPE, auth_state, session_of_any
from parfocal_api.blinding import claim_hidden
from parfocal_api.context import (
    CurrentPrincipal,
    PlatformConnection,
    Store,
    UserConnection,
    engine_of,
)
from parfocal_api.feedback import erase_feedback, exported_feedback
from parfocal_api.problems import NotFoundError
from parfocal_api.realtime import RealtimeClient
from parfocal_api.sessions_api import revoke_all
from parfocal_api.tables import (
    audit_events,
    audit_people,
    invitations,
    linked_subjects,
    memberships,
    review_decisions,
    sessions,
    users,
)
from parfocal_api.users import own_workspaces, signed_in
from parfocal_common.data_classes import SECRET
from parfocal_common.db import DatabaseScope, metadata, scoped_transaction

FORMER_NAME = "Former member"
FORMER_INITIALS = "FM"
GLOBAL_PERSON_TABLES = frozenset(
    {"users", "sessions", "auth_logins", "platform_operators", "audit_people", "audit_events"}
)
EMAIL_TABLES = {"invitations": "email"}
EXPORTED_ELSEWHERE = {
    "users": "the profile",
    "sessions": "the session list",
    "audit_people": "the audit list, which resolves the pseudonym",
    "audit_events": "the audit list",
    "workspace_settings": "the workspace security contact, which admins see in the settings",
}
NOT_EXPORTED = {
    "platform_operators": "operators are Parfocal staff accounts outside any workspace",
    "rate_counters": "counters live for five minutes and hold only an id",
    "linked_subjects": "identity provider ids that sign in as the same person, deleted on erasure",
    "study_sessions": "usability study answers under an anonymous code that names no user",
    "study_trace_parts": "usability study traces under an anonymous code that names no user",
    "study_links": "one-use study join links that live a day under an anonymous code",
}

NAMED_IN_ANOTHERS_RECORD = {"disagreement_decisions": {"outline_from_user_id"}}
ABOUT_SOMEBODY_ELSE = {
    "review_decisions": {"ai_class_id", "ai_score"},
    "review_skips": {"ai_class_id", "ai_score"},
    "evaluation_versions": {"evaluation", "snapshot"},
    "final_layers": {"objects"},
}
ERASED_EMAIL = "former-member@erased.invalid"


class WorkspaceData(BaseModel):
    tenant_id: uuid.UUID
    name: str
    records: dict[str, list[dict[str, Any]]]
    audit: list[dict[str, Any]]


class PersonalData(BaseModel):
    exported_at: datetime
    profile: dict[str, Any]
    sessions: list[dict[str, Any]]
    workspaces: list[WorkspaceData]


class ErasedPerson(BaseModel):
    user_id: uuid.UUID
    sessions_ended: int
    memberships_removed: int
    memberships_kept: int


class PersonNotFoundError(NotFoundError):
    code = "person-not-found"
    title = "There is no such person"


me_router = APIRouter(prefix="/api/me", tags=["me"])
platform_router = APIRouter(prefix="/api/platform/users", tags=["platform"])


def person_columns() -> dict[str, list[str]]:
    found: dict[str, list[str]] = {}
    for table in metadata.sorted_tables:
        if table.name in GLOBAL_PERSON_TABLES | set(NOT_EXPORTED) or "tenant_id" not in table.c:
            continue
        named = [column.name for column in table.c if names_a_person(column)]
        if named:
            found[table.name] = named
    return found


def plain(row: Any) -> dict[str, Any]:
    return jsonable_encoder(dict(row._mapping))


def names_a_person(column: Column[Any]) -> bool:
    return column.name == "user_id" or column.name.endswith("_user_id")


def exported(column: Column[Any]) -> bool:
    return (
        column.info is not SECRET
        and not isinstance(column.type, Geometry | LargeBinary)
        and column.name not in ABOUT_SOMEBODY_ELSE.get(column.table.name, ())
    )


TELLS_THE_AI_CLASS = {"value", "reasons", "reason_class_id"}


def shown_to(user_id: uuid.UUID, column: Column[Any]) -> ColumnElement[Any]:
    if names_a_person(column):
        return case((column == user_id, column)).label(column.name)
    if column.table.name == review_decisions.name and column.name in TELLS_THE_AI_CLASS:
        hidden = claim_hidden(user_id, review_decisions.c.project_id, review_decisions.c.slide_id)
        return case((~hidden, column)).label(column.name)
    return column


async def rows_about(
    connection: AsyncConnection, table: Table, columns: list[str], user_id: uuid.UUID
) -> list[dict[str, Any]]:
    shown = [shown_to(user_id, column) for column in table.c if exported(column)]
    others = NAMED_IN_ANOTHERS_RECORD.get(table.name, set())
    rows = await connection.execute(
        select(*shown).where(
            or_(*(table.c[name] == user_id for name in columns if name not in others))
        )
    )
    return [plain(row) for row in rows]


async def own_audit(connection: AsyncConnection, subject: str) -> list[dict[str, Any]]:
    pseudonym = await connection.scalar(
        select(audit_people.c.id).where(audit_people.c.subject == subject)
    )
    if pseudonym is None:
        return []
    rows = await connection.execute(
        select(
            audit_events.c.seq,
            audit_events.c.occurred_at,
            audit_events.c.action,
            audit_events.c.target_type,
            audit_events.c.target_id,
        )
        .where(or_(audit_events.c.actor_id == pseudonym, audit_events.c.target_id == pseudonym))
        .order_by(audit_events.c.seq)
    )
    return [plain(row) for row in rows]


@me_router.get("/personal-data", operation_id="exportMyPersonalData")
async def export_my_personal_data(
    request: Request, principal: CurrentPrincipal, connection: UserConnection, store: Store
) -> PersonalData:
    person = signed_in(principal)
    profile = (
        await connection.execute(
            select(
                users.c.id,
                users.c.subject,
                users.c.email,
                users.c.display_name,
                users.c.initials,
                users.c.title,
                users.c.specialties,
            ).where(users.c.id == person.user_id)
        )
    ).one()
    workspaces = await own_workspaces(connection, person.user_id)
    engine = engine_of(request)
    async with scoped_transaction(engine, AUTH_SCOPE) as auth:
        own_sessions = [
            plain(row)
            for row in await auth.execute(
                select(sessions.c.created_at, sessions.c.last_seen_at, sessions.c.user_agent).where(
                    sessions.c.subject == profile.subject
                )
            )
        ]
    columns = person_columns()
    found: list[WorkspaceData] = []
    for workspace in workspaces:
        feedback = await exported_feedback(store, workspace.tenant_id, person.user_id)
        scope = DatabaseScope(tenant_id=workspace.tenant_id, user_id=person.user_id)
        async with scoped_transaction(engine, scope) as tenant:
            records = {
                name: await rows_about(tenant, metadata.tables[name], named, person.user_id)
                for name, named in columns.items()
            }
            for name, column in EMAIL_TABLES.items():
                if profile.email:
                    table = metadata.tables[name]
                    shown = [item for item in table.c if exported(item)]
                    records[name] = [
                        plain(row)
                        for row in await tenant.execute(
                            select(*shown).where(
                                func.lower(table.c[column]) == profile.email.lower()
                            )
                        )
                    ]
            records["feedback"] = feedback
            found.append(
                WorkspaceData(
                    tenant_id=workspace.tenant_id,
                    name=workspace.name,
                    records={name: rows for name, rows in records.items() if rows},
                    audit=await own_audit(tenant, profile.subject),
                )
            )
            await record(
                tenant,
                actor_of(person),
                AuditAction.PERSONAL_DATA_EXPORTED,
                AuditTarget.PERSON,
                person=profile.subject,
                tenant_id=workspace.tenant_id,
            )
    return PersonalData(
        exported_at=datetime.now().astimezone(),
        profile=plain(profile),
        sessions=own_sessions,
        workspaces=found,
    )


@platform_router.post(
    "/{user_id}/erase", operation_id="erasePerson", status_code=status.HTTP_200_OK
)
async def erase_person(
    user_id: uuid.UUID,
    request: Request,
    principal: CurrentPrincipal,
    connection: PlatformConnection,
    background: BackgroundTasks,
    live: RealtimeClient,
    store: Store,
) -> ErasedPerson:
    known = (
        await connection.execute(
            select(users.c.subject, users.c.email).where(users.c.id == user_id)
        )
    ).one_or_none()
    if known is None:
        raise PersonNotFoundError
    await erase_feedback(store, user_id)
    subject = known.subject
    erased = f"erased:{uuid.uuid4()}"
    await connection.execute(
        update(users)
        .where(users.c.id == user_id)
        .values(
            subject=erased,
            email=None,
            display_name=FORMER_NAME,
            initials=FORMER_INITIALS,
            title=None,
            specialties=[],
        )
    )
    if known.email is not None:
        await connection.execute(
            update(invitations)
            .where(func.lower(invitations.c.email) == known.email.lower())
            .values(
                email=ERASED_EMAIL, revoked_at=func.coalesce(invitations.c.revoked_at, func.now())
            )
        )
    await connection.execute(delete(linked_subjects).where(linked_subjects.c.user_id == user_id))
    await connection.execute(
        update(memberships)
        .where(memberships.c.user_id == user_id)
        .values(
            availability_note=None,
            deactivated_at=func.coalesce(memberships.c.deactivated_at, func.now()),
        )
    )
    removed = kept = 0
    workspaces = list(
        await connection.scalars(
            select(memberships.c.tenant_id).where(memberships.c.user_id == user_id)
        )
    )
    for tenant_id in workspaces:
        background.add_task(live.revoke, tenant_id, user_id, None)
        try:
            async with connection.begin_nested():
                await connection.execute(
                    delete(memberships).where(
                        memberships.c.user_id == user_id, memberships.c.tenant_id == tenant_id
                    )
                )
            removed += 1
        except IntegrityError:
            kept += 1
    await forget(connection, subject)
    await record(
        connection,
        actor_of(principal),
        AuditAction.PERSON_ERASED,
        AuditTarget.PERSON,
        person=erased,
        details={"memberships_removed": removed, "memberships_kept": kept},
    )
    async with scoped_transaction(engine_of(request), AUTH_SCOPE) as auth:
        ended = list(
            await auth.scalars(
                delete(sessions).where(session_of_any([subject])).returning(sessions.c.tokens)
            )
        )
    await revoke_all(auth_state(request), ended)
    return ErasedPerson(
        user_id=user_id,
        sessions_ended=len(ended),
        memberships_removed=removed,
        memberships_kept=kept,
    )
