import json
from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa
from alembic import op

revision: str = "0164"
down_revision: str | None = "0163"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

README = "the InstanSeg brightfield_nuclei README"
ROW: dict[str, Any] = {
    "name": "instanseg",
    "version": "v0.1.1",
    "family": "instanseg-brightfield-nuclei",
    "title": "InstanSeg",
    "tasks": ["detector"],
    "makes": ["cells"],
    "host": "parfocal",
    "licence_weights": (
        "InstanSeg brightfield_nuclei v0.1.1 Apache-2.0 per its rdf.yaml and README. "
        "The README leaves the training data licences to the user"
    ),
    "licence_weights_class": "permitted",
    "licence_code": "Apache-2.0 and no code copied",
    "licence_data": [
        {
            "dataset": "TNBC 2018",
            "licence": f"CC BY 4.0 per {README}",
            "licence_class": "permitted",
        },
        {"dataset": "LyNSeC", "licence": f"CC BY 4.0 per {README}", "licence_class": "permitted"},
        {"dataset": "NuInsSeg", "licence": f"CC BY 4.0 per {README}", "licence_class": "permitted"},
        {"dataset": "IHC TMA", "licence": f"CC BY 4.0 per {README}", "licence_class": "permitted"},
        {
            "dataset": "CoNSeP",
            "licence": f"Apache 2.0 per {README}, not checked at its source",
            "licence_class": "unconfirmed",
        },
    ],
    "licence_source": "docs/adr/0202-v1-model-line-up-per-tier.md",
    "licence_read_on": "2026-11-28",
    "allowed_tenant_kinds": ["diagnostic", "research", "second-opinion"],
    "input_mpp": 0.5,
    "status": "candidate",
    "evaluation_report": "docs/results/2026-11-28-instanseg-server-detector.md",
    "calibration_temperatures": {},
    "part_of_name": None,
    "part_of_version": None,
    "evaluation": None,
}
COLUMNS = ", ".join(ROW)


def upgrade() -> None:
    op.get_bind().execute(
        sa.text(
            f"INSERT INTO registered_models ({COLUMNS}) "
            f"SELECT {COLUMNS} FROM jsonb_populate_record("
            "NULL::registered_models, CAST(:row AS jsonb)) "
            "ON CONFLICT DO NOTHING"
        ),
        {"row": json.dumps(ROW)},
    )


def downgrade() -> None:
    op.get_bind().execute(
        sa.text("DELETE FROM registered_models WHERE name = :name AND version = :version"),
        {"name": ROW["name"], "version": ROW["version"]},
    )
