# Import all models here so SQLAlchemy/Alembic can discover them via Base.metadata
from app.models.base import Base  # noqa: F401
from app.models.user import User  # noqa: F401
from app.models.project import Project, ProjectMember  # noqa: F401
from app.models.test_run import TestRun  # noqa: F401
from app.models.test_suite import TestSuite  # noqa: F401
from app.models.failure_group import FailureGroup  # noqa: F401
from app.models.test_case_identity import TestCaseIdentity  # noqa: F401
from app.models.test_case import TestCase  # noqa: F401
from app.models.run_failure_stat import RunFailureStat  # noqa: F401
from app.models.suite_priority import SuitePriority  # noqa: F401
from app.models.tag import Tag, FailureGroupTag, FailureGroupTicket, FailureGroupComment  # noqa: F401
from app.models.audit_log import AuditLog  # noqa: F401
from app.models.test_case_attachment import TestCaseAttachment, TestCaseLink  # noqa: F401
from app.models.manual_case_folder import ManualCaseFolder, ManualTestCase  # noqa: F401
