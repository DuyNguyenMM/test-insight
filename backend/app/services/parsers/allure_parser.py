import json
from datetime import datetime
from pathlib import Path

from app.services.parsers.base import (
    BaseParser,
    ParsedAttachment,
    ParsedCase,
    ParsedLink,
    ParsedRun,
    ParsedSuite,
    ParseError,
)


class AllureParser(BaseParser):
    """
    Parses an Allure report directory (containing *-result.json files).
    Supports: labels (suite/parentSuite/subSuite), severity, parameters, links.

    Identity hash uses: lower(full_path) + '::' + lower(test_name) + sorted(param_key=param_value)
    so parameterized test iterations are treated as distinct identities.
    """

    def parse(self, file_path: Path) -> ParsedRun:
        # file_path may point to either a directory of JSONs or a single JSON
        if file_path.is_dir():
            # Recursive: CI sometimes nests files under subfolders of allure-results/
            result_files = sorted(file_path.glob("**/*-result.json"))
        elif file_path.suffix == ".json":
            result_files = [file_path]
        else:
            raise ParseError(f"Allure parser expects a directory or *-result.json, got: {file_path}")

        if not result_files:
            raise ParseError(f"No Allure *-result.json files found under: {file_path}")

        suites_map: dict[str, ParsedSuite] = {}
        generated_at = datetime.utcnow()

        for rf in result_files:
            try:
                raw = rf.read_text(encoding="utf-8")
                data = json.loads(raw)
            except Exception as e:
                raise ParseError(f"Failed to parse {rf.name}: {e}") from e

            if not isinstance(data, dict):
                raise ParseError(f"Expected JSON object in {rf.name}, got {type(data).__name__}")

            case = self._parse_result(data)
            suite_path = self._extract_suite_path(data)
            depth = max(0, suite_path.count("."))

            if suite_path not in suites_map:
                suites_map[suite_path] = ParsedSuite(
                    name=suite_path.split(".")[-1],
                    full_path=suite_path,
                    depth=depth,
                    duration_sec=0.0,
                )
            suites_map[suite_path].cases.append(case)
            suites_map[suite_path].duration_sec += float(case.duration_sec or 0.0)

        return ParsedRun(
            generated_at=generated_at,
            suites=list(suites_map.values()),
            report_format="allure",
        )

    def _parse_result(self, data: dict) -> ParsedCase:
        status_raw = (data.get("status") or "").strip().lower()
        # Allure: unknown = not executed; broken = execution error (treat as FAIL like failed)
        status_map = {
            "passed": "PASS",
            "failed": "FAIL",
            "broken": "FAIL",
            "skipped": "SKIP",
            "unknown": "NOT_RUN",
        }
        status = status_map.get(status_raw, "NOT_RUN")

        start = data.get("start") or 0
        stop = data.get("stop") or 0
        try:
            start_n = int(start) if start else 0
            stop_n = int(stop) if stop else 0
        except (TypeError, ValueError):
            start_n, stop_n = 0, 0
        duration_sec = max((stop_n - start_n) / 1000.0, 0.0) if stop_n and start_n else 0.0

        error_message: str | None = None
        stack_trace: str | None = None
        if status == "FAIL":
            sd = data.get("statusDetails")
            if isinstance(sd, dict):
                error_message = sd.get("message")
                stack_trace = sd.get("trace")
            elif sd is not None:
                error_message = str(sd)

        labels_raw = data.get("labels")
        if not isinstance(labels_raw, list):
            labels_raw = []

        tags: list[str] = []
        severity: str | None = None
        for lbl in labels_raw:
            if not isinstance(lbl, dict):
                continue
            name = lbl.get("name")
            if not name:
                continue
            val = lbl.get("value")
            if name == "tag" and val is not None:
                tags.append(str(val))
            if name == "severity" and val is not None:
                severity = str(val)

        parameters: dict[str, str] = {}
        params_raw = data.get("parameters")
        if isinstance(params_raw, list):
            for p in params_raw:
                if not isinstance(p, dict):
                    continue
                pn = p.get("name")
                if pn is None:
                    continue
                pv = p.get("value")
                parameters[str(pn)] = "" if pv is None else str(pv)

        attachments: list[ParsedAttachment] = []
        att_raw = data.get("attachments")
        if isinstance(att_raw, list):
            for a in att_raw:
                if not isinstance(a, dict):
                    continue
                attachments.append(
                    ParsedAttachment(
                        name=str(a.get("name", "")),
                        file_path=str(a.get("source", "")),
                        mime_type=a.get("type") if isinstance(a.get("type"), str) else None,
                    )
                )

        links: list[ParsedLink] = []
        links_raw = data.get("links")
        if isinstance(links_raw, list):
            for lnk in links_raw:
                if not isinstance(lnk, dict):
                    continue
                links.append(
                    ParsedLink(
                        link_type=str(lnk.get("type", "custom")),
                        url=str(lnk.get("url", "")),
                        name=lnk.get("name") if isinstance(lnk.get("name"), str) else None,
                    )
                )

        return ParsedCase(
            name=str(data.get("name") or "unknown"),
            status=status,
            duration_sec=duration_sec,
            error_message=error_message,
            stack_trace=stack_trace,
            tags=tags,
            severity=severity,
            parameters=parameters,
            attachments=attachments,
            links=links,
        )

    @staticmethod
    def _extract_suite_path(data: dict) -> str:
        labels_raw = data.get("labels")
        if not isinstance(labels_raw, list):
            labels_raw = []
        labels: dict[str, str] = {}
        for lbl in labels_raw:
            if isinstance(lbl, dict) and lbl.get("name"):
                v = lbl.get("value")
                labels[str(lbl["name"])] = "" if v is None else str(v)

        parts = [
            labels.get("parentSuite"),
            labels.get("suite"),
            labels.get("subSuite"),
        ]
        path = ".".join(p for p in parts if p)
        if path:
            return path

        fn = data.get("fullName")
        if isinstance(fn, str) and fn.strip():
            # e.g. "com.foo.tests.LoginTest#shouldLogin" → dotted path
            return fn.strip().replace("#", ".").replace("/", ".")

        feat = labels.get("feature")
        if feat:
            return feat

        return "Unknown Suite"
