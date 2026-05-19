import type {
  FailureGroup,
  RunCompareCaseRow,
  RunCompareCategory,
  RunCompareCoverage,
  RunCompareResponse,
  RunCompareSuiteCasesResponse,
  RunCompareSuiteDiffFilter,
  RunCompareSuitesResponse,
  RunCompareSuiteSummary,
  RunTestCaseItem,
  RunUploader,
  TestRun,
  TestRunDetail,
  TestSuite,
} from "@/types";

export const MOCK_PROJECT_ID = "00000000-0000-0000-0000-000000000001";

// ── Helpers ───────────────────────────────────────────────────────────────────

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString();
}

function hoursAgo(n: number): string {
  const d = new Date();
  d.setHours(d.getHours() - n);
  return d.toISOString();
}

// ── Suites ────────────────────────────────────────────────────────────────────

export const mockSuites: TestSuite[] = [
  { id: "s01", name: "Login",          full_path: "Regression.Auth.Login",          total: 42,  passed: 39, failed: 3,  skipped: 0, duration_sec: 184,  pass_rate: 92.9 },
  { id: "s02", name: "Payment",        full_path: "Regression.Payment",             total: 88,  passed: 47, failed: 36, skipped: 5, duration_sec: 612,  pass_rate: 53.4 },
  { id: "s03", name: "Checkout",       full_path: "Regression.Checkout",            total: 64,  passed: 38, failed: 23, skipped: 3, duration_sec: 430,  pass_rate: 59.4 },
  { id: "s04", name: "User Profile",   full_path: "Regression.User.Profile",        total: 55,  passed: 54, failed: 1,  skipped: 0, duration_sec: 210,  pass_rate: 98.2 },
  { id: "s05", name: "Product Search", full_path: "Regression.Catalog.Search",      total: 71,  passed: 60, failed: 11, skipped: 0, duration_sec: 290,  pass_rate: 84.5 },
  { id: "s06", name: "Order History",  full_path: "Regression.Order.History",       total: 38,  passed: 29, failed: 9,  skipped: 0, duration_sec: 175,  pass_rate: 76.3 },
  { id: "s07", name: "Notifications",  full_path: "Regression.Notifications",       total: 26,  passed: 22, failed: 4,  skipped: 0, duration_sec: 120,  pass_rate: 84.6 },
  { id: "s08", name: "API Health",     full_path: "Regression.API.Health",          total: 30,  passed: 28, failed: 2,  skipped: 0, duration_sec: 90,   pass_rate: 93.3 },
  { id: "s09", name: "Admin Panel",    full_path: "Regression.Admin",               total: 47,  passed: 36, failed: 11, skipped: 0, duration_sec: 310,  pass_rate: 76.6 },
  { id: "s10", name: "Mobile Web",     full_path: "Regression.Mobile",              total: 94,  passed: 55, failed: 39, skipped: 0, duration_sec: 820,  pass_rate: 58.5 },
];

// ── Test Runs ─────────────────────────────────────────────────────────────────

export const MOCK_RUN_UPLOADER: RunUploader = {
  id: "11111111-1111-1111-1111-111111111111",
  display_name: "Alex Rivera",
  email: "alex@example.com",
  username: "arivera",
};

const mkRun = (
  id: string, name: string, branch: string, env: string,
  total: number, passed: number, failed: number,
  created_at: string, status: TestRun["status"] = "done"
): TestRun => ({
  id, name, branch, environment: env,
  triggered_by: "github-actions",
  report_format: "robot", status, created_at,
  total, passed, failed, skipped: 0,
  duration_sec: total * 2.8,
  pass_rate: status === "done" ? Math.round((passed / total) * 1000) / 10 : null,
  uploader: MOCK_RUN_UPLOADER,
});

export const mockRuns: TestRun[] = [
  { ...mkRun("r01", "Regression #431", "main",             "staging",    555, 408, 139, hoursAgo(1)), skipped: 8 },
  mkRun("r02", "Regression #430", "main",             "staging",    555, 470, 85,  hoursAgo(25)),
  mkRun("r03", "Regression #429", "develop",          "dev",        555, 388, 167, daysAgo(2)),
  mkRun("r04", "Regression #428", "main",             "production", 555, 527, 28,  daysAgo(3)),
  mkRun("r05", "Regression #427", "feature/payment",  "staging",    555, 305, 250, daysAgo(4)),
  mkRun("r06", "Regression #426", "main",             "staging",    555, 490, 65,  daysAgo(5)),
  mkRun("r07", "Regression #425", "main",             "production", 555, 533, 22,  daysAgo(6)),
  mkRun("r08", "Regression #424", "develop",          "dev",        555, 421, 134, daysAgo(7)),
  { ...mkRun("r09", "Regression #432", "main", "staging", 555, 0, 0, hoursAgo(0.5), "processing"), progress_pct: 45 } as TestRun,
  { ...mkRun("r10", "Smoke #88",   "hotfix/login",    "production", 120, 0, 0, hoursAgo(2), "failed"), error_detail: "XML parse error: unexpected EOF at line 304" } as TestRun,
];

export const mockRunDetail: TestRunDetail = {
  ...mockRuns[0],
  git_commit: "a3f2c1d9e8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3",
  error_detail: null,
  progress_pct: 100,
  suites: mockSuites,
  source_upload_method: "file",
  source_original_filename: "results/regression-output.xml",
  source_file_size_bytes: 1_048_576,
  source_file_checksum: null,
  top_failure_groups: [
    { id: "g01", sample_message: "Element not found: xpath=//button[@id='confirm-payment']", classification: "app_bug",  priority: "P0", count: 36 },
    { id: "g05", sample_message: "Timeout: waited 30s for '#loading-overlay' to disappear",  classification: "env_issue", priority: "P1", count: 23 },
    { id: "g09", sample_message: "AssertionError: Expected '200' but was '503'",              classification: "app_bug",  priority: "P1", count: 18 },
    { id: "g03", sample_message: "StaleElementReferenceException: element is not attached",    classification: "flaky",    priority: "Flaky", count: 15 },
    { id: "g12", sample_message: "Connection refused at staging-db.internal:5432",            classification: "env_issue", priority: "P0", count: 12 },
  ],
};

function filterMockCompareRows(
  rows: RunCompareCaseRow[],
  category: RunCompareCategory,
  coverage: RunCompareCoverage | undefined,
): RunCompareCaseRow[] {
  const c = coverage ?? "all";
  if (c === "all") return rows;

  const inBoth = (r: RunCompareCaseRow) =>
    r.baseline_status != null && r.current_status != null;
  const baselineOnly = (r: RunCompareCaseRow) =>
    r.baseline_status != null && r.current_status == null;
  const targetOnly = (r: RunCompareCaseRow) =>
    r.baseline_status == null && r.current_status != null;

  if (c === "in_both") return rows.filter(inBoth);
  if (c === "baseline_only") return rows.filter(baselineOnly);
  if (c === "target_only") return rows.filter(targetOnly);
  if (c === "nf_regression") {
    if (category !== "new_failures") return [];
    return rows.filter(inBoth);
  }
  if (c === "nf_target_only") {
    if (category !== "new_failures") return [];
    return rows.filter(targetOnly);
  }
  return rows;
}

