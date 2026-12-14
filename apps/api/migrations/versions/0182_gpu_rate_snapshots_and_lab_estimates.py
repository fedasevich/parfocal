from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0182"
down_revision: str | None = "0181"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

RATES = {
    "T4": 0.59,
    "L4": 0.80,
    "A10": 1.10,
    "L40S": 1.95,
    "A100-40GB": 2.10,
    "A100-80GB": 2.50,
    "H100": 3.95,
}


def upgrade() -> None:
    op.add_column("gpu_usage", sa.Column("usd_per_hour", sa.Float(), nullable=True))
    op.add_column("lab_models", sa.Column("estimate_usd_per_slide", sa.Float(), nullable=True))
    for gpu, rate in RATES.items():
        op.execute(
            sa.text(
                "UPDATE gpu_usage SET usd_per_hour = :rate "
                "WHERE gpu = :gpu AND usd_per_hour IS NULL"
            ).bindparams(rate=rate, gpu=gpu)
        )


def downgrade() -> None:
    op.drop_column("lab_models", "estimate_usd_per_slide")
    op.drop_column("gpu_usage", "usd_per_hour")
