# Test Insight — Domain Knowledge

Domain vocabulary and testing concepts the codebase and UX assume. Use when naming APIs, UI labels, filters, and analytics.

## Users and Context

- **Primary persona**: QA / test automation engineer running large **regression** or **CI** suites.
- **Trigger**: A pipeline finishes or a tester **uploads** `output.xml` (or equivalent) locally.
- **Pain**: Too many **failed test cases** to read one-by-one; many failures share **one root cause** (deploy bug, env outage, bad locator, flaky timing).

## Report Formats

- **Robot Framework**: `output.xml` (hierarchical: suite → test → keyword → message / status). Primary ingestion path.
- **Allure**: JSON/results directory — treated as a **second-class citizen** in product planning until parser parity exists; schema uses generic parsed-run structures where possible.

## Test Execution Artifacts

- **Test run**: One execution snapshot — counts (total / passed / failed / skipped), duration, branch, environment, git metadata when available.
- **Test case (instance)**: One row in a run: name, suite path, status, duration, error message, stack trace, tags, optional parameters.
- **Failure**: A test case with status FAIL (or equivalent) in that run.

## Failure Grouping (Core Domain)

- **Fingerprint / signature**: Hash or normalized key from **error message + stack** (and optionally keywords) so “same bug” collapses into one group.
- **Failure group**: Aggregate of many cases with the same signature. Shown in UI with **sample message**, **count**, **priority**, **classification**, optional **AI summary** and **fix suggestion**.
- **Cross-run identity**: A **test case identity** (stable id per logical test) supports questions like: *Did this test fail before? Is the failure the same reason as last time?*

## Classifications (Typical Taxonomy)

Use consistent enums in API and UI:

| Classification | Meaning |
|----------------|---------|
| `app_bug` | Application under test is wrong |
| `test_bug` | Automation code / locator / assertion is wrong |
| `env_issue` | Infra, DB, network, staging instability |
| `flaky` | Intermittent / timing / DOM race |
| `data_issue` | Test data or account setup wrong |

Priorities (example): **P0**, **P1**, **P2**, **P3**, **Flaky** — often combined with suite criticality and recurrence for a **priority score**.

## Priority and Triage Logic (Conceptual)

Signals that influence priority (implementation may vary):

- **Occurrence count** in the run and across recent runs.
- **Suite priority** (checkout/payment vs. nice-to-have).
- **Recency** and **regression** (passed last run, fails now — “new” in group or case level).
- **Consistency** (same group every run vs. one-off spike).

## Scale Assumptions

- **Hundreds of failures per run** is normal; UI must **paginate**, **filter**, and **virtualize** where lists are long.
- **Many runs over time** — partitioning and indexes on time-scoped tables; materialized views for dashboards (see `SCHEMA.md`).

## Analytics Concepts

- **Pass rate trend** — time series per run or day.
- **New vs recurring failure groups** — distinguishes fresh regressions from chronic noise.
- **Flaky leaderboard** — tests that flip pass/fail across runs without a stable “one root cause” group.
- **Suite health** — pass rate heatmaps or rollups per suite over recent runs.

## Security and Multi-Tenancy (Domain)

- Users belong to **projects**; runs and groups are scoped to a project.
- Auth may be JWT-first today; **SSO/LDAP** is a future product requirement reflected in schema discussions.

## Language and UX Copy

- Prefer **“test run”** and **“failure group”** over vague “report” or “error bucket.”
- Prefer **“failed cases”** over “tests” when counting rows in a group (clarifies instance vs. identity).

## How to Use This File in Cursor

Import when: adding filters, enums, analytics, parser output mapping, or any user-facing explanation of failures and grouping.
