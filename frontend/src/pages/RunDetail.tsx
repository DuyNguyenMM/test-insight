import { useState, useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { runsApi } from "@/api/runs";
import { failureGroupsApi } from "@/api/failureGroups";
import { useProjectId } from "@/hooks/useProjectId";
import {
  cn,
  formatDuration,
  formatElapsed,
  formatFileSize,
  outcomeBadgeClass,
  passRateColor,
  priorityColor,
  uploaderLabel,
  wallClockSecondsBetween,
} from "@/lib/utils";
import {
  ArrowLeft, ChevronDown, ChevronRight, ChevronLeft, Clock, Download,
  ExternalLink, FileText, GitCompare, LayoutList, Lightbulb, Loader2, Lock, Pencil, RefreshCw, RotateCcw,
  Search, Sparkles, User, Wrench, X,
} from "lucide-react";
import type {
  FailedCase,
  FailureGroup,
  RunCompareCaseRow,
  RunCompareSuiteDiffFilter,
  RunCompareSuiteSummary,
  RunFailureGroup,
  RunTestCaseGroupItem,
  RunTestCaseOccurrenceOut,
  TestRunDetail,
  TestRun,
  TestSuite,
} from "@/types";

export default function RunDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const cancelMutation = useMutation({
    mutationFn: () => runsApi.cancel(id!),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["run", id] });
      const previous = queryClient.getQueryData<TestRunDetail>(["run", id]);
      queryClient.setQueryData<TestRunDetail>(["run", id], (old) =>
        old
          ? {
              ...old,
              phase: "Cancellation requested — stopping worker…",
            }
          : old,
      );
      return { previous };
    },
    onError: (_err, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["run", id], context.previous);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["run", id] });
      queryClient.invalidateQueries({ queryKey: ["run-groups", id] });
      queryClient.invalidateQueries({ queryKey: ["run-cases", id] });
      queryClient.invalidateQueries({ queryKey: ["runs"] });
    },
  });
  const projectId = useProjectId();
  const [selectedSuite, setSelectedSuite] = useState<string | null>(null);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const [elapsedTick, setElapsedTick] = useState(0);
  const [runView, setRunView] = useState<"failures" | "all-tests" | "compare">("failures");
  const [editingRunName, setEditingRunName] = useState(false);
  const [runNameDraft, setRunNameDraft] = useState("");
  const [runNameSaveError, setRunNameSaveError] = useState<string | null>(null);

  const renameRunMutation = useMutation({
    mutationFn: (name: string) => runsApi.patch(id!, { name }),
    onSuccess: (data) => {
      queryClient.setQueryData(["run", id], data);
      queryClient.invalidateQueries({ queryKey: ["runs"] });
      setEditingRunName(false);
      setRunNameSaveError(null);
    },
    onError: (err: unknown) => {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setRunNameSaveError(
        typeof detail === "string" ? detail : "Could not update run name.",
      );
    },
  });

  // Load once on entry. Live updates come from SSE only — no polling, no refetch on tab focus
  // (refetch-on-focus was generating a Storm of GET /runs/:id requests).
  const { data: run, isLoading } = useQuery({
    queryKey: ["run", id],
    queryFn: () => runsApi.get(id!),
    enabled: !!id,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    if (!run?.project_id || !projectId) return;
    if (run.project_id !== projectId) {
      navigate("/runs", { replace: true });
    }
  }, [run?.project_id, projectId, navigate]);

  const shouldStream =
    !!run && (run.status === "pending" || run.status === "processing");

  useEffect(() => {
    if (run?.status !== "pending" && run?.status !== "processing") return;
    const timer = window.setInterval(() => setElapsedTick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [run?.status]);

  useEffect(() => {
    if (!id || !shouldStream) return;

    const controller = runsApi.streamStatus(
      id,
      (payload) => {
        queryClient.setQueryData(["run", id], (old: TestRunDetail | undefined) => {
          if (!old) return old;
          return {
            ...old,
            status: payload.status as TestRunDetail["status"],
            progress_pct: payload.progress_pct,
            error_detail: payload.message ?? old.error_detail,
            total: payload.total ?? old.total,
            passed: payload.passed ?? old.passed,
            failed: payload.failed ?? old.failed,
            skipped: payload.skipped ?? old.skipped,
            phase: payload.phase !== undefined ? payload.phase : old.phase,
            processing_started_at:
              payload.processing_started_at !== undefined
                ? payload.processing_started_at
                : old.processing_started_at,
            completed_at:
              payload.completed_at !== undefined ? payload.completed_at : old.completed_at,
            tests_processed:
              payload.tests_processed !== undefined ? payload.tests_processed : old.tests_processed,
            tests_total:
              payload.tests_total !== undefined ? payload.tests_total : old.tests_total,
          };
        });
      },
      () => {
        queryClient.invalidateQueries({ queryKey: ["run", id] });
        queryClient.invalidateQueries({ queryKey: ["run-groups", id] });
        queryClient.invalidateQueries({ queryKey: ["run-cases", id] });
        queryClient.invalidateQueries({ queryKey: ["runs"] });
      },
    );

    return () => controller.abort();
  }, [id, shouldStream, queryClient]);

  const { data: runGroups = [], isLoading: isLoadingRunGroups } = useQuery<RunFailureGroup[]>({
    queryKey: ["run-groups", id, selectedSuite ?? "__all__"],
    queryFn: () => runsApi.listFailureGroups(id!, selectedSuite ? { suite: selectedSuite } : undefined),
    enabled: !!id && run?.status === "done",
  });

  const selectedSuiteDetail = useMemo((): TestSuite | null => {
    if (!selectedSuite || !run?.suites?.length) return null;
    return run.suites.find((s: TestSuite) => s.name === selectedSuite) ?? null;
  }, [selectedSuite, run?.suites]);

  useEffect(() => {
    setExpandedGroup(null);
  }, [runView]);

  if (isLoading) return <LoadingState />;
  if (!run) return <div className="p-6 text-gray-400">Run not found.</div>;

  const newFailures = runGroups.filter((g) => g.is_new).length;
  const recurringFailures = runGroups.length - newFailures;

  const analysisWallSec =
    run.status === "done" || run.status === "failed" || run.status === "cancelled"
      ? wallClockSecondsBetween(run.processing_started_at ?? run.created_at, run.completed_at)
      : null;

  const cancelErrorDetail =
    cancelMutation.error &&
    (cancelMutation.error as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
  const cancelErrorMessage =
    typeof cancelErrorDetail === "string"
      ? cancelErrorDetail
      : cancelMutation.isError
        ? "Could not cancel analysis."
        : null;

  void elapsedTick;
  const analysisStartMs = Date.parse(run.processing_started_at ?? run.created_at);
  const startMs = Number.isFinite(analysisStartMs) ? analysisStartMs : Date.now();
  const elapsedAnalyzingSec =
    run.status === "pending" || run.status === "processing"
      ? Math.max(0, (Date.now() - startMs) / 1000)
      : 0;

  return (
    <div className="flex flex-col h-full">
      {/* Sticky header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4 shrink-0">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <button onClick={() => navigate("/runs")}
              className="mt-0.5 text-gray-400 hover:text-gray-600 transition-colors">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              {!editingRunName ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-base font-semibold text-gray-800">
                    {run.name ?? `Run ${run.id.slice(0, 8)}`}
                  </h1>
                  <button
                    type="button"
                    aria-label="Rename run"
                    onClick={() => {
                      setRunNameDraft(run.name ?? "");
                      setRunNameSaveError(null);
                      setEditingRunName(true);
                    }}
                    className="p-1 rounded-md text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors shrink-0"
                  >
                    <Pencil className="w-4 h-4" aria-hidden />
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2 max-w-md">
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      value={runNameDraft}
                      onChange={(e) => setRunNameDraft(e.target.value)}
                      maxLength={255}
                      aria-label="Run name"
                      className="flex-1 min-w-[12rem] border border-gray-300 rounded-lg px-3 py-1.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = runNameDraft.trim();
                        if (!next) {
                          setRunNameSaveError("Name cannot be empty.");
                          return;
                        }
                        setRunNameSaveError(null);
                        renameRunMutation.mutate(next);
                      }}
                      disabled={renameRunMutation.isPending}
                      className="text-sm font-medium px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {renameRunMutation.isPending ? "Saving…" : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRunName(false);
                        setRunNameSaveError(null);
                      }}
                      disabled={renameRunMutation.isPending}
                      className="text-sm font-medium px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                  {runNameSaveError && (
                    <p className="text-xs text-red-600" role="alert">
                      {runNameSaveError}
                    </p>
                  )}
                </div>
              )}
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                {run.branch && (
                  <span className="font-mono text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{run.branch}</span>
                )}
                {run.environment && (
                  <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium",
                    run.environment === "production" ? "bg-purple-100 text-purple-700"
                    : run.environment === "staging" ? "bg-blue-100 text-blue-700"
                    : "bg-gray-100 text-gray-600"
                  )}>{run.environment}</span>
                )}
              </div>
              <div className="flex flex-col gap-0.5 text-xs text-gray-400 mt-1.5">
                <span>
                  Uploaded {new Date(run.created_at).toLocaleString()}
                  {run.status === "done" && run.completed_at && (
                    <>
                      {" "}
                      · Finished {new Date(run.completed_at).toLocaleString()}
                    </>
                  )}
                </span>
                {run.status === "done" && (
                  <span>
                    Analysis (server){" "}
                    {analysisWallSec != null ? formatElapsed(analysisWallSec) : "—"}
                    {" · "}
                    Report execution {formatDuration(run.duration_sec)}
                  </span>
                )}
                {(run.status === "pending" || run.status === "processing") && (
                  <span>
                    {run.processing_started_at
                      ? `Analysis started ${new Date(run.processing_started_at).toLocaleString()}`
                      : "Waiting for worker to start analysis…"}
                    {" · "}
                    Elapsed {formatElapsed(elapsedAnalyzingSec)}
                  </span>
                )}
                {run.status === "failed" && run.completed_at && (
                  <span>
                    Stopped {new Date(run.completed_at).toLocaleString()}
                    {analysisWallSec != null && (
                      <>
                        {" · "}
                        Processing {formatElapsed(analysisWallSec)}
                      </>
                    )}
                  </span>
                )}
                {run.status === "cancelled" && run.completed_at && (
                  <span>
                    Cancelled {new Date(run.completed_at).toLocaleString()}
                    {analysisWallSec != null && (
                      <>
                        {" · "}
                        Before stop {formatElapsed(analysisWallSec)}
                      </>
                    )}
                  </span>
                )}
                <RunSourceSummary run={run} />
                {uploaderLabel(run.uploader) ? (
                  <span className="inline-flex items-center gap-1.5 text-gray-500">
                    <User className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden />
                    Uploaded by <span className="text-gray-600 font-medium">{uploaderLabel(run.uploader)}</span>
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* KPI strip */}
          {run.status === "done" && (
            <div className="flex items-center gap-5 shrink-0">
              <Kpi
                label="Total"
                value={run.total?.toString() ?? "—"}
                color="text-gray-700"
                title="Test outcomes counted from your uploaded report (pass + fail + skip). This can be higher than “unique tests” in Compare, which deduplicates by suite + test name + parameters."
              />
              <Kpi label="Passed"   value={run.passed?.toString() ?? "—"}                         color="text-green-600" />
              <Kpi label="Failed"   value={run.failed?.toString() ?? "—"}                         color="text-red-600" />
              <Kpi label="Skipped"  value={run.skipped != null ? String(run.skipped) : "—"}      color="text-slate-600" />
              <Kpi label="Pass Rate" value={run.pass_rate != null ? `${run.pass_rate}%` : "—"}    color={passRateColor(run.pass_rate)} />
              <a href={`/api/export/csv/${run.id}`}
                className="flex items-center gap-1.5 text-xs text-gray-500 border border-gray-200 rounded-lg px-3 py-1.5 hover:bg-gray-50 transition-colors">
                <Download className="w-3.5 h-3.5" /> Export CSV
              </a>
            </div>
          )}
        </div>

        {/* Processing progress */}
        {(run.status === "processing" || run.status === "pending") && (
          <div className="mt-4 rounded-lg border border-amber-100 bg-amber-50/50 px-4 py-3 space-y-2">
            <div className="flex items-start gap-3">
              <Loader2 className="w-4 h-4 text-amber-600 animate-spin shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-amber-900 tabular-nums">
                    {run.progress_pct}%
                  </span>
                  {run.tests_total != null && run.tests_total > 0 && run.tests_processed != null && (
                    <span className="text-xs text-amber-700 shrink-0 tabular-nums">
                      Tests {run.tests_processed.toLocaleString()} / {run.tests_total.toLocaleString()}
                    </span>
                  )}
                </div>
                <div className="h-2 bg-amber-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 rounded-full transition-[width] duration-300 ease-out"
                    style={{ width: `${Math.min(100, Math.max(0, run.progress_pct))}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => cancelMutation.mutate()}
                disabled={cancelMutation.isPending || !id}
                className="shrink-0 text-xs font-medium text-amber-950 border border-amber-300 bg-white rounded-lg px-3 py-1.5 hover:bg-amber-100 disabled:opacity-50 transition-colors"
              >
                {cancelMutation.isPending ? "Cancelling…" : "Cancel analysis"}
              </button>
            </div>
            <p className="text-xs text-amber-800 leading-snug pl-7">
              {run.status === "pending" && !run.processing_started_at
                ? "File uploaded — queued for analysis."
                : run.phase ?? "Analyzing report…"}
            </p>
            {cancelMutation.isError && cancelErrorMessage && (
              <p className="text-xs text-red-600 pl-7">{cancelErrorMessage}</p>
            )}
          </div>
        )}
      </div>

      {run.status !== "done" ? (
        <ProcessingPlaceholder
          status={run.status}
          error={run.error_detail}
          phase={run.phase}
          progressPct={run.progress_pct}
          testsProcessed={run.tests_processed}
          testsTotal={run.tests_total}
        />
      ) : (
        <div className="flex flex-1 overflow-hidden">
          {/* Left panel: Suites (hidden while comparing runs — full width for tables) */}
          {runView !== "compare" && (
          <aside className="w-56 bg-white border-r border-gray-100 overflow-y-auto shrink-0 py-3">
            <p className="px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Suites</p>
            <button
              onClick={() => setSelectedSuite(null)}
              className={cn(
                "w-full text-left px-4 py-2 text-sm flex items-center justify-between transition-colors",
                !selectedSuite ? "bg-indigo-50 text-indigo-700 font-medium" : "text-gray-600 hover:bg-gray-50"
              )}
            >
              <span>All suites</span>
              <span className={cn("text-xs font-bold", !selectedSuite ? "text-indigo-500" : "text-gray-400")}>
                {run.failed}
              </span>
            </button>
            {run.suites
              .filter((s) => s.failed > 0)
              .sort((a, b) => b.failed - a.failed)
              .map((suite) => (
                <button
                  key={suite.id}
                  onClick={() => setSelectedSuite(suite.name === selectedSuite ? null : suite.name)}
                  className={cn(
                    "w-full text-left px-4 py-2 text-sm flex items-center justify-between transition-colors",
                    selectedSuite === suite.name
                      ? "bg-indigo-50 text-indigo-700 font-medium"
                      : "text-gray-600 hover:bg-gray-50"
                  )}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className={cn("w-1.5 h-1.5 rounded-full shrink-0",
                      suite.pass_rate != null && suite.pass_rate >= 90 ? "bg-green-400"
                      : suite.pass_rate != null && suite.pass_rate >= 70 ? "bg-yellow-400"
                      : "bg-red-400"
                    )} />
                    <span className="truncate">{suite.name}</span>
                  </div>
                  <span className="flex flex-col items-end shrink-0 ml-1 tabular-nums">
                    <span className={cn("text-xs font-bold",
                      selectedSuite === suite.name ? "text-indigo-500" : "text-red-500"
                    )}>
                      {suite.failed}
                    </span>
                    {suite.skipped > 0 && (
                      <span className="text-[10px] text-slate-400 font-medium">{suite.skipped} skip</span>
                    )}
                  </span>
                </button>
              ))}
            {run.suites.filter((s) => s.failed === 0).length > 0 && (
              <>
                <p className="px-4 text-xs font-semibold text-gray-300 uppercase tracking-wide mt-3 mb-1">Passing</p>
                {run.suites.filter((s) => s.failed === 0).map((suite) => (
                  <div key={suite.id} className="px-4 py-1.5 text-xs text-gray-400 flex items-center gap-1.5">
                    <div className="w-1.5 h-1.5 rounded-full bg-green-300" />
                    {suite.name}
                  </div>
                ))}
              </>
            )}
          </aside>
          )}

          {/* Main panel: Failure groups, full test list, or run comparison */}
          <main className="flex-1 overflow-y-auto p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setRunView("failures")}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-md transition-colors",
                    runView === "failures"
                      ? "bg-white text-gray-900 shadow-sm"
                      : "text-gray-500 hover:text-gray-700",
                  )}
                >
                  Failure groups
                </button>
                <button
                  type="button"
                  onClick={() => setRunView("all-tests")}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors",
                    runView === "all-tests"
                      ? "bg-white text-gray-900 shadow-sm"
                      : "text-gray-500 hover:text-gray-700",
                  )}
                >
                  <LayoutList className="w-3.5 h-3.5" />
                  All tests
                </button>
                <button
                  type="button"
                  onClick={() => setRunView("compare")}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors",
                    runView === "compare"
                      ? "bg-white text-gray-900 shadow-sm"
                      : "text-gray-500 hover:text-gray-700",
                  )}
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  Compare runs
                </button>
              </div>
              {runView === "all-tests" && selectedSuite && (
                <span className="text-xs text-gray-400">Showing suite: {selectedSuite}</span>
              )}
            </div>

            {runView === "compare" ? (
              <RunComparePanel currentRun={run} />
            ) : runView === "all-tests" ? (
              <RunAllTestsPanel runId={id!} suiteFilter={selectedSuite} />
            ) : (
              <>
                {runView === "failures" && selectedSuite ? (
                  <FailureGroupsSuiteSummaryBanner suiteLabel={selectedSuite} suite={selectedSuiteDetail} />
                ) : null}

                {/* Summary bar */}
                <div className="flex items-center gap-4 text-sm">
                  <span className="font-semibold text-gray-700">
                    {runGroups.length} failure group{runGroups.length !== 1 ? "s" : ""}
                    {selectedSuite ? ` in ${selectedSuite}` : ""}
                  </span>
                  {!selectedSuite && (
                    <>
                      <span className="flex items-center gap-1 text-red-600 font-medium">
                        <span className="w-2 h-2 rounded-full bg-red-400 inline-block" />
                        {newFailures} new
                      </span>
                      <span className="flex items-center gap-1 text-orange-500 font-medium">
                        <span className="w-2 h-2 rounded-full bg-orange-400 inline-block" />
                        {recurringFailures} recurring
                      </span>
                    </>
                  )}
                </div>

                {isLoadingRunGroups && <FailureGroupsLoadingState />}

                {!isLoadingRunGroups && runGroups.length === 0 && (
                  <div className="py-16 text-center text-gray-300 text-sm">
                    No failure groups in this suite.
                  </div>
                )}

                {!isLoadingRunGroups && runGroups.map((group) => (
                  <GroupCard
                    key={group.id}
                    group={group}
                    runId={id!}
                    suiteFilter={selectedSuite}
                    expanded={expandedGroup === group.id}
                    onToggle={() => setExpandedGroup(expandedGroup === group.id ? null : group.id)}
                  />
                ))}
              </>
            )}
          </main>
        </div>
      )}
    </div>
  );
}

const ALL_TESTS_PAGE = 40;
const COMPARE_SUITE_PAGE_SIZE = 50;

function extractRunReportStats(run: TestRun | TestRunDetail) {
  const total = run.total;
  const passed = run.passed;
  const failed = run.failed;
  const skipped = run.skipped;
  const notRun =
    total != null && passed != null && failed != null && skipped != null
      ? Math.max(0, total - passed - failed - skipped)
      : null;
  return {
    total,
    passed,
    failed,
    skipped,
    notRun,
    durationSec: run.duration_sec,
    passRate: run.pass_rate,
  };
}

function formatSignedIntDelta(a: number | null, b: number | null): { text: string; tone: "good" | "bad" | "neutral" } | null {
  if (a == null || b == null) return null;
  const d = b - a;
  if (d === 0) return { text: "0", tone: "neutral" };
  const sign = d > 0 ? "+" : "";
  return {
    text: `${sign}${d.toLocaleString()}`,
    tone: "neutral",
  };
}

/** For metrics where lower target vs baseline is better (failed count, duration). */
function formatCountDeltaLowerBetter(baseline: number | null, target: number | null) {
  const base = formatSignedIntDelta(baseline, target);
  if (!base) return null;
  if (base.text === "0") return { ...base, tone: "neutral" as const };
  const d = (target ?? 0) - (baseline ?? 0);
  return { text: base.text, tone: d < 0 ? ("good" as const) : ("bad" as const) };
}

/** For metrics where higher target is better (passed). */
function formatCountDeltaHigherBetter(baseline: number | null, target: number | null) {
  const base = formatSignedIntDelta(baseline, target);
  if (!base) return null;
  if (base.text === "0") return { ...base, tone: "neutral" as const };
  const d = (target ?? 0) - (baseline ?? 0);
  return { text: base.text, tone: d > 0 ? ("good" as const) : ("bad" as const) };
}

function DeltaBadge({
  delta,
}: {
  delta: { text: string; tone: "good" | "bad" | "neutral" } | null;
}) {
  if (!delta) return <span className="text-gray-400">—</span>;
  const cls =
    delta.tone === "good"
      ? "text-emerald-700"
      : delta.tone === "bad"
        ? "text-red-700"
        : "text-gray-600";
  return <span className={cn("font-medium tabular-nums", cls)}>{delta.text}</span>;
}

function CompareReportSummaryTable({
  baselineRun,
  targetRun,
}: {
  baselineRun: TestRunDetail;
  targetRun: TestRun | null;
}) {
  const b = extractRunReportStats(baselineRun);
  const t = targetRun ? extractRunReportStats(targetRun) : null;

  const rows: Array<{
    label: string;
    bVal: ReactNode;
    tVal: ReactNode;
    delta: { text: string; tone: "good" | "bad" | "neutral" } | null;
    foot?: string;
  }> = [
    {
      label: "Total tests",
      bVal: b.total != null ? b.total.toLocaleString() : "—",
      tVal: t?.total != null ? t.total.toLocaleString() : "—",
      delta: formatSignedIntDelta(b.total, t?.total ?? null),
    },
    {
      label: "Passed",
      bVal: b.passed != null ? b.passed.toLocaleString() : "—",
      tVal: t?.passed != null ? t.passed.toLocaleString() : "—",
      delta: formatCountDeltaHigherBetter(b.passed, t?.passed ?? null),
    },
    {
      label: "Failed",
      bVal: b.failed != null ? b.failed.toLocaleString() : "—",
      tVal: t?.failed != null ? t.failed.toLocaleString() : "—",
      delta: formatCountDeltaLowerBetter(b.failed, t?.failed ?? null),
    },
    {
      label: "Skipped",
      bVal: b.skipped != null ? b.skipped.toLocaleString() : "—",
      tVal: t?.skipped != null ? t.skipped.toLocaleString() : "—",
      delta: formatSignedIntDelta(b.skipped, t?.skipped ?? null),
    },
    {
      label: "Not run / other",
      bVal: b.notRun != null ? b.notRun.toLocaleString() : "—",
      tVal: t?.notRun != null ? t.notRun.toLocaleString() : "—",
      delta: formatSignedIntDelta(b.notRun, t?.notRun ?? null),
      foot: "Tests in report total minus pass, fail, and skip (e.g. not executed).",
    },
    {
      label: "Execution time",
      bVal: formatDuration(b.durationSec),
      tVal: t ? formatDuration(t.durationSec) : "—",
      delta: (() => {
        if (b.durationSec == null || t?.durationSec == null) return null;
        const d = t.durationSec - b.durationSec;
        if (d === 0) return { text: "0", tone: "neutral" as const };
        const sign = d > 0 ? "+" : "−";
        const abs = Math.abs(d);
        const label =
          abs < 60
            ? `${abs.toFixed(0)}s`
            : formatDuration(abs).replace(/^−/, "");
        return {
          text: `${sign}${label}`,
          tone: d < 0 ? ("good" as const) : ("bad" as const),
        };
      })(),
    },
    {
      label: "Pass rate",
      bVal: b.passRate != null ? `${b.passRate}%` : "—",
      tVal: t?.passRate != null ? `${t.passRate}%` : "—",
      delta: (() => {
        if (b.passRate == null || t?.passRate == null) return null;
        const d = t.passRate - b.passRate;
        if (Math.abs(d) < 0.05) return { text: "0 pp", tone: "neutral" as const };
        const sign = d > 0 ? "+" : "";
        return {
          text: `${sign}${d.toFixed(1)} pp`,
          tone: d > 0 ? ("good" as const) : ("bad" as const),
        };
      })(),
    },
  ];

  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b border-gray-100 bg-slate-50/90 text-left">
            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
              Metric
            </th>
            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700">
              Baseline (this run)
            </th>
            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-800">
              Target (compare run)
            </th>
            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
              Change
              <span className="block font-normal normal-case text-[10px] text-gray-400">target − baseline</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {rows.map((row) => (
            <tr key={row.label} className="hover:bg-gray-50/50">
              <td className="px-4 py-2.5 text-gray-700">
                {row.label}
                {row.foot ? (
                  <span className="block text-[10px] font-normal text-gray-400 mt-0.5">{row.foot}</span>
                ) : null}
              </td>
              <td className="px-4 py-2.5 tabular-nums text-gray-900 font-medium">{row.bVal}</td>
              <td className="px-4 py-2.5 tabular-nums text-gray-900 font-medium">{row.tVal}</td>
              <td className="px-4 py-2.5">
                <DeltaBadge delta={row.delta} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FailureGroupsSuiteSummaryBanner({
  suiteLabel,
  suite,
}: {
  suiteLabel: string;
  suite: TestSuite | null;
}) {
  if (!suite) {
    return (
      <div
        className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-950"
        role="region"
        aria-label="Selected suite"
      >
        <p className="font-medium">{suiteLabel}</p>
        <p className="text-xs text-amber-800/90 mt-1">
          Suite totals are not loaded for this selection — try refreshing the page after analysis completes.
        </p>
      </div>
    );
  }

  return (
    <div
      className="rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/90 via-white to-white px-4 py-3 shadow-sm"
      role="region"
      aria-label={`Suite ${suite.name} outcomes`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 gap-y-1">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-900/70">Selected suite</p>
          <p className="font-semibold text-gray-900 truncate" title={suite.name}>
            {suite.name}
          </p>
          <p className="text-[11px] text-gray-500 font-mono truncate mt-0.5" title={suite.full_path}>
            {suite.full_path}
          </p>
        </div>
        {suite.pass_rate != null && (
          <span className="text-xs font-semibold tabular-nums text-gray-700 shrink-0">
            Pass rate <span className="text-indigo-700">{suite.pass_rate}%</span>
          </span>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg bg-white/80 border border-gray-100 px-3 py-2">
          <dt className="text-gray-500 font-medium">Total</dt>
          <dd className="text-lg font-bold tabular-nums text-gray-900">{suite.total.toLocaleString()}</dd>
        </div>
        <div className="rounded-lg bg-white/80 border border-emerald-100 px-3 py-2">
          <dt className="text-emerald-800/90 font-medium">Passed</dt>
          <dd className="text-lg font-bold tabular-nums text-emerald-800">{suite.passed.toLocaleString()}</dd>
        </div>
        <div className="rounded-lg bg-white/80 border border-red-100 px-3 py-2">
          <dt className="text-red-800/90 font-medium">Failed</dt>
          <dd className="text-lg font-bold tabular-nums text-red-700">{suite.failed.toLocaleString()}</dd>
        </div>
        <div className="rounded-lg bg-white/80 border border-amber-100 px-3 py-2">
          <dt className="text-amber-900/90 font-medium">Skipped</dt>
          <dd className="text-lg font-bold tabular-nums text-amber-900">{suite.skipped.toLocaleString()}</dd>
        </div>
      </dl>
      {suite.duration_sec != null && suite.duration_sec > 0 && (
        <p className="mt-2 text-[11px] text-gray-500">
          Execution time (report):{" "}
          <span className="font-medium text-gray-700 tabular-nums">{formatDuration(suite.duration_sec)}</span>
        </p>
      )}
    </div>
  );
}

function suiteDiffAllCount(s: RunCompareSuiteSummary): number {
  return (
    (s.still_failing ?? 0) +
    s.fixed +
    s.new_failed +
    (s.missing_in_target ?? 0)
  );
}

function compareRowPresence(row: RunCompareCaseRow): "both" | "baseline_only" | "target_only" {
  const hasB = row.baseline_status != null;
  const hasT = row.current_status != null;
  if (hasB && hasT) return "both";
  if (hasB && !hasT) return "baseline_only";
  return "target_only";
}

function ComparePresenceBadge({ presence }: { presence: "both" | "baseline_only" | "target_only" }) {
  if (presence === "both") {
    return (
      <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
        Both runs
      </span>
    );
  }
  if (presence === "baseline_only") {
    return (
      <span
        className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
        title="This test failed in the baseline report but has no row in the target report."
      >
        Baseline only
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-900"
      title="This test appears only in the target report (not in the baseline)."
    >
      Target only
    </span>
  );
}

function NotInReportNote({ side }: { side: "baseline" | "target" }) {
  const label = side === "baseline" ? "baseline" : "target";
  return (
    <span className="inline-flex items-center rounded-md border border-dashed border-gray-200 bg-gray-50/80 px-2 py-1 text-[11px] text-gray-500 leading-snug">
      Not in {label} report
    </span>
  );
}

function CompareMessageCell({ text }: { text: string | null | undefined }) {
  const t = text?.trim();
  if (!t) return <span className="text-gray-400">—</span>;
  if (t.length <= 140) {
    return <p className="text-xs text-gray-700 whitespace-pre-wrap leading-snug">{t}</p>;
  }
  return (
    <details className="text-xs group">
      <summary className="cursor-pointer text-indigo-600 list-none [&::-webkit-details-marker]:hidden">
        <span className="underline underline-offset-2 decoration-indigo-300">{t.slice(0, 120)}…</span>
        <span className="text-gray-400 ml-1 font-normal">expand</span>
      </summary>
      <pre className="mt-2 whitespace-pre-wrap text-gray-700 border border-gray-100 rounded-lg p-2 bg-gray-50 max-h-52 overflow-y-auto text-[11px] leading-relaxed">
        {t}
      </pre>
    </details>
  );
}

function statusBadge(status: string | null | undefined) {
  if (status == null) return <span className="text-gray-400 text-xs">—</span>;
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center px-1.5 py-0.5 rounded border text-[10px] font-bold",
        outcomeBadgeClass(status),
      )}
    >
      {outcomeLabel(status)}
    </span>
  );
}

function compareStatusCell(row: RunCompareCaseRow, side: "baseline" | "target") {
  const st = side === "baseline" ? row.baseline_status : row.current_status;
  if (st == null) return <NotInReportNote side={side} />;
  return statusBadge(st);
}

function compareErrorCell(row: RunCompareCaseRow, side: "baseline" | "target") {
  const st = side === "baseline" ? row.baseline_status : row.current_status;
  const msg = side === "baseline" ? row.baseline_message : row.current_message;
  if (st == null) return <NotInReportNote side={side} />;
  return <CompareMessageCell text={msg} />;
}

function CompareRunSideCard({
  role,
  subtitle,
  accent,
  children,
}: {
  role: string;
  subtitle: string;
  accent: "slate" | "indigo";
  children: ReactNode;
}) {
  const box =
    accent === "indigo"
      ? "border-indigo-200 bg-gradient-to-b from-indigo-50/50 to-white"
      : "border-slate-200 bg-gradient-to-b from-slate-50/60 to-white";
  return (
    <div className={cn("rounded-xl border p-4 shadow-sm", box)}>
      <div className="mb-3">
        <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">{role}</p>
        <p className="text-xs text-gray-400 mt-0.5 leading-snug">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

function RunComparePanel({ currentRun }: { currentRun: TestRunDetail }) {
  const projectId = useProjectId();
  const [targetId, setTargetId] = useState("");
  const [expandedSuitePath, setExpandedSuitePath] = useState<string | null>(null);
  const [suiteDiffFilter, setSuiteDiffFilter] = useState<RunCompareSuiteDiffFilter>("all");
  const [suiteCasePage, setSuiteCasePage] = useState(1);
  const [suiteSearch, setSuiteSearch] = useState("");

  const { data: runsPage, isPending: runsPickerLoading } = useQuery({
    queryKey: ["runs", projectId, "compare-picker"],
    queryFn: () => runsApi.list({ project_id: projectId!, limit: 80 }),
    enabled: !!projectId,
    staleTime: 60_000,
  });

  const doneRuns = useMemo(() => {
    if (!runsPage?.items) return [];
    return runsPage.items.filter((r) => r.status === "done");
  }, [runsPage?.items]);

  const targetOptions = useMemo(
    () => doneRuns.filter((r) => r.id !== currentRun.id),
    [doneRuns, currentRun.id],
  );

  useEffect(() => {
    if (!targetOptions.length) {
      setTargetId("");
      return;
    }
    setTargetId((t) => (t && targetOptions.some((r) => r.id === t) ? t : targetOptions[0].id));
  }, [targetOptions]);

  useEffect(() => {
    setExpandedSuitePath(null);
    setSuiteDiffFilter("all");
    setSuiteCasePage(1);
    setSuiteSearch("");
  }, [targetId]);

  const selectedTarget = targetOptions.find((r) => r.id === targetId);

  const baselineReady = currentRun.status === "done";
  const canCompare = baselineReady && Boolean(targetId);

  const {
    data: suitesData,
    isLoading: suitesLoading,
    error: suitesError,
    isFetching: suitesFetching,
  } = useQuery({
    queryKey: ["run-compare-suites", currentRun.id, targetId],
    queryFn: () => runsApi.compareSuites(currentRun.id, targetId),
    enabled: canCompare,
    staleTime: 60_000,
  });

  const suitesListBusy = canCompare && (suitesLoading || suitesFetching) && !suitesData;

  const {
    data: suiteCasesData,
    isLoading: suiteCasesLoading,
    isFetching: suiteCasesFetching,
    error: suiteCasesError,
  } = useQuery({
    queryKey: [
      "run-compare-suite-cases",
      currentRun.id,
      targetId,
      expandedSuitePath,
      suiteDiffFilter,
      suiteCasePage,
    ],
    queryFn: () =>
      runsApi.compareSuiteCases(currentRun.id, targetId, {
        suite_full_path: expandedSuitePath!,
        diff_filter: suiteDiffFilter,
        page: suiteCasePage,
        limit: COMPARE_SUITE_PAGE_SIZE,
      }),
    enabled: canCompare && expandedSuitePath != null,
    staleTime: 60_000,
    placeholderData: (previousData) => previousData,
  });

  const suiteCasesBusy =
    canCompare && expandedSuitePath != null && (suiteCasesLoading || suiteCasesFetching);

  const summary = suitesData?.summary;

  const filteredSortedSuites = useMemo(() => {
    const list = suitesData?.suites ?? [];
    const q = suiteSearch.trim().toLowerCase();
    const filtered = q
      ? list.filter((s: RunCompareSuiteSummary) => {
          const path = s.suite_full_path.toLowerCase();
          const leaf = path.includes(".") ? path.slice(path.lastIndexOf(".") + 1) : path;
          return path.includes(q) || leaf.includes(q);
        })
      : [...list];
    filtered.sort((a: RunCompareSuiteSummary, b: RunCompareSuiteSummary) => {
      const fa = a.baseline.failed + a.target.failed;
      const fb = b.baseline.failed + b.target.failed;
      if (fb !== fa) return fb - fa;
      return a.suite_full_path.toLowerCase().localeCompare(b.suite_full_path.toLowerCase());
    });
    return filtered;
  }, [suitesData?.suites, suiteSearch]);

  useEffect(() => {
    if (!expandedSuitePath) return;
    if (!filteredSortedSuites.some((s: RunCompareSuiteSummary) => s.suite_full_path === expandedSuitePath)) {
      setExpandedSuitePath(null);
    }
  }, [filteredSortedSuites, expandedSuitePath]);

  useEffect(() => {
    if (!suiteCasesData) return;
    const total = suiteCasesData.items_total;
    const maxPage = Math.max(1, Math.ceil(total / COMPARE_SUITE_PAGE_SIZE));
    setSuiteCasePage((p) => Math.min(p, maxPage));
  }, [suiteCasesData?.items_total, suiteDiffFilter, expandedSuitePath]);

  const toggleSuite = (path: string) => {
    setExpandedSuitePath((prev) => {
      if (prev === path) return null;
      setSuiteDiffFilter("all");
      setSuiteCasePage(1);
      return path;
    });
  };

  const suiteCaseRows: RunCompareCaseRow[] = suiteCasesData?.items ?? [];
  const suiteCaseTotal = suiteCasesData?.items_total ?? 0;
  const suiteCaseTotalPages = Math.max(1, Math.ceil(suiteCaseTotal / COMPARE_SUITE_PAGE_SIZE));
  const suiteRangeFrom =
    suiteCaseTotal === 0 ? 0 : (suiteCasePage - 1) * COMPARE_SUITE_PAGE_SIZE + 1;
  const suiteRangeTo = Math.min(suiteCasePage * COMPARE_SUITE_PAGE_SIZE, suiteCaseTotal);

  const error = suitesError ?? suiteCasesError;
  const errDetail =
    error && typeof error === "object" && error !== null && "response" in error
      ? (error as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
      : undefined;
  const errMsg =
    typeof errDetail === "string"
      ? errDetail
      : error instanceof Error
        ? error.message
        : "Request failed";

  const suiteCasesErrDetail =
    suiteCasesError &&
    typeof suiteCasesError === "object" &&
    suiteCasesError !== null &&
    "response" in suiteCasesError
      ? (suiteCasesError as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
      : undefined;
  const suiteCasesErrMsg =
    typeof suiteCasesErrDetail === "string"
      ? suiteCasesErrDetail
      : suiteCasesError instanceof Error
        ? suiteCasesError.message
        : suiteCasesError
          ? "Request failed"
          : null;

  return (
    <div className="rounded-xl border border-gray-200 bg-white overflow-hidden shadow-sm">
      <div className="px-4 py-4 border-b border-gray-100 bg-gray-50/80 space-y-4">
        <p className="text-sm text-gray-600 leading-relaxed">
          The <span className="font-semibold text-gray-800">baseline</span> is always{" "}
          <span className="font-semibold text-gray-800">this test run</span> (the one you opened). Pick a{" "}
          <span className="font-semibold text-gray-800">target</span> run (after your fixes). Open each suite to see
          what was fixed, what is newly failing, and cases only on one side — with filters and paging.
        </p>

        {!baselineReady ? (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
            Comparison is available after this run finishes processing (baseline must be complete).
          </p>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2">
          <CompareRunSideCard
            role="Baseline"
            subtitle="This page's run — fixed as baseline. Left columns show its outcomes and errors."
            accent="slate"
          >
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/90 px-3 py-2.5 space-y-2">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden />
                Current test run (baseline)
              </p>
              <p className="font-semibold text-gray-900 leading-snug text-sm">
                {currentRun.name ?? `Run ${currentRun.id.slice(0, 8)}`}
              </p>
              <p className="text-xs text-gray-500">{new Date(currentRun.created_at).toLocaleString()}</p>
              <p className="text-xs">
                <span className="text-gray-400">Failed tests</span>{" "}
                <span className="font-bold text-red-600 tabular-nums">{currentRun.failed ?? "—"}</span>
              </p>
              <p className="text-xs text-gray-600 flex items-start gap-2 pt-0.5">
                <User className="w-3.5 h-3.5 text-gray-400 shrink-0 mt-0.5" aria-hidden />
                <span>
                  <span className="text-gray-400">Uploader</span>{" "}
                  <span className="font-medium text-gray-700">{uploaderLabel(currentRun.uploader) ?? "—"}</span>
                </span>
              </p>
            </div>
          </CompareRunSideCard>

          <CompareRunSideCard
            role="Target"
            subtitle="Choose another completed run. Right columns show that run's outcomes and errors."
            accent="indigo"
          >
            {runsPickerLoading && baselineReady ? (
              <div
                className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 mb-3 text-xs text-gray-600"
                role="status"
                aria-live="polite"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-gray-500" aria-hidden />
                Loading runs…
              </div>
            ) : null}
            {suitesListBusy ? (
              <div
                className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/90 px-3 py-2 mb-3 text-xs font-medium text-indigo-900"
                role="status"
                aria-live="polite"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-indigo-600" aria-hidden />
                Loading suite comparison…
              </div>
            ) : null}
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              disabled={
                targetOptions.length === 0 || !baselineReady || suitesListBusy || runsPickerLoading
              }
              className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 disabled:opacity-60"
            >
              {targetOptions.length === 0 ? (
                <option value="">
                  {!baselineReady
                    ? "Baseline must finish processing first"
                    : "No other completed runs in this project"}
                </option>
              ) : (
                targetOptions.map((r: TestRun) => (
                  <option key={r.id} value={r.id}>
                    {(r.name ?? `Run ${r.id.slice(0, 8)}`) +
                      " · " +
                      new Date(r.created_at).toLocaleString() +
                      (r.failed != null ? ` · ${r.failed} failed` : "")}
                  </option>
                ))
              )}
            </select>
            {selectedTarget ? (
              <div className="pt-3 mt-3 border-t border-indigo-100 space-y-2 text-sm">
                <p className="font-semibold text-gray-900 leading-snug">
                  {selectedTarget.name ?? `Run ${selectedTarget.id.slice(0, 8)}`}
                </p>
                <p className="text-xs text-gray-500">{new Date(selectedTarget.created_at).toLocaleString()}</p>
                <p className="text-xs">
                  <span className="text-gray-400">Failed tests</span>{" "}
                  <span className="font-bold text-red-600 tabular-nums">{selectedTarget.failed ?? "—"}</span>
                </p>
                <p className="text-xs text-gray-600 flex items-start gap-2 pt-0.5">
                  <User className="w-3.5 h-3.5 text-gray-400 shrink-0 mt-0.5" aria-hidden />
                  <span>
                    <span className="text-gray-400">Uploader</span>{" "}
                    <span className="font-medium text-gray-700">
                      {uploaderLabel(selectedTarget.uploader) ?? "—"}
                    </span>
                  </span>
                </p>
              </div>
            ) : (
              <p className="text-xs text-gray-400 pt-2">Choose a completed run.</p>
            )}
          </CompareRunSideCard>
        </div>
      </div>

      {suitesError ? (
        <div className="px-4 py-8 text-sm text-red-600 text-center">{errMsg}</div>
      ) : null}

      {!suitesError && canCompare && suitesLoading && !suitesData ? (
        <div
          className="flex flex-col items-center justify-center gap-3 py-20 px-4 border-t border-gray-100 bg-white text-sm text-gray-600"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500" aria-hidden />
          Loading suite comparison…
        </div>
      ) : null}

      {!suitesError && suitesData && summary ? (
        <>
          <div className="border-b border-gray-100 bg-white px-4 py-4 space-y-6">
            <section>
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                Report summary
              </h3>
              <p className="mt-1 text-xs text-gray-500 leading-relaxed">
                From each run&apos;s report totals (aligned with the run list).{" "}
                <span className="font-medium text-gray-600">Change</span> is target − baseline; hints assume fewer
                failures and faster execution are better for release readiness.
              </p>
              <CompareReportSummaryTable baselineRun={currentRun} targetRun={selectedTarget ?? null} />
            </section>

            <section className="border-t border-gray-100 pt-5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                Matched tests between runs
              </h3>
              <p className="mt-1 text-xs text-gray-500 mb-3 leading-relaxed">
                Identity-level comparison: what stayed broken, what cleared, outcome differences, and baseline failures
                absent from the target report.
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-lg border border-gray-100 bg-gray-50/90 px-3 py-2">
                  <span className="text-gray-500 block">Still failing</span>
                  <span className="font-bold tabular-nums text-gray-900">{summary.still_failing}</span>
                </div>
                <div className="rounded-lg border border-emerald-100 bg-emerald-50/80 px-3 py-2">
                  <span className="text-emerald-800/90 block">Fixed</span>
                  <span className="font-bold tabular-nums text-emerald-900">{summary.fixed}</span>
                </div>
                <div className="rounded-lg border border-rose-100 bg-rose-50/80 px-3 py-2">
                  <span className="text-rose-800/90 block">Difference</span>
                  <span className="font-bold tabular-nums text-rose-900">{summary.new_failures}</span>
                </div>
                <div className="rounded-lg border border-amber-100 bg-amber-50/80 px-3 py-2">
                  <span className="text-amber-900/90 block">Missing in target</span>
                  <span className="font-bold tabular-nums text-amber-950">{summary.missing_in_current}</span>
                </div>
              </div>
            </section>
          </div>

          <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="relative flex-1 min-w-0 max-w-xl">
              <label htmlFor="compare-suite-search" className="sr-only">
                Search suites by name or path
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                aria-hidden
              />
              <input
                id="compare-suite-search"
                type="search"
                value={suiteSearch}
                onChange={(e) => setSuiteSearch(e.target.value)}
                placeholder="Search suites by name or path…"
                className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 shadow-sm focus:border-indigo-300 focus:outline-none focus:ring-1 focus:ring-indigo-200"
                autoComplete="off"
              />
            </div>
            <p className="text-[11px] text-gray-500 shrink-0">
              Suites ordered by failed cases (baseline + target, highest first).
            </p>
          </div>

          <div className="border-t border-gray-100 divide-y divide-gray-100">
            {suitesData.suites.length === 0 ? (
              <p className="py-12 text-center text-sm text-gray-400 px-4">No suites to compare.</p>
            ) : filteredSortedSuites.length === 0 ? (
              <p className="py-12 text-center text-sm text-gray-400 px-4">
                No suites match &ldquo;{suiteSearch.trim()}&rdquo;.
              </p>
            ) : (
              filteredSortedSuites.map((suite: RunCompareSuiteSummary) => {
                const isOpen = expandedSuitePath === suite.suite_full_path;
                const b = suite.baseline;
                const t = suite.target;
                const allN = suiteDiffAllCount(suite);
                const suiteFilters: Array<{
                  key: RunCompareSuiteDiffFilter;
                  label: string;
                  n: number;
                }> = [
                  { key: "all", label: "All changes", n: allN },
                  { key: "baseline_only", label: "Baseline only", n: suite.baseline_only },
                  { key: "target_only", label: "Target only", n: suite.target_only },
                  { key: "new_failed", label: "Difference", n: suite.new_failed },
                  { key: "fixed", label: "Fixed", n: suite.fixed },
                ];
                return (
                  <div key={suite.suite_full_path} className="bg-white">
                    <button
                      type="button"
                      onClick={() => toggleSuite(suite.suite_full_path)}
                      className="w-full flex items-start gap-2 px-4 py-3 text-left hover:bg-gray-50/80 transition-colors"
                    >
                      <span className="mt-0.5 shrink-0 text-gray-400">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4" aria-hidden />
                        ) : (
                          <ChevronRight className="w-4 h-4" aria-hidden />
                        )}
                      </span>
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="font-mono text-xs text-gray-800 break-all leading-snug">
                          {suite.suite_full_path}
                        </p>
                        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-600">
                          <span>
                            <span className="font-semibold text-slate-700">Baseline</span>
                            <span className="tabular-nums">
                              {" "}
                              · {b.total} cases ·{" "}
                              <span className="text-emerald-700">{b.passed} pass</span> ·{" "}
                              <span className="text-red-600">{b.failed} fail</span> ·{" "}
                              <span className="text-amber-800">{b.skipped} skip</span>
                            </span>
                          </span>
                          <span>
                            <span className="font-semibold text-indigo-800">Target</span>
                            <span className="tabular-nums">
                              {" "}
                              · {t.total} cases ·{" "}
                              <span className="text-emerald-700">{t.passed} pass</span> ·{" "}
                              <span className="text-red-600">{t.failed} fail</span> ·{" "}
                              <span className="text-amber-800">{t.skipped} skip</span>
                            </span>
                          </span>
                        </div>
                      </div>
                    </button>

                    {isOpen ? (
                      <div className="px-4 pb-4 pt-0 border-t border-gray-50 bg-gray-50/40">
                        <div
                          className={cn(
                            "flex flex-wrap gap-2 py-3 transition-opacity",
                            suiteCasesBusy && expandedSuitePath === suite.suite_full_path && "opacity-70",
                          )}
                          role="group"
                          aria-label="Suite diff filters"
                        >
                          {suiteFilters.map(({ key, label, n }) => (
                            <button
                              key={key}
                              type="button"
                              disabled={n === 0}
                              aria-pressed={suiteDiffFilter === key}
                              onClick={() => {
                                setSuiteDiffFilter(key);
                                setSuiteCasePage(1);
                              }}
                              className={cn(
                                "rounded-md border px-2.5 py-1.5 text-left text-[11px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed",
                                suiteDiffFilter === key
                                  ? "border-indigo-300 bg-indigo-50 ring-1 ring-indigo-200"
                                  : "border-gray-200 bg-white hover:border-gray-300",
                              )}
                            >
                              <span className="text-gray-600 font-medium block">{label}</span>
                              <span className="font-bold tabular-nums text-gray-900">{n}</span>
                            </button>
                          ))}
                        </div>

                        <div className="relative rounded-lg border border-gray-200 bg-white overflow-hidden min-h-[10rem]">
                          {suiteCasesError ? (
                            <p className="p-6 text-sm text-red-600 text-center">
                              {suiteCasesErrMsg ?? errMsg}
                            </p>
                          ) : null}
                          {!suiteCasesError && suiteCasesBusy ? (
                            <div
                              className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white/85 backdrop-blur-[1px]"
                              role="status"
                              aria-live="polite"
                              aria-busy="true"
                            >
                              <Loader2 className="w-7 h-7 animate-spin text-indigo-500" aria-hidden />
                              <span className="text-xs font-semibold text-indigo-900">Loading cases…</span>
                            </div>
                          ) : null}
                          {!suiteCasesError && suiteCaseRows.length === 0 ? (
                            <p className="py-12 text-center text-sm text-gray-400">No cases for this filter.</p>
                          ) : null}
                          {!suiteCasesError && suiteCaseRows.length > 0 ? (
                            <table
                              className={cn(
                                "w-full text-sm",
                                suiteCasesBusy && "opacity-50 pointer-events-none",
                              )}
                            >
                              <thead>
                                <tr className="border-b border-gray-100 text-left text-[10px] font-semibold text-gray-400 uppercase tracking-wide bg-gray-50/50">
                                  <th className="px-4 py-2 w-[24%]">Test</th>
                                  <th className="px-4 py-2 w-[11%]">Coverage</th>
                                  <th className="px-4 py-2 w-[9%]">Baseline</th>
                                  <th className="px-4 py-2 w-[9%]">Target</th>
                                  <th className="px-4 py-2 w-[21%]">Baseline error</th>
                                  <th className="px-4 py-2 w-[21%]">Target error</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-50">
                                {suiteCaseRows.map((row) => (
                                  <tr key={row.identity_id} className="hover:bg-gray-50/60 align-top">
                                    <td className="px-4 py-2.5">
                                      <div className="font-medium text-gray-800 leading-snug">{row.test_name}</div>
                                      {row.baseline_status === "FAIL" &&
                                      row.current_status === "FAIL" &&
                                      row.message_changed ? (
                                        <span className="inline-block mt-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-100 rounded px-1.5 py-0.5">
                                          Different error text
                                        </span>
                                      ) : null}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <ComparePresenceBadge presence={compareRowPresence(row)} />
                                    </td>
                                    <td className="px-4 py-2.5">{compareStatusCell(row, "baseline")}</td>
                                    <td className="px-4 py-2.5">{compareStatusCell(row, "target")}</td>
                                    <td className="px-4 py-2.5">{compareErrorCell(row, "baseline")}</td>
                                    <td className="px-4 py-2.5">{compareErrorCell(row, "target")}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          ) : null}
                        </div>

                        {suiteCasesData && suiteCaseTotal > 0 ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 text-xs text-gray-600">
                            <p className="tabular-nums">
                              Showing{" "}
                              <span className="font-semibold text-gray-800">{suiteRangeFrom}</span>
                              {" – "}
                              <span className="font-semibold text-gray-800">{suiteRangeTo}</span>
                              {" of "}
                              <span className="font-semibold text-gray-800">{suiteCaseTotal}</span>
                              <span className="text-gray-400"> · {COMPARE_SUITE_PAGE_SIZE} per page</span>
                            </p>
                            {suiteCaseTotalPages > 1 ? (
                              <div className="flex items-center gap-1 sm:gap-2">
                                <button
                                  type="button"
                                  disabled={suiteCasePage <= 1 || suiteCasesBusy}
                                  onClick={() => setSuiteCasePage(1)}
                                  className={cn(
                                    "rounded-lg border px-2 py-1 font-medium text-gray-700 bg-white",
                                    suiteCasePage <= 1 || suiteCasesBusy
                                      ? "opacity-40 cursor-not-allowed border-gray-100"
                                      : "border-gray-200 hover:bg-gray-50",
                                  )}
                                >
                                  First
                                </button>
                                <button
                                  type="button"
                                  disabled={suiteCasePage <= 1 || suiteCasesBusy}
                                  onClick={() => setSuiteCasePage((p) => Math.max(1, p - 1))}
                                  className={cn(
                                    "rounded-lg border border-gray-200 bg-white p-1.5 text-gray-700",
                                    suiteCasePage <= 1 || suiteCasesBusy
                                      ? "opacity-40 cursor-not-allowed"
                                      : "hover:bg-gray-50",
                                  )}
                                  aria-label="Previous page"
                                >
                                  <ChevronLeft className="w-4 h-4" />
                                </button>
                                <span className="tabular-nums font-medium text-gray-800 px-1 min-w-[6rem] text-center">
                                  Page {suiteCasePage} / {suiteCaseTotalPages}
                                </span>
                                <button
                                  type="button"
                                  disabled={suiteCasePage >= suiteCaseTotalPages || suiteCasesBusy}
                                  onClick={() =>
                                    setSuiteCasePage((p) => Math.min(suiteCaseTotalPages, p + 1))
                                  }
                                  className={cn(
                                    "rounded-lg border border-gray-200 bg-white p-1.5 text-gray-700",
                                    suiteCasePage >= suiteCaseTotalPages || suiteCasesBusy
                                      ? "opacity-40 cursor-not-allowed"
                                      : "hover:bg-gray-50",
                                  )}
                                  aria-label="Next page"
                                >
                                  <ChevronRight className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={suiteCasePage >= suiteCaseTotalPages || suiteCasesBusy}
                                  onClick={() => setSuiteCasePage(suiteCaseTotalPages)}
                                  className={cn(
                                    "rounded-lg border px-2 py-1 font-medium text-gray-700 bg-white",
                                    suiteCasePage >= suiteCaseTotalPages || suiteCasesBusy
                                      ? "opacity-40 cursor-not-allowed border-gray-100"
                                      : "border-gray-200 hover:bg-gray-50",
                                  )}
                                >
                                  Last
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : null}

      {!suitesError && !suitesLoading && baselineReady && targetOptions.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-400">
          Need at least one other completed run in this project to compare against this run.
        </p>
      ) : null}
    </div>
  );
}

function outcomeLabel(status: string): string {
  return status === "NOT_RUN" ? "NOT RUN" : status;
}

function occurrenceKindBadgeClass(kind: string | null) {
  if (kind === "RETRY") return "bg-amber-100 text-amber-900 border-amber-200";
  if (kind === "DUPLICATED") return "bg-violet-100 text-violet-900 border-violet-200";
  return "";
}

function RunAllTestsPanel({ runId, suiteFilter }: { runId: string; suiteFilter: string | null }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setPage(1);
    setExpandedGroups(new Set());
  }, [search, statusFilter, suiteFilter]);

  const { data, isLoading } = useQuery({
    queryKey: ["run-cases", runId, suiteFilter ?? "__all__", page, search, statusFilter],
    queryFn: () =>
      runsApi.listTestCases(runId, {
        page,
        limit: ALL_TESTS_PAGE,
        suite: suiteFilter || undefined,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
      }),
    enabled: !!runId,
    staleTime: 30_000,
  });

  const totalGroups = data?.total ?? 0;
  const totalOutcomes = data?.total_outcomes ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalGroups / ALL_TESTS_PAGE));

  const toggleGroup = (identityId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(identityId)) next.delete(identityId);
      else next.add(identityId);
      return next;
    });
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-gray-100 bg-gray-50/80">
        <div className="relative flex-1 min-w-[180px] max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search test name…"
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-indigo-400"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white text-gray-700"
        >
          <option value="">All outcomes</option>
          <option value="PASS">PASS</option>
          <option value="FAIL">FAIL</option>
          <option value="SKIP">SKIP</option>
          <option value="NOT_RUN">NOT RUN</option>
        </select>
        <span className="text-xs text-gray-400 ml-auto tabular-nums text-right">
          {totalGroups.toLocaleString()} test{totalGroups !== 1 ? "s" : ""}
          {totalOutcomes !== totalGroups ? (
            <span className="block text-[10px] text-gray-400 font-normal">
              {totalOutcomes.toLocaleString()} outcome{totalOutcomes !== 1 ? "s" : ""} stored
            </span>
          ) : null}
        </span>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
          Loading tests…
        </div>
      ) : !data || data.items.length === 0 ? (
        <p className="py-14 text-center text-sm text-gray-400">
          No tests match the current filters.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-[24px_88px_1fr_140px_72px_1fr] gap-2 px-4 py-2 bg-gray-50 text-[10px] font-semibold text-gray-400 uppercase tracking-wide border-b border-gray-100">
            <span />
            <span>Outcome</span>
            <span>Test</span>
            <span>Suite</span>
            <span className="text-right">Time</span>
            <span>Message</span>
          </div>
          <div className="divide-y divide-gray-50 max-h-[min(70vh,560px)] overflow-y-auto">
            {data.items.map((group: RunTestCaseGroupItem) => {
              const primary = group.outcomes[0]!;
              const multi = group.outcomes.length > 1;
              const expanded = expandedGroups.has(group.test_case_identity_id);
              return (
                <div key={group.test_case_identity_id} className="bg-white">
                  <div
                    className={cn(
                      "grid grid-cols-[24px_88px_1fr_140px_72px_1fr] gap-2 px-4 py-2.5 items-start text-sm",
                      multi && "cursor-pointer hover:bg-gray-50/80",
                    )}
                    onClick={() => multi && toggleGroup(group.test_case_identity_id)}
                    onKeyDown={(e) => {
                      if (!multi) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleGroup(group.test_case_identity_id);
                      }
                    }}
                    role={multi ? "button" : undefined}
                    tabIndex={multi ? 0 : undefined}
                    aria-expanded={multi ? expanded : undefined}
                  >
                    <span className="flex items-start justify-center pt-0.5">
                      {multi ? (
                        expanded ? (
                          <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" aria-hidden />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" aria-hidden />
                        )
                      ) : (
                        <span className="w-4 h-4" aria-hidden />
                      )}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center justify-center px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0",
                        outcomeBadgeClass(primary.status),
                      )}
                    >
                      {outcomeLabel(primary.status)}
                    </span>
                    <span className="text-gray-800 leading-snug min-w-0 break-words" title={group.name}>
                      <span className="font-medium">{group.name}</span>
                      {multi ? (
                        <span className="ml-2 text-[10px] font-semibold text-indigo-600 tabular-nums">
                          {group.outcomes.length} outcomes
                        </span>
                      ) : null}
                    </span>
                    <span className="text-xs text-gray-400 truncate" title={group.suite_full_path}>
                      {group.suite_name}
                    </span>
                    <span className="text-xs text-gray-500 text-right tabular-nums whitespace-nowrap">
                      {primary.duration_sec != null ? `${primary.duration_sec.toFixed(1)}s` : "—"}
                    </span>
                    <span
                      className="text-xs text-gray-400 line-clamp-2 min-w-0 break-words"
                      title={primary.message ?? undefined}
                    >
                      {primary.message ?? "—"}
                    </span>
                  </div>
                  {multi && expanded
                    ? group.outcomes.slice(1).map((occ: RunTestCaseOccurrenceOut) => (
                        <div
                          key={occ.id}
                          className="grid grid-cols-[24px_88px_1fr_140px_72px_1fr] gap-2 pl-4 pr-4 py-2 items-start text-sm bg-slate-50/70 border-t border-gray-100/80"
                        >
                          <span className="w-4 h-4 shrink-0" aria-hidden />
                          <span
                            className={cn(
                              "inline-flex flex-col gap-1 items-stretch shrink-0",
                            )}
                          >
                            <span
                              className={cn(
                                "inline-flex items-center justify-center px-1.5 py-0.5 rounded border text-[10px] font-bold",
                                outcomeBadgeClass(occ.status),
                              )}
                            >
                              {outcomeLabel(occ.status)}
                            </span>
                            {occ.occurrence_kind ? (
                              <span
                                className={cn(
                                  "text-center text-[9px] font-bold uppercase tracking-wide rounded border px-1 py-0.5",
                                  occurrenceKindBadgeClass(occ.occurrence_kind),
                                )}
                              >
                                {occ.occurrence_kind}
                              </span>
                            ) : null}
                          </span>
                          <span className="text-gray-700 leading-snug min-w-0 break-words text-xs">
                            Attempt {occ.occurrence_index + 1}
                            <span className="text-gray-400 font-normal"> · same test identity</span>
                          </span>
                          <span className="text-xs text-gray-400 truncate">{group.suite_name}</span>
                          <span className="text-xs text-gray-500 text-right tabular-nums whitespace-nowrap">
                            {occ.duration_sec != null ? `${occ.duration_sec.toFixed(1)}s` : "—"}
                          </span>
                          <span
                            className="text-xs text-gray-500 line-clamp-2 min-w-0 break-words"
                            title={occ.message ?? undefined}
                          >
                            {occ.message ?? "—"}
                          </span>
                        </div>
                      ))
                    : null}
                </div>
              );
            })}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-2 border-t border-gray-100 bg-gray-50/60 text-xs text-gray-500">
              <span>
                Page {page} / {totalPages}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2 py-1 rounded border border-gray-200 bg-white disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2 py-1 rounded border border-gray-200 bg-white disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Group Card ─────────────────────────────────────────────────────────────────

const PAGE_SIZE = 25;
type GroupTab = "cases" | "analysis";

function GroupCard({ group, runId, suiteFilter, expanded, onToggle }: {
  group: RunFailureGroup;
  runId: string;
  suiteFilter: string | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const [tab,    setTab]    = useState<GroupTab>("cases");
  const [search, setSearch] = useState("");
  const [page,   setPage]   = useState(1);

  const { data: fullGroup } = useFullGroup(group.id);

  useEffect(() => { setPage(1); }, [search]);
  useEffect(() => { if (!expanded) { setSearch(""); setPage(1); setTab("cases"); } }, [expanded]);

  const { data: casePage, isLoading: casesLoading } = useGroupCases(
    group.id, runId, expanded, { page, limit: PAGE_SIZE, search, suite: suiteFilter }
  );

  const totalCases  = casePage?.total ?? group.count;
  const totalPages  = Math.ceil(totalCases / PAGE_SIZE);
  const displayTotal = search ? casePage?.total ?? 0 : group.count;

  return (
    <div className={cn(
      "bg-white border rounded-xl overflow-hidden transition-all",
      group.is_new ? "border-red-200" : "border-gray-200",
      expanded && "shadow-sm"
    )}>
      {/* Card header */}
      <div
        className="flex items-center gap-3 px-4 py-3.5 cursor-pointer hover:bg-gray-50 transition-colors"
        onClick={onToggle}
      >
        <span className={cn(
          "shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold border",
          priorityColor(group.priority)
        )}>
          {group.priority}
        </span>

        <div className="shrink-0 text-center w-10">
          <span className="text-lg font-black text-gray-800 leading-none">{group.count}</span>
          <p className="text-xs text-gray-400 leading-none">cases</p>
        </div>

        <div className="flex-1 min-w-0">
          <p className="font-mono text-xs text-gray-700 truncate">{group.sample_message}</p>
          <div className="flex items-center gap-2 mt-1">
            {group.is_new && (
              <span className="text-xs bg-red-50 text-red-600 border border-red-200 px-1.5 py-0.5 rounded font-medium">NEW</span>
            )}
            {group.classification && (
              <span className="text-xs text-gray-400 capitalize">{group.classification.replace(/_/g, " ")}</span>
            )}
            {!suiteFilter && group.affected_suites.length > 0 && (
              <span className="text-xs text-gray-400">· {group.affected_suites.join(", ")}</span>
            )}
          </div>
        </div>

        {expanded
          ? <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />
          : <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />}
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-gray-100">
          {/* Tab strip */}
          <div className="flex bg-gray-50 border-b border-gray-100 px-4 gap-1">
            <TabButton active={tab === "cases"} onClick={() => setTab("cases")}>
              Failed Cases
              <span className={cn(
                "ml-1.5 text-xs px-1.5 py-0.5 rounded-full font-bold",
                tab === "cases" ? "bg-indigo-100 text-indigo-700" : "bg-gray-200 text-gray-500"
              )}>
                {group.count}
              </span>
            </TabButton>
            <TabButton active={tab === "analysis"} onClick={() => setTab("analysis")}>
              <Sparkles className="w-3 h-3 mr-1" /> AI Analysis
            </TabButton>
          </div>

          {/* ── Cases tab ── */}
          {tab === "cases" && (
            <div className="bg-white">
              {/* Search + pagination header */}
              <div className="flex items-center gap-3 px-4 py-2.5 border-b border-gray-100 bg-gray-50/60">
                <div className="relative flex-1 max-w-xs">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    placeholder="Filter by test name or suite…"
                    className="w-full pl-8 pr-7 py-1.5 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-indigo-400"
                  />
                  {search && (
                    <button
                      onClick={(e) => { e.stopPropagation(); setSearch(""); }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 ml-auto text-xs text-gray-400 shrink-0">
                  {casesLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-300" />
                  ) : (
                    <span>
                      {search
                        ? `${displayTotal} match${displayTotal !== 1 ? "es" : ""}`
                        : `Showing ${Math.min((page - 1) * PAGE_SIZE + 1, totalCases)}–${Math.min(page * PAGE_SIZE, totalCases)} of ${totalCases}`}
                    </span>
                  )}

                  {totalPages > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => { e.stopPropagation(); setPage((p) => Math.max(1, p - 1)); }}
                        disabled={page === 1}
                        className="p-1 rounded hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-medium text-gray-600">{page} / {totalPages}</span>
                      <button
                        onClick={(e) => { e.stopPropagation(); setPage((p) => Math.min(totalPages, p + 1)); }}
                        disabled={page === totalPages}
                        className="p-1 rounded hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Case rows */}
              {casesLoading ? (
                <div className="space-y-px">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="grid grid-cols-[1fr_160px_80px_80px] gap-2 px-5 py-2.5 animate-pulse">
                      <div className="h-3.5 bg-gray-100 rounded w-3/4" />
                      <div className="h-3.5 bg-gray-100 rounded w-20" />
                      <div className="h-3.5 bg-gray-100 rounded ml-auto w-12" />
                      <div className="h-3.5 bg-gray-100 rounded ml-auto w-14" />
                    </div>
                  ))}
                </div>
              ) : casePage && casePage.items.length > 0 ? (
                <div>
                  <div className="grid grid-cols-[1fr_160px_80px_80px] gap-2 px-5 py-2 bg-gray-50 text-xs font-semibold text-gray-400 uppercase tracking-wide border-b border-gray-100">
                    <span>Test Case</span>
                    <span>Suite</span>
                    <span className="text-right">Duration</span>
                    <span className="text-right">Prev Run</span>
                  </div>
                  <div className="divide-y divide-gray-50">
                    {casePage.items.map((tc) => (
                      <CaseRow key={tc.id} tc={tc} />
                    ))}
                  </div>
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between px-5 py-2.5 border-t border-gray-100 bg-gray-50/60">
                      <span className="text-xs text-gray-400">
                        {totalCases} total · {PAGE_SIZE} per page
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); setPage(1); }}
                          disabled={page === 1}
                          className="text-xs text-gray-500 hover:text-indigo-600 disabled:opacity-30 disabled:cursor-not-allowed"
                        >First</button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setPage((p) => Math.max(1, p - 1)); }}
                          disabled={page === 1}
                          className="p-1 rounded hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        {(() => {
                          const windowLen = Math.min(5, totalPages);
                          const half = Math.floor(windowLen / 2);
                          let start = page - half;
                          if (start < 1) start = 1;
                          if (start + windowLen - 1 > totalPages) start = totalPages - windowLen + 1;
                          return Array.from({ length: windowLen }, (_, i) => {
                            const p = start + i;
                            return (
                              <button
                                key={p}
                                onClick={(e) => { e.stopPropagation(); setPage(p); }}
                                className={cn(
                                  "w-7 h-7 rounded text-xs font-medium transition-colors",
                                  p === page ? "bg-indigo-600 text-white" : "hover:bg-gray-200 text-gray-600"
                                )}
                              >{p}</button>
                            );
                          });
                        })()}
                        <button
                          onClick={(e) => { e.stopPropagation(); setPage((p) => Math.min(totalPages, p + 1)); }}
                          disabled={page === totalPages}
                          className="p-1 rounded hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setPage(totalPages); }}
                          disabled={page === totalPages}
                          className="text-xs text-gray-500 hover:text-indigo-600 disabled:opacity-30 disabled:cursor-not-allowed"
                        >Last</button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="px-5 py-8 text-center">
                  <p className="text-sm text-gray-400">
                    {search ? `No cases match "${search}"` : "No case data available."}
                  </p>
                  {search && (
                    <button onClick={() => setSearch("")} className="text-xs text-indigo-500 mt-1 hover:underline">
                      Clear filter
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Analysis tab ── */}
          {tab === "analysis" && (
            <div className="px-5 py-4 space-y-4 bg-gray-50/50">
              {fullGroup?.ai_summary ? (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-3">
                      <div>
                        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 flex items-center gap-1">
                          <Lightbulb className="w-3.5 h-3.5 text-amber-500" /> Root Cause
                        </p>
                        <p className="text-sm text-gray-700 bg-white border border-gray-200 rounded-lg p-3 leading-relaxed">
                          {fullGroup.ai_summary}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 flex items-center gap-1">
                          <Wrench className="w-3.5 h-3.5 text-indigo-500" /> Fix Strategy
                        </p>
                        <div className="text-sm text-gray-600 bg-white border border-gray-200 rounded-lg p-3 space-y-1.5">
                          {fullGroup.fix_suggestion?.split("\n").filter(Boolean).map((line, i) => (
                            <p key={i} className="leading-relaxed">{line}</p>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Stack Trace Sample</p>
                      <pre className="text-xs font-mono bg-gray-900 text-green-300 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap max-h-52 text-[11px] leading-relaxed">
                        {fullGroup.sample_stack ?? "No stack trace available"}
                      </pre>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-gray-100">
                    <div className="flex items-center gap-4 text-xs text-gray-400">
                      <span>First seen: {new Date(fullGroup.first_seen_at).toLocaleDateString()}</span>
                      <span>Total occurrences: {fullGroup.total_occurrences}</span>
                      <span>Affected runs: {fullGroup.affected_runs_count}</span>
                    </div>
                    <Link to="/failure-groups"
                      className="flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 transition-colors"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> View full history
                    </Link>
                  </div>
                </>
              ) : (
                <p className="text-sm text-gray-400 py-4">AI analysis not yet available for this group.</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Case Row ──────────────────────────────────────────────────────────────────

function CaseRow({ tc }: { tc: FailedCase }) {
  return (
    <div className="grid grid-cols-[1fr_160px_80px_80px] gap-2 px-5 py-2.5 items-center hover:bg-gray-50/80 transition-colors text-sm">
      <div className="flex items-center gap-2 min-w-0">
        {tc.is_new && (
          <span className="shrink-0 text-[10px] bg-red-50 text-red-500 border border-red-200 px-1 py-0.5 rounded font-bold leading-none">
            NEW
          </span>
        )}
        <span className="text-gray-700 truncate leading-snug" title={tc.name}>{tc.name}</span>
      </div>

      <span className="text-xs text-gray-400 truncate" title={tc.suite_full_path}>{tc.suite}</span>

      <div className="text-right">
        <span className={cn(
          "text-xs font-medium",
          (tc.duration_sec ?? 0) > 30 ? "text-red-500" : (tc.duration_sec ?? 0) > 15 ? "text-amber-500" : "text-gray-500"
        )}>
          <Clock className="w-3 h-3 inline mr-0.5 opacity-60" />
          {tc.duration_sec != null ? `${tc.duration_sec.toFixed(1)}s` : "—"}
        </span>
      </div>

      <div className="text-right">
        {tc.prev_status === null ? (
          <span className="text-xs text-gray-300">—</span>
        ) : tc.prev_status === "PASS" ? (
          <span className="text-xs text-amber-600 font-medium flex items-center justify-end gap-0.5">
            <RotateCcw className="w-3 h-3" /> was OK
          </span>
        ) : tc.prev_status === "FAIL" ? (
          <span className="text-xs text-orange-400 font-medium">recurring</span>
        ) : (
          <span className="text-xs text-slate-400 font-medium" title={tc.prev_status}>
            was {tc.prev_status === "NOT_RUN" ? "NOT RUN" : tc.prev_status}
          </span>
        )}
      </div>
    </div>
  );
}

// ── Tab button helper ─────────────────────────────────────────────────────────

function TabButton({ active, onClick, children }: {
  active: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={cn(
        "flex items-center px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors",
        active
          ? "border-indigo-600 text-indigo-700"
          : "border-transparent text-gray-500 hover:text-gray-700"
      )}
    >
      {children}
    </button>
  );
}

// ── Hooks ─────────────────────────────────────────────────────────────────────

function useFullGroup(groupId: string) {
  return useQuery<FailureGroup | null>({
    queryKey: ["failure-group", groupId],
    queryFn: () => failureGroupsApi.get(groupId),
    staleTime: 60_000,
  });
}

interface CasePage { items: FailedCase[]; total: number; page: number; limit: number; }

function useGroupCases(
  groupId: string,
  runId: string,
  enabled: boolean,
  params: { page: number; limit: number; search: string; suite: string | null },
) {
  return useQuery<CasePage>({
    queryKey: ["group-cases", groupId, runId, params.suite ?? "__all__", params.page, params.limit, params.search],
    queryFn: () =>
      failureGroupsApi.listCases(groupId, {
        run_id: runId,
        suite: params.suite || undefined,
        page: params.page,
        limit: params.limit,
        search: params.search || undefined,
      }),
    enabled,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function Kpi({
  label,
  value,
  color,
  title,
}: {
  label: string;
  value: string;
  color: string;
  /** Native tooltip — use for KPIs whose definition is not obvious. */
  title?: string;
}) {
  return (
    <div className="text-center" title={title}>
      <p className={cn("text-xl font-black leading-none", color)}>{value}</p>
      <p className="text-xs text-gray-400 mt-0.5">{label}</p>
    </div>
  );
}

function RunSourceSummary({ run }: { run: TestRunDetail }) {
  const method = run.source_upload_method ?? "file";
  const isApi = method === "api";
  const checksum = run.source_file_checksum;
  const shortChecksum =
    checksum && checksum.length > 14 ? `${checksum.slice(0, 12)}…` : checksum;

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <FileText className="w-3.5 h-3.5 shrink-0 text-gray-400" aria-hidden />
      <span className="text-gray-500">Report source:</span>
      {isApi ? (
        <span className="text-gray-600">API</span>
      ) : (
        <>
          <span className="text-gray-600">File upload</span>
          {run.source_original_filename ? (
            <>
              <span className="text-gray-300">·</span>
              <span className="font-mono text-[11px] text-gray-600">{run.source_original_filename}</span>
            </>
          ) : null}
          {run.source_file_size_bytes != null ? (
            <>
              <span className="text-gray-300">·</span>
              <span className="text-gray-600">{formatFileSize(run.source_file_size_bytes)}</span>
            </>
          ) : null}
        </>
      )}
      {shortChecksum ? (
        <>
          <span className="text-gray-300">·</span>
          <span className="font-mono text-[11px] text-gray-400" title={checksum ?? undefined}>
            {shortChecksum}
          </span>
        </>
      ) : null}
    </span>
  );
}

function LoadingState() {
  return (
    <div className="p-6 space-y-4 animate-pulse">
      <div className="h-6 bg-gray-200 rounded w-64" />
      <div className="h-4 bg-gray-100 rounded w-48" />
      <div className="grid grid-cols-3 gap-4 mt-6">
        {[...Array(3)].map((_, i) => <div key={i} className="h-24 bg-gray-100 rounded-xl" />)}
      </div>
    </div>
  );
}

function ProcessingPlaceholder({
  status,
  error,
  phase,
  progressPct,
  testsProcessed,
  testsTotal,
}: {
  status: string;
  error?: string | null;
  phase?: string | null;
  progressPct?: number;
  testsProcessed?: number | null;
  testsTotal?: number | null;
}) {
  if (status === "cancelled") {
    return (
      <div className="flex flex-col items-center justify-center flex-1 gap-3 text-center p-8 max-w-md mx-auto">
        <div className="w-12 h-12 bg-slate-50 rounded-xl flex items-center justify-center">
          <X className="w-6 h-6 text-slate-400" />
        </div>
        <p className="font-semibold text-gray-700">Analysis cancelled</p>
        <p className="text-sm text-gray-500 leading-relaxed">
          In-progress results were discarded. You can delete this run from the run list.
        </p>
      </div>
    );
  }
  if (status === "failed") {
    return (
      <div className="flex flex-col items-center justify-center flex-1 gap-3 text-center p-8">
        <div className="w-12 h-12 bg-red-50 rounded-xl flex items-center justify-center">
          <RefreshCw className="w-6 h-6 text-red-400" />
        </div>
        <p className="font-semibold text-gray-700">Processing failed</p>
        {error && <p className="text-sm text-red-500 max-w-sm">{error}</p>}
        <p className="text-xs text-gray-400">Try re-uploading the report file.</p>
      </div>
    );
  }
  const summary =
    status === "pending" && !phase
      ? "Your file is in the queue. Progress appears above when the worker starts."
      : phase
        ? String(phase)
        : progressPct != null && progressPct >= 90
          ? "Almost done — finalizing aggregates."
          : "Large reports can take several minutes; progress updates above stay in sync.";

  const counts =
    testsTotal != null &&
    testsTotal > 0 &&
    testsProcessed != null &&
    `${testsProcessed.toLocaleString()} / ${testsTotal.toLocaleString()} tests written`;

  return (
    <div className="flex flex-col items-center justify-center flex-1 gap-2 text-center p-8 max-w-md mx-auto">
      <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
      <p className="font-semibold text-gray-700">Analysis in progress</p>
      <p className="text-sm text-gray-500 leading-relaxed">{summary}</p>
      {counts && (
        <p className="text-xs font-mono text-gray-400 tabular-nums">{counts}</p>
      )}
    </div>
  );
}


function FailureGroupsLoadingState() {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-6">
      <div className="flex items-center justify-center gap-2 text-sm text-gray-500">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
        Loading failure groups...
      </div>
      <div className="mt-4 space-y-2">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-lg border border-gray-100 bg-gray-50" />
        ))}
      </div>
    </div>
  );
}
