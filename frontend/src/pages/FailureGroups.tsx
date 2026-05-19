import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { failureGroupsApi } from "@/api/failureGroups";
import { useProjectId } from "@/hooks/useProjectId";
import { cn, priorityColor } from "@/lib/utils";
import type { FailureGroup } from "@/types";
import { ChevronDown, ChevronRight, Lightbulb, MessageSquare, StickyNote } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const PRIORITIES      = ["P0", "P1", "P2", "P3", "Flaky"];
const CLASSIFICATIONS = ["app_bug", "test_bug", "env_issue", "flaky", "data_issue", "unknown"];
const STATUSES        = ["open", "investigating", "resolved", "wont_fix"];

export default function FailureGroups() {
  const projectId = useProjectId();
  const [priorityFilter, setPriorityFilter]   = useState("");
  const [classFilter,    setClassFilter]       = useState("");
  const [statusFilter,   setStatusFilter]      = useState("open");
  const [page,           setPage]              = useState(1);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["failure-groups", projectId, priorityFilter, classFilter, statusFilter, page],
    queryFn: () =>
      failureGroupsApi.list({
        project_id: projectId,
        priority:       priorityFilter || undefined,
        classification: classFilter || undefined,
        status:         statusFilter  || undefined,
        page, limit: 50,
      }),
    enabled: !!projectId,
  });

  const patchMutation = useMutation({
    mutationFn: ({ id, ...patch }: { id: string } & Partial<FailureGroup>) =>
      failureGroupsApi.patch(id, patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["failure-groups"] }),
  });

  // Priority counters across visible data
  const pCounts = (data?.items ?? []).reduce<Record<string, number>>((acc, g) => {
    acc[g.priority] = (acc[g.priority] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="p-6 space-y-4">
      {/* Priority pills */}
      <div className="flex gap-2 flex-wrap">
        {PRIORITIES.map((p) => (
          <button
            key={p}
            onClick={() => { setPriorityFilter(priorityFilter === p ? "" : p); setPage(1); }}
            className={cn(
              "px-3 py-1 rounded-full text-xs font-semibold border transition-all",
              priorityFilter === p ? priorityColor(p) : "border-gray-200 text-gray-500 hover:border-gray-300"
            )}
          >
            {p} {pCounts[p] ? `(${pCounts[p]})` : ""}
          </button>
        ))}
      </div>

      {/* Filters row */}
      <div className="flex gap-3 flex-wrap items-center">
        <select
          value={classFilter}
          onChange={(e) => { setClassFilter(e.target.value); setPage(1); }}
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 bg-white"
        >
          <option value="">All Classifications</option>
          {CLASSIFICATIONS.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 bg-white"
        >
          <option value="">All Statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        </select>

        <span className="text-sm text-gray-400 ml-auto">
          {data?.total ?? 0} groups
        </span>
      </div>

      {/* Table */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="p-8 space-y-3">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="h-12 bg-gray-100 rounded animate-pulse" />
            ))}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs border-b border-gray-100">
              <tr>
                {["", "Priority", "Cases", "Classification", "Status", "Error Message", "AI Summary", "Last Seen"].map((h, i) => (
                  <th key={i} className="px-4 py-2.5 text-left font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {data?.items.map((group) => (
                <GroupRow key={group.id} group={group} onPatch={(patch) => patchMutation.mutate({ id: group.id, ...patch })} />
              ))}
              {!data?.items.length && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-400">
                    No failure groups match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {data && data.total > 50 && (
        <div className="flex gap-2 justify-end items-center">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}
            className="px-3 py-1 text-sm border border-gray-200 rounded-lg disabled:opacity-40 hover:bg-gray-50">
            ← Previous
          </button>
          <span className="text-sm text-gray-500">Page {page} of {Math.ceil(data.total / 50)}</span>
          <button onClick={() => setPage((p) => p + 1)} disabled={page * 50 >= data.total}
            className="px-3 py-1 text-sm border border-gray-200 rounded-lg disabled:opacity-40 hover:bg-gray-50">
            Next →
          </button>
        </div>
      )}
    </div>
  );
}

// ── Group Row (expandable) ─────────────────────────────────────────────────────