function mockNormalizeCaseStatus(raw: string | null | undefined): string {
  const s = (raw ?? "").trim().toUpperCase().replace(/\s+/g, "_");
  return s || "FAIL";
}

type MockSnap = { suite_full_path: string; status: string; test_name: string };

type MockSuiteSideCounts = { total: number; passed: number; failed: number; skipped: number };

function mockAggregateCountsBySuite(caseMap: Record<string, MockSnap>): Record<string, MockSuiteSideCounts> {
  const out: Record<string, MockSuiteSideCounts> = {};
  for (const snap of Object.values(caseMap)) {
    const sp = snap.suite_full_path;
    const bucket = out[sp] ?? { total: 0, passed: 0, failed: 0, skipped: 0 };
    const st = mockNormalizeCaseStatus(snap.status);
    bucket.total += 1;
    if (st === "PASS") bucket.passed += 1;
    else if (st === "SKIP" || st === "NOT_RUN") bucket.skipped += 1;
    else bucket.failed += 1;
    out[sp] = bucket;
  }
  return out;
}

/** Merge bucket rows into baseline/target identity maps (last row wins — mirrors ingest “last occurrence”). */
function mockBuildIdentityMapsFromBuckets(
  buckets: Record<RunCompareCategory, RunCompareCaseRow[]>,
): { baseline: Record<string, MockSnap>; target: Record<string, MockSnap> } {
  const baseline: Record<string, MockSnap> = {};
  const target: Record<string, MockSnap> = {};
  const order: RunCompareCategory[] = ["still_failing", "fixed", "new_failures", "missing_in_current"];
  for (const key of order) {
    for (const r of buckets[key]) {
      if (r.baseline_status != null) {
        baseline[r.identity_id] = {
          suite_full_path: r.suite_full_path,
          status: r.baseline_status,
          test_name: r.test_name,
        };
      }
      if (r.current_status != null) {
        target[r.identity_id] = {
          suite_full_path: r.suite_full_path,
          status: r.current_status,
          test_name: r.test_name,
        };
      }
    }
  }
  return { baseline, target };
}

function mockSortCompareRows(rows: RunCompareCaseRow[]): RunCompareCaseRow[] {
  return [...rows].sort((a, b) => {
    const s = a.suite_full_path.toLowerCase().localeCompare(b.suite_full_path.toLowerCase());
    if (s !== 0) return s;
    return a.test_name.toLowerCase().localeCompare(b.test_name.toLowerCase());
  });
}

function mockRowsForSuite(rows: RunCompareCaseRow[], suitePath: string): RunCompareCaseRow[] {
  return rows.filter((r) => r.suite_full_path === suitePath);
}

/** Same bucket data as `buildMockRunCompare` — shared for suite mocks. */
export function createMockCompareBuckets(): Record<RunCompareCategory, RunCompareCaseRow[]> {
  const stillFailingCore: RunCompareCaseRow[] = [
    {
      identity_id: "10000000-0000-0000-0000-000000000001",
      suite_full_path: "Regression.Payment",
      test_name: "Charge Declined Shows Retry",
      baseline_status: "FAIL",
      current_status: "FAIL",
      baseline_message: "Element not found: xpath=//button[@id='retry']",
      current_message: "Element not found: xpath=//button[@id='retry-payment']",
      message_changed: true,
    },
    {
      identity_id: "10000000-0000-0000-0000-000000000002",
      suite_full_path: "Regression.Checkout",
      test_name: "Shipping Form Validates ZIP",
      baseline_status: "FAIL",
      current_status: "FAIL",
      baseline_message: "ValidationError: Invalid postal code",
      current_message: "ValidationError: Invalid postal code",
      message_changed: false,
    },
  ];

  const stillFailingExtra: RunCompareCaseRow[] = Array.from({ length: 55 }, (_, i) => ({
    identity_id: `cafe0000-0000-4000-8000-${(0x100000 + i).toString(16).padStart(12, "0")}`,
    suite_full_path: `Regression.Batch.Suite${(i % 8) + 1}`,
    test_name: `Batch regression case ${i + 1}`,
    baseline_status: "FAIL",
    current_status: "FAIL",
    baseline_message: `Stub failure message ${i + 1}`,
    current_message: `Stub failure message ${i + 1}`,
    message_changed: false,
  }));

  const still_failing = [...stillFailingCore, ...stillFailingExtra];

  const fixed: RunCompareCaseRow[] = [
    {
      identity_id: "10000000-0000-0000-0000-000000000003",
      suite_full_path: "Regression.Auth.Login",
      test_name: "User Can Log In With SSO",
      baseline_status: "FAIL",
      current_status: "PASS",
      baseline_message: "Timeout waiting for SSO redirect",
      current_message: null,
      message_changed: false,
    },
    {
      identity_id: "10000000-0000-0000-0000-000000000003a",
      suite_full_path: "Regression.API.Health",
      test_name: "Liveness Endpoint Returns 200",
      baseline_status: "FAIL",
      current_status: "SKIP",
      baseline_message: "Connection refused localhost:8080",
      current_message: null,
      message_changed: false,
    },
    {
      identity_id: "10000000-0000-0000-0000-000000000003b",
      suite_full_path: "Regression.Mobile",
      test_name: "Viewport Meta Present",
      baseline_status: "FAIL",
      current_status: "PASS",
      baseline_message: "Expected meta viewport",
      current_message: null,
      message_changed: false,
    },
  ];

  const new_failures: RunCompareCaseRow[] = [
    {
      identity_id: "10000000-0000-0000-0000-000000000004",
      suite_full_path: "Regression.Catalog.Search",
      test_name: "Facets Reset After Clear",
      baseline_status: "PASS",
      current_status: "FAIL",
      baseline_message: null,
      current_message: "AssertionError: facet count expected 0 was 3",
      message_changed: false,
    },
    {
      identity_id: "10000000-0000-0000-0000-000000000004b",
      suite_full_path: "Smoke.Checkout",
      test_name: "New smoke case not in baseline",
      baseline_status: null,
      current_status: "FAIL",
      baseline_message: null,
      current_message: "Page did not load within 10s",
      message_changed: false,
    },
  ];

  const missing_in_current: RunCompareCaseRow[] = [
    {
      identity_id: "10000000-0000-0000-0000-000000000005",
      suite_full_path: "Regression.Admin",
      test_name: "Legacy Report Export",
      baseline_status: "FAIL",
      current_status: null,
      baseline_message: "404 on /admin/reports/export",
      current_message: null,
      message_changed: false,
    },
  ];

  return {
    still_failing,
    fixed,
    new_failures,
    missing_in_current,
  };
}

function mockSummaryFromBuckets(
  buckets: Record<RunCompareCategory, RunCompareCaseRow[]>,
): RunCompareResponse["summary"] {
  const nfReg = buckets.new_failures.filter((r) => r.baseline_status != null).length;
  const nfOnlyTgt = buckets.new_failures.filter((r) => r.baseline_status == null).length;
  return {
    still_failing: buckets.still_failing.length,
    fixed: buckets.fixed.length,
    new_failures: buckets.new_failures.length,
    missing_in_current: buckets.missing_in_current.length,
    new_failures_regression: nfReg,
    new_failures_only_in_target: nfOnlyTgt,
    cases_in_both: 480,
    cases_only_in_baseline: 5,
    cases_only_in_target: 12,
    total_baseline_cases: 485,
    total_target_cases: 492,
  };
}

