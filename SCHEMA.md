# Database Schema — Full Design

> Reviewed for: large data scale, LDAP/SSO, complex historical queries,
> multi-team isolation, audit trail, and flexible filtering.

---

## Problems With the Original Schema

| # | Problem | Impact |
|---|---|---|
| 1 | `hashed_password NOT NULL` on `users` | SSO/LDAP users cannot be created |
| 2 | No `auth_provider` or `external_id` field | Cannot support LDAP DN, OAuth `sub`, SAML `nameID` |
| 3 | No stable test case identity across runs | Cannot answer "was this case failing before?" |
| 4 | `test_cases` only links to `suite_id`, not `run_id` | Every history query requires an extra join |
| 5 | `tags TEXT[]` on `failure_groups` | GIN index helps but cannot store color, owner, metadata per tag |
| 6 | `failure_groups.occurrence_count` is a mutable counter | Can drift from reality; no single source of truth |
| 7 | No partition strategy on `test_cases` | At 1200 cases × 5 runs/day → 2M+ rows/year, full table scans |
| 8 | No `projects` / workspace isolation | Every team sees every other team's runs |
| 9 | No audit log | Cannot track who changed priority, who added a JIRA ticket |
| 10 | `jira_ticket VARCHAR(50)` on `failure_groups` | One group can relate to multiple tickets |
| 11 | No `resolved` lifecycle on `failure_groups` | No way to close a group and track when/who fixed it |
| 12 | No `prev_failure_group_id` on `test_cases` | Cannot detect "same failure, different root cause now" |
| 13 | `run_failure_stats` has no `is_new` flag | Cannot distinguish new failures from recurring ones |
| 14 | No materialized views for trend queries | Trend queries aggregate millions of rows on every request |
| 15 | No soft delete | Deleting a run destroys all historical context |

---

## New Core Concept: Test Case Identity

This is the most important addition to the schema.

**The problem:** A test called `"Login with valid credentials"` inside suite `"Regression.Login"` runs in every CI build. It may pass today, fail tomorrow, pass again. It is the *same test* — but in the current schema, every run creates an isolated row with no link to previous executions.

**The solution:** A `test_case_identities` table that assigns a stable UUID to each unique `(suite_full_path, test_name)` pair. Every `test_cases` row points to its identity. This enables:

```
Q: Was this case failing before?
   → count test_cases WHERE identity_id = X AND status = 'FAIL' AND run created_at < now

Q: Is the reason the same as last time?
   → compare failure_group_id of latest two FAIL rows for same identity_id

Q: How often does this test flake?
   → count PASS vs FAIL across all runs for this identity_id

Q: Show me all runs where "Login" suite regression started
   → group test_case_identities by suite, find first run where fail_count jumped
```

---

## Full Schema

### Group 1 — Identity & Access Management

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- USERS
-- Supports: local password, LDAP, Google OAuth, GitHub OAuth, SAML SSO
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE users (
    id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    username         VARCHAR(100) UNIQUE,                    -- may be NULL for SSO-only
    email            VARCHAR(255) UNIQUE NOT NULL,
    display_name     VARCHAR(255),
    avatar_url       TEXT,

    -- Auth fields
    hashed_password  TEXT,                                   -- NULL for SSO/LDAP users
    auth_provider    VARCHAR(30)  NOT NULL DEFAULT 'local',  -- local | ldap | google | github | saml
    external_id      TEXT,                                   -- LDAP DN | OAuth sub | SAML nameID
    provider_data    JSONB        NOT NULL DEFAULT '{}',     -- {groups, department, teams, ...}

    -- Access control
    role             VARCHAR(20)  NOT NULL DEFAULT 'viewer', -- superadmin | admin | editor | viewer
    is_active        BOOLEAN      NOT NULL DEFAULT TRUE,

    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_login_at    TIMESTAMPTZ,

    CONSTRAINT uq_provider_external UNIQUE (auth_provider, external_id)
);

