import uuid

from sqlalchemy import Boolean, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UUIDPrimaryKeyMixin


class RunFailureStat(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "run_failure_stats"
    __table_args__ = (UniqueConstraint("run_id", "failure_group_id", name="uq_run_group"),)

    run_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("test_runs.id", ondelete="CASCADE"), nullable=False
    )
    failure_group_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("failure_groups.id", ondelete="CASCADE"),
        nullable=False,
    )
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_new: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )  # TRUE = first time this group appeared in project

    run: Mapped["TestRun"] = relationship("TestRun", back_populates="failure_stats")  # noqa: F821
    failure_group: Mapped["FailureGroup"] = relationship(  # noqa: F821
        "FailureGroup", back_populates="run_stats"
    )
