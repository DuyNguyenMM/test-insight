import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronRight,
  FlaskConical,
  Layers,
  Loader2,
  Plus,
} from "lucide-react";
import { projectsApi } from "@/api/projects";
import { useAuthStore } from "@/store/authStore";
import { useProjectStore } from "@/store/projectStore";
import type { Project } from "@/types";
import { cn } from "@/lib/utils";

const isMock = import.meta.env.VITE_USE_MOCK === "true";

/**
 * Shown after successful login (real API mode). User must pick a workspace before the app shell loads.
 */
export default function SelectProject() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { logout, user } = useAuthStore();
  const { projectId, setProject } = useProjectStore();

  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    if (isMock) {
      navigate("/", { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    if (!isMock && projectId) {
      navigate("/", { replace: true });
    }
  }, [projectId, navigate]);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["projects"],
    queryFn: () => projectsApi.list({ limit: 100 }),
    staleTime: 30_000,
    enabled: !isMock,
  });

  const projects = data?.items ?? [];

  const createMutation = useMutation({
    mutationFn: () =>
      projectsApi.create({
        name: newName.trim(),
        description: newDesc.trim() || undefined,
      }),
    onSuccess: (proj) => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setProject(String(proj.id), proj.name);
      navigate("/", { replace: true });
    },
  });

  function pickProject(p: Project) {
    setProject(String(p.id), p.name);
    navigate("/", { replace: true });
  }

  function handleSignOut() {
    logout();
    navigate("/login", { replace: true });
  }

  const signedInLabel =
    user?.display_name?.trim() || user?.email?.trim() || user?.username?.trim() || null;

  if (isMock) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" aria-hidden />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 via-indigo-50/40 to-slate-100 flex flex-col items-center justify-center p-6 sm:p-10">
      <div className="w-full max-w-lg">
        {/* Main card */}
        <div className="rounded-2xl bg-white shadow-xl shadow-slate-900/5 ring-1 ring-slate-200/80 overflow-hidden">
          {/* Header — brand only; account actions live at bottom */}
          <div className="px-8 pt-10 pb-6 text-center border-b border-slate-100">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/25 mb-5">
              <FlaskConical className="w-6 h-6" strokeWidth={2} aria-hidden />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Choose a workspace
            </h1>
            <p className="mt-2 text-sm text-slate-500 leading-relaxed max-w-sm mx-auto">
              Runs, failures, and trends are isolated per project. Pick one to continue, or create a new workspace.
            </p>
            {signedInLabel && (
              <p className="mt-4 text-xs text-slate-400">
                Signed in as{" "}
                <span className="font-medium text-slate-600">{signedInLabel}</span>
              </p>
            )}
          </div>

          <div className="px-8 py-6">
            {isLoading && (
              <div className="flex flex-col items-center justify-center gap-3 py-14 text-slate-500">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-500" aria-hidden />
                <p className="text-sm">Loading your projects…</p>
              </div>
            )}

            {isError && !isLoading && (
              <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-5 text-center space-y-3">
                <p className="text-sm text-red-800">
                  We couldn&apos;t load your projects. Check your connection and try again.
                </p>
                <button
                  type="button"
                  onClick={() => refetch()}
                  disabled={isFetching}
                  className="text-sm font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
                >
                  {isFetching ? "Retrying…" : "Try again"}
                </button>
              </div>
            )}

            {!isLoading && !isError && projects.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-1">
                  Your projects
                </p>
                <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden max-h-[min(18rem,50vh)] overflow-y-auto">
                  {projects.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => pickProject(p)}
                        className={cn(
                          "group w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors",
                          "hover:bg-indigo-50/80 focus-visible:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
                        )}
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 group-hover:bg-white group-hover:text-indigo-600 transition-colors">
                          <Layers className="w-4 h-4" aria-hidden />
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block font-medium text-slate-900 truncate">
                            {p.name}
                          </span>
                          {p.description ? (
                            <span className="block text-xs text-slate-500 truncate mt-0.5">
                              {p.description}
                            </span>
                          ) : (
                            <span className="block text-xs text-slate-400 mt-0.5">
                              Open dashboard
                            </span>
                          )}
                        </span>
                        <ChevronRight
                          className="w-5 h-5 text-slate-300 group-hover:text-indigo-500 shrink-0 transition-colors"
                          aria-hidden
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {!isLoading && !isError && projects.length === 0 && (
              <div className="space-y-4">
                <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-5 text-center">
                  <p className="text-sm text-slate-600">
                    You&apos;re not a member of any project yet. Create your first workspace to upload reports and track failures.
                  </p>
                </div>
                <div className="space-y-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-600 mb-1.5 block">Project name</span>
                    <input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-shadow"
                      placeholder="e.g. QA — Release train"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-600 mb-1.5 block">
                      Description <span className="font-normal text-slate-400">(optional)</span>
                    </span>
                    <textarea
                      value={newDesc}
                      onChange={(e) => setNewDesc(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none resize-none h-24 transition-shadow"
                      placeholder="What this workspace is for"
                    />
                  </label>
                  {createMutation.isError && (
                    <p className="text-xs text-red-600">
                      {(createMutation.error as { response?: { data?: { detail?: string } } })?.response
                        ?.data?.detail ?? "Could not create project"}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={!newName.trim() || createMutation.isPending}
                    onClick={() => createMutation.mutate()}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium py-2.5 shadow-sm shadow-indigo-600/20 disabled:opacity-50 transition-colors"
                  >
                    <Plus className="w-4 h-4" aria-hidden />
                    {createMutation.isPending ? "Creating workspace…" : "Create workspace & continue"}
                  </button>
                </div>
              </div>
            )}

            {/* Expandable create when user already has projects */}
            {!isLoading && !isError && projects.length > 0 && (
              <div className="mt-6 pt-6 border-t border-slate-100">
                {!showCreate ? (
                  <button
                    type="button"
                    onClick={() => setShowCreate(true)}
                    className="w-full flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/50 py-3 text-sm font-medium text-slate-600 hover:bg-indigo-50/50 hover:border-indigo-200 hover:text-indigo-700 transition-colors"
                  >
                    <Plus className="w-4 h-4" aria-hidden />
                    Create another workspace
                  </button>
                ) : (
                  <div className="space-y-3 rounded-xl bg-slate-50/80 border border-slate-100 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-800">New workspace</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowCreate(false);
                          setNewName("");
                          setNewDesc("");
                          createMutation.reset();
                        }}
                        className="text-xs text-slate-500 hover:text-slate-800"
                      >
                        Cancel
                      </button>
                    </div>
                    <input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      placeholder="Workspace name"
                    />
                    <textarea
                      value={newDesc}
                      onChange={(e) => setNewDesc(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none resize-none h-20 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      placeholder="Description (optional)"
                    />
                    {createMutation.isError && (
                      <p className="text-xs text-red-600">
                        {(createMutation.error as { response?: { data?: { detail?: string } } })?.response
                          ?.data?.detail ?? "Could not create project"}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={!newName.trim() || createMutation.isPending}
                      onClick={() => createMutation.mutate()}
                      className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium py-2 disabled:opacity-50"
                    >
                      {createMutation.isPending ? "Creating…" : "Create & open"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Account footer — text-only, no icon row beside the title */}
        <p className="mt-8 text-center text-sm text-slate-500">
          Wrong account?{" "}
          <button
            type="button"
            onClick={handleSignOut}
            className="font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-indigo-600 hover:decoration-indigo-300 transition-colors"
          >
            Sign out and use a different login
          </button>
        </p>
      </div>
    </div>
  );
}