-- LDAP example row:
-- auth_provider = 'ldap'
-- external_id   = 'cn=john.doe,ou=users,dc=company,dc=com'
-- provider_data = '{"groups": ["qa-team", "devops"], "department": "Engineering"}'

-- Google OAuth example row:
-- auth_provider = 'google'
-- external_id   = '1234567890'   (OAuth sub claim)
-- provider_data = '{"hd": "company.com"}'   (hosted domain)
```

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- PROJECTS
-- Isolate data per team. Each project has its own runs, suites, failure groups.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE projects (
    id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    name         VARCHAR(255) UNIQUE NOT NULL,
    slug         VARCHAR(100) UNIQUE NOT NULL,  -- URL-safe, e.g. "payment-team"
    description  TEXT,
    created_by   UUID         REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    is_archived  BOOLEAN      NOT NULL DEFAULT FALSE
);

CREATE TABLE project_members (
    project_id  UUID        REFERENCES projects(id) ON DELETE CASCADE,
    user_id     UUID        REFERENCES users(id)    ON DELETE CASCADE,
    role        VARCHAR(20) NOT NULL DEFAULT 'viewer',  -- owner | editor | viewer
    joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (project_id, user_id)
);
```

---

### Group 2 — Test Runs

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- TEST RUNS
-- One row = one output.xml file from one CI/CD execution or manual upload.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE test_runs (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id      UUID         NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    uploaded_by     UUID         REFERENCES users(id) ON DELETE SET NULL,

    -- Identity & context
    name            VARCHAR(255),                            -- "Regression #412"
    branch          VARCHAR(255),
    environment     VARCHAR(100),                            -- staging | prod | dev
    triggered_by    VARCHAR(255),                            -- "github-actions/push" or username
    ci_run_id       VARCHAR(255),                            -- external CI job ID for dedup
    git_commit      VARCHAR(40),                             -- full SHA
    metadata        JSONB        NOT NULL DEFAULT '{}',      -- arbitrary CI metadata

    -- Processing state
    status          VARCHAR(20)  NOT NULL DEFAULT 'pending', -- pending | processing | done | failed
    error_detail    TEXT,                                    -- parse error message if status=failed
    progress_pct    SMALLINT     NOT NULL DEFAULT 0,

    -- Aggregated stats (denormalized for fast list queries)
    total           INT,
    passed          INT,
    failed          INT,
    skipped         INT,
    duration_sec    DOUBLE PRECISION,

    -- File storage
    file_path       TEXT,                                    -- /uploads/{id}/output.xml
    file_size_bytes BIGINT,
    file_checksum   VARCHAR(64),                             -- SHA-256 for dedup check

    -- Soft delete
    deleted_at      TIMESTAMPTZ,

    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_ci_run UNIQUE (project_id, ci_run_id)     -- prevent duplicate CI uploads
);
```

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- TEST SUITES
-- Represents one suite node (leaf) from the Robot Framework suite tree.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE test_suites (
    id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id       UUID         NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,

    name         VARCHAR(500) NOT NULL,
    full_path    TEXT         NOT NULL,           -- "Regression.Payment.Checkout"
    depth        SMALLINT     NOT NULL DEFAULT 0, -- nesting level

    duration_sec DOUBLE PRECISION,
    total        INT          NOT NULL DEFAULT 0,
    passed       INT          NOT NULL DEFAULT 0,
    failed       INT          NOT NULL DEFAULT 0,
    skipped      INT          NOT NULL DEFAULT 0
);
```

---