export function buildMockCompareSuitesResponse(
  currentId: string,
  baselineId: string,
): RunCompareSuitesResponse {
  const buckets = createMockCompareBuckets();
  const cur = mockRuns.find((r) => r.id === currentId) ?? mockRuns[0];
  const base = mockRuns.find((r) => r.id === baselineId) ?? mockRuns[1];
  const summary = mockSummaryFromBuckets(buckets);
  const { baseline: bMap, target: tMap } = mockBuildIdentityMapsFromBuckets(buckets);
  const baselineBySuite = mockAggregateCountsBySuite(bMap);
  const targetBySuite = mockAggregateCountsBySuite(tMap);

  const baselineIds = new Set(Object.keys(bMap));
  const targetIds = new Set(Object.keys(tMap));

  const suitePaths = new Set<string>([
    ...Object.keys(baselineBySuite),
    ...Object.keys(targetBySuite),
    ...buckets.still_failing.map((r) => r.suite_full_path),
    ...buckets.fixed.map((r) => r.suite_full_path),
    ...buckets.new_failures.map((r) => r.suite_full_path),
    ...buckets.missing_in_current.map((r) => r.suite_full_path),
  ]);

  const suites: RunCompareSuiteSummary[] = [...suitePaths]
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
    .map((sp) => {
      const bcnt = baselineBySuite[sp] ?? { total: 0, passed: 0, failed: 0, skipped: 0 };
      const tcnt = targetBySuite[sp] ?? { total: 0, passed: 0, failed: 0, skipped: 0 };
      const baseline_only = Object.entries(bMap).filter(
        ([id, snap]) => snap.suite_full_path === sp && !targetIds.has(id),
      ).length;
      const target_only = Object.entries(tMap).filter(
        ([id, snap]) => snap.suite_full_path === sp && !baselineIds.has(id),
      ).length;
      return {
        suite_full_path: sp,
        baseline: bcnt,
        target: tcnt,
        baseline_only,
        target_only,
        new_failed: mockRowsForSuite(buckets.new_failures, sp).length,
        fixed: mockRowsForSuite(buckets.fixed, sp).length,
        still_failing: mockRowsForSuite(buckets.still_failing, sp).length,
        missing_in_target: mockRowsForSuite(buckets.missing_in_current, sp).length,
      };
    });

  return {
    baseline_run: {
      id: baselineId,
      name: base.name,
      created_at: base.created_at,
      failed: base.failed,
      uploader: base.uploader ?? MOCK_RUN_UPLOADER,
    },
    current_run: {
      id: currentId,
      name: cur.name,
      created_at: cur.created_at,
      failed: cur.failed,
      uploader: cur.uploader ?? MOCK_RUN_UPLOADER,
    },
    summary,
    suites,
  };
}

function mockSnapRow(
  identity_id: string,
  b: MockSnap | null,
  c: MockSnap | null,
  messageChanged = false,
): RunCompareCaseRow {
  const suite = (c ?? b)!.suite_full_path;
  const name = (c ?? b)!.test_name;
  return {
    identity_id,
    suite_full_path: suite,
    test_name: name,
    baseline_status: b ? mockNormalizeCaseStatus(b.status) : null,
    current_status: c ? mockNormalizeCaseStatus(c.status) : null,
    baseline_message: null,
    current_message: null,
    message_changed: messageChanged,
  };
}

export function buildMockCompareSuiteCases(
  suitePath: string,
  diffFilter: RunCompareSuiteDiffFilter,
  page: number,
  limit: number,
): RunCompareSuiteCasesResponse {
  const buckets = createMockCompareBuckets();
  const { baseline: bMap, target: tMap } = mockBuildIdentityMapsFromBuckets(buckets);
  const baseline = bMap;
  const target = tMap;

  let rows: RunCompareCaseRow[] = [];
  if (diffFilter === "fixed") {
    rows = mockRowsForSuite(buckets.fixed, suitePath);
  } else if (diffFilter === "new_failed") {
    rows = mockRowsForSuite(buckets.new_failures, suitePath);
  } else if (diffFilter === "baseline_only") {
    rows = Object.entries(baseline)
      .filter(([id, snap]) => snap.suite_full_path === suitePath && target[id] == null)
      .map(([id, snap]) => mockSnapRow(id, snap, null));
  } else if (diffFilter === "target_only") {
    rows = Object.entries(target)
      .filter(([id, snap]) => snap.suite_full_path === suitePath && baseline[id] == null)
      .map(([id, snap]) => mockSnapRow(id, null, snap));
  } else {
    for (const key of ["still_failing", "fixed", "new_failures", "missing_in_current"] as const) {
      rows.push(...mockRowsForSuite(buckets[key], suitePath));
    }
  }

  rows = mockSortCompareRows(rows);
  const itemsTotal = rows.length;
  const start = (page - 1) * limit;
  const items = rows.slice(start, start + limit);

  return {
    suite_full_path: suitePath,
    diff_filter: diffFilter,
    page,
    limit,
    items,
    items_total: itemsTotal,
  };
}

/** Deterministic compare payload for mock API — IDs swapped to match request. Paginates `category`. */
export function buildMockRunCompare(
  currentId: string,
  baselineId: string,
  opts: { category: RunCompareCategory; page: number; limit: number; coverage?: RunCompareCoverage },
): RunCompareResponse {
  const cur = mockRuns.find((r) => r.id === currentId) ?? mockRuns[0];
  const base = mockRuns.find((r) => r.id === baselineId) ?? mockRuns[1];

  const buckets = createMockCompareBuckets();
  const summary = mockSummaryFromBuckets(buckets);

  const full = filterMockCompareRows(buckets[opts.category], opts.category, opts.coverage);
  const itemsTotal = full.length;
  const start = (opts.page - 1) * opts.limit;
  const items = full.slice(start, start + opts.limit);

  return {
    baseline_run: {
      id: baselineId,
      name: base.name,
      created_at: base.created_at,
      failed: base.failed,
      uploader: base.uploader ?? MOCK_RUN_UPLOADER,
    },
    current_run: {
      id: currentId,
      name: cur.name,
      created_at: cur.created_at,
      failed: cur.failed,
      uploader: cur.uploader ?? MOCK_RUN_UPLOADER,
    },
    summary,
    category: opts.category,
    page: opts.page,
    limit: opts.limit,
    items,
    items_total: itemsTotal,
  };
}

// ── Failure Groups ─────────────────────────────────────────────────────────────

const mkGroup = (
  id: string, msg: string, stack: string,
  priority: string, classification: string,
  count: number, runs: number, suites: number,
  status = "open", aiSummary: string, fixSuggestion: string,
  firstSeen: string, lastSeen: string
): FailureGroup => ({
  id, signature_hash: id.padEnd(64, "0"),
  sample_message: msg, sample_stack: stack,
  classification, priority, priority_score: 0,
  status, ai_summary: aiSummary, fix_suggestion: fixSuggestion,
  total_occurrences: count, affected_runs_count: runs,
  affected_suites_count: suites,
  notes: null, tickets: [], tags: [],
  first_seen_at: firstSeen, last_seen_at: lastSeen,
});

