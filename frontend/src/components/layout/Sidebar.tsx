import { useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bug, Check, ChevronDown, ClipboardList, FileText, FlaskConical,
  FolderOpen, Home, Loader2, Plus, Settings, Shuffle, TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { projectsApi } from "@/api/projects";
import { useProjectStore } from "@/store/projectStore";
import type { Project } from "@/types";

const isMock = import.meta.env.VITE_USE_MOCK === "true";

const navItems = [
  { to: "/",               label: "Dashboard",     icon: Home,       end: true },
  { to: "/runs",           label: "Test Runs",      icon: FileText,   end: false },
  { to: "/manual-cases",   label: "Manual cases",   icon: ClipboardList, end: false },
  { to: "/failure-groups", label: "Failure Groups", icon: Bug,        end: false },
  { to: "/trends",         label: "Trends",         icon: TrendingUp, end: false },
  { to: "/flaky",          label: "Flaky Tests",    icon: Shuffle,    end: false },
];

const bottomItems = [
  { to: "/settings", label: "Settings", icon: Settings, end: false },
];

export function Sidebar() {
  const navigate = useNavigate();

  return (
    <aside className="w-56 min-h-screen bg-gray-900 text-gray-100 flex flex-col">
      {/* Logo */}
      <div className="px-5 py-4 border-b border-gray-700">
        <div className="flex items-center gap-2">
          <FlaskConical className="w-5 h-5 text-indigo-400" />
          <span className="font-semibold text-white">Test Insight</span>
        </div>
      </div>

      {/* Project selector */}
      {!isMock && <ProjectSelector />}

      {/* Upload CTA */}
      <div className="px-3 pt-3">
        <button
          onClick={() => navigate("/runs")}
          className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium py-2 rounded-lg transition-colors"
        >
          <Plus className="w-4 h-4" /> Upload Report
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-3 space-y-0.5 px-2 mt-2">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
                isActive
                  ? "bg-indigo-600 text-white"
                  : "text-gray-400 hover:bg-gray-800 hover:text-white"
              )
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Bottom */}
      <div className="border-t border-gray-700 py-3 px-2 space-y-0.5">
        {bottomItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
                isActive
                  ? "bg-indigo-600 text-white"
                  : "text-gray-400 hover:bg-gray-800 hover:text-white"
              )
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            {label}
          </NavLink>
        ))}
      </div>
    </aside>
  );
}

// ── Project Selector ───────────────────────────────────────────────────────────

function ProjectSelector() {
  const queryClient = useQueryClient();
  const { projectId, projectName, setProject, clearProject } = useProjectStore();
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: () => projectsApi.list({ limit: 100 }),
    staleTime: 60_000,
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
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      setOpen(false);
    },
  });

  // Drop selection if user lost access (membership removed) or stale id
  useEffect(() => {
    if (!projectId || !projects.length) return;
    const valid = projects.some((p) => String(p.id) === projectId);
    if (!valid) clearProject();
  }, [projects, projectId, clearProject]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const handleSelect = (p: Project) => {
    setProject(String(p.id), p.name);
    setOpen(false);
    // Next navigation paints with new projectId in query keys — no manual invalidation needed
  };

  const handleOpenCreate = () => {
    setCreateOpen(true);
    setOpen(false);
  };

  return (
    <div className="px-3 pt-3" ref={ref}>
      <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1.5 px-1">
        Project
      </p>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors text-left",
          "bg-gray-800 hover:bg-gray-700 border border-gray-700"
        )}
      >
        {isLoading ? (
          <Loader2 className="w-3.5 h-3.5 text-gray-400 animate-spin shrink-0" />
        ) : (
          <FolderOpen className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
        )}
        <span className="flex-1 truncate text-gray-200 text-xs">
          {projectName ?? (isLoading ? "Loading…" : "Select project")}
        </span>
        <ChevronDown className={cn("w-3.5 h-3.5 text-gray-500 shrink-0 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="mt-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl overflow-hidden z-50">
          {projects.length > 0 &&
            projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelect(p)}
                className={cn(
                  "w-full flex items-center gap-2 px-3 py-2 text-xs text-left transition-colors",
                  String(p.id) === projectId
                    ? "bg-indigo-600 text-white"
                    : "text-gray-300 hover:bg-gray-700"
                )}
              >
                <Check
                  className={cn("w-3 h-3 shrink-0", String(p.id) === projectId ? "opacity-100" : "opacity-0")}
                />
                <span className="truncate">{p.name}</span>
              </button>
            ))}
          <button
            type="button"
            onClick={handleOpenCreate}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-left text-indigo-300 hover:bg-gray-700 border-t border-gray-700"
          >
            <Plus className="w-3 h-3 shrink-0" />
            New project…
          </button>
          {!isLoading && projects.length === 0 && (
            <p className="px-3 py-2 text-xs text-gray-500 border-t border-gray-700">No projects yet.</p>
          )}
        </div>
      )}

      {createOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          onClick={() => {
            setCreateOpen(false);
            setNewName("");
            setNewDesc("");
            createMutation.reset();
          }}
        >
          <div
            className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl w-full max-w-sm p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-white">New project</h3>
            <div>
              <label className="block text-[10px] font-medium text-gray-500 uppercase mb-1">Name</label>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-sm text-white"
                placeholder="e.g. Mobile App QA"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-gray-500 uppercase mb-1">
                Description (optional)
              </label>
              <textarea
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-sm text-white resize-none h-20"
                placeholder="Short summary for your team"
              />
            </div>
            {createMutation.isError && (
              <p className="text-xs text-red-400">
                {(createMutation.error as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
                  "Could not create project"}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setNewName("");
                  setNewDesc("");
                  createMutation.reset();
                }}
                className="px-3 py-1.5 text-xs text-gray-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!newName.trim() || createMutation.isPending}
                onClick={() => createMutation.mutate()}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white disabled:opacity-50"
              >
                {createMutation.isPending ? "Creating…" : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