### Group 3 — Test Case Identity (The Key Addition)

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- TEST CASE IDENTITIES
-- A stable record representing one unique test case across ALL runs.
-- Created once, never deleted. Accumulates statistics over time.
--
-- identity_hash = SHA-256( lower(suite_full_path) + '::' + lower(test_name) )
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE test_case_identities (
    id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id       UUID         NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    identity_hash    VARCHAR(64)  NOT NULL,
    suite_full_path  TEXT         NOT NULL,        -- "Regression.Payment.Checkout"
    test_name        VARCHAR(500) NOT NULL,

    -- Cumulative stats (updated on every run ingest)
    total_runs       INT          NOT NULL DEFAULT 0,
    total_failures   INT          NOT NULL DEFAULT 0,
    total_passes     INT          NOT NULL DEFAULT 0,
    total_skips      INT          NOT NULL DEFAULT 0,

    -- Computed flakiness: FAIL runs / total runs (only if total_runs >= 3)
    flakiness_score  DOUBLE PRECISION,             -- 0.0 = always pass, 1.0 = always fail

    -- Snapshot of latest state
    last_status      VARCHAR(20),                  -- PASS | FAIL | SKIP
    last_run_id      UUID         REFERENCES test_runs(id) ON DELETE SET NULL,
    last_failure_group_id UUID,                    -- populated if last_status = FAIL

    first_seen_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_seen_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_identity UNIQUE (project_id, identity_hash)
);
```

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- TEST CASES
-- One row = one test case execution within one run.
-- Partitioned by created_at for scale.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE test_cases (
    id                       UUID         NOT NULL DEFAULT gen_random_uuid(),
    run_id                   UUID         NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
    suite_id                 UUID         NOT NULL REFERENCES test_suites(id) ON DELETE CASCADE,
    test_case_identity_id    UUID         NOT NULL REFERENCES test_case_identities(id),

    name                     VARCHAR(500) NOT NULL,
    status                   VARCHAR(20)  NOT NULL,   -- PASS | FAIL | SKIP
    duration_sec             DOUBLE PRECISION,

    -- Failure detail (NULL if status != FAIL)
    error_message            TEXT,
    stack_trace              TEXT,
    failure_group_id         UUID,                    -- FK added after failure_groups is created

    -- Historical context (computed at ingest time, stored for fast queries)
    is_new_failure           BOOLEAN,                 -- TRUE if identity never failed before this run
    prev_status              VARCHAR(20),             -- status in the immediately preceding run
    prev_failure_group_id    UUID,                    -- failure group in previous run (if FAIL)
    same_reason_as_before    BOOLEAN,                 -- failure_group_id == prev_failure_group_id

    -- Robot Framework metadata
    rf_tags                  TEXT[]       NOT NULL DEFAULT '{}',

    created_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    PRIMARY KEY (id, created_at)                      -- composite PK required for partitioning

) PARTITION BY RANGE (created_at);

-- Quarterly partitions (pre-create, add via pg_partman in production)
CREATE TABLE test_cases_2025_q1 PARTITION OF test_cases
    FOR VALUES FROM ('2025-01-01') TO ('2025-04-01');
CREATE TABLE test_cases_2025_q2 PARTITION OF test_cases
    FOR VALUES FROM ('2025-04-01') TO ('2025-07-01');
CREATE TABLE test_cases_2025_q3 PARTITION OF test_cases
    FOR VALUES FROM ('2025-07-01') TO ('2025-10-01');
CREATE TABLE test_cases_2025_q4 PARTITION OF test_cases
    FOR VALUES FROM ('2025-10-01') TO ('2026-01-01');
CREATE TABLE test_cases_2026_q1 PARTITION OF test_cases
    FOR VALUES FROM ('2026-01-01') TO ('2026-04-01');
-- Default catch-all partition
CREATE TABLE test_cases_default  PARTITION OF test_cases DEFAULT;
```

---