export const mockFailureGroups: FailureGroup[] = [
  mkGroup(
    "g01",
    "Element not found: xpath=//button[@id='confirm-payment']",
    "KW: Click Button\n  MSG: Element not found: xpath=//button[@id='confirm-payment']\nKW: Submit Payment Form\nKW: Complete Checkout",
    "P0", "app_bug", 36, 8, 1, "open",
    "The 'confirm payment' button is missing from the payment page. This appears to be caused by a recent front-end deploy that changed the button's ID attribute.",
    "• Check if button ID was changed in the latest deploy\n• Update locator from #confirm-payment to the new ID\n• Add a fallback locator using aria-label or text content\n• Review the payment page HTML diff between the last two releases",
    daysAgo(14), hoursAgo(1)
  ),
  mkGroup(
    "g02",
    "AssertionError: Expected status '200' but received '404' for GET /api/v2/products",
    "KW: Verify API Response\n  MSG: AssertionError: Expected '200' but received '404'\nKW: Call Products API\nKW: Catalog API Suite",
    "P0", "app_bug", 29, 6, 2, "investigating",
    "The /api/v2/products endpoint is returning 404 consistently. The v2 API route may not have been deployed to staging, or there is a routing misconfiguration.",
    "• Verify /api/v2/products route exists in the staging deployment\n• Check if the route was accidentally removed in a recent backend deploy\n• Confirm the API gateway routing rules for v2 endpoints\n• Consider rolling back the routing change until fixed",
    daysAgo(10), hoursAgo(2)
  ),
  mkGroup(
    "g03",
    "StaleElementReferenceException: Element <button id='add-to-cart'> is no longer attached to the DOM",
    "KW: Click Element\n  MSG: StaleElementReferenceException: Element is no longer attached to the DOM\nKW: Add Item To Cart\nKW: Shopping Cart Flow",
    "Flaky", "flaky", 24, 12, 3, "open",
    "This test intermittently fails due to React re-rendering the component between locating and clicking the 'add to cart' button. The DOM element becomes stale before the click is executed.",
    "• Add an explicit wait for the element to be stable before clicking\n• Use Robot Framework's 'Wait Until Element Is Enabled' before Click\n• Consider adding a small retry mechanism in the keyword\n• Investigate if a React state update is triggering unnecessary re-renders",
    daysAgo(30), hoursAgo(3)
  ),
  mkGroup(
    "g04",
    "Timeout: Waited 30s for element '#loading-overlay' to disappear but it never did",
    "KW: Wait Until Element Is Not Visible\n  MSG: Timeout after 30s: #loading-overlay still visible\nKW: Wait For Page Load\nKW: Navigate To Checkout",
    "P1", "env_issue", 23, 7, 4, "open",
    "The loading overlay is not disappearing within the 30-second timeout. This is likely caused by a slow or stuck background API call on the staging environment, not a code defect.",
    "• Check staging environment performance during test runs\n• Increase timeout for this specific keyword to 60s temporarily\n• Add logging to capture which API call is blocking the overlay\n• Investigate staging database query performance",
    daysAgo(8), hoursAgo(1)
  ),
  mkGroup(
    "g05",
    "Connection refused: Unable to connect to postgresql://staging-db.internal:5432",
    "KW: Execute Database Query\n  MSG: Connection refused: postgresql://staging-db.internal:5432\nKW: Verify Order Stored In Database\nKW: Order Persistence Test",
    "P0", "env_issue", 12, 4, 2, "resolved",
    "The staging database was temporarily unreachable due to a scheduled maintenance window. Tests that require direct DB access all failed during this window.",
    "• Coordinate test schedules with DB maintenance windows\n• Add a DB health check before running persistence tests\n• Implement a retry mechanism for database connection errors\n• Alert on-call when DB is down during active test runs",
    daysAgo(20), daysAgo(2)
  ),
  mkGroup(
    "g06",
    "AssertionError: Expected 'Order confirmed' but page title was 'Something went wrong'",
    "KW: Verify Page Title\n  MSG: Expected 'Order confirmed' but got 'Something went wrong'\nKW: Complete Purchase\nKW: E2E Checkout Flow",
    "P0", "app_bug", 18, 5, 1, "open",
    "The checkout flow is ending on an error page instead of a confirmation page. This suggests a server-side exception is occurring when finalizing orders, likely related to the payment service integration.",
    "• Review server-side error logs during checkout finalization\n• Check the payment service integration for recent changes\n• Test with a known-good payment method in isolation\n• Verify the order service can handle the current payload format",
    daysAgo(5), hoursAgo(1)
  ),
  mkGroup(
    "g07",
    "ElementNotInteractableException: Element <input name='card-number'> is not interactable",
    "KW: Input Text\n  MSG: ElementNotInteractableException: Element is not interactable\nKW: Enter Card Details\nKW: Payment Form Flow",
    "P1", "test_bug", 15, 6, 1, "open",
    "The card number input field inside an iframe cannot be directly interacted with using standard Robot Framework commands. The test needs to switch to the payment iframe context before inputting.",
    "• Add 'Select Frame' keyword before interacting with the payment iframe\n• Use SeleniumLibrary's Select Frame with the correct iframe locator\n• Add 'Unselect Frame' after completing the iframe interaction\n• Document the iframe handling pattern for future payment tests",
    daysAgo(12), hoursAgo(4)
  ),
  mkGroup(
    "g08",
    "NoSuchElementException: Unable to locate element: css=.product-price-discounted",
    "KW: Get Element Text\n  MSG: NoSuchElementException: css=.product-price-discounted\nKW: Verify Discount Applied\nKW: Promotions Test",
    "P2", "app_bug", 11, 4, 1, "open",
    "The discounted price CSS class is not present on the product page. Either the discount promotion feature was disabled on staging or the CSS class name was changed in a recent front-end update.",
    "• Verify promotional discounts are enabled on the staging environment\n• Check if the CSS class was renamed in the latest front-end deploy\n• Use a more resilient locator that targets price content rather than class name\n• Confirm the test account has the expected promotional eligibility",
    daysAgo(7), daysAgo(1)
  ),
  mkGroup(
    "g09",
    "AssertionError: Expected notification email to be sent within 60s but inbox is empty",
    "KW: Check Email Inbox\n  MSG: No emails received after 60s for user test@example.com\nKW: Verify Order Confirmation Email\nKW: Notifications Test Suite",
    "P1", "env_issue", 9, 5, 1, "open",
    "Order confirmation emails are not being delivered to the test inbox on staging. The email service or SMTP relay may be misconfigured or rate-limited on the staging environment.",
    "• Check SMTP configuration on staging — mail relay may be disabled\n• Verify the test email account is configured in the email whitelist\n• Check email service queue for stuck messages\n• Consider mocking email delivery in tests and testing the email service separately",
    daysAgo(9), daysAgo(1)
  ),
  mkGroup(
    "g10",
    "RuntimeError: JavaScript error: Uncaught TypeError: Cannot read properties of null (reading 'price')",
    "KW: Execute JavaScript\n  MSG: Uncaught TypeError: Cannot read properties of null (reading 'price')\nKW: Get Product Price Via JS\nKW: Price Calculation Test",
    "P1", "app_bug", 8, 3, 2, "open",
    "A JavaScript error is being thrown when the test attempts to access the product price via a JS executor. A React component is rendering before its data is available, causing a null reference.",
    "• Add null-safety check in the JavaScript price accessor\n• Add optional chaining: product?.price instead of product.price\n• Add a loading state check before accessing price data\n• Consider removing JS execution from tests and using native element locators",
    daysAgo(4), hoursAgo(6)
  ),
  mkGroup(
    "g11",
    "AssertionError: List should have been 10 items but was 8. Items missing: ['Product C', 'Product F']",
    "KW: Length Should Be\n  MSG: Expected 10 but was 8\nKW: Verify Search Results Count\nKW: Product Search Test",
    "P2", "data_issue", 7, 4, 1, "open",
    "Product search results are missing 2 expected items. This is likely a data issue on the staging environment where the product catalog is not fully seeded, rather than a code defect.",
    "• Re-seed the staging product catalog with the correct test data\n• Add a data-setup step in the test suite to ensure product data exists\n• Use a dynamic assertion that checks 'at least N results' instead of exact count\n• Create a dedicated test data management script for product catalog",
    daysAgo(6), daysAgo(2)
  ),
  mkGroup(
    "g12",
    "AssertionError: Expected user role to be 'admin' but was 'viewer'",
    "KW: Role Should Be\n  MSG: Expected 'admin' but was 'viewer'\nKW: Verify Admin Permissions\nKW: Admin Panel Test",
    "P2", "data_issue", 6, 3, 1, "open",
    "The test user does not have admin role on staging, causing permission-related assertions to fail. The test data setup likely didn't assign the correct role to this user.",
    "• Update the test user's role to 'admin' in the staging database\n• Add a test setup step that ensures the correct user role before each test\n• Use a dedicated admin test account that is pre-configured with the correct role\n• Add role verification to the test teardown to catch role drift",
    daysAgo(11), daysAgo(3)
  ),
  mkGroup(
    "g13",
    "Timeout: Page did not load within 60s. Current URL: about:blank",
    "KW: Wait Until Location Is\n  MSG: Page still at about:blank after 60s\nKW: Navigate To Dashboard\nKW: Mobile Web Test",
    "Flaky", "flaky", 14, 8, 1, "open",
    "The mobile browser driver is intermittently failing to navigate away from the blank page. This is a known flakiness issue with the mobile Selenium Grid when sessions are not properly recycled between tests.",
    "• Add session teardown and reinitialisation between flaky tests\n• Increase page load timeout for the mobile test profile\n• Add a retry for the initial navigation step\n• Investigate the mobile Selenium Grid for stale session issues",
    daysAgo(25), hoursAgo(2)
  ),
  mkGroup(
    "g14",
    "AssertionError: Expected cart total to be '€49.98' but was '€99.96'",
    "KW: Cart Total Should Be\n  MSG: Expected '€49.98' but was '€99.96'\nKW: Verify Cart Total With Discount\nKW: Checkout Flow",
    "P1", "app_bug", 10, 4, 1, "investigating",
    "The cart total is not being halved when a 50% discount coupon is applied. The discount calculation logic appears to be applying the wrong percentage or not applying the discount at all.",
    "• Review the discount coupon calculation in the checkout service\n• Check if the coupon code is being sent correctly in the request payload\n• Verify the coupon is still valid and active on staging\n• Add debug logging to the discount calculation method",
    daysAgo(3), hoursAgo(5)
  ),
  mkGroup(
    "g15",
    "SeleniumLibrary.ElementShouldBeVisible: Element '#cookie-banner' should be visible",
    "KW: Element Should Be Visible\n  MSG: Element '#cookie-banner' should be visible\nKW: Verify Cookie Consent Banner\nKW: GDPR Compliance Test",
    "P3", "app_bug", 5, 3, 1, "open",
    "The cookie consent banner is not appearing for new sessions on staging. It may have been accidentally hidden by a CSS change or the feature flag for GDPR compliance may be disabled on staging.",
    "• Check if GDPR cookie consent feature flag is enabled on staging\n• Review recent CSS changes that may have set display:none on the banner\n• Verify the cookie consent script is loading correctly\n• Test in a fresh browser session without existing cookies",
    daysAgo(15), daysAgo(4)
  ),
];

