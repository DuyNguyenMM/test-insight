import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { trendsApi } from "@/api/trends";
import { useProjectId } from "@/hooks/useProjectId";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import {
  ChevronDown,
  ChevronRight,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Shuffle,
} from "lucide-react";
import type { FlakyRunHistoryPoint, FlakyTestIdentity } from "@/types";

type SortKey = "fail_rate" | "total_runs" | "test_name" | "last_seen";

export default function FlakyTests() {
  const projectId = useProjectId();
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [minRuns, setMinRuns] = useState(3);
  const [sortKey, setSortKey] = useState<SortKey>("fail_rate");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [historyLimit] = useState(48);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const {
    data: flakyRaw,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["trends-flaky", projectId, debouncedSearch, minRuns],
    queryFn: () =>
      trendsApi.flaky(projectId, {
        min_runs: minRuns,
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
      }),
    enabled: !!projectId,
    staleTime: 45_000,
  });

  const rows = useMemo(() => {
    const list = (flakyRaw as FlakyTestIdentity[]) ?? [];
    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortKey) {
        case "total_runs":
          return b.total_runs - a.total_runs;
        case "test_name":
          return a.test_name.localeCompare(b.test_name);
        case "last_seen": {
          const ta = a.last_seen_at ? new Date(a.last_seen_at).getTime() : 0;
          const tb = b.last_seen_at ? new Date(b.last_seen_at).getTime() : 0;
          return tb - ta;
        }
        case "fail_rate":
        default:
          return b.fail_rate - a.fail_rate;
      }
    });
    return sorted;
  }, [flakyRaw, sortKey]);

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      <header className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-indigo-600 mb-1">
            <Shuffle className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase tracking-wide">Quality</span>
          </div>
          <h1 className="text-xl font-bold text-gray-900">Flaky tests</h1>
          <p className="text-sm text-gray-500 mt-1 max-w-2xl">
            Tests that both pass and fail across runs (approx.{" "}
            <strong>20–80% failure rate</strong>, at least three executions). Expand a row for a{" "}
            <strong>recent outcome timeline</strong> — each square links to that run.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          className="inline-flex items-center gap-2 self-start text-sm font-medium text-gray-600 border border-gray-200 rounded-lg px-3 py-2 hover:bg-gray-50"
        >
          <RefreshCw className={cn("w-4 h-4", isFetching && "animate-spin")} /> Refresh
        </button>
      </header>

      <div className="rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 flex gap-3 text-sm text-blue-900">
        <Info className="w-4 h-4 shrink-0 mt-0.5 opacity-70" />
        <p>
          This list is derived from <strong>test case identities</strong> (suite + test name). Tests that always fail
          or always pass are excluded. For deeper analytics see{" "}
          <Link to="/trends" className="font-medium underline">
            Trends
          </Link>
          .
        </p>
      </div>

      <div className="flex flex-col sm:flex-row flex-wrap gap-3 items-stretch sm:items-end">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="search"
            placeholder="Search test name or suite path…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full border border-gray-200 rounded-lg pl-10 pr-3 py-2 text-sm"
          />
        </div>
        <label className="flex flex-col gap-1 text-xs text-gray-500">
          <span className="font-medium text-gray-600">Minimum runs</span>
          <select
            value={minRuns}
            onChange={(e) => setMinRuns(Number(e.target.value))}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white"
          >
            {[3, 5, 10, 15, 20].map((n) => (
              <option key={n} value={n}>
                {n}+ runs
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-gray-500">
          <span className="font-medium text-gray-600">Sort by</span>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white"
          >
            <option value="fail_rate">Fail rate (worst first)</option>
            <option value="total_runs">Total runs</option>
            <option value="last_seen">Last seen</option>
            <option value="test_name">Test name (A–Z)</option>
          </select>
        </label>
      </div>

      {isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {(error as Error)?.message ?? "Could not load flaky tests."}
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[800px]">
            <thead className="bg-gray-50 text-gray-500 text-xs border-b border-gray-100">
              <tr>
                <th className="w-10 px-2 py-3" aria-label="Expand" />
                <th className="text-left px-4 py-3 font-medium">Test</th>
                <th className="text-left px-4 py-3 font-medium">Suite</th>
                <th className="text-right px-4 py-3 font-medium">Runs</th>
                <th className="text-right px-4 py-3 font-medium">Fail</th>
                <th className="text-right px-4 py-3 font-medium">Pass</th>
                <th className="text-right px-4 py-3 font-medium">Fail rate</th>
                <th className="text-left px-4 py-3 font-medium">Last seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-16 text-center text-gray-400">
                    <Loader2 className="w-6 h-6 animate-spin inline mr-2 align-middle" />
                    Loading flaky tests…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-14 text-center text-gray-400">
                    No flaky candidates match your filters. Try lowering minimum runs or clearing search — or ingest more
                    history so tests cross between pass and fail.
                  </td>
                </tr>
              ) : (
                rows.map((t) => (
                  <FlakyRow
                    key={t.id}
                    row={t}
                    expanded={expandedId === t.id}
                    onToggle={() => setExpandedId(expandedId === t.id ? null : t.id)}
                    historyLimit={historyLimit}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function FlakyRow({
  row,
  expanded,
  onToggle,
  historyLimit,
}: {
  row: FlakyTestIdentity;
  expanded: boolean;
  onToggle: () => void;
  historyLimit: number;
}) {
  const projectId = useProjectId();

  const { data: historyRaw, isLoading: loadingHist } = useQuery({
    queryKey: ["flaky-history", projectId, row.id, historyLimit],
    queryFn: () => trendsApi.flakyHistory(row.id, { project_id: projectId, limit: historyLimit }),
    enabled: !!projectId && expanded,
    staleTime: 30_000,
  });

  const history = (historyRaw as FlakyRunHistoryPoint[]) ?? [];
  /** Oldest → newest for left-to-right timeline */
  const chronological = useMemo(() => [...history].reverse(), [history]);

  const suiteShort = row.suite_full_path.includes(".")
    ? row.suite_full_path.split(".").pop()
    : row.suite_full_path;

  return (
    <>
      <tr className={cn("hover:bg-gray-50/80", expanded && "bg-indigo-50/30")}>
        <td className="px-2 py-2 align-top">
          <button
            type="button"
            onClick={onToggle}
            className="p-1.5 rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            aria-expanded={expanded}
          >
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </td>
        <td className="px-4 py-3 align-top">
          <p className="text-gray-900 font-medium">{row.test_name}</p>
          {row.flakiness_score != null && (
            <p className="text-[10px] text-gray-400 mt-0.5">Flakiness score {row.flakiness_score.toFixed(3)}</p>
          )}
        </td>
        <td className="px-4 py-3 align-top font-mono text-xs text-gray-600 max-w-[240px] truncate" title={row.suite_full_path}>
          {suiteShort}
        </td>
        <td className="px-4 py-3 text-right tabular-nums text-gray-700">{row.total_runs}</td>
        <td className="px-4 py-3 text-right tabular-nums text-red-600 font-medium">{row.total_failures}</td>
        <td className="px-4 py-3 text-right tabular-nums text-green-600">{row.total_passes}</td>
        <td className="px-4 py-3 text-right">
          <div className="flex items-center justify-end gap-2">
            <div className="w-16 bg-gray-100 rounded-full h-1.5">
              <div
                className={cn(
                  "h-1.5 rounded-full",
                  row.fail_rate >= 0.4 ? "bg-purple-500" : "bg-purple-300",
                )}
                style={{ width: `${Math.min(100, row.fail_rate * 100)}%` }}
              />
            </div>
            <span className="text-xs font-bold text-gray-800 w-10 tabular-nums">{Math.round(row.fail_rate * 100)}%</span>
          </div>
        </td>
        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
          {row.last_seen_at ? format(new Date(row.last_seen_at), "MMM d, yyyy HH:mm") : "—"}
        </td>
      </tr>
      {expanded && (
        <tr className="bg-gray-50/80 border-t border-gray-100">
          <td colSpan={8} className="px-4 py-4">
            <div className="pl-8 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  Recent outcomes (older ← → newer)
                </p>
                <span className="text-xs text-gray-400">{historyLimit} runs max</span>
              </div>
              {loadingHist ? (
                <div className="flex items-center gap-2 text-gray-400 text-sm py-4">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading timeline…
                </div>
              ) : chronological.length === 0 ? (
                <p className="text-sm text-gray-400 py-2">No completed run history found for this test.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-0.5 items-center gap-y-1">
                    {chronological.map((h) => (
                      <Link
                        key={`${h.run_id}-${h.run_created_at}`}
                        to={`/runs/${h.run_id}`}
                        title={`${h.status} · ${format(new Date(h.run_created_at), "MMM d, yyyy HH:mm")}${h.duration_sec != null ? ` · ${h.duration_sec.toFixed(1)}s` : ""}`}
                        className={cn(
                          "w-3 h-3 rounded-sm shrink-0 hover:ring-2 hover:ring-indigo-400 hover:ring-offset-1 transition-shadow",
                          h.status === "PASS" && "bg-green-500",
                          h.status === "FAIL" && "bg-red-500",
                          h.status === "SKIP" && "bg-gray-300",
                          h.status === "NOT_RUN" && "bg-slate-400",
                          !["PASS", "FAIL", "SKIP", "NOT_RUN"].includes(h.status) && "bg-amber-400",
                        )}
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-4 text-[10px] text-gray-500 pt-1">
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-sm bg-green-500 inline-block" /> Pass
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-sm bg-red-500 inline-block" /> Fail
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-sm bg-gray-300 inline-block" /> Skip
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-sm bg-slate-400 inline-block" /> Not run
                    </span>
                  </div>
                  <div className="border border-gray-100 rounded-lg overflow-hidden max-h-56 overflow-y-auto bg-white">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50 text-gray-500">
                        <tr>
                          <th className="text-left px-3 py-2 font-medium">Run date</th>
                          <th className="text-left px-3 py-2 font-medium">Outcome</th>
                          <th className="text-right px-3 py-2 font-medium">Duration</th>
                          <th className="text-right px-3 py-2 font-medium">Open</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {history.map((h) => (
                          <tr key={`${h.run_id}-${h.run_created_at}`} className="hover:bg-gray-50">
                            <td className="px-3 py-2 text-gray-600 whitespace-nowrap">
                              {format(new Date(h.run_created_at), "MMM d, yyyy HH:mm")}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={cn(
                                  "font-semibold",
                                  h.status === "PASS" && "text-green-600",
                                  h.status === "FAIL" && "text-red-600",
                                  h.status === "SKIP" && "text-gray-400",
                                  h.status === "NOT_RUN" && "text-slate-500",
                                )}
                              >
                                {h.status === "NOT_RUN" ? "NOT RUN" : h.status}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right text-gray-500 tabular-nums">
                              {h.duration_sec != null ? `${h.duration_sec.toFixed(1)}s` : "—"}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <Link to={`/runs/${h.run_id}`} className="text-indigo-600 hover:underline font-medium">
                                Run →
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
