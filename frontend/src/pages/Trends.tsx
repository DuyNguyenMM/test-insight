import { useQuery } from "@tanstack/react-query";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { trendsApi } from "@/api/trends";
import { useProjectId } from "@/hooks/useProjectId";
import { cn, passRateColor } from "@/lib/utils";
import { format } from "date-fns";
import { AlertTriangle, BarChart3, RefreshCw } from "lucide-react";

type TrendChartPoint = {
  run_id?: string;
  created_at: string;
  pass_rate: number;
  new_failure_group_count: number;
  recurring_failure_group_count: number;
  date: string;
};

type FlakyRow = {
  id: string;
  suite_full_path: string;
  test_name: string;
  total_runs: number;
  total_failures: number;
  total_passes: number;
  fail_rate: number;
};

type SuiteRow = {
  full_path: string;
  run_created_at: string;
  pass_rate: number;
  suite_priority: string;
};

export default function Trends() {
  const projectId = useProjectId();

  const {
    data: passRateRaw,
    isLoading: loadingTrend,
    isError: trendError,
    error: trendErr,
    refetch: refetchTrend,
  } = useQuery({
    queryKey: ["trends-pass-rate", projectId],
    queryFn: () => trendsApi.passRate(projectId),
    enabled: !!projectId,
  });

  const {
    data: flakyRaw,
    isLoading: loadingFlaky,
    isError: flakyError,
    refetch: refetchFlaky,
  } = useQuery({
    queryKey: ["trends-flaky", projectId],
    queryFn: () => trendsApi.flaky(projectId),
    enabled: !!projectId,
  });

  const {
    data: suiteHealthRaw,
    isLoading: loadingSuite,
    isError: suiteError,
    refetch: refetchSuite,
  } = useQuery({
    queryKey: ["trends-suite-health", projectId],
    queryFn: () => trendsApi.suiteHealth(projectId),
    enabled: !!projectId,
  });

  const trendData: TrendChartPoint[] = (passRateRaw ?? []).map((d: Record<string, unknown>) => {
    const rawDate = String(d.created_at ?? "");
    const dt = new Date(rawDate);
    return {
      run_id: d.run_id as string | undefined,
      created_at: rawDate,
      pass_rate: Number(d.pass_rate ?? 0),
      new_failure_group_count: Number(d.new_failure_group_count ?? 0),
      recurring_failure_group_count: Number(d.recurring_failure_group_count ?? 0),
      date: Number.isNaN(dt.getTime()) ? "?" : format(dt, "MMM d"),
    };
  });

  const avgPassRate =
    trendData.length > 0
      ? Math.round((trendData.reduce((s, d) => s + d.pass_rate, 0) / trendData.length) * 10) / 10
      : null;

  const suiteSnapshots = latestPerSuite((suiteHealthRaw as SuiteRow[]) ?? []).slice(0, 30);

  const apiError =
    trendError || flakyError || suiteError
      ? (trendErr as Error)?.message || (flakyError ? "Flaky query failed" : "") || (suiteError ? "Suite health failed" : "")
      : null;

  return (
    <div className="p-6 space-y-8 max-w-6xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-indigo-600 mb-1">
            <BarChart3 className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase tracking-wide">Analytics</span>
          </div>
          <h1 className="text-xl font-bold text-gray-900">Trends</h1>
          <p className="text-sm text-gray-500 mt-0.5 max-w-xl">
            Pass rate and failure mix over completed runs, flaky tests from history, and suite health — powered by live
            queries so charts fill in even before materialized views refresh.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void refetchTrend();
            void refetchFlaky();
            void refetchSuite();
          }}
          className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 border border-gray-200 rounded-lg px-3 py-2 hover:bg-gray-50 shrink-0"
        >
          <RefreshCw className="w-4 h-4" /> Refresh data
        </button>
      </header>

      {apiError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Some data failed to load: {apiError}. Check network or server logs.</span>
        </div>
      )}

      {/* Summary KPIs */}
      {avgPassRate !== null ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard label="Avg pass rate (loaded runs)" value={`${avgPassRate}%`} color={passRateColor(avgPassRate)} />
          <StatCard
            label="Worst run"
            value={`${Math.min(...trendData.map((d) => d.pass_rate))}%`}
            color="text-red-600"
          />
          <StatCard
            label="Best run"
            value={`${Math.max(...trendData.map((d) => d.pass_rate))}%`}
            color="text-green-600"
          />
        </div>
      ) : !loadingTrend ? (
        <EmptyTrendHint />
      ) : null}

      {/* Pass rate trend */}
      <section>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">
          Pass rate — last 20 completed runs
        </h2>
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          {loadingTrend ? (
            <Skeleton height={280} />
          ) : trendData.length === 0 ? (
            <ChartEmpty message="No completed runs yet for this project. Finish ingesting at least one run (status &quot;done&quot;) to plot pass rate." />
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={trendData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#9ca3af" }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#9ca3af" }} />
                <Tooltip
                  formatter={(v: number) => [`${v}%`, "Pass rate"]}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.created_at
                      ? format(new Date(payload[0].payload.created_at), "MMM d, yyyy HH:mm")
                      : ""
                  }
                  contentStyle={{ borderRadius: 8, fontSize: 12 }}
                />
                {avgPassRate != null && (
                  <ReferenceLine
                    y={avgPassRate}
                    stroke="#94a3b8"
                    strokeDasharray="4 4"
                    label={{
                      value: `Avg ${avgPassRate}%`,
                      position: "insideTopRight",
                      fontSize: 10,
                      fill: "#94a3b8",
                    }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="pass_rate"
                  stroke="#6366f1"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: "#6366f1" }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* New vs recurring */}
      <section>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">
          New vs. recurring failure groups
        </h2>
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          {loadingTrend ? (
            <Skeleton height={240} />
          ) : trendData.length === 0 ? (
            <ChartEmpty message="Failure group counts appear once runs have failure statistics recorded." />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={trendData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#9ca3af" }} />
                <YAxis tick={{ fontSize: 11, fill: "#9ca3af" }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 8, fontSize: 12 }}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.created_at
                      ? format(new Date(payload[0].payload.created_at), "MMM d, yyyy")
                      : ""
                  }
                />
                <Legend iconSize={10} />
                <Bar dataKey="new_failure_group_count" name="New" stackId="a" fill="#ef4444" radius={[0, 0, 0, 0]} />
                <Bar
                  dataKey="recurring_failure_group_count"
                  name="Recurring"
                  stackId="a"
                  fill="#fb923c"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Suite health snapshot */}
      <section>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">
          Suite health — latest snapshot per suite
        </h2>
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          {loadingSuite ? (
            <div className="p-8">
              <Skeleton height={160} />
            </div>
          ) : suiteSnapshots.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-10 px-4">
              No suite rows yet. Completed runs with suites will appear here.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead className="bg-gray-50 text-gray-500 text-xs border-b border-gray-100">
                  <tr>
                    {["Suite", "Priority", "Pass rate", "As of"].map((h) => (
                      <th key={h} className="px-4 py-2.5 text-left font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {suiteSnapshots.map((row) => (
                    <tr key={row.full_path} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5 font-mono text-xs text-gray-800 max-w-md truncate" title={row.full_path}>
                        {row.full_path}
                      </td>
                      <td className="px-4 py-2.5 text-gray-600">{row.suite_priority}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 bg-gray-100 rounded-full h-1.5 max-w-[120px]">
                            <div
                              className={cn(
                                "h-1.5 rounded-full",
                                row.pass_rate >= 90 ? "bg-green-500" : row.pass_rate >= 70 ? "bg-yellow-400" : "bg-red-500",
                              )}
                              style={{ width: `${Math.min(100, Math.max(0, row.pass_rate))}%` }}
                            />
                          </div>
                          <span className={cn("text-xs font-bold tabular-nums", passRateColor(row.pass_rate))}>
                            {row.pass_rate}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-gray-500 text-xs whitespace-nowrap">
                        {format(new Date(row.run_created_at), "MMM d, HH:mm")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Flaky tests leaderboard */}
      <section>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">
          Flaky test leaderboard
        </h2>
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs border-b border-gray-100">
              <tr>
                {["Test name", "Suite", "Runs", "Failures", "Passes", "Fail rate"].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-left font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loadingFlaky ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-300">
                    Loading…
                  </td>
                </tr>
              ) : !(flakyRaw as FlakyRow[])?.length ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-gray-400 text-sm">
                    No flaky candidates yet (needs identities with 3+ runs and fail rate between 20% and 80%).
                  </td>
                </tr>
              ) : (
                (flakyRaw as FlakyRow[]).map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-800 max-w-xs">
                      <p className="truncate">{t.test_name}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs font-mono">
                      {t.suite_full_path.split(".").pop()}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{t.total_runs}</td>
                    <td className="px-4 py-3 text-red-600 font-medium">{t.total_failures}</td>
                    <td className="px-4 py-3 text-green-600">{t.total_passes}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 bg-gray-100 rounded-full h-1.5 max-w-[80px]">
                          <div
                            className="bg-purple-500 h-1.5 rounded-full"
                            style={{ width: `${Math.min(100, Number(t.fail_rate) * 100)}%` }}
                          />
                        </div>
                        <span
                          className={cn(
                            "text-xs font-semibold",
                            Number(t.fail_rate) >= 0.4 ? "text-purple-600" : "text-gray-600",
                          )}
                        >
                          {Math.round(Number(t.fail_rate) * 100)}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function latestPerSuite(rows: SuiteRow[]): SuiteRow[] {
  const sorted = [...rows].sort(
    (a, b) => new Date(b.run_created_at).getTime() - new Date(a.run_created_at).getTime(),
  );
  const seen = new Set<string>();
  const out: SuiteRow[] = [];
  for (const r of sorted) {
    if (!seen.has(r.full_path)) {
      seen.add(r.full_path);
      out.push({
        ...r,
        pass_rate: Number(r.pass_rate),
      });
    }
  }
  out.sort((a, b) => a.pass_rate - b.pass_rate);
  return out;
}

function StatCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className={cn("text-2xl font-bold", color)}>{value}</p>
    </div>
  );
}

function Skeleton({ height }: { height: number }) {
  return <div className="animate-pulse bg-gray-100 rounded-lg" style={{ height }} />;
}

function ChartEmpty({ message }: { message: string }) {
  return (
    <div className="h-[240px] flex flex-col items-center justify-center text-center px-6 text-gray-400 text-sm border border-dashed border-gray-100 rounded-lg bg-gray-50/50">
      <BarChart3 className="w-10 h-10 text-gray-200 mb-2" />
      <p className="max-w-md">{message}</p>
    </div>
  );
}

function EmptyTrendHint() {
  return (
    <div className="rounded-xl border border-amber-100 bg-amber-50/60 px-4 py-3 text-sm text-amber-900">
      No trend points loaded. Upload reports and wait for runs to reach <strong>done</strong>; charts read completed runs
      only (pending/processing runs are excluded).
    </div>
  );
}
