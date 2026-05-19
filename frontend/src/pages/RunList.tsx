import { useCallback, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { runsApi } from "@/api/runs";
import { useProjectId } from "@/hooks/useProjectId";
import { cn, formatDuration, passRateColor, uploaderLabel } from "@/lib/utils";
import type { TestRun } from "@/types";
import {
  Upload, FileText, X, CheckCircle2, XCircle,
  Clock, Loader2, ChevronRight, AlertTriangle, Trash2, User, Ban,
} from "lucide-react";

export default function RunList() {
  const projectId  = useProjectId();
  const navigate   = useNavigate();
  const queryClient = useQueryClient();
  const [envFilter,    setEnvFilter]    = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [showUpload,   setShowUpload]   = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["runs", projectId, envFilter, branchFilter],
    queryFn: () => runsApi.list({ project_id: projectId, environment: envFilter || undefined, branch: branchFilter || undefined, limit: 30 }),
    enabled: !!projectId,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? [];
      return items.some((r) => r.status === "pending" || r.status === "processing") ? 2500 : false;
    },
  });

  /** Distinct env/branch from the current page — merged with active filters so selects stay populated when the filtered result is empty. */
  const environments = useMemo(() => {
    const fromRows = new Set(
      (data?.items ?? []).map((r) => r.environment).filter(Boolean) as string[],
    );
    if (envFilter && !fromRows.has(envFilter)) fromRows.add(envFilter);
    return [...fromRows].sort((a, b) => a.localeCompare(b));
  }, [data?.items, envFilter]);

  const branches = useMemo(() => {
    const fromRows = new Set(
      (data?.items ?? []).map((r) => r.branch).filter(Boolean) as string[],
    );
    if (branchFilter && !fromRows.has(branchFilter)) fromRows.add(branchFilter);
    return [...fromRows].sort((a, b) => a.localeCompare(b));
  }, [data?.items, branchFilter]);

  const showFilterBar =
    environments.length > 1 ||
    branches.length > 1 ||
    Boolean(envFilter) ||
    Boolean(branchFilter);

  const hasActiveFilters = Boolean(envFilter || branchFilter);
  const filteredEmpty =
    !isLoading && hasActiveFilters && (data?.total ?? 0) === 0;

  return (
    <div className="p-6 space-y-5">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-800">Test Runs</h2>
          <p className="text-sm text-gray-400 mt-0.5">
            {data?.total ?? 0} runs · click a run to analyze failures
          </p>
        </div>
        <button
          onClick={() => setShowUpload(true)}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors shadow-sm"
        >
          <Upload className="w-4 h-4" />
          Upload Report
        </button>
      </div>

      {/* Filters — keep visible while a filter is active so users can clear after zero-result queries */}
      {showFilterBar && (
        <div className="flex gap-3 flex-wrap">
          <select value={envFilter} onChange={(e) => setEnvFilter(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white text-gray-700">
            <option value="">All Environments</option>
            {environments.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
          <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white text-gray-700">
            <option value="">All Branches</option>
            {branches.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          {(envFilter || branchFilter) && (
            <button onClick={() => { setEnvFilter(""); setBranchFilter(""); }}
              className="text-xs text-gray-400 hover:text-gray-600 flex items-center gap-1">
              <X className="w-3 h-3" /> Clear
            </button>
          )}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && data?.items.length === 0 && !filteredEmpty && (
        <EmptyState onUpload={() => setShowUpload(true)} />
      )}

      {filteredEmpty && (
        <div className="flex flex-col items-center justify-center py-16 px-4 rounded-xl border border-dashed border-gray-200 bg-gray-50/50">
          <p className="text-sm text-gray-600 text-center max-w-md">
            No test runs match the selected filters. Try clearing filters or choosing a different environment or branch.
          </p>
          <button
            type="button"
            onClick={() => {
              setEnvFilter("");
              setBranchFilter("");
            }}
            className="mt-4 text-sm font-medium text-indigo-600 hover:text-indigo-800"
          >
            Clear filters
          </button>
        </div>
      )}

      {/* Run cards */}
      <div className="space-y-2">
        {isLoading
          ? [...Array(4)].map((_, i) => <SkeletonCard key={i} />)
          : data?.items.map((run) => (
              <RunCard
                key={run.id}
                run={run}
                onOpen={() => navigate(`/runs/${run.id}`)}
              />
            ))}
      </div>

      {/* Upload modal */}
      {showUpload && (
        <UploadModal
          projectId={projectId}
          onClose={() => setShowUpload(false)}
          onUploaded={(runId) => {
            queryClient.invalidateQueries({ queryKey: ["runs"] });
            setShowUpload(false);
            navigate(`/runs/${runId}`);
          }}
        />
      )}
    </div>
  );
}

// ── Run Card ───────────────────────────────────────────────────────────────────

function RunCard({ run, onOpen }: { run: TestRun; onOpen: () => void }) {
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { mutate: deleteRun, isPending: isDeleting } = useMutation({
    mutationFn: () => runsApi.delete(run.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["runs"] }),
  });

  const statusIcon = {
    done:       <CheckCircle2 className="w-4 h-4 text-green-500" />,
    processing: <Loader2 className="w-4 h-4 text-amber-500 animate-spin" />,
    pending:    <Clock className="w-4 h-4 text-gray-400" />,
    failed:     <XCircle className="w-4 h-4 text-red-500" />,
    cancelled:  <Ban className="w-4 h-4 text-slate-400" />,
  }[run.status];

  const passRate = run.pass_rate ?? 0;
  const passBarColor =
    passRate >= 90 ? "bg-green-500"
    : passRate >= 70 ? "bg-yellow-400"
    : "bg-red-500";

  return (
    <div
      onClick={onOpen}
      className={cn(
        "bg-white border border-gray-200 rounded-xl px-5 py-4 transition-all cursor-pointer",
        "hover:border-indigo-300 hover:shadow-sm",
        run.status === "processing" && "border-amber-200 bg-amber-50/30",
        run.status === "failed" && "border-red-200 bg-red-50/30",
        run.status === "cancelled" && "border-slate-200 bg-slate-50/40"
      )}
    >
      <div className="flex items-center gap-4">
        {/* Status icon */}
        <div className="shrink-0">{statusIcon}</div>

        {/* Run info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-gray-800 text-sm">{run.name ?? `Run ${run.id.slice(0, 8)}`}</span>
            {run.branch && (
              <span className="font-mono text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                {run.branch}
              </span>
            )}
            {run.environment && (
              <span className={cn(
                "text-xs px-2 py-0.5 rounded-full font-medium",
                run.environment === "production" ? "bg-purple-100 text-purple-700"
                : run.environment === "staging"  ? "bg-blue-100 text-blue-700"
                : "bg-gray-100 text-gray-600"
              )}>
                {run.environment}
              </span>
            )}
          </div>

          {(run.status === "processing" || run.status === "pending") && (
            <div className="mt-2 flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <div className="flex-1 max-w-xs bg-gray-200 rounded-full h-1.5">
                  <div
                    className="bg-amber-500 h-1.5 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, run.progress_pct ?? 0))}%` }}
                  />
                </div>
                <span className="text-xs text-amber-700 font-medium tabular-nums shrink-0">
                  {run.progress_pct ?? 0}%
                </span>
              </div>
              <span className="text-xs text-amber-700/90">
                {run.status === "pending" && !run.processing_started_at
                  ? "Queued — waiting for worker…"
                  : run.phase ?? "Analyzing report…"}
              </span>
            </div>
          )}

          {run.status === "failed" && run.error_detail && (
            <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              {run.error_detail}
            </p>
          )}

          {run.status === "cancelled" && (
            <p className="text-xs text-slate-500 mt-1">
              Analysis was cancelled before completion. You can delete this run if you no longer need it.
            </p>
          )}

          <p className="text-xs text-gray-400 mt-1">
            {new Date(run.created_at).toLocaleString()}
            {run.completed_at && run.status === "done" && (
              <> · Finished {new Date(run.completed_at).toLocaleString()}</>
            )}
            {run.status === "done" && (
              <> · Report exec {formatDuration(run.duration_sec)}</>
            )}
          </p>
          {uploaderLabel(run.uploader) ? (
            <p className="text-xs text-gray-500 mt-1 flex items-center gap-1.5">
              <User className="w-3 h-3 shrink-0 opacity-70" aria-hidden />
              <span className="text-gray-400">Uploader</span>
              <span className="text-gray-600 font-medium">{uploaderLabel(run.uploader)}</span>
            </p>
          ) : null}
        </div>

        {/* Stats */}
        {run.status === "done" && run.total && (
          <div className="shrink-0 flex items-center gap-5">
            {/* Pass rate bar */}
            <div className="text-right">
              <div className="flex items-center gap-2 justify-end">
                <div className="w-20 bg-gray-100 rounded-full h-1.5">
                  <div className={cn("h-1.5 rounded-full transition-all", passBarColor)} style={{ width: `${passRate}%` }} />
                </div>
                <span className={cn("text-sm font-bold w-12 text-right", passRateColor(passRate))}>
                  {passRate}%
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-0.5 text-right">{run.total} total</p>
            </div>

            {/* Failed count */}
            <div className="text-right w-16">
              <p className="text-xl font-bold text-red-500 leading-none">{run.failed}</p>
              <p className="text-xs text-gray-400">failed</p>
            </div>

            {/* Arrow */}
            <ChevronRight className="w-4 h-4 text-gray-300" />
          </div>
        )}

        {/* Delete control */}
        <div className="shrink-0 ml-1" onClick={(e) => e.stopPropagation()}>
          {confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => deleteRun()}
                disabled={isDeleting}
                className="text-xs text-red-600 font-medium hover:text-red-800 transition-colors disabled:opacity-50"
              >
                {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Confirm"}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmDelete(true)}
              className="text-gray-300 hover:text-red-400 transition-colors p-1 rounded hover:bg-red-50"
              title="Delete run"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Upload Modal ───────────────────────────────────────────────────────────────

type ReportKind = "robot" | "allure";

function UploadModal({
  projectId, onClose, onUploaded,
}: {
  projectId: string;
  onClose: () => void;
  onUploaded: (runId: string) => void;
}) {
  const [reportKind,    setReportKind]    = useState<ReportKind>("robot");
  const [robotFile,     setRobotFile]     = useState<File | null>(null);
  const [allureFiles,   setAllureFiles]   = useState<File[]>([]);
  const [name,           setName]          = useState("");
  const [branch,         setBranch]        = useState("");
  const [environment,    setEnvironment]  = useState("staging");
  const [dragging,       setDragging]      = useState(false);
  const [uploading,      setUploading]     = useState(false);
  const [error,          setError]         = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedReady =
    reportKind === "robot" ? Boolean(robotFile) : allureFiles.length > 0;

  const clearFiles = () => {
    setRobotFile(null);
    setAllureFiles([]);
    if (inputRef.current) inputRef.current.value = "";
  };

  const handleReportKindChange = (kind: ReportKind) => {
    setReportKind(kind);
    setError(null);
    clearFiles();
  };

  const validateRobotFile = (f: File) => {
    if (!f.name.toLowerCase().endsWith(".xml")) {
      setError("Robot Framework uploads must be a single .xml file (e.g. output.xml).");
      return false;
    }
    return true;
  };

  const validateAllureFiles = (arr: File[]) => {
    const bad = arr.find((f) => !f.name.toLowerCase().endsWith(".json"));
    if (bad) {
      setError("Allure uploads must be JSON files only (*.json), typically *-result.json from allure-results/.");
      return false;
    }
    const hasResult = arr.some((f) => /-result\.json$/i.test(f.name));
    if (!hasResult) {
      setError(
        "No *-result.json files selected. Choose the JSON files from your Allure allure-results directory (names ending with -result.json).",
      );
      return false;
    }
    return true;
  };

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      setError(null);
      const dt = e.dataTransfer.files;
      if (!dt?.length) return;

      if (reportKind === "robot") {
        const dropped = dt[0];
        if (!validateRobotFile(dropped)) return;
        setRobotFile(dropped);
        if (!name) setName(`Run — ${dropped.name.replace(/\.xml$/i, "")}`);
      } else {
        const arr = Array.from(dt);
        if (!validateAllureFiles(arr)) return;
        setAllureFiles(arr);
        if (!name) setName(`Run — ${new Date().toLocaleDateString()}`);
      }
    },
    [name, reportKind],
  );

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    setError(null);
    if (!list?.length) return;

    if (reportKind === "robot") {
      const picked = list[0];
      if (!validateRobotFile(picked)) {
        e.target.value = "";
        return;
      }
      setRobotFile(picked);
      if (!name) setName(`Run — ${picked.name.replace(/\.xml$/i, "")}`);
    } else {
      const arr = Array.from(list);
      if (!validateAllureFiles(arr)) {
        e.target.value = "";
        return;
      }
      setAllureFiles(arr);
      if (!name) setName(`Run — ${new Date().toLocaleDateString()}`);
    }
  };

  const uploadAbortRef = useRef<AbortController | null>(null);

  const handleClose = () => {
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reportKind === "robot" && !robotFile) return;
    if (reportKind === "allure" && allureFiles.length === 0) return;

    uploadAbortRef.current?.abort();
    uploadAbortRef.current = new AbortController();
    const signal = uploadAbortRef.current.signal;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("report_format", reportKind);
      fd.append("name", name || `Run — ${new Date().toLocaleDateString()}`);
      fd.append("branch", branch);
      fd.append("environment", environment);
      fd.append("project_id", projectId);

      if (reportKind === "robot") {
        fd.append("files", robotFile!);
      } else {
        for (const f of allureFiles) {
          fd.append("files", f);
        }
      }

      const res = await runsApi.upload(fd, signal);
      uploadAbortRef.current = null;
      onUploaded(res.run_id ?? "r01");
    } catch (err: unknown) {
      uploadAbortRef.current = null;
      const ax = err as { code?: string; name?: string; message?: string };
      if (ax?.code === "ERR_CANCELED" || ax?.name === "CanceledError" || ax?.name === "AbortError") {
        setUploading(false);
        return;
      }
      const data = (err as { response?: { data?: { detail?: unknown } } })?.response?.data;
      const d = data?.detail;
      let msg = "Upload failed. Please try again.";
      if (typeof d === "string") msg = d;
      else if (Array.isArray(d)) {
        msg = d.map((x: { msg?: string }) => x.msg ?? "").filter(Boolean).join(" ") || msg;
      }
      setError(msg);
      setUploading(false);
    }
  };

  const allureTotalKb =
    allureFiles.reduce((s, f) => s + f.size, 0) / 1024;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-indigo-600" />
            <h2 className="text-base font-semibold text-gray-800">Upload Test Report</h2>
          </div>
          <button type="button" onClick={handleClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Report format */}
          <div>
            <p className="text-xs font-medium text-gray-600 mb-2">Report format</p>
            <div className="flex rounded-lg border border-gray-200 p-0.5 bg-gray-50">
              <button
                type="button"
                onClick={() => handleReportKindChange("robot")}
                className={cn(
                  "flex-1 text-sm font-medium py-2 rounded-md transition-colors",
                  reportKind === "robot" ? "bg-white shadow-sm text-indigo-700" : "text-gray-500 hover:text-gray-700",
                )}
              >
                Robot Framework
              </button>
              <button
                type="button"
                onClick={() => handleReportKindChange("allure")}
                className={cn(
                  "flex-1 text-sm font-medium py-2 rounded-md transition-colors",
                  reportKind === "allure" ? "bg-white shadow-sm text-indigo-700" : "text-gray-500 hover:text-gray-700",
                )}
              >
                Allure
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-2">
              {reportKind === "robot"
                ? "One output.xml file only."
                : "Select multiple *-result.json files from your Allure allure-results folder."}
            </p>
          </div>

          {/* Drop zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            className={cn(
              "border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all",
              dragging           ? "border-indigo-400 bg-indigo-50"
              : selectedReady    ? "border-green-400 bg-green-50"
              : "border-gray-200 hover:border-indigo-300 hover:bg-gray-50"
            )}
          >
            <input
              ref={inputRef}
              type="file"
              accept={reportKind === "robot" ? ".xml" : ".json,application/json"}
              multiple={reportKind === "allure"}
              className="hidden"
              onChange={handleFileInput}
            />
            {reportKind === "robot" && robotFile ? (
              <div className="flex flex-col items-center gap-2">
                <FileText className="w-8 h-8 text-green-500" />
                <p className="font-medium text-green-700">{robotFile.name}</p>
                <p className="text-xs text-gray-400">{(robotFile.size / 1024).toFixed(0)} KB · click to change</p>
              </div>
            ) : reportKind === "allure" && allureFiles.length > 0 ? (
              <div className="flex flex-col items-center gap-2 text-left w-full max-h-40 overflow-y-auto px-2">
                <FileText className="w-8 h-8 text-green-500 shrink-0" />
                <p className="font-medium text-green-700 text-sm">
                  {allureFiles.length} file{allureFiles.length === 1 ? "" : "s"} · {allureTotalKb.toFixed(0)} KB total
                </p>
                <ul className="text-xs text-gray-500 w-full space-y-0.5">
                  {allureFiles.slice(0, 8).map((f) => (
                    <li key={f.name + f.size} className="truncate">{f.name}</li>
                  ))}
                  {allureFiles.length > 8 && (
                    <li className="text-gray-400">…and {allureFiles.length - 8} more</li>
                  )}
                </ul>
                <p className="text-xs text-gray-400">click to change selection</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Upload className="w-8 h-8 text-gray-300" />
                <p className="text-sm font-medium text-gray-500">
                  {reportKind === "robot"
                    ? <>Drop your <code className="bg-gray-100 px-1 rounded">output.xml</code> here</>
                    : <>Drop Allure <code className="bg-gray-100 px-1 rounded">*-result.json</code> files here</>}
                </p>
                <p className="text-xs text-gray-400">
                  {reportKind === "robot"
                    ? "Single .xml file · max size set by server"
                    : "Multiple .json files · max total size set by server"}
                </p>
              </div>
            )}
          </div>

          {/* Metadata */}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-gray-600 mb-1">Run Name</label>
              <input
                type="text" value={name} onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Regression #432"
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Branch</label>
              <input
                type="text" value={branch} onChange={(e) => setBranch(e.target.value)}
                placeholder="main"
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Environment</label>
              <select
                value={environment} onChange={(e) => setEnvironment(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                <option value="staging">staging</option>
                <option value="production">production</option>
                <option value="dev">dev</option>
                <option value="qa">qa</option>
              </select>
            </div>
          </div>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </p>
          )}

          {/* CI tip */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <p className="text-xs text-slate-500">
              <span className="font-medium">CI integration:</span> use <code className="text-slate-600">report_format</code> and
              <code className="text-slate-600"> files</code> (repeat for each file for Allure):
            </p>
            <code className="text-xs text-indigo-600 block mt-1 break-all">
              curl -X POST /api/runs/upload -F report_format=robot -F files=@output.xml -F project_id=… -F branch=$CI_BRANCH
            </code>
            <code className="text-xs text-indigo-600 block mt-1 break-all">
              curl -X POST /api/runs/upload -F report_format=allure -F files=@a-result.json -F files=@b-result.json -F project_id=…
            </code>
          </div>

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={handleClose}
              className="flex-1 border border-gray-200 text-gray-600 text-sm font-medium py-2 rounded-lg hover:bg-gray-50 transition-colors">
              Cancel
            </button>
            <button
              type="submit" disabled={!selectedReady || uploading}
              className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium py-2 rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {uploading ? <><Loader2 className="w-4 h-4 animate-spin" /> Uploading…</> : "Upload & Analyze"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function EmptyState({ onUpload }: { onUpload: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-4">
      <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center">
        <FileText className="w-8 h-8 text-indigo-400" />
      </div>
      <div className="text-center">
        <p className="text-base font-semibold text-gray-700">No test reports yet</p>
        <p className="text-sm text-gray-400 mt-1">
          Upload Robot Framework <code className="bg-gray-100 px-1 rounded">output.xml</code> or Allure{" "}
          <code className="bg-gray-100 px-1 rounded">*-result.json</code> files to start analyzing failures.
        </p>
      </div>
      <button
        onClick={onUpload}
        className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-5 py-2.5 rounded-lg transition-colors shadow-sm"
      >
        <Upload className="w-4 h-4" /> Upload Report
      </button>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="bg-white border border-gray-100 rounded-xl px-5 py-4 animate-pulse">
      <div className="flex items-center gap-4">
        <div className="w-4 h-4 rounded-full bg-gray-200" />
        <div className="flex-1 space-y-2">
          <div className="h-3.5 bg-gray-200 rounded w-48" />
          <div className="h-2.5 bg-gray-100 rounded w-32" />
        </div>
        <div className="w-24 h-6 bg-gray-100 rounded" />
      </div>
    </div>
  );
}
