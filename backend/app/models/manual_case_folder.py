import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ManualCaseFolder(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Logical folder for manual test cases (path like root/login, root/cards/cardA)."""

    __tablename__ = "manual_case_folders"
    __table_args__ = (UniqueConstraint("project_id", "path", name="uq_manual_folder_project_path"),)

    project_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    path: Mapped[str] = mapped_column(String(1024), nullable=False)

    cases: Mapped[list["ManualTestCase"]] = relationship(  # noqa: F821
        "ManualTestCase", back_populates="folder"
    )


class ManualTestCase(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "manual_test_cases"

    project_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    folder_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("manual_case_folders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(512), nullable=False)
    pre_condition: Mapped[str | None] = mapped_column(Text, nullable=True)
    test_data: Mapped[str | None] = mapped_column(Text, nullable=True)
    steps: Mapped[str | None] = mapped_column(Text, nullable=True)
    expected_result: Mapped[str | None] = mapped_column(Text, nullable=True)
    priority: Mapped[str] = mapped_column(
        String(20), nullable=False, default="medium"
    )  # high | medium | low
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="draft"
    )  # draft | official

    created_by: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    folder: Mapped["ManualCaseFolder"] = relationship("ManualCaseFolder", back_populates="cases")
