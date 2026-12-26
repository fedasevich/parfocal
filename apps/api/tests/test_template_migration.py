import json
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from alembic import command
from db_support import OWNER_URL, alembic_config, fresh_database, query, with_database

from parfocal_api.study_templates import built_in_rows

pytestmark = pytest.mark.db


@pytest.fixture
def empty_database() -> Iterator[str]:
    with fresh_database() as name:
        yield with_database(OWNER_URL, name)


def quoted(value: Any) -> str:
    text = value if isinstance(value, str) else json.dumps(value)
    return "'" + text.replace("'", "''") + "'"


def stored_blocks(url: str) -> dict[uuid.UUID, Any]:
    rows = query(url, "SELECT template_id, blocks::text FROM study_template_versions")
    return {uuid.UUID(str(row[0])): json.loads(str(row[1])) for row in rows}


def test_an_older_workspace_gets_the_score_block_of_a_new_one(empty_database: str) -> None:
    config = alembic_config(empty_database)
    command.upgrade(config, "0191")
    tenant = uuid.uuid4()
    templates, versions = built_in_rows(tenant)
    old = {
        version["template_id"]: [
            block for block in version["blocks"] if block["kind"] != "ai-scores"
        ]
        for version in versions
    }
    query(
        empty_database,
        "INSERT INTO organisations (id, name, slug) "
        f"VALUES ('{tenant}', 'Before', 'before') RETURNING 1",
    )
    query(
        empty_database,
        "INSERT INTO tenants (id, organisation_id, name, slug, kind, region, plan) "
        f"VALUES ('{tenant}', '{tenant}', 'Before', 'before', "
        "'research', 'eu', 'pilot') RETURNING 1",
    )
    for template, version in zip(templates, versions, strict=True):
        query(
            empty_database,
            "INSERT INTO study_templates (id, tenant_id, built_in, version) "
            f"VALUES ('{template['id']}', '{tenant}', '{template['built_in']}', 1) RETURNING 1",
        )
        values = ", ".join(
            quoted(value)
            for value in (
                version["name"],
                version["study_kind"],
                old[template["id"]],
                version["format"],
                version["presets"],
            )
        )
        query(
            empty_database,
            "INSERT INTO study_template_versions "
            "(tenant_id, template_id, version, name, study_kind, blocks, format, presets) "
            f"VALUES ('{tenant}', '{template['id']}', 1, {values}) RETURNING 1",
        )
    assert stored_blocks(empty_database) == old
    command.upgrade(config, "0192")
    assert stored_blocks(empty_database) == {
        version["template_id"]: version["blocks"] for version in versions
    }
    command.downgrade(config, "0191")
    assert stored_blocks(empty_database) == old