function GroupRow({ group, onPatch }: { group: FailureGroup; onPatch: (p: Partial<FailureGroup>) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesValue, setNotesValue] = useState(group.notes ?? "");

  const statusStyle: Record<string, string> = {
    open:          "bg-red-50 text-red-700",
    investigating: "bg-amber-50 text-amber-700",
    resolved:      "bg-green-50 text-green-700",
    wont_fix:      "bg-gray-100 text-gray-500",
  };

  return (
    <>
      <tr
        className="hover:bg-gray-50 cursor-pointer transition-colors"
        onClick={() => setExpanded((e) => !e)}
      >
        <td className="px-3 py-3 w-6">
          {expanded
            ? <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
            : <ChevronRight className="w-3.5 h-3.5 text-gray-400" />}
        </td>
        <td className="px-4 py-3">
          <span className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border", priorityColor(group.priority))}>
            {group.priority}
          </span>
        </td>
        <td className="px-4 py-3 font-bold text-gray-800">{group.total_occurrences}</td>
        <td className="px-4 py-3 text-gray-500 text-xs capitalize">
          {group.classification?.replace(/_/g, " ") ?? "—"}
        </td>
        <td className="px-4 py-3">
          <span className={cn("text-xs px-2 py-0.5 rounded-full capitalize font-medium", statusStyle[group.status] ?? statusStyle.open)}>
            {group.status.replace(/_/g, " ")}
          </span>
        </td>
        <td className="px-4 py-3 max-w-xs">
          <p className="font-mono text-xs text-gray-700 truncate">{group.sample_message}</p>
        </td>
        <td className="px-4 py-3 max-w-sm">
          <p className="text-xs text-gray-500 line-clamp-1">{group.ai_summary ?? "—"}</p>
        </td>
        <td className="px-4 py-3 text-gray-400 text-xs whitespace-nowrap">
          {formatDistanceToNow(new Date(group.last_seen_at), { addSuffix: true })}
        </td>
      </tr>

      {/* Expanded detail panel */}
      {expanded && (
        <tr className="bg-indigo-50/30">
          <td colSpan={8} className="px-6 py-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Stack trace */}
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Stack Trace</p>
                <pre className="text-xs font-mono bg-gray-900 text-green-300 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap max-h-40">
                  {group.sample_stack ?? "No stack trace available"}
                </pre>
              </div>

              {/* AI analysis */}
              <div className="space-y-3">
                {group.ai_summary && (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1 flex items-center gap-1">
                      <Lightbulb className="w-3 h-3" /> AI Root Cause
                    </p>
                    <p className="text-sm text-gray-700 bg-white border border-gray-200 rounded-lg p-3">
                      {group.ai_summary}
                    </p>
                  </div>
                )}
                {group.fix_suggestion && (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Fix Suggestion</p>
                    <div className="text-xs text-gray-600 bg-white border border-gray-200 rounded-lg p-3 space-y-1">
                      {group.fix_suggestion.split("\n").filter(Boolean).map((line, i) => (
                        <p key={i}>{line}</p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Notes + actions row */}
            <div className="mt-4 flex items-start gap-4">
              <div className="flex-1">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 flex items-center gap-1">
                  <StickyNote className="w-3 h-3" /> Notes
                </p>
                {editingNotes ? (
                  <div className="flex gap-2">
                    <textarea
                      value={notesValue}
                      onChange={(e) => setNotesValue(e.target.value)}
                      className="flex-1 border border-indigo-300 rounded-lg p-2 text-sm resize-none h-20 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      placeholder="Add analyst notes…"
                    />
                    <div className="flex flex-col gap-1">
                      <button
                        onClick={() => { onPatch({ notes: notesValue }); setEditingNotes(false); }}
                        className="px-3 py-1 text-xs bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => setEditingNotes(false)}
                        className="px-3 py-1 text-xs border border-gray-200 rounded-lg hover:bg-gray-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <p
                    onClick={(e) => { e.stopPropagation(); setEditingNotes(true); }}
                    className="text-sm text-gray-600 bg-white border border-dashed border-gray-300 rounded-lg p-2 cursor-text min-h-[40px] hover:border-indigo-300 transition-colors"
                  >
                    {group.notes || <span className="text-gray-300">Click to add notes…</span>}
                  </p>
                )}
              </div>

              {/* Quick status change */}
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Status</p>
                <select
                  value={group.status}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => onPatch({ status: e.target.value })}
                  className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white"
                >
                  {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
                </select>
              </div>

              {/* Meta info */}
              <div className="text-xs text-gray-400 space-y-1">
                <p>First seen: {new Date(group.first_seen_at).toLocaleDateString()}</p>
                <p>Affected runs: {group.affected_runs_count}</p>
                <p>Affected suites: {group.affected_suites_count}</p>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