// ── Individual failed test cases per group ─────────────────────────────────────

export interface FailedCase {
  id: string;
  name: string;
  suite: string;
  suite_full_path: string;
  duration_sec: number;
  is_new: boolean;
  prev_status: "PASS" | "FAIL" | null;
}

function mkCase(
  id: string, name: string, suite: string, path: string,
  dur: number, is_new = false, prev: "PASS" | "FAIL" | null = "PASS"
): FailedCase {
  return { id, name, suite, suite_full_path: path, duration_sec: dur, is_new, prev_status: prev };
}

// Generates synthetic cases to fill up to a group's real count.
// Used so groups with 36, 200, or 300 cases always return the right total.
export function generateGroupCases(
  groupId: string,
  total: number,
  suite: string,
  suitePath: string,
  baseMessage: string,
  seedCases: FailedCase[] = [],
): FailedCase[] {
  if (seedCases.length >= total) return seedCases.slice(0, total);

  const prevStatuses: Array<"PASS" | "FAIL" | null> = ["PASS", "PASS", "PASS", "FAIL", "PASS", null];
  const generated: FailedCase[] = [...seedCases];

  const verb = ["Verify", "Complete", "Submit", "Navigate to", "Validate", "Check", "Assert", "Test", "Confirm", "Open"];
  const noun = ["page load", "form submit", "API response", "redirect", "modal state", "button click",
                "list render", "filter result", "status update", "data sync", "session restore", "token refresh"];

  for (let i = seedCases.length; i < total; i++) {
    const seed = i + groupId.charCodeAt(1);
    const dur  = 5 + ((seed * 13) % 45);
    const isNew = i < Math.floor(total * 0.15);   // ~15% are new failures
    const prev  = prevStatuses[seed % prevStatuses.length];
    generated.push({
      id: `${groupId}-gen-${i}`,
      name: `${verb[seed % verb.length]} ${noun[(seed + 3) % noun.length]} — scenario ${i + 1}`,
      suite,
      suite_full_path: suitePath,
      duration_sec: dur,
      is_new: isNew,
      prev_status: prev,
    });
  }
  return generated;
}

