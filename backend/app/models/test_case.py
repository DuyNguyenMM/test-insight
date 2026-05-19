import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean, DateTime, Float, ForeignKey, Integer, PrimaryKeyConstraint, String, Text, func
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class TestCase(Base):
    """
    Partitioned by RANGE (created_at) — quarterly partitions.
    The composite PK (id, created_at) is required by PostgreSQL for range partitioning.
    Partition DDL is handled in the Alembic migration, not by SQLAlchemy create_all.
    """

    __tablename__ = "test_cases"
    __table_args__ = (
        PrimaryKeyConstraint("id", "created_at"),
        {"postgresql_partition_by": "RANGE (created_at)"},
    )

    id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), nullable=False, default=uuid.uuid4
    )
    run_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("test_runs.id", ondelete="CASCADE"), nullable=False
    )
    suite_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("test_suites.id", ondelete="CASCADE"), nullable=False
    )
    test_case_identity_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("test_case_identities.id"),
        nullable=False,
    )

    name: Mapped[str] = mapped_column(String(500), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)  # PASS | FAIL | SKIP | NOT_RUN
    duration_sec: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Failure detail (NULL when status != FAIL)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    stack_trace: Mapped[str | None] = mapped_column(Text, nullable=True)
    failure_group_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("failure_groups.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Historical context — computed at ingest time
    is_new_failure: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    prev_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    prev_failure_group_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True
    )
    same_reason_as_before: Mapped[bool | None] = mapped_column(Boolean, nullable=True)

    # Report metadata
    test_tags: Mapped[list[str]] = mapped_column(
        ARRAY(String), nullable=False, server_default="{}"
    )
    severity: Mapped[str | None] = mapped_column(
        String(20), nullable=True
    )  # blocker | critical | normal | minor | trivial
    parameters: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)

    # Same logical test (identity) can appear multiple times in one run (retry / duplicate XML rows).
    occurrence_index: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )  # 0 = primary row for this run+identity; 1,2,... = additional outcomes
    occurrence_kind: Mapped[str | None] = mapped_column(
        String(20), nullable=True
    )  # RETRY | DUPLICATED (NULL for primary)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    # Relationships
    suite: Mapped["TestSuite"] = relationship("TestSuite", back_populates="cases")  # noqa: F821
    identity: Mapped["TestCaseIdentity"] = relationship(  # noqa: F821
        "TestCaseIdentity", back_populates="cases"
    )
    failure_group: Mapped["FailureGroup | None"] = relationship(  # noqa: F821
        "FailureGroup", back_populates="cases", foreign_keys=[failure_group_id]
    )
    attachments: Mapped[list["TestCaseAttachment"]] = relationship(  # noqa: F821
        "TestCaseAttachment",
        primaryjoin="TestCase.id == foreign(TestCaseAttachment.test_case_id)",
        lazy="select",
    )
