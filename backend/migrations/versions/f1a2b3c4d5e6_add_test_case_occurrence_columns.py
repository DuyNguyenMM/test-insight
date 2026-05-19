"""Add occurrence_index and occurrence_kind to test_cases for retry/duplicate grouping."""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f1a2b3c4d5e6"
down_revision: Union[str, None] = "e7f8a9b0c1d2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "test_cases",
        sa.Column("occurrence_index", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "test_cases",
        sa.Column("occurrence_kind", sa.String(length=20), nullable=True),
    )
    op.execute("ALTER TABLE test_cases ALTER COLUMN occurrence_index DROP DEFAULT")


def downgrade() -> None:
    op.drop_column("test_cases", "occurrence_kind")
    op.drop_column("test_cases", "occurrence_index")
