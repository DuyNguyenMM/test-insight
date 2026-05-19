from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path


@dataclass
class ParsedAttachment:
    name: str
    file_path: str
    mime_type: str | None = None
    size_bytes: int | None = None


@dataclass
class ParsedLink:
    link_type: str  # issue | tms | custom
    url: str
    name: str | None = None


@dataclass
class ParsedCase:
    name: str
    status: str                          # PASS | FAIL | SKIP | NOT_RUN
    duration_sec: float
    error_message: str | None = None
    stack_trace: str | None = None       # last N failed keyword names + messages
    tags: list[str] = field(default_factory=list)
    severity: str | None = None          # blocker | critical | normal | minor | trivial
    parameters: dict = field(default_factory=dict)
    attachments: list[ParsedAttachment] = field(default_factory=list)
    links: list[ParsedLink] = field(default_factory=list)


@dataclass
class ParsedSuite:
    name: str
    full_path: str                        # e.g. "Regression.Payment.Checkout"
    depth: int
    duration_sec: float
    cases: list[ParsedCase] = field(default_factory=list)

    @property
    def total(self) -> int:
        return len(self.cases)

    @property
    def passed(self) -> int:
        return sum(1 for c in self.cases if c.status == "PASS")

    @property
    def failed(self) -> int:
        return sum(1 for c in self.cases if c.status == "FAIL")

    @property
    def skipped(self) -> int:
        # Robot Framework reports explicit skips as SKIP and never-executed as NOT RUN;
        # both are non-pass outcomes and must sum with passed + failed to equal total.
        return sum(1 for c in self.cases if c.status in ("SKIP", "NOT_RUN"))


@dataclass
class ParsedRun:
    generated_at: datetime
    suites: list[ParsedSuite] = field(default_factory=list)
    report_format: str = "robot"

    @property
    def total(self) -> int:
        return sum(s.total for s in self.suites)

    @property
    def passed(self) -> int:
        return sum(s.passed for s in self.suites)

    @property
    def failed(self) -> int:
        return sum(s.failed for s in self.suites)

    @property
    def skipped(self) -> int:
        return sum(s.skipped for s in self.suites)

    @property
    def duration_sec(self) -> float:
        return sum(s.duration_sec for s in self.suites)

    def all_cases(self) -> list[tuple[ParsedSuite, ParsedCase]]:
        return [(suite, case) for suite in self.suites for case in suite.cases]


class ParseError(Exception):
    pass


class BaseParser(ABC):
    @abstractmethod
    def parse(self, file_path: Path) -> ParsedRun:
        """Parse a report file and return a normalized ParsedRun."""
        ...

    @staticmethod
    def get_parser_for_format(fmt: str) -> "BaseParser":
        from app.services.parsers.robot_parser import RobotParser
        from app.services.parsers.allure_parser import AllureParser

        parsers = {
            "robot": RobotParser(),
            "allure": AllureParser(),
        }
        if fmt not in parsers:
            raise ParseError(f"Unsupported report format: {fmt!r}")
        return parsers[fmt]
