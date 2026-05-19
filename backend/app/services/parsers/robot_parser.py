from datetime import datetime
from pathlib import Path

from app.services.parsers.base import BaseParser, ParsedCase, ParsedRun, ParsedSuite, ParseError

try:
    from robot.api import ResultVisitor as _ResultVisitor
except ImportError:
    _ResultVisitor = object  # type: ignore[assignment,misc]

MAX_STACK_KEYWORDS = 5


class RobotParser(BaseParser):
    """
    Parses Robot Framework output.xml using robot.api (robot.api.ExecutionResult).
    Collects leaf suites (suites that contain test cases directly).
    For failed tests, extracts the deepest failing keyword chain as stack_trace.

    Compatible with Robot Framework 5, 6, and 7.
    """

    def parse(self, file_path: Path) -> ParsedRun:
        try:
            from robot.api import ExecutionResult
        except ImportError as e:
            raise ParseError("robotframework package is not installed") from e

        if not file_path.exists():
            raise ParseError(f"File not found: {file_path}")

        try:
            result = ExecutionResult(str(file_path))
            collector = _SuiteCollector()
            # suite.visit (not result.visit) skips statistics/errors; collector skips
            # per-keyword traversal to avoid RF bugs and huge XML cost.
            result.suite.visit(collector)
        except Exception as e:
            raise ParseError(f"Failed to parse {file_path.name}: {e}") from e

        generated_at = _parse_timestamp(result.suite)

        return ParsedRun(
            generated_at=generated_at,
            suites=collector.suites,
            report_format="robot",
        )


def _parse_timestamp(suite) -> datetime:
    """
    Extract suite start time.  RF 7 exposes start_time as a datetime object;
    RF 4/5/6 use a starttime string like '20240101 12:00:00.000'.
    """
    # RF 7+: datetime object
    t = getattr(suite, "start_time", None)
    if isinstance(t, datetime):
        return t.replace(tzinfo=None)  # store as naive UTC

    # RF 4/5/6: string '20240101 12:00:00.000'
    ts = getattr(suite, "starttime", None)
    if ts:
        for fmt in ("%Y%m%d %H:%M:%S.%f", "%Y%m%d %H:%M:%S"):
            try:
                return datetime.strptime(ts, fmt)
            except ValueError:
                continue

    return datetime.utcnow()


def _robot_result_case_status(test) -> str:
    """Map Robot result TestCase status to stored values PASS | FAIL | SKIP | NOT_RUN.

    Prefer the explicit ``status`` string from output.xml. Robot's boolean helpers are a
    fallback (note: ``test.not_run`` on result TestCase is overridden and must not be used).
    """
    st = getattr(test, "status", None)
    if st is not None:
        raw = str(st).strip().upper().replace(" ", "_")
        if raw in ("PASS", "PASSED"):
            return "PASS"
        if raw in ("FAIL", "FAILED"):
            return "FAIL"
        if raw in ("SKIP", "SKIPPED"):
            return "SKIP"
        if raw in ("NOT_RUN", "NOTRUN"):
            return "NOT_RUN"
        if raw == "NOT_SET":
            return "NOT_RUN"
        if raw:
            return raw[:20]
    if getattr(test, "passed", False):
        return "PASS"
    if getattr(test, "failed", False):
        return "FAIL"
    if getattr(test, "skipped", False):
        return "SKIP"
    return "FAIL"


def _elapsed_sec(item) -> float:
    """
    Calculate duration in seconds from a suite or test item.
    Handles both RF 7 (datetime objects) and RF 4/5/6 (strings).
    """
    # RF 7+: elapsed_time is a timedelta
    elapsed = getattr(item, "elapsed_time", None)
    if elapsed is not None:
        try:
            return max(elapsed.total_seconds(), 0.0)
        except AttributeError:
            pass

    # RF 4/5/6: parse start/end strings
    start = getattr(item, "starttime", None)
    end = getattr(item, "endtime", None)
    if start and end:
        fmt = "%Y%m%d %H:%M:%S.%f"
        try:
            s = datetime.strptime(start, fmt)
            e = datetime.strptime(end, fmt)
            return max((e - s).total_seconds(), 0.0)
        except Exception:
            pass

    return 0.0


class _SuiteCollector(_ResultVisitor):
    """
    Walks only the suite/test hierarchy — not keywords inside tests.

    Default ResultVisitor/SuiteVisitor traverses every keyword/message in every test.
    On large output.xml files that can hit Robot Framework bugs (e.g. ``NoneType += int``
    inside statistics/elapsed aggregation) and is unnecessarily slow. We only need each
    test's attributes and ``test.body`` (still populated from XML) for failure stacks.
    """

    def __init__(self):
        self.suites: list[ParsedSuite] = []
        self._path_stack: list[str] = []

    def visit_test(self, test):
        """Skip setup/body/teardown visitor traversal; XML model already holds body."""
        return

    def visit_keyword(self, keyword):
        """Skip suite/test setup & teardown keyword trees (same rationale as visit_test)."""
        return

    def start_suite(self, suite) -> None:
        self._path_stack.append(suite.name)

    def end_suite(self, suite) -> None:
        tests = list(suite.tests)
        if tests:
            full_path = ".".join(self._path_stack)
            cases = [self._parse_test(t) for t in tests]
            self.suites.append(
                ParsedSuite(
                    name=suite.name,
                    full_path=full_path,
                    depth=len(self._path_stack) - 1,
                    duration_sec=_elapsed_sec(suite),
                    cases=cases,
                )
            )
        self._path_stack.pop()

    def _parse_test(self, test) -> ParsedCase:
        # RF 6/7 StatusMixin: PASS | FAIL | SKIP | NOT RUN | NOT SET — use booleans when available.
        status = _robot_result_case_status(test)
        msg = (getattr(test, "message", None) or "").strip() or None
        error_message: str | None = None
        stack_trace: str | None = None

        if status == "FAIL":
            error_message = msg
            stack_trace = self._extract_stack(test)
        elif status in ("SKIP", "NOT_RUN"):
            error_message = msg  # skip / not-run reason for UI

        tags = [str(t) for t in test.tags]
        severity = self._extract_severity_tag(tags)

        return ParsedCase(
            name=test.name,
            status=status,
            duration_sec=_elapsed_sec(test),
            error_message=error_message,
            stack_trace=stack_trace,
            tags=tags,
            severity=severity,
        )

    def _extract_stack(self, test) -> str | None:
        failed_kws: list[str] = []
        self._walk_keywords(test.body, failed_kws)
        if not failed_kws:
            return None
        return "\n".join(failed_kws[-MAX_STACK_KEYWORDS:])

    def _walk_keywords(self, items, collected: list[str]) -> None:
        for item in items:
            status = getattr(item, "status", None)
            if status is not None and str(status).upper() == "FAIL":
                if hasattr(item, "body"):
                    self._walk_keywords(item.body, collected)
                msg = self._last_fail_message(item)
                collected.append(f"KW: {getattr(item, 'name', str(item))}\n  MSG: {msg}")

    @staticmethod
    def _last_fail_message(kw) -> str:
        messages = getattr(kw, "messages", None)
        if not messages:
            return ""
        fail_msgs = [m.message for m in messages if m.level in ("FAIL", "ERROR")]
        return fail_msgs[-1] if fail_msgs else ""

    @staticmethod
    def _extract_severity_tag(tags: list[str]) -> str | None:
        severity_values = {"blocker", "critical", "normal", "minor", "trivial"}
        for tag in tags:
            if tag.lower() in severity_values:
                return tag.lower()
        return None
