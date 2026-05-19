import hashlib
import json
import re


_STRIP_PATTERNS = [
    re.compile(r"\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?\b"),  # timestamps
    re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I),   # UUIDs
    re.compile(r"\bline\s+\d+\b", re.I),                                                        # "line 42"
    re.compile(r"\bcolumn\s+\d+\b", re.I),
    re.compile(r"'[^']{36,}'"),                                                                  # long quoted strings
    re.compile(r'"[^"]{36,}"'),
    re.compile(r"\b0x[0-9a-fA-F]+\b"),                                                          # hex addresses
    re.compile(r"\b\d{5,}\b"),                                                                   # large numbers (IDs)
]

_FILE_PATH_PATTERN = re.compile(r"([/\\][^\s/\\]+)+\.[a-z]{2,4}", re.I)
_WHITESPACE = re.compile(r"\s+")


def normalize_error(message: str) -> str:
    """
    Strip dynamic parts (timestamps, IDs, line numbers, paths) from an error message
    so that two instances of the same error produce the same signature even if they
    differ only in dynamic values.
    """
    text = message.lower()

    for pattern in _STRIP_PATTERNS:
        text = pattern.sub(" <val> ", text)

    # Keep only the filename, not the full path
    def keep_filename(m: re.Match) -> str:
        path = m.group(0)
        return path.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]

    text = _FILE_PATH_PATTERN.sub(keep_filename, text)
    text = _WHITESPACE.sub(" ", text).strip()
    return text


def compute_fingerprint(error_message: str, stack_trace: str | None) -> str:
    """
    Compute a stable 64-character SHA-256 fingerprint for a failure.

    Temporary grouping strategy: fingerprint by normalized error message only.
    This intentionally collapses failures with the same reason into one group
    even if stack traces differ slightly between tests/suites.
    """
    normalized = normalize_error(error_message)
    # stack_trace intentionally ignored in temporary grouping mode
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def compute_identity_hash(suite_full_path: str, test_name: str, parameters: dict | None = None) -> str:
    """
    Stable hash identifying a specific test case across runs.
    For parameterized tests (Allure), includes sorted parameter pairs.
    Non-string parameter values are serialized deterministically.
    """
    base = f"{suite_full_path.lower()}::{test_name.lower()}"
    if parameters:
        parts: list[str] = []
        for k, v in sorted(parameters.items()):
            if isinstance(v, str):
                vs = v
            elif isinstance(v, (dict, list)):
                vs = json.dumps(v, sort_keys=True, separators=(",", ":"))
            else:
                vs = str(v)
            parts.append(f"{k}={vs}")
        param_str = "&".join(parts)
        base = f"{base}::{param_str}"
    return hashlib.sha256(base.encode("utf-8")).hexdigest()
