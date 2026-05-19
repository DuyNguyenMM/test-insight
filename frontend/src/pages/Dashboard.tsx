import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from "recharts";
import { runsApi } from "@/api/runs";
import { trendsApi } from "@/api/trends";
import { useProjectId } from "@/hooks/useProjectId";
import { cn, formatDuration, passRateColor, uploaderLabel } from "@/lib/utils";
import { format } from "date-fns";
import {
  ArrowRight, Bug, CheckCircle2, Clock, FileText,
  Layers, LayoutDashboard, TrendingDown, TrendingUp, Upload, User, XCircle,
  Zap, AlertTriangle,
} from "lucide-react";
import type { TestRun } from "@/types";

type TrendRow = {
  pass_rate: number;
  created_at: string;
  new_failure_group_count?: number;
  recurring_failure_group_count?: number;
};

type FlakyRow = {
  suite_full_path: string;
  test_name: string;
  total_runs: number;
  fail_rate: number;
};

type SuiteHealthRow = {
  full_path: string;
  run_created_at: string;
  pass_rate: number;
  suite_priority: string;
};

export default function Dashboard() {
  const projectId = useProjectId();
  const navigate = useNavigate();

  const { data: runsData, isLoading: runsLoading } = useQuery({
    queryKey: ["runs", projectId, "dashboard"],
    queryFn: () => runsApi.list({ project_id: projectId, limit: 12 }),
    enabled: !!projectId,
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? [];
      return items.some((r) => r.status === "pending" || r.status === "processing") ? 2500 : false;
    },
  });

  const { data: trendRaw } = useQuery({
    queryKey: ["trends-pass-rate", projectId, "dashboard"],
    queryFn: () => trendsApi.passRate(projectId, 12),
    enabled: !!projectId,
  });

  const { data: flakyRaw, isLoading: flakyLoading } = useQuery({
    queryKey: ["trends-flaky", projectId, "dashboard"],
    queryFn: () => trendsApi.flaky(projectId),
    enabled: !!projectId,
    staleTime: 60_000,
  });

  const { data: suiteHealthRaw, isLoading: suiteLoading } = useQuery({
    queryKey: ["trends-suite-health", projectId, "dashboard"],
    queryFn: () => trendsApi.suiteHealth(projectId),
    enabled: !!projectId,
    staleTime: 60_000,
  });

  const latestRun = runsData?.items.find((r) => r.status === "done");
  const prevRun = runsData?.items.filter((r) => r.status === "done")[1];
  const processingRun = runsData?.items.find((r) => r.status === "processing" || r.status === "pending");
  const doneRuns = runsData?.items.filter((r) => r.status === "done") ?? [];
  const failedRunsCount = runsData?.items.filter((r) => r.status === "failed").length ?? 0;

  const trendData = (trendRaw ?? []).map((d: TrendRow) => ({
    ...d,
    date: format(new Date(d.created_at), "MMM d"),
  }));

  const newestTrend = trendRaw?.length ? (trendRaw[trendRaw.length - 1] as TrendRow) : null;

  const passRateDelta =
    latestRun?.pass_rate != null && prevRun?.pass_rate != null
      ? Math.round((latestRun.pass_rate - prevRun.pass_rate) * 10) / 10
      : null;

  const avgPassTrend =
    trendData.length > 0
      ? Math.round((trendData.reduce((s, d) => s + d.pass_rate, 0) / trendData.length) * 10) / 10
      : null;

  const flakyTop = (flakyRaw as FlakyRow[] | undefined)?.slice(0, 5) ?? [];
  const riskySuites = pickRiskiestSuites((suiteHealthRaw as SuiteHealthRow[]) ?? []);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-indigo-600 mb-1">
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase tracking-wide">Overview</span>
          </div>
          <h1 className="text-xl font-bold text-gray-900">Project health</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Quick read on runs, regressions, and where to focus next.
          </p>
        </div>
      </div>

      {processingRun && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm text-amber-800 min-w-0">
            <Clock className="w-4 h-4 shrink-0 text-amber-600" />
            <span className="min-w-0">
              <strong className="truncate">{processingRun.name}</strong>
              <span className="text-amber-700">
                {" "}
                — {processingRun.progress_pct ?? 0}%
                {processingRun.phase ? ` · ${processingRun.phase}` : ""}
              </span>
            </span>
          </div>
          <Link to={`/runs/${processingRun.id}`} className="text-xs text-amber-700 underline shrink-0 font-medium">
            Live progress
          </Link>
        </div>
      )}

      {/* Quick actions */}
      <div className="flex flex-wrap gap-2">
        <QuickAction icon={<Upload className="w-4 h-4" />} label="Upload report" onClick={() => navigate("/runs")} />
        <QuickAction icon={<Bug className="w-4 h-4" />} label="Failure groups" onClick={() => navigate("/failure-groups")} />
        <QuickAction icon={<Layers className="w-4 h-4" />} label="Trends & analytics" onClick={() => navigate("/trends")} />
        <QuickAction icon={<FileText className="w-4 h-4" />} label="All runs" onClick={() => navigate("/runs")} />
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile
          label="Runs in project"
          value={runsLoading ? "…" : String(runsData?.total ?? 0)}
          hint="Total uploaded"
          icon={<FileText className="w-4 h-4 text-gray-400" />}
        />
        <KpiTile
          label="Latest pass rate"
          value={latestRun?.pass_rate != null ? `${latestRun.pass_rate}%` : "—"}
          hint={avgPassTrend != null ? `12-run avg ${avgPassTrend}%` : "No completed run yet"}
          icon={<CheckCircle2 className="w-4 h-4 text-green-500" />}
          valueClass={latestRun?.pass_rate != null ? passRateColor(latestRun.pass_rate) : "text-gray-400"}
        />
        <KpiTile
          label="Failures (latest)"
          value={latestRun?.failed != null ? String(latestRun.failed) : "—"}
          hint={`${doneRuns.length} recent finished in feed`}
          icon={<XCircle className="w-4 h-4 text-red-400" />}
          valueClass={latestRun && latestRun.failed > 0 ? "text-red-600" : "text-gray-700"}
        />
        <KpiTile
          label="Flaky tests tracked"
          value={flakyLoading ? "…" : String((flakyRaw as FlakyRow[] | undefined)?.length ?? 0)}
          hint={failedRunsCount > 0 ? `${failedRunsCount} recent ingest errors` : "From history & MV"}
          icon={<Zap className="w-4 h-4 text-amber-500" />}
        />
      </div>

      {latestRun ? (
        <LatestRunCard run={latestRun} delta={passRateDelta} onOpen={() => navigate(`/runs/${latestRun.id}`)} />
      ) : (
        <UploadCTA />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-700">Pass rate trend</h3>
            <Link to="/trends" className="text-xs text-indigo-600 hover:underline flex items-center gap-0.5 font-medium">
              Full analysis <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          {trendData.length > 0 ? (
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={trendData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#9ca3af" }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#9ca3af" }} unit="%" />
                <Tooltip formatter={(v) => [`${v}%`, "Pass rate"]} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                <Line type="monotone" dataKey="pass_rate" stroke="#6366f1" strokeWidth={2} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[160px] flex items-center justify-center text-gray-400 text-sm rounded-lg bg-gray-50">
              Ingest a few runs to see the trend.
            </div>
          )}
        </div>

        <FailurePulseCard newestTrend={newestTrend} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <FlakySpotlight rows={flakyTop} loading={flakyLoading} onSeeAll={() => navigate("/trends")} />

        <SuitesAtRisk rows={riskySuites} loading={suiteLoading} onSeeTrends={() => navigate("/trends")} />
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-700">Recent activity</h3>
          <Link to="/runs" className="text-xs text-indigo-600 hover:underline flex items-center gap-0.5 font-medium">
            All runs <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
        <div className="divide-y divide-gray-50 rounded-lg border border-gray-100 overflow-hidden">
          {runsData?.items.slice(0, 8).map((run) => (
            <RecentRunRow key={run.id} run={run} onNavigate={() => navigate(`/runs/${run.id}`)} />
          ))}
          {!runsLoading && (!runsData?.items.length) && (
            <p className="text-sm text-gray-400 text-center py-8">No runs yet — upload a report to get started.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function QuickAction({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-700 hover:border-indigo-200 hover:bg-indigo-50/40 hover:text-indigo-800 transition-colors"
    >
      {icon}
      {label}
    </button>
  );
}

function KpiTile({
  label,
  value,
  hint,
  icon,
  valueClass,
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ReactNode;
  valueClass?: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 flex gap-3">
      <div className="shrink-0 mt-0.5">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{label}</p>
        <p className={cn("text-2xl font-black tabular-nums leading-tight mt-0.5", valueClass ?? "text-gray-900")}>
          {value}
        </p>
        <p className="text-xs text-gray-400 mt-1 leading-snug">{hint}</p>
      </div>
    </div>
  );
}

function FailurePulseCard({ newestTrend }: { newestTrend: TrendRow | null }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-gray-700">Failure pulse</h3>
        <Link to="/trends" className="text-xs text-indigo-600 hover:underline font-medium">
          Charts
        </Link>
      </div>
      {newestTrend ? (
        <div className="flex-1 flex flex-col justify-center gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-red-50 border border-red-100 px-3 py-3">
              <p className="text-xs font-semibold text-red-700 uppercase tracking-wide">New groups</p>
              <p className="text-2xl font-black text-red-600 mt-1 tabular-nums">
                {newestTrend.new_failure_group_count ?? "—"}
              </p>
              <p className="text-[10px] text-red-600/80 mt-1">Latest completed run</p>
            </div>
            <div className="rounded-lg bg-orange-50 border border-orange-100 px-3 py-3">
              <p className="text-xs font-semibold text-orange-800 uppercase tracking-wide">Recurring</p>
              <p className="text-2xl font-black text-orange-600 mt-1 tabular-nums">
                {newestTrend.recurring_failure_group_count ?? "—"}
              </p>
              <p className="text-[10px] text-orange-700/80 mt-1">Seen before</p>
            </div>
          </div>
          <p className="text-xs text-gray-500">
            From trend materialization ·{" "}
            <span className="text-gray-700 font-medium">{format(new Date(newestTrend.created_at), "MMM d, HH:mm")}</span>
          </p>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-gray-400 text-sm py-8">
          Trend data builds after runs complete.
        </div>
      )}
    </div>
  );
}

function FlakySpotlight({
  rows,
  loading,
  onSeeAll,
}: {
  rows: FlakyRow[];
  loading: boolean;
  onSeeAll: () => void;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-500" />
          <h3 className="text-sm font-semibold text-gray-700">Top flaky tests</h3>
        </div>
        <button type="button" onClick={onSeeAll} className="text-xs text-indigo-600 hover:underline font-medium">
          Full leaderboard
        </button>
      </div>
      {loading ? (
        <div className="space-y-2 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 bg-gray-100 rounded-lg" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-gray-400 py-6 text-center">No flaky signals yet — need more run history.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r, i) => (
            <li
              key={`${r.suite_full_path}-${r.test_name}-${i}`}
              className="flex items-start gap-3 text-sm rounded-lg px-2 py-2 hover:bg-gray-50"
            >
              <span className="text-xs font-bold text-gray-300 w-4 shrink-0 pt-0.5">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-gray-800 font-medium truncate">{r.test_name}</p>
                <p className="text-xs text-gray-400 truncate font-mono">{r.suite_full_path}</p>
              </div>
              <span className="text-xs font-bold text-amber-700 shrink-0 tabular-nums">
                {(Number(r.fail_rate) * 100).toFixed(0)}%
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SuitesAtRisk({
  rows,
  loading,
  onSeeTrends,
}: {
  rows: SuiteHealthRow[];
  loading: boolean;
  onSeeTrends: () => void;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-orange-500" />
          <h3 className="text-sm font-semibold text-gray-700">Suites below target</h3>
        </div>
        <button type="button" onClick={onSeeTrends} className="text-xs text-indigo-600 hover:underline font-medium">
          Suite health
        </button>
      </div>
      <p className="text-xs text-gray-400 mb-3">Latest snapshot per suite · pass rate under 85%</p>
      {loading ? (
        <div className="space-y-2 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 bg-gray-100 rounded-lg" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-gray-400 py-6 text-center">All monitored suites at or above 85%.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.full_path} className="flex items-center gap-3 text-sm rounded-lg px-2 py-2 hover:bg-gray-50">
              <div className="min-w-0 flex-1">
                <p className="text-gray-800 font-mono text-xs truncate">{r.full_path}</p>
                <p className="text-[10px] text-gray-400 mt-0.5">
                  {r.suite_priority} · {format(new Date(r.run_created_at), "MMM d")}
                </p>
              </div>
              <span className={cn("text-sm font-black tabular-nums shrink-0", passRateColor(Number(r.pass_rate)))}>
                {Number(r.pass_rate).toFixed(1)}%
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RecentRunRow({ run, onNavigate }: { run: TestRun; onNavigate: () => void }) {
  const busy = run.status === "pending" || run.status === "processing";
  return (
    <button
      type="button"
      onClick={onNavigate}
      className={cn(
        "w-full flex items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-gray-50",
        busy && "bg-amber-50/40",
      )}
    >
      {run.status === "done" ? (
        <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />
      ) : run.status === "failed" ? (
        <XCircle className="w-4 h-4 text-red-500 shrink-0" />
      ) : (
        <Clock className={cn("w-4 h-4 shrink-0 text-amber-500", busy && "animate-spin")} />
      )}
      <div className="flex-1 min-w-0">
        <span className="text-gray-800 font-medium truncate block">{run.name ?? run.id.slice(0, 8)}</span>
        <span className="text-xs text-gray-400">
          {format(new Date(run.created_at), "MMM d, HH:mm")}
          {run.environment ? ` · ${run.environment}` : ""}
          {uploaderLabel(run.uploader) ? (
            <>
              {" · "}
              <span className="inline-flex items-center gap-1">
                <User className="w-3 h-3 opacity-70 shrink-0 inline" aria-hidden />
                {uploaderLabel(run.uploader)}
              </span>
            </>
          ) : null}
        </span>
      </div>
      {run.status === "done" && (
        <>
          <span className={cn("text-xs font-bold tabular-nums", passRateColor(run.pass_rate))}>{run.pass_rate}%</span>
          <span className="text-xs text-red-600 font-semibold w-10 text-right tabular-nums">{run.failed}</span>
        </>
      )}
      {busy && (
        <span className="text-xs text-amber-700 font-semibold tabular-nums">{run.progress_pct ?? 0}%</span>
      )}
      {run.status === "failed" && <span className="text-xs text-red-600 shrink-0">Failed</span>}
    </button>
  );
}

function pickRiskiestSuites(rows: SuiteHealthRow[]): SuiteHealthRow[] {
  if (!rows.length) return [];
  const sorted = [...rows].sort(
    (a, b) => new Date(b.run_created_at).getTime() - new Date(a.run_created_at).getTime(),
  );
  const latestByPath = new Map<string, SuiteHealthRow>();
  for (const r of sorted) {
    if (!latestByPath.has(r.full_path)) latestByPath.set(r.full_path, r);
  }
  return [...latestByPath.values()]
    .filter((r) => Number(r.pass_rate) < 85)
    .sort((a, b) => Number(a.pass_rate) - Number(b.pass_rate))
    .slice(0, 6);
}

// ── Latest Run Hero Card ───────────────────────────────────────────────────────

function LatestRunCard({
  run,
  delta,
  onOpen,
}: {
  run: TestRun;
  delta: number | null;
  onOpen: () => void;
}) {
  const passRate = run.pass_rate ?? 0;
  const barColor = passRate >= 90 ? "bg-green-500" : passRate >= 70 ? "bg-yellow-400" : "bg-red-500";

  return (
    <div className="bg-gradient-to-br from-white to-indigo-50/40 border border-gray-200 rounded-2xl p-6 shadow-sm">
      <div className="flex items-start justify-between gap-6 flex-wrap">
        <div className="flex-1 min-w-[200px]">
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle2 className="w-4 h-4 text-green-500" />
            <span className="text-xs text-gray-500 uppercase tracking-wide font-semibold">Latest completed run</span>
          </div>
          <h2 className="text-xl font-bold text-gray-900">{run.name}</h2>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            {run.branch && (
              <span className="font-mono text-xs bg-white/80 border border-gray-200 text-slate-600 px-2 py-0.5 rounded-full">
                {run.branch}
              </span>
            )}
            {run.environment && <span className="text-xs text-gray-500">{run.environment}</span>}
            <span className="text-xs text-gray-400">
              {format(new Date(run.created_at), "MMM d, HH:mm")} · report {formatDuration(run.duration_sec)}
            </span>
          </div>

          {uploaderLabel(run.uploader) ? (
            <p className="text-xs text-gray-500 mt-2 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-gray-400 shrink-0" aria-hidden />
              Uploaded by{" "}
              <span className="font-medium text-gray-700">{uploaderLabel(run.uploader)}</span>
            </p>
          ) : null}

          <div className="mt-4 flex items-center gap-3 flex-wrap">
            <div className="flex-1 min-w-[140px] max-w-xs bg-gray-100 rounded-full h-3">
              <div className={cn("h-3 rounded-full transition-all", barColor)} style={{ width: `${passRate}%` }} />
            </div>
            <span className={cn("text-2xl font-black", passRateColor(passRate))}>{passRate}%</span>
            {delta !== null && (
              <span
                className={cn(
                  "flex items-center gap-0.5 text-sm font-medium",
                  delta >= 0 ? "text-green-600" : "text-red-500",
                )}
              >
                {delta >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                {delta >= 0 ? "+" : ""}
                {delta}% vs prior
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 shrink-0 w-full sm:w-auto">
          <BigStat label="Total" value={run.total ?? 0} color="text-gray-700" />
          <BigStat label="Passed" value={run.passed ?? 0} color="text-green-600" />
          <BigStat label="Failed" value={run.failed ?? 0} color="text-red-600" />
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-gray-100/80 flex items-center gap-3 flex-wrap">
        <button
          type="button"
          onClick={onOpen}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
        >
          Analyze failures <ArrowRight className="w-4 h-4" />
        </button>
        <Link to="/runs" className="text-sm text-gray-500 hover:text-gray-700 transition-colors flex items-center gap-1.5">
          <FileText className="w-4 h-4" /> View all runs
        </Link>
      </div>
    </div>
  );
}

function BigStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="text-center bg-white/90 border border-gray-100 rounded-xl px-4 py-3 shadow-sm">
      <p className={cn("text-2xl font-black leading-none tabular-nums", color)}>{value}</p>
      <p className="text-xs text-gray-400 mt-1">{label}</p>
    </div>
  );
}

function UploadCTA() {
  const navigate = useNavigate();
  return (
    <div className="bg-white border-2 border-dashed border-gray-200 rounded-2xl p-10 text-center">
      <div className="w-14 h-14 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
        <Upload className="w-7 h-7 text-indigo-500" />
      </div>
      <h2 className="text-lg font-semibold text-gray-700">Upload your first test report</h2>
      <p className="text-sm text-gray-400 mt-1 max-w-sm mx-auto">
        Drop your <code className="bg-gray-100 px-1 rounded">output.xml</code> file to unlock trends, flaky detection,
        and suite health on this dashboard.
      </p>
      <button
        type="button"
        onClick={() => navigate("/runs")}
        className="mt-5 inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-5 py-2.5 rounded-lg transition-colors"
      >
        <Upload className="w-4 h-4" /> Upload report
      </button>
    </div>
  );
}
