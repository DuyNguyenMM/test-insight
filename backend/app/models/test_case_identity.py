import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UUIDPrimaryKeyMixin


class TestCaseIdentity(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "test_case_identities"

    project_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    # SHA-256( lower(suite_full_path) + '::' + lower(test_name) [+ '::' + sorted_params for allure])
    identity_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    suite_full_path: Mapped[str] = mapped_column(Text, nullable=False)
    test_name: Mapped[str] = mapped_column(String(500), nullable=False)

    # Cumulative counters — updated on every ingest
    total_runs: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_failures: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_passes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_skips: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    # 0.0 = always pass, 1.0 = always fail; NULL when total_runs < 3
    flakiness_score: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Latest state snapshot
    last_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    last_run_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("test_runs.id", ondelete="SET NULL"), nullable=True
    )
    last_failure_group_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True
    )

    first_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    cases: Mapped[list["TestCase"]] = relationship(  # noqa: F821
        "TestCase", back_populates="identity", lazy="select"
    )
