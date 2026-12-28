import json
import os
import re
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, cast

from workspace_support import owner

from parfocal_api.principals import MemberPrincipal

GOLDEN = Path(__file__).parent / "fixtures" / "saves"
Fields = dict[str, Any]
Items = list[Any]
UUIDS = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
STAMP = re.compile(r"\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)")
QUERIES = re.compile(r'queries;desc="(\d+)"')


def queries(response: Any) -> int:
    assert response.status_code < 300, response.text
    found = QUERIES.search(response.headers["server-timing"])
    assert found is not None
    return int(found.group(1))


def rows(database: str, statement: str) -> list[dict[str, Any]]:
    return [
        json.loads(str(row[0]))
        for row in owner(database, f"SELECT to_jsonb(t)::text FROM ({statement}) AS t")
    ]


def written(value: Any, depth: int = 0) -> str:
    flat = json.dumps(value, sort_keys=True)
    if len(flat) + depth <= 98 or not isinstance(value, dict | list):
        return flat
    pad = " " * (depth + 1)
    if isinstance(value, dict):
        fields = cast(Fields, value)
        opened, closed = "{", "}"
        items = [f"{json.dumps(key)}: {written(fields[key], depth + 1)}" for key in sorted(fields)]
    else:
        opened, closed = "[", "]"
        items = [written(item, depth + 1) for item in cast(Items, value)]
    inside = ",\n".join(f"{pad}{item}" for item in items)
    return f"{opened}\n{inside}\n{' ' * depth}{closed}"


class Record:
    def __init__(
        self, database: str, tenant: uuid.UUID, people: dict[str, MemberPrincipal]
    ) -> None:
        self.database = database
        self.tenant = tenant
        self.names: dict[str, str] = {
            str(person.user_id): label for label, person in people.items()
        }
        self.names[str(tenant)] = "tenant"
        self.subjects = {person.subject: label for label, person in people.items()}
        self.earlier: set[datetime] = set()
        self.after_seq = 0
        self.tables: dict[str, str] = {}
        self.taken: dict[str, Any] = {}
        self.labels: list[str] = []
        self.last: dict[str, Any] = {}

    def name(self, value: object, label: str) -> None:
        self.names[str(value)] = label

    def table(self, name: str, statement: str) -> None:
        self.tables[name] = statement

    def label(self, statement: str) -> None:
        self.labels.append(statement)

    def state(self) -> dict[str, list[dict[str, Any]]]:
        return {name: rows(self.database, statement) for name, statement in self.tables.items()}

    def start(self) -> None:
        self.earlier = set()
        self.collect(self.state())
        found = owner(
            self.database,
            f"SELECT coalesce(max(seq), 0) FROM audit_events WHERE tenant_id = '{self.tenant}'",
        )
        self.after_seq = int(str(found[0][0]))

    def collect(self, value: Any) -> None:
        if isinstance(value, dict):
            for item in cast(Fields, value).values():
                self.collect(item)
        elif isinstance(value, list):
            for item in cast(Items, value):
                self.collect(item)
        elif isinstance(value, str) and STAMP.fullmatch(value):
            self.earlier.add(datetime.fromisoformat(value))

    def read(self, value: Any) -> Any:
        if isinstance(value, dict):
            return {key: self.read(item) for key, item in cast(Fields, value).items()}
        if isinstance(value, list):
            return [self.read(item) for item in cast(Items, value)]
        if not isinstance(value, str):
            return value
        if STAMP.fullmatch(value):
            return "earlier" if datetime.fromisoformat(value) in self.earlier else "now"
        return UUIDS.sub(lambda found: self.names.get(found.group(0), "uuid"), value)

    def audit(self) -> list[dict[str, Any]]:
        for row in rows(self.database, "SELECT id, subject FROM audit_people"):
            if row["subject"] in self.subjects:
                self.name(row["id"], f"actor:{self.subjects[row['subject']]}")
        found = rows(
            self.database,
            "SELECT actor_kind, actor_id, action, target_type, target_id, details, seq "
            f"FROM audit_events WHERE tenant_id = '{self.tenant}' AND seq > {self.after_seq} "
            "ORDER BY seq",
        )
        return [
            self.read(
                {key: item for key, item in row.items() if key != "seq"}
                | {"details": json.loads(row["details"])}
            )
            for row in found
        ]

    def take(self, step: str, **extra: Any) -> None:
        state = self.state()
        for statement in self.labels:
            for row in rows(self.database, statement):
                self.name(row["id"], self.read(row["label"]))
        tables = {
            name: sorted(self.read(found), key=lambda row: json.dumps(row, sort_keys=True))
            for name, found in state.items()
        }
        changed = {name: found for name, found in tables.items() if self.last.get(name) != found}
        self.last = tables
        self.taken[step] = {
            **{key: self.read(value) for key, value in extra.items()},
            "audit": self.audit(),
            "tables": changed,
        }
        self.start()

    def refused(self, step: str, response: Any) -> None:
        self.take(step, status=response.status_code, answer=response.json())

    def answered(self, step: str, response: Any, **extra: Any) -> None:
        assert response.status_code < 300, f"{step}: {response.text}"
        answer = response.json() if response.content else None
        self.take(step, status=response.status_code, answer=answer, **extra)

    def matches(self, name: str) -> None:
        path = GOLDEN / f"{name}.json"
        found = json.loads(json.dumps(self.taken))
        if os.environ.get("PARFOCAL_RECORD"):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(written(found) + "\n")
        expected = json.loads(path.read_text())
        assert sorted(found) == sorted(expected)
        for step, value in found.items():
            assert value == expected[step], step