export const mockGroupCases: Record<string, FailedCase[]> = {
  g01: [
    mkCase("tc001", "Complete payment with credit card — Visa",              "Payment",  "Regression.Payment",   14.2, false, "PASS"),
    mkCase("tc002", "Complete payment with credit card — Mastercard",        "Payment",  "Regression.Payment",   13.8, false, "PASS"),
    mkCase("tc003", "Complete payment with credit card — Amex",              "Payment",  "Regression.Payment",   15.1, false, "FAIL"),
    mkCase("tc004", "Complete payment with debit card",                      "Payment",  "Regression.Payment",   12.4, false, "PASS"),
    mkCase("tc005", "Complete payment with saved card",                      "Payment",  "Regression.Payment",   11.9, false, "FAIL"),
    mkCase("tc006", "Complete payment with 3DS authentication",              "Payment",  "Regression.Payment",   18.3, false, "PASS"),
    mkCase("tc007", "Complete payment with PayPal redirect",                 "Payment",  "Regression.Payment",   16.0, false, "PASS"),
    mkCase("tc008", "Complete payment — CVV validation on saved card",       "Payment",  "Regression.Payment",   10.5, false, "PASS"),
    mkCase("tc009", "Complete payment after session timeout re-login",       "Payment",  "Regression.Payment",   22.1, false, "PASS"),
    mkCase("tc010", "Complete payment with gift card balance",               "Payment",  "Regression.Payment",    9.7, false, "PASS"),
    mkCase("tc011", "Complete payment with split payment (card + gift card)","Payment",  "Regression.Payment",   19.8, false, "PASS"),
    mkCase("tc012", "Retry failed payment with new card details",            "Payment",  "Regression.Payment",   17.2, false, "PASS"),
  ],
  g06: [
    mkCase("tc020", "Checkout flow — single item standard shipping",         "Checkout", "Regression.Checkout",  21.4, true,  "PASS"),
    mkCase("tc021", "Checkout flow — single item express shipping",          "Checkout", "Regression.Checkout",  20.1, true,  "PASS"),
    mkCase("tc022", "Checkout flow — multiple items same seller",            "Checkout", "Regression.Checkout",  24.7, true,  "PASS"),
    mkCase("tc023", "Checkout flow — multiple items different sellers",      "Checkout", "Regression.Checkout",  28.3, true,  "PASS"),
    mkCase("tc024", "Checkout flow — with promo code applied",               "Checkout", "Regression.Checkout",  23.9, true,  "PASS"),
    mkCase("tc025", "Checkout flow — change shipping address at review step","Checkout", "Regression.Checkout",  25.5, true,  "PASS"),
  ],
  g04: [
    mkCase("tc030", "Navigate to checkout page from cart",                   "Checkout", "Regression.Checkout",  35.0, false, "PASS"),
    mkCase("tc031", "Navigate to checkout page with 10+ items",              "Checkout", "Regression.Checkout",  38.2, false, "FAIL"),
    mkCase("tc032", "Navigate to checkout — after updating item quantity",   "Checkout", "Regression.Checkout",  32.8, false, "PASS"),
    mkCase("tc033", "Load checkout on mobile viewport",                      "Mobile Web","Regression.Mobile",   41.0, false, "PASS"),
    mkCase("tc034", "Load checkout on tablet viewport",                      "Mobile Web","Regression.Mobile",   39.5, false, "PASS"),
    mkCase("tc035", "Load checkout after applying coupon",                   "Checkout", "Regression.Checkout",  36.6, false, "PASS"),
    mkCase("tc036", "Checkout page loads after back-navigation from payment","Checkout", "Regression.Checkout",  33.1, false, "PASS"),
  ],
  g02: [
    mkCase("tc040", "Search products by category — Electronics",             "Product Search","Regression.Catalog.Search", 8.1, false, "PASS"),
    mkCase("tc041", "Search products by category — Clothing",                "Product Search","Regression.Catalog.Search", 7.9, false, "PASS"),
    mkCase("tc042", "Verify product count badge in API response",            "API Health","Regression.API.Health",         5.2, false, "PASS"),
    mkCase("tc043", "Verify product detail API includes price field",        "API Health","Regression.API.Health",         4.8, false, "PASS"),
    mkCase("tc044", "Search returns paginated results",                      "Product Search","Regression.Catalog.Search", 9.3, false, "FAIL"),
    mkCase("tc045", "Search returns correct total count",                    "Product Search","Regression.Catalog.Search", 8.7, false, "PASS"),
  ],
  g07: [
    mkCase("tc050", "Enter card details — standard form",                    "Payment",  "Regression.Payment",    8.4, false, "FAIL"),
    mkCase("tc051", "Enter card details — form inside modal",                "Payment",  "Regression.Payment",    9.1, false, "FAIL"),
    mkCase("tc052", "Enter card details — after page refresh",               "Payment",  "Regression.Payment",   10.3, false, "PASS"),
    mkCase("tc053", "Enter card details — with autofill disabled",           "Payment",  "Regression.Payment",    7.6, false, "PASS"),
    mkCase("tc054", "Update saved card details",                             "Payment",  "Regression.Payment",   11.0, false, "PASS"),
  ],
  g03: [
    mkCase("tc060", "Add item to cart from product listing page",            "Checkout", "Regression.Checkout",   6.2, false, "FAIL"),
    mkCase("tc061", "Add item to cart from product detail page",             "Checkout", "Regression.Checkout",   5.8, false, "PASS"),
    mkCase("tc062", "Add item to cart via quick-add button",                 "Product Search","Regression.Catalog.Search", 5.1, false, "FAIL"),
    mkCase("tc063", "Remove item from cart",                                 "Order History","Regression.Order.History",   4.9, false, "PASS"),
  ],
  g10: [
    mkCase("tc070", "Verify product price on listing page",                  "Product Search","Regression.Catalog.Search", 6.5, true,  "PASS"),
    mkCase("tc071", "Verify product price on detail page",                   "Product Search","Regression.Catalog.Search", 7.1, true,  "PASS"),
    mkCase("tc072", "Verify product price in search results",                "Product Search","Regression.Catalog.Search", 6.8, true,  "PASS"),
    mkCase("tc073", "Verify product price in admin product list",            "Admin Panel","Regression.Admin",             8.2, true,  "PASS"),
    mkCase("tc074", "Verify discounted product price in listing",            "Product Search","Regression.Catalog.Search", 7.3, true,  "PASS"),
    mkCase("tc075", "Admin: edit product price updates correctly",           "Admin Panel","Regression.Admin",             9.4, true,  "PASS"),
    mkCase("tc076", "Admin: bulk price update does not null prices",         "Admin Panel","Regression.Admin",             11.2, true, "PASS"),
    mkCase("tc077", "Price field null check on out-of-stock product",        "Product Search","Regression.Catalog.Search", 6.0, true,  "PASS"),
  ],
  g14: [
    mkCase("tc080", "Apply 50% discount coupon at checkout",                 "Checkout", "Regression.Checkout",  18.4, true,  "PASS"),
    mkCase("tc081", "Apply 50% discount coupon — multiple items",            "Checkout", "Regression.Checkout",  19.7, true,  "PASS"),
    mkCase("tc082", "Cart total with discount coupon and free shipping",     "Checkout", "Regression.Checkout",  20.1, true,  "PASS"),
    mkCase("tc083", "Verify cart subtotal vs. total after coupon",           "Checkout", "Regression.Checkout",  17.9, true,  "PASS"),
    mkCase("tc084", "Coupon applied — verify savings amount displayed",      "Checkout", "Regression.Checkout",  16.5, true,  "PASS"),
    mkCase("tc085", "Re-apply coupon after cart modification",               "Checkout", "Regression.Checkout",  21.3, true,  "PASS"),
    mkCase("tc086", "Coupon invalid message when wrong code entered",        "Checkout", "Regression.Checkout",  14.2, true,  "PASS"),
    mkCase("tc087", "Cart total correct when coupon removed",                "Checkout", "Regression.Checkout",  15.8, true,  "PASS"),
    mkCase("tc088", "50% discount — verify total rounded to 2 decimal",     "Checkout", "Regression.Checkout",  16.0, true,  "PASS"),
    mkCase("tc089", "Coupon + flash sale stacking — correct total",         "Checkout", "Regression.Checkout",  22.5, true,  "PASS"),
  ],
  g13: [
    mkCase("tc090", "Navigate to dashboard — Android Chrome",               "Mobile Web","Regression.Mobile",   62.0, false, "FAIL"),
    mkCase("tc091", "Navigate to dashboard — iOS Safari",                   "Mobile Web","Regression.Mobile",   65.3, false, "PASS"),
    mkCase("tc092", "Navigate to dashboard — Android Firefox",              "Mobile Web","Regression.Mobile",   58.7, false, "FAIL"),
    mkCase("tc093", "Navigate to dashboard — Samsung Internet",             "Mobile Web","Regression.Mobile",   61.1, false, "PASS"),
    mkCase("tc094", "Navigate to product listing — Android Chrome",         "Mobile Web","Regression.Mobile",   59.4, false, "PASS"),
    mkCase("tc095", "Navigate to product listing — iOS Safari",             "Mobile Web","Regression.Mobile",   63.8, false, "PASS"),
    mkCase("tc096", "Navigate back from product detail — Android Chrome",   "Mobile Web","Regression.Mobile",   60.2, false, "PASS"),
  ],
};

