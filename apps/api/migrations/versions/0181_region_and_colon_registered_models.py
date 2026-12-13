import json
from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa
from alembic import op

revision: str = "0181"
down_revision: str | None = "0180"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ROWS: list[dict[str, Any]] = [
    {
        "name": "grandqc-artefacts",
        "version": "v1.0",
        "family": "grandqc-artefacts",
        "title": "GrandQC",
        "tasks": ["scan-quality"],
        "makes": ["regions", "heatmap"],
        "host": "parfocal",
        "licence_weights": "GrandQC_MPP15.pth CC BY-NC-SA 4.0, Zenodo 14041538, for academic "
        "research and non-commercial use only",
        "licence_weights_class": "restricted",
        "licence_code": "GrandQC CC BY-NC-SA 4.0 and no code copied, the network is rebuilt",
        "licence_data": [
            {
                "dataset": "TCGA, University Hospital Cologne and PAI-WSIT slides",
                "licence": "Per the GrandQC paper, the weights are CC BY-NC-SA 4.0 on "
                "Zenodo 14041538",
                "licence_class": "restricted",
            }
        ],
        "licence_source": "docs/adr/0451-tissue-type-and-scan-quality-models-in-run-a-model.md",
        "licence_read_on": "2026-12-13",
        "allowed_tenant_kinds": ["diagnostic", "research", "second-opinion"],
        "input_mpp": 1.5,
        "status": "candidate",
        "evaluation_report": "docs/results/2026-12-13-tissue-type-and-scan-quality-models.md",
        "calibration_temperatures": {},
        "part_of_name": None,
        "part_of_version": None,
    },
    {
        "name": "kather-resnet18",
        "version": "v1.0",
        "family": "kather-resnet18",
        "title": "Kather colorectal tissue types",
        "tasks": ["tissue-types"],
        "makes": ["regions", "heatmap"],
        "host": "parfocal",
        "licence_weights": "TIAToolbox resnet18-kather100k CC BY 4.0, Hugging Face "
        "TIACentre/TIAToolbox_pretrained_weights",
        "licence_weights_class": "permitted",
        "licence_code": "TIAToolbox BSD-3-Clause and no code copied",
        "licence_data": [
            {
                "dataset": "NCT-CRC-HE-100K",
                "licence": "CC BY 4.0, Zenodo 1214456",
                "licence_class": "permitted",
            }
        ],
        "licence_source": "docs/adr/0451-tissue-type-and-scan-quality-models-in-run-a-model.md",
        "licence_read_on": "2026-12-13",
        "allowed_tenant_kinds": ["diagnostic", "research", "second-opinion"],
        "input_mpp": 0.5,
        "status": "candidate",
        "evaluation_report": "docs/results/2026-12-13-tissue-type-and-scan-quality-models.md",
        "calibration_temperatures": {},
        "part_of_name": None,
        "part_of_version": None,
    },
    {
        "name": "hovernext-lizard",
        "version": "v1.0",
        "family": "hovernext-lizard",
        "title": "HoVer-NeXt colon typer",
        "tasks": ["typer"],
        "makes": ["cells"],
        "host": "parfocal",
        "licence_weights": "HoVer-NeXt lizard_convnextv2_tiny CC BY-NC-SA 4.0, Zenodo 10635618",
        "licence_weights_class": "restricted",
        "licence_code": "HoVer-NeXt GPL-3.0 and no code copied",
        "licence_data": [
            {"dataset": "Lizard", "licence": "CC BY-NC-SA 4.0", "licence_class": "restricted"}
        ],
        "licence_source": "docs/results/2026-12-13-second-cell-typer-check.md",
        "licence_read_on": "2026-12-13",
        "allowed_tenant_kinds": ["diagnostic", "research", "second-opinion"],
        "input_mpp": 0.5,
        "status": "candidate",
        "evaluation_report": "docs/results/2026-12-13-second-cell-typer-check.md",
        "calibration_temperatures": {},
        "part_of_name": None,
        "part_of_version": None,
    },
]

COLUMNS = ", ".join(ROWS[0])


def upgrade() -> None:
    connection = op.get_bind()
    for row in ROWS:
        connection.execute(
            sa.text(
                f"INSERT INTO registered_models ({COLUMNS}) "
                f"SELECT {COLUMNS} FROM jsonb_populate_record("
                "NULL::registered_models, CAST(:row AS jsonb)) "
                "ON CONFLICT DO NOTHING"
            ),
            {"row": json.dumps(row)},
        )


def downgrade() -> None:
    for row in ROWS:
        op.get_bind().execute(
            sa.text("DELETE FROM registered_models WHERE name = :name AND version = :version"),
            {"name": row["name"], "version": row["version"]},
        )
