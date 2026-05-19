"""add_run_processing_timestamps

Revision ID: c7a1b2d3e4f5
Revises: fb49a96d7cfe
Create Date: 2026-05-06

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c7a1b2d3e4f5"
down_revision: Union[str, None] = "fb49a96d7cfe"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "test_runs",
        sa.Column("processing_started_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "test_runs",
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("test_runs", "completed_at")
    op.drop_column("test_runs", "processing_started_at")