// ── Per-run failure group summary (for RunDetail) ─────────────────────────────

export interface RunGroupSummary {
  group_id: string;
  sample_message: string;
  classification: string | null;
  priority: string;
  count: number;
  is_new: boolean;
  affected_suites: string[];
}

export const mockRunFailureGroups: Record<string, RunGroupSummary[]> = {
  r01: [
    { group_id: "g01", sample_message: "Element not found: xpath=//button[@id='confirm-payment']",              classification: "app_bug",   priority: "P0",    count: 36, is_new: false, affected_suites: ["Payment"] },
    { group_id: "g06", sample_message: "AssertionError: Expected 'Order confirmed' but page was 'Something went wrong'", classification: "app_bug", priority: "P0", count: 18, is_new: true, affected_suites: ["Checkout"] },
    { group_id: "g04", sample_message: "Timeout: Waited 30s for element '#loading-overlay' to disappear",      classification: "env_issue", priority: "P1",    count: 23, is_new: false, affected_suites: ["Checkout", "Mobile Web"] },
    { group_id: "g02", sample_message: "AssertionError: Expected status '200' but received '404' for GET /api/v2/products", classification: "app_bug", priority: "P0", count: 14, is_new: false, affected_suites: ["API Health", "Product Search"] },
    { group_id: "g07", sample_message: "ElementNotInteractableException: Element <input name='card-number'> is not interactable", classification: "test_bug", priority: "P1", count: 15, is_new: false, affected_suites: ["Payment"] },
    { group_id: "g03", sample_message: "StaleElementReferenceException: Element is no longer attached to the DOM", classification: "flaky",   priority: "Flaky", count: 8,  is_new: false, affected_suites: ["Checkout", "Product Search", "Order History"] },
    { group_id: "g10", sample_message: "RuntimeError: JS TypeError: Cannot read properties of null (reading 'price')", classification: "app_bug", priority: "P1", count: 8, is_new: true, affected_suites: ["Product Search", "Admin Panel"] },
    { group_id: "g14", sample_message: "AssertionError: Expected cart total to be '€49.98' but was '€99.96'",   classification: "app_bug",   priority: "P1",    count: 10, is_new: true, affected_suites: ["Checkout"] },
    { group_id: "g13", sample_message: "Timeout: Page did not load within 60s. Current URL: about:blank",       classification: "flaky",     priority: "Flaky", count: 7,  is_new: false, affected_suites: ["Mobile Web"] },
  ],
  r04: [
    { group_id: "g05", sample_message: "Connection refused: Unable to connect to postgresql://staging-db.internal:5432", classification: "env_issue", priority: "P0", count: 28, is_new: false, affected_suites: ["Order History", "Admin Panel"] },
  ],
};

// ── Trend Data ─────────────────────────────────────────────────────────────────

interface TrendPoint {
  run_id: string;
  created_at: string;
  pass_rate: number;
  new_failure_group_count: number;
  recurring_failure_group_count: number;
  failed: number;
  total: number;
}

export const mockTrendData: TrendPoint[] = [
  { run_id: "t01", created_at: daysAgo(19), pass_rate: 91.2, new_failure_group_count: 2,  recurring_failure_group_count: 3,  failed: 49,  total: 555 },
  { run_id: "t02", created_at: daysAgo(18), pass_rate: 88.5, new_failure_group_count: 3,  recurring_failure_group_count: 5,  failed: 64,  total: 555 },
  { run_id: "t03", created_at: daysAgo(17), pass_rate: 90.1, new_failure_group_count: 1,  recurring_failure_group_count: 6,  failed: 55,  total: 555 },
  { run_id: "t04", created_at: daysAgo(16), pass_rate: 93.5, new_failure_group_count: 0,  recurring_failure_group_count: 4,  failed: 36,  total: 555 },
  { run_id: "t05", created_at: daysAgo(15), pass_rate: 89.7, new_failure_group_count: 4,  recurring_failure_group_count: 6,  failed: 57,  total: 555 },
  { run_id: "t06", created_at: daysAgo(14), pass_rate: 87.2, new_failure_group_count: 5,  recurring_failure_group_count: 7,  failed: 71,  total: 555 },
  { run_id: "t07", created_at: daysAgo(13), pass_rate: 85.0, new_failure_group_count: 3,  recurring_failure_group_count: 9,  failed: 83,  total: 555 },
  { run_id: "t08", created_at: daysAgo(12), pass_rate: 82.3, new_failure_group_count: 6,  recurring_failure_group_count: 10, failed: 98,  total: 555 },
  { run_id: "t09", created_at: daysAgo(11), pass_rate: 78.9, new_failure_group_count: 8,  recurring_failure_group_count: 11, failed: 117, total: 555 },
  { run_id: "t10", created_at: daysAgo(10), pass_rate: 76.4, new_failure_group_count: 2,  recurring_failure_group_count: 13, failed: 131, total: 555 },
  { run_id: "t11", created_at: daysAgo(9),  pass_rate: 55.0, new_failure_group_count: 12, recurring_failure_group_count: 14, failed: 250, total: 555 },  // spike - feature branch
  { run_id: "t12", created_at: daysAgo(8),  pass_rate: 79.1, new_failure_group_count: 1,  recurring_failure_group_count: 12, failed: 116, total: 555 },
  { run_id: "t13", created_at: daysAgo(7),  pass_rate: 75.9, new_failure_group_count: 3,  recurring_failure_group_count: 14, failed: 134, total: 555 },
  { run_id: "t14", created_at: daysAgo(6),  pass_rate: 88.3, new_failure_group_count: 0,  recurring_failure_group_count: 8,  failed: 65,  total: 555 },
  { run_id: "t15", created_at: daysAgo(5),  pass_rate: 95.9, new_failure_group_count: 0,  recurring_failure_group_count: 3,  failed: 22,  total: 555 },
  { run_id: "t16", created_at: daysAgo(4),  pass_rate: 95.0, new_failure_group_count: 0,  recurring_failure_group_count: 3,  failed: 28,  total: 555 },
  { run_id: "t17", created_at: daysAgo(3),  pass_rate: 93.9, new_failure_group_count: 1,  recurring_failure_group_count: 4,  failed: 34,  total: 555 },
  { run_id: "t18", created_at: daysAgo(2),  pass_rate: 69.9, new_failure_group_count: 9,  recurring_failure_group_count: 10, failed: 167, total: 555 },  // develop branch
  { run_id: "t19", created_at: daysAgo(1),  pass_rate: 84.7, new_failure_group_count: 2,  recurring_failure_group_count: 7,  failed: 85,  total: 555 },
  { run_id: "r01", created_at: hoursAgo(1), pass_rate: 74.9, new_failure_group_count: 4,  recurring_failure_group_count: 9,  failed: 139, total: 555 },
];

