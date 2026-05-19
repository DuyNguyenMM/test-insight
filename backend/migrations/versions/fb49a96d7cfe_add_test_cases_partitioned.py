"""add_test_cases_partitioned

Revision ID: fb49a96d7cfe
Revises: 10d7a43277d0
Create Date: 2026-05-05 13:12:47.858114

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'fb49a96d7cfe'
down_revision: Union[str, None] = '10d7a43277d0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Alembic autogenerate cannot emit partitioned table DDL, so we use raw SQL.
    op.execute("""
        CREATE TABLE test_cases (
            id          UUID        NOT NULL DEFAULT gen_random_uuid(),
            run_id      UUID        NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
            suite_id    UUID        NOT NULL REFERENCES test_suites(id) ON DELETE CASCADE,
            test_case_identity_id UUID NOT NULL REFERENCES test_case_identities(id),

            name                    VARCHAR(500) NOT NULL,
            status                  VARCHAR(20)  NOT NULL,
            duration_sec            FLOAT,

            error_message           TEXT,
            stack_trace             TEXT,
            failure_group_id        UUID REFERENCES failure_groups(id) ON DELETE SET NULL,

            is_new_failure          BOOLEAN,
            prev_status             VARCHAR(20),
            prev_failure_group_id   UUID,
            same_reason_as_before   BOOLEAN,

            test_tags               VARCHAR[]    NOT NULL DEFAULT '{}',
            severity                VARCHAR(20),
            parameters              JSONB        NOT NULL DEFAULT '{}',

            created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

            PRIMARY KEY (id, created_at)
        ) PARTITION BY RANGE (created_at)
    """)

    # Default catch-all partition for rows that don't match a specific quarter.
    op.execute("""
        CREATE TABLE test_cases_default
            PARTITION OF test_cases DEFAULT
    """)

    # Seed quarterly partitions covering a reasonable window (2025 Q1 – 2027 Q4).
    quarters = [
        ("2025q1", "2025-01-01", "2025-04-01"),
        ("2025q2", "2025-04-01", "2025-07-01"),
        ("2025q3", "2025-07-01", "2025-10-01"),
        ("2025q4", "2025-10-01", "2026-01-01"),
        ("2026q1", "2026-01-01", "2026-04-01"),
        ("2026q2", "2026-04-01", "2026-07-01"),
        ("2026q3", "2026-07-01", "2026-10-01"),
        ("2026q4", "2026-10-01", "2027-01-01"),
        ("2027q1", "2027-01-01", "2027-04-01"),
        ("2027q2", "2027-04-01", "2027-07-01"),
        ("2027q3", "2027-07-01", "2027-10-01"),
        ("2027q4", "2027-10-01", "2028-01-01"),
    ]
    for suffix, start, end in quarters:
        op.execute(f"""
            CREATE TABLE test_cases_{suffix}
                PARTITION OF test_cases
                FOR VALUES FROM ('{start}') TO ('{end}')
        """)

    # Indexes on common query patterns
    op.execute("CREATE INDEX ix_test_cases_run_id   ON test_cases (run_id)")
    op.execute("CREATE INDEX ix_test_cases_suite_id  ON test_cases (suite_id)")
    op.execute("CREATE INDEX ix_test_cases_identity  ON test_cases (test_case_identity_id)")
    op.execute("CREATE INDEX ix_test_cases_fg        ON test_cases (failure_group_id) WHERE failure_group_id IS NOT NULL")
    op.execute("CREATE INDEX ix_test_cases_status    ON test_cases (status)")
    op.execute("CREATE INDEX ix_test_cases_created   ON test_cases (created_at DESC)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS test_cases CASCADE")
