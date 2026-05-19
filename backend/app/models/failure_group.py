import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

try:
    from pgvector.sqlalchemy import Vector

    _vector_type = Vector(1536)
except ImportError:
    from sqlalchemy import Text as _vector_fallback

    _vector_type = _vector_fallback()  # type: ignore[assignment]


class FailureGroup(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "failure_groups"

    project_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )

    # Fingerprint
    signature_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    sample_message: Mapped[str] = mapped_column(Text, nullable=False)
    sample_stack: Mapped[str | None] = mapped_column(Text, nullable=True)

    # AI analysis
    classification: Mapped[str | None] = mapped_column(
        String(50), nullable=True
    )  # app_bug | test_bug | env_issue | flaky | data_issue | unknown
    ai_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    fix_suggestion: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_analyzed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    embedding = mapped_column(_vector_type, nullable=True)

    # Priority
    priority: Mapped[str] = mapped_column(
        String(10), nullable=False, default="P3"
    )  # P0 | P1 | P2 | P3 | Flaky
    priority_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    priority_override: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    # Lifecycle
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="open"
    )  # open | investigating | resolved | wont_fix
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_by: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    resolution_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Analyst notes
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Tracking
    first_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    first_seen_run_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("test_runs.id", ondelete="SET NULL"), nullable=True
    )
    last_seen_run_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("test_runs.id", ondelete="SET NULL"), nullable=True
    )

    # Denormalized counters (refreshed by ingest + periodic job)
    total_occurrences: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    affected_runs_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    affected_suites_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    # Merge tracking
    merged_into: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("failure_groups.id", ondelete="SET NULL"),
        nullable=True,
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    # Relationships
    cases: Mapped[list["TestCase"]] = relationship(  # noqa: F821
        "TestCase",
        back_populates="failure_group",
        foreign_keys="TestCase.failure_group_id",
        lazy="select",
    )
    run_stats: Mapped[list["RunFailureStat"]] = relationship(  # noqa: F821
        "RunFailureStat", back_populates="failure_group", lazy="select"
    )
    tags: Mapped[list["FailureGroupTag"]] = relationship(  # noqa: F821
        "FailureGroupTag", back_populates="group", cascade="all, delete-orphan"
    )
    tickets: Mapped[list["FailureGroupTicket"]] = relationship(  # noqa: F821
        "FailureGroupTicket", back_populates="group", cascade="all, delete-orphan"
    )
    comments: Mapped[list["FailureGroupComment"]] = relationship(  # noqa: F821
        "FailureGroupComment", back_populates="group", cascade="all, delete-orphan"
    )