/** Synthetic rows for mock GET /runs/:id/cases */
export function buildMockRunTestCases(): RunTestCaseItem[] {
  const rows: RunTestCaseItem[] = [];
  let n = 0;
  for (const s of mockSuites) {
    const capPass = Math.min(s.passed, 4);
    const capFail = Math.min(s.failed, 3);
    const capSkip = Math.min(s.skipped, 3);
    for (let i = 0; i < capPass; i++) {
      n += 1;
      rows.push({
        id: `tc-${n}`,
        name: `${s.name} · passing scenario ${i + 1}`,
        status: "PASS",
        duration_sec: 0.8 + i * 0.35,
        suite_name: s.name,
        suite_full_path: s.full_path,
        message: null,
      });
    }
    if (s.name === "Login") {
      const dupName = `${s.name} · retry / duplicate demo`;
      n += 1;
      rows.push({
        id: `tc-${n}`,
        name: dupName,
        status: "FAIL",
        duration_sec: 2.1,
        suite_name: s.name,
        suite_full_path: s.full_path,
        message: "First attempt failed",
      });
      n += 1;
      rows.push({
        id: `tc-${n}`,
        name: dupName,
        status: "FAIL",
        duration_sec: 1.8,
        suite_name: s.name,
        suite_full_path: s.full_path,
        message: "Retry still failing",
      });
      n += 1;
      rows.push({
        id: `tc-${n}`,
        name: dupName,
        status: "PASS",
        duration_sec: 1.2,
        suite_name: s.name,
        suite_full_path: s.full_path,
        message: null,
      });
    }
    for (let i = 0; i < capFail; i++) {
      n += 1;
      rows.push({
        id: `tc-${n}`,
        name: `${s.name} · failure scenario ${i + 1}`,
        status: "FAIL",
        duration_sec: 3 + i * 1.2,
        suite_name: s.name,
        suite_full_path: s.full_path,
        message: i === 0 ? "AssertionError: condition not met" : "Element not found",
      });
    }
    for (let i = 0; i < capSkip; i++) {
      n += 1;
      rows.push({
        id: `tc-${n}`,
        name: `${s.name} · skipped case ${i + 1}`,
        status: "SKIP",
        duration_sec: 0,
        suite_name: s.name,
        suite_full_path: s.full_path,
        message: "Skipped with tag robot:exit",
      });
    }
    if (s.name === "Mobile Web") {
      n += 1;
      rows.push({
        id: `tc-${n}`,
        name: `${s.name} · dependent test not executed`,
        status: "NOT_RUN",
        duration_sec: 0,
        suite_name: s.name,
        suite_full_path: s.full_path,
        message: "Test execution stopped due to earlier failure",
      });
    }
  }
  return rows;
}

export const mockRunTestCasesAll = buildMockRunTestCases();

// ── Flaky Tests ───────────────────────────────────────────────────────────────

export const mockFlakyTests = [
  { id: "f01", suite_full_path: "Regression.Checkout",        test_name: "Add to cart then remove item and verify cart is empty", total_runs: 20, total_failures: 9,  total_passes: 11, fail_rate: 0.45, last_seen_at: hoursAgo(2), flakiness_score: 0.45 },
  { id: "f02", suite_full_path: "Regression.Mobile",          test_name: "Navigate to product detail page on mobile viewport",    total_runs: 20, total_failures: 8,  total_passes: 12, fail_rate: 0.40, last_seen_at: hoursAgo(5), flakiness_score: 0.40 },
  { id: "f03", suite_full_path: "Regression.Payment",         test_name: "Complete payment with saved card",                       total_runs: 18, total_failures: 7,  total_passes: 11, fail_rate: 0.39, last_seen_at: hoursAgo(1), flakiness_score: 0.39 },
  { id: "f04", suite_full_path: "Regression.Catalog.Search",  test_name: "Autocomplete suggestions appear within 500ms",           total_runs: 20, total_failures: 7,  total_passes: 13, fail_rate: 0.35, last_seen_at: hoursAgo(8), flakiness_score: 0.35 },
  { id: "f05", suite_full_path: "Regression.Notifications",   test_name: "Real-time push notification received within 10 seconds", total_runs: 15, total_failures: 5,  total_passes: 10, fail_rate: 0.33, last_seen_at: hoursAgo(12), flakiness_score: 0.33 },
  { id: "f06", suite_full_path: "Regression.Order.History",   test_name: "Export order history to CSV",                            total_runs: 20, total_failures: 6,  total_passes: 14, fail_rate: 0.30, last_seen_at: hoursAgo(24), flakiness_score: 0.30 },
  { id: "f07", suite_full_path: "Regression.Mobile",          test_name: "Swipe to dismiss notification banner",                   total_runs: 18, total_failures: 5,  total_passes: 13, fail_rate: 0.28, last_seen_at: hoursAgo(3), flakiness_score: 0.28 },
  { id: "f08", suite_full_path: "Regression.Checkout",        test_name: "Apply promo code at checkout",                           total_runs: 20, total_failures: 5,  total_passes: 15, fail_rate: 0.25, last_seen_at: hoursAgo(48), flakiness_score: 0.25 },
];

// ── Suite Health (for heatmap) ─────────────────────────────────────────────────

export const mockSuiteHealth = mockSuites.flatMap((suite) =>
  mockTrendData.slice(-10).map((t, i) => ({
    full_path: suite.full_path,
    run_created_at: t.created_at,
    pass_rate: Math.max(0, Math.min(100, suite.pass_rate! + (Math.sin(i + suite.id.charCodeAt(1)) * 15))),
    suite_priority: ["s01", "s02", "s06"].includes(suite.id) ? "P0"
      : ["s03", "s04", "s10"].includes(suite.id) ? "P1" : "P2",
  }))
);