### Group 4 — Failure Groups

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- FAILURE GROUPS
-- A cluster of test cases that share the same root cause (same error signature).
-- A group is global: shared across all runs in a project.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE failure_groups (
    id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id       UUID         NOT NULL REFERENCES projects(id) ON DELETE CASCADE,

    -- Fingerprint
    signature_hash   VARCHAR(64)  NOT NULL,
    sample_message   TEXT         NOT NULL,    -- representative error message
    sample_stack     TEXT,                     -- representative stack trace

    -- AI analysis
    classification   VARCHAR(50),              -- app_bug | test_bug | env_issue | flaky | data_issue | unknown
    ai_summary       TEXT,                     -- GPT plain-English root cause
    fix_suggestion   TEXT,                     -- GPT fix direction
    ai_analyzed_at   TIMESTAMPTZ,
    embedding        VECTOR(1536),             -- pgvector for semantic similarity

    -- Priority
    priority         VARCHAR(10)  NOT NULL DEFAULT 'P3',  -- P0 | P1 | P2 | P3 | Flaky
    priority_score   DOUBLE PRECISION NOT NULL DEFAULT 0,
    priority_override BOOLEAN     NOT NULL DEFAULT FALSE,  -- TRUE = analyst manually set priority

    -- Lifecycle
    status           VARCHAR(20)  NOT NULL DEFAULT 'open',  -- open | investigating | resolved | wont_fix
    resolved_at      TIMESTAMPTZ,
    resolved_by      UUID         REFERENCES users(id) ON DELETE SET NULL,
    resolution_note  TEXT,

    -- Analyst notes
    notes            TEXT,

    -- Tracking
    first_seen_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_seen_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    first_seen_run_id UUID        REFERENCES test_runs(id) ON DELETE SET NULL,
    last_seen_run_id  UUID        REFERENCES test_runs(id) ON DELETE SET NULL,

    -- Denormalized counters (refreshed by ingest task and periodic job)
    total_occurrences INT         NOT NULL DEFAULT 0,   -- total test_cases pointing here
    affected_runs_count INT       NOT NULL DEFAULT 0,   -- distinct runs this appeared in
    affected_suites_count INT     NOT NULL DEFAULT 0,   -- distinct suites this appeared in

    -- Merge tracking (when two groups are manually merged)
    merged_into      UUID         REFERENCES failure_groups(id) ON DELETE SET NULL,

    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_group_signature UNIQUE (project_id, signature_hash)
);
```

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- FAILURE GROUP TAGS
-- Normalized analyst tags (e.g. "known-infra", "waiting-for-dev", "flaky-env")
-- Separate from RF test tags which are stored as TEXT[] on test_cases.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE tags (
    id         UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID         NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name       VARCHAR(100) NOT NULL,
    color      VARCHAR(7)   NOT NULL DEFAULT '#6b7280',   -- hex
    CONSTRAINT uq_tag_name UNIQUE (project_id, name)
);

CREATE TABLE failure_group_tags (
    failure_group_id UUID NOT NULL REFERENCES failure_groups(id) ON DELETE CASCADE,
    tag_id           UUID NOT NULL REFERENCES tags(id)           ON DELETE CASCADE,
    added_by         UUID REFERENCES users(id) ON DELETE SET NULL,
    added_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (failure_group_id, tag_id)
);
```

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- JIRA TICKETS
-- A group can have multiple tickets (bug + sub-task + epic link, etc.)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE failure_group_tickets (
    id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    failure_group_id UUID         NOT NULL REFERENCES failure_groups(id) ON DELETE CASCADE,
    ticket_key       VARCHAR(50)  NOT NULL,    -- "PROJ-1234"
    ticket_url       TEXT,
    ticket_type      VARCHAR(30)  DEFAULT 'bug',  -- bug | task | epic | subtask
    added_by         UUID         REFERENCES users(id) ON DELETE SET NULL,
    added_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
```

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- FAILURE GROUP COMMENTS
-- Threaded analyst discussion per group (like a GitHub issue comment thread)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE failure_group_comments (
    id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    failure_group_id UUID         NOT NULL REFERENCES failure_groups(id) ON DELETE CASCADE,
    author_id        UUID         REFERENCES users(id) ON DELETE SET NULL,
    body             TEXT         NOT NULL,
    edited_at        TIMESTAMPTZ,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
```

---

### Group 5 — Aggregation & Trend Tables

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- RUN FAILURE STATS
-- Pre-aggregated: which failure groups appeared in which run, how many times.
-- Powers the trend charts without scanning test_cases.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE run_failure_stats (
    id               UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id           UUID    NOT NULL REFERENCES test_runs(id)       ON DELETE CASCADE,
    failure_group_id UUID    NOT NULL REFERENCES failure_groups(id)  ON DELETE CASCADE,
    count            INT     NOT NULL DEFAULT 0,
    is_new           BOOLEAN NOT NULL DEFAULT FALSE,   -- first time this group appeared in project
    CONSTRAINT uq_run_group UNIQUE (run_id, failure_group_id)
);
```

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- SUITE PRIORITIES
-- Analyst-defined priority for each suite (used in priority scoring formula).
-- Matched by suite full_path, not by name, to avoid ambiguity.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE suite_priorities (
    id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id     UUID         NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    suite_full_path TEXT        NOT NULL,
    priority       VARCHAR(10)  NOT NULL DEFAULT 'P2',  -- P0 | P1 | P2
    owner_user_id  UUID         REFERENCES users(id) ON DELETE SET NULL,
    notes          TEXT,
    updated_by     UUID         REFERENCES users(id) ON DELETE SET NULL,
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_suite_path UNIQUE (project_id, suite_full_path)
);
```

---

### Group 6 — Audit Trail

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- AUDIT LOGS
-- Immutable record of every significant user action.
-- Never updated, never deleted.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE audit_logs (
    id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id   UUID         REFERENCES projects(id) ON DELETE SET NULL,
    user_id      UUID         REFERENCES users(id)    ON DELETE SET NULL,
    entity_type  VARCHAR(50)  NOT NULL,   -- failure_group | test_run | suite_priority | user | tag
    entity_id    UUID,
    action       VARCHAR(50)  NOT NULL,   -- update_priority | add_tag | add_note | resolve | reopen | merge | delete
    old_value    JSONB,
    new_value    JSONB,
    ip_address   INET,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
-- No UPDATE, no DELETE ever on this table.
-- Partition by year if volume becomes large.
```

---

## Index Strategy

```sql
-- ─── test_runs ────────────────────────────────────────────────────────────────
CREATE INDEX idx_runs_project_status    ON test_runs (project_id, status);
CREATE INDEX idx_runs_project_created   ON test_runs (project_id, created_at DESC);
CREATE INDEX idx_runs_branch_env        ON test_runs (project_id, branch, environment);
CREATE INDEX idx_runs_file_checksum     ON test_runs (file_checksum)  WHERE deleted_at IS NULL;

-- ─── test_suites ──────────────────────────────────────────────────────────────
CREATE INDEX idx_suites_run_id          ON test_suites (run_id);
CREATE INDEX idx_suites_full_path       ON test_suites (run_id, full_path);

-- ─── test_case_identities ─────────────────────────────────────────────────────
CREATE UNIQUE INDEX idx_identity_hash   ON test_case_identities (project_id, identity_hash);
CREATE INDEX idx_identity_suite         ON test_case_identities (project_id, suite_full_path);
CREATE INDEX idx_identity_flakiness     ON test_case_identities (project_id, flakiness_score DESC)
    WHERE flakiness_score IS NOT NULL;

-- ─── test_cases (applied to all partitions) ───────────────────────────────────
CREATE INDEX idx_cases_run_status       ON test_cases (run_id, status);
CREATE INDEX idx_cases_identity_created ON test_cases (test_case_identity_id, created_at DESC);
CREATE INDEX idx_cases_group            ON test_cases (failure_group_id)
    WHERE failure_group_id IS NOT NULL;
CREATE INDEX idx_cases_new_failure      ON test_cases (run_id)
    WHERE is_new_failure = TRUE;           -- fast "new failures in this run" query
CREATE INDEX idx_cases_rf_tags          ON test_cases USING GIN (rf_tags);

-- ─── failure_groups ───────────────────────────────────────────────────────────
CREATE INDEX idx_groups_project_priority ON failure_groups (project_id, priority, priority_score DESC);
CREATE INDEX idx_groups_project_status   ON failure_groups (project_id, status);
CREATE INDEX idx_groups_last_seen        ON failure_groups (project_id, last_seen_at DESC);
CREATE INDEX idx_groups_embedding        ON failure_groups USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 100);                    -- pgvector ANN index

-- ─── run_failure_stats ────────────────────────────────────────────────────────
CREATE INDEX idx_rfs_run_id              ON run_failure_stats (run_id);
CREATE INDEX idx_rfs_group_run           ON run_failure_stats (failure_group_id, run_id);
CREATE INDEX idx_rfs_new_failures        ON run_failure_stats (run_id) WHERE is_new = TRUE;

-- ─── audit_logs ───────────────────────────────────────────────────────────────
CREATE INDEX idx_audit_entity           ON audit_logs (entity_type, entity_id);
CREATE INDEX idx_audit_user_created     ON audit_logs (user_id, created_at DESC);
```

---

## Materialized Views (Pre-aggregated for Dashboard Speed)

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- Flakiness scores per test case identity
-- Refresh: after every run ingest completes
-- ─────────────────────────────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW mv_flakiness AS
SELECT
    tci.id,
    tci.project_id,
    tci.suite_full_path,
    tci.test_name,
    tci.total_runs,
    tci.total_failures,
    tci.total_passes,
    CASE
        WHEN tci.total_runs < 3 THEN NULL    -- not enough data
        ELSE ROUND(tci.total_failures::numeric / tci.total_runs, 3)
    END                                       AS fail_rate,
    CASE
        WHEN tci.total_runs >= 3
         AND (tci.total_failures::numeric / tci.total_runs) BETWEEN 0.2 AND 0.8
        THEN TRUE ELSE FALSE
    END                                       AS is_flaky
FROM test_case_identities tci;

CREATE UNIQUE INDEX ON mv_flakiness (id);
CREATE INDEX ON mv_flakiness (project_id, is_flaky, fail_rate DESC);
```

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- Per-run stats for trend charts
-- Refresh: after every run ingest completes
-- ─────────────────────────────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW mv_run_trend AS
SELECT
    tr.id               AS run_id,
    tr.project_id,
    tr.created_at,
    tr.branch,
    tr.environment,
    tr.total,
    tr.passed,
    tr.failed,
    ROUND(tr.passed::numeric / NULLIF(tr.total, 0) * 100, 1) AS pass_rate,
    COUNT(rfs.id)                                             AS failure_group_count,
    SUM(CASE WHEN rfs.is_new THEN 1 ELSE 0 END)               AS new_failure_group_count,
    SUM(CASE WHEN NOT rfs.is_new THEN 1 ELSE 0 END)           AS recurring_failure_group_count
FROM test_runs tr
LEFT JOIN run_failure_stats rfs ON rfs.run_id = tr.id
WHERE tr.status = 'done'
  AND tr.deleted_at IS NULL
GROUP BY tr.id;

CREATE UNIQUE INDEX ON mv_run_trend (run_id);
CREATE INDEX ON mv_run_trend (project_id, created_at DESC);
```

```sql
-- ─────────────────────────────────────────────────────────────────────────────
-- Suite health per run (for the heatmap)
-- Refresh: after every run ingest completes
-- ─────────────────────────────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW mv_suite_health AS
SELECT
    ts.run_id,
    tr.project_id,
    tr.created_at         AS run_created_at,
    ts.full_path,
    ts.total,
    ts.failed,
    ROUND(ts.passed::numeric / NULLIF(ts.total, 0) * 100, 1) AS pass_rate,
    COALESCE(sp.priority, 'P2')                               AS suite_priority
FROM test_suites ts
JOIN test_runs tr          ON ts.run_id = tr.id
LEFT JOIN suite_priorities sp
    ON sp.project_id = tr.project_id
   AND sp.suite_full_path = ts.full_path
WHERE tr.status = 'done'
  AND tr.deleted_at IS NULL;

CREATE INDEX ON mv_suite_health (project_id, run_created_at DESC);
CREATE INDEX ON mv_suite_health (project_id, full_path, run_created_at DESC);
```

---

## Key Query Examples

### Q1: "How many cases failed in run X, and why (grouped by reason)?"
```sql
SELECT
    fg.id,
    fg.sample_message,
    fg.classification,
    fg.priority,
    fg.ai_summary,
    COUNT(tc.id)            AS case_count,
    ARRAY_AGG(ts.name)      AS affected_suites
FROM test_cases tc
JOIN failure_groups fg  ON fg.id = tc.failure_group_id
JOIN test_suites ts     ON ts.id = tc.suite_id
WHERE tc.run_id = :run_id
  AND tc.status = 'FAIL'
GROUP BY fg.id
ORDER BY case_count DESC;
```

### Q2: "Has this test case failed before? And is it the same reason?"
```sql
SELECT
    tc.name,
    tc.status,
    tc.is_new_failure,
    tc.prev_status,
    tc.same_reason_as_before,
    tc.failure_group_id       AS current_group,
    tc.prev_failure_group_id  AS previous_group,
    fg_curr.ai_summary        AS current_reason,
    fg_prev.ai_summary        AS previous_reason
FROM test_cases tc
LEFT JOIN failure_groups fg_curr ON fg_curr.id = tc.failure_group_id
LEFT JOIN failure_groups fg_prev ON fg_prev.id = tc.prev_failure_group_id
WHERE tc.id = :case_id;
```

### Q3: "Show me the full failure history of one specific test case"
```sql
SELECT
    tr.name           AS run_name,
    tr.created_at     AS run_date,
    tr.branch,
    tc.status,
    tc.error_message,
    fg.sample_message AS failure_group_message,
    fg.priority,
    tc.is_new_failure
FROM test_cases tc
JOIN test_runs tr            ON tr.id = tc.run_id
LEFT JOIN failure_groups fg  ON fg.id = tc.failure_group_id
WHERE tc.test_case_identity_id = :identity_id
ORDER BY tr.created_at DESC
LIMIT 50;
```

### Q4: "Which failure groups are new in this run vs. seen before?"
```sql
-- New groups (first time ever in this project)
SELECT fg.sample_message, fg.priority, rfs.count
FROM run_failure_stats rfs
JOIN failure_groups fg ON fg.id = rfs.failure_group_id
WHERE rfs.run_id = :run_id
  AND rfs.is_new = TRUE
ORDER BY rfs.count DESC;

-- Recurring groups
SELECT fg.sample_message, fg.priority, rfs.count,
       fg.affected_runs_count AS times_seen_before
FROM run_failure_stats rfs
JOIN failure_groups fg ON fg.id = rfs.failure_group_id
WHERE rfs.run_id = :run_id
  AND rfs.is_new = FALSE
ORDER BY rfs.count DESC;
```

### Q5: "Pass rate trend over last 20 runs for project X, env=staging"
```sql
SELECT run_id, created_at, pass_rate, new_failure_group_count, recurring_failure_group_count
FROM mv_run_trend
WHERE project_id = :project_id
  AND environment = 'staging'
ORDER BY created_at DESC
LIMIT 20;
-- Uses materialized view — no aggregation at query time
```

### Q6: "Which test cases are flaky (pass sometimes, fail sometimes)?"
```sql
SELECT
    tci.suite_full_path,
    tci.test_name,
    f.total_runs,
    f.total_failures,
    f.total_passes,
    f.fail_rate,
    tci.last_status
FROM mv_flakiness f
JOIN test_case_identities tci ON tci.id = f.id
WHERE f.project_id = :project_id
  AND f.is_flaky = TRUE
ORDER BY f.fail_rate DESC;
```

### Q7: "How many test cases failed with SAME reason across consecutive runs?" (regression detection)
```sql
SELECT
    tci.suite_full_path,
    tci.test_name,
    COUNT(*) AS consecutive_fail_runs,
    fg.sample_message,
    fg.priority
FROM test_cases tc
JOIN test_case_identities tci ON tci.id = tc.test_case_identity_id
JOIN failure_groups fg         ON fg.id = tc.failure_group_id
JOIN test_runs tr              ON tr.id = tc.run_id
WHERE tr.project_id = :project_id
  AND tc.status = 'FAIL'
  AND tc.same_reason_as_before = TRUE
  AND tr.created_at > NOW() - INTERVAL '30 days'
GROUP BY tci.id, fg.id
HAVING COUNT(*) >= 3     -- failed 3+ consecutive times with same reason
ORDER BY consecutive_fail_runs DESC;
```

### Q8: "Suite health heatmap — last 10 runs for each suite"
```sql
SELECT full_path, run_created_at, pass_rate, suite_priority
FROM mv_suite_health
WHERE project_id = :project_id
ORDER BY full_path, run_created_at DESC;
```

---

## Scale Estimates

| Table | Rows/year (5 runs/day, 1200 cases) | Size estimate |
|---|---|---|
| `test_runs` | 1,825 | < 1 MB |
| `test_suites` | ~36,000 (20 suites/run) | ~5 MB |
| `test_case_identities` | ~1,200 (stable, grows slowly) | < 1 MB |
| `test_cases` | **2,190,000** | ~3–5 GB |
| `failure_groups` | ~1,000–5,000 (stable) | ~50 MB with embeddings |
| `run_failure_stats` | ~90,000 (50 groups/run) | ~10 MB |
| `audit_logs` | ~100,000 | ~20 MB |

**`test_cases` is the only table that needs partitioning.** Everything else is small enough for standard indexing.

---

## Migration Order

Alembic must create tables in this dependency order:

```
1. users
2. projects
3. project_members
4. test_runs
5. test_suites
6. failure_groups          (no FK to test_cases yet)
7. test_case_identities    (FK to test_runs)
8. test_cases + partitions (FK to all above)
9. ALTER failure_groups ADD FK to test_runs (first/last seen run)
10. run_failure_stats
11. suite_priorities
12. tags
13. failure_group_tags
14. failure_group_tickets
15. failure_group_comments
16. audit_logs
17. CREATE MATERIALIZED VIEWS
18. CREATE INDEXES
```

---

## LDAP / SSO Integration Notes

### LDAP
- At login: bind with user credentials → fetch DN + groups → store/update `external_id` + `provider_data`
- Group sync: map LDAP groups to project roles via a config table (future sprint)
- Password never stored: `hashed_password = NULL`

### Google / GitHub OAuth
- Callback stores `external_id = sub` (Google) or `external_id = login` (GitHub)
- `provider_data` stores `{email, name, picture, hd}` (Google hosted domain for org restriction)

### SAML SSO
- `external_id = nameID` from SAML assertion
- `provider_data` stores attributes: `{groups, department, employee_id, ...}`

### Role mapping config (future)
```sql
-- Future table: map SSO group names to project roles
sso_role_mappings (
    id           UUID PRIMARY KEY,
    project_id   UUID REFERENCES projects(id),
    provider     VARCHAR(30),       -- ldap | google | saml
    group_name   VARCHAR(255),      -- e.g. "qa-team" or "cn=testers,..."
    role         VARCHAR(20),       -- owner | editor | viewer
)
```
