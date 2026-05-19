import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Boxes,
  Clock,
  Database,
  GitBranch,
  KeyRound,
  Loader2,
  Lock,
  Save,
  Trash2,
  Workflow,
} from "lucide-react";
import { projectSettingsApi } from "@/api/projectSettings";
import { projectsApi } from "@/api/projects";
import { useProjectId } from "@/hooks/useProjectId";
import { useProjectStore } from "@/store/projectStore";
import type { ProjectSettings, ProjectSettingsPatch } from "@/types";
import { cn } from "@/lib/utils";

type TabId = "integrations" | "repository" | "ci" | "timeouts" | "data";

const TABS: { id: TabId; label: string; icon: typeof KeyRound }[] = [
  { id: "integrations", label: "Integrations", icon: KeyRound },
  { id: "repository", label: "Repository", icon: GitBranch },
  { id: "ci", label: "CI & artifacts", icon: Workflow },
  { id: "timeouts", label: "Timeouts", icon: Clock },
  { id: "data", label: "Data & retention", icon: Database },
];

const REPO_PROVIDERS = [
  { value: "none", label: "Not linked" },
  { value: "github", label: "GitHub" },
  { value: "gitlab", label: "GitLab" },
  { value: "bitbucket", label: "Bitbucket" },
  { value: "other", label: "Other" },
];

const CI_PROVIDERS = [
  { value: "none", label: "Manual uploads only" },
  { value: "github_actions", label: "GitHub Actions" },
  { value: "gitlab_ci", label: "GitLab CI" },
  { value: "jenkins", label: "Jenkins" },
  { value: "generic_webhook", label: "Generic webhook" },
];

function SecretStatus({ configured }: { configured: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
        configured ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-slate-100 text-slate-500"
      )}
    >
      {configured ? "Configured" : "Not set"}
    </span>
  );
}

export default function Settings() {
  const projectId = useProjectId();
  const projectName = useProjectStore((s) => s.projectName);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabId>("integrations");

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["project-settings", projectId],
    queryFn: () => projectSettingsApi.get(projectId),
    enabled: !!projectId,
  });

  const mutation = useMutation<ProjectSettings, Error, ProjectSettingsPatch>({
    mutationFn: (patch: ProjectSettingsPatch) => projectSettingsApi.patch(projectId, patch),
    onSuccess: (next) => {
      queryClient.setQueryData(["project-settings", projectId], next);
    },
  });

  const errMsg = useMemo(() => {
    if (!error) return null;
    const ax = error as { response?: { data?: { detail?: string } } };
    return ax.response?.data?.detail ?? "Request failed";
  }, [error]);

  if (!projectId) {
    return (
      <div className="p-8 text-center text-slate-500 text-sm">Select a project first.</div>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[40vh] gap-3 text-slate-500">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
        <p className="text-sm">Loading settings…</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-8 max-w-lg mx-auto rounded-xl border border-red-100 bg-red-50 text-red-800 text-sm">
        {errMsg}
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-6 pb-16">
      <header className="mb-8">
        <div className="flex items-center gap-2 text-indigo-600 mb-1">
          <Boxes className="w-5 h-5" />
          <span className="text-xs font-semibold uppercase tracking-wider">Workspace</span>
        </div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-slate-500 max-w-2xl">
          Configure integrations, repository metadata, CI artifact hooks, and processing timeouts for{" "}
          <span className="font-medium text-slate-700">{projectName ?? "this project"}</span>.
          Secrets are stored server-side and never shown again after saving.
        </p>
        {!data.can_edit && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>You have view-only access. Ask a project owner or editor to change these settings.</span>
          </div>
        )}
      </header>

      <div className="flex flex-col lg:flex-row gap-8">
        <nav className="lg:w-52 shrink-0 flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
                tab === id
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100"
              )}
            >
              <Icon className="w-4 h-4 shrink-0 opacity-90" />
              {label}
            </button>
          ))}
        </nav>

        <div className="flex-1 min-w-0 space-y-8">
          {tab === "integrations" && (
            <IntegrationsPanel settings={data} disabled={!data.can_edit} mutate={mutation.mutateAsync} busy={mutation.isPending} />
          )}
          {tab === "repository" && (
            <RepositoryPanel settings={data} disabled={!data.can_edit} mutate={mutation.mutateAsync} busy={mutation.isPending} />
          )}
          {tab === "ci" && (
            <CiPanel settings={data} disabled={!data.can_edit} mutate={mutation.mutateAsync} busy={mutation.isPending} />
          )}
          {tab === "timeouts" && (
            <TimeoutsPanel settings={data} disabled={!data.can_edit} mutate={mutation.mutateAsync} busy={mutation.isPending} />
          )}
          {tab === "data" && (
            <DataRetentionPanel
              settings={data}
              projectId={projectId}
              disabled={!data.can_edit}
              mutate={mutation.mutateAsync}
              busy={mutation.isPending}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function PanelCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-4 bg-slate-50/80">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
      </div>
      <div className="p-5 space-y-4">{children}</div>
    </section>
  );
}

function SaveRow({
  onSave,
  disabled,
  busy,
}: {
  onSave: () => void | Promise<void>;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <div className="flex justify-end pt-2">
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => void onSave()}
        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
        Save changes
      </button>
    </div>
  );
}

function IntegrationsPanel({
  settings,
  disabled,
  mutate,
  busy,
}: {
  settings: ProjectSettings;
  disabled: boolean;
  mutate: (p: ProjectSettingsPatch) => Promise<ProjectSettings>;
  busy: boolean;
}) {
  const [apiKey, setApiKey] = useState("");
  const [ghPat, setGhPat] = useState("");
  const [ghHook, setGhHook] = useState("");
  const [glTok, setGlTok] = useState("");
  const [glUrl, setGlUrl] = useState(settings.gitlab.base_url);
  const [ghOrg, setGhOrg] = useState(settings.github.default_org);
  const [ghEn, setGhEn] = useState(settings.github.enabled);
  const [glEn, setGlEn] = useState(settings.gitlab.enabled);

  return (
    <div className="space-y-6">
      <PanelCard
        title="Insight API key"
        description="Optional project-level key for AI / enrichment features when you don’t rely on the server default."
      >
        <div className="flex items-center gap-2">
          <SecretStatus configured={settings.insight_api_key_configured} />
        </div>
        <label className="block text-xs font-medium text-slate-600">New API key</label>
        <input
          type="password"
          autoComplete="off"
          disabled={disabled}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={settings.insight_api_key_configured ? "Leave blank to keep current key" : "sk-…"}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none disabled:bg-slate-50"
        />
        <SaveRow
          busy={busy}
          disabled={disabled || !apiKey.trim()}
          onSave={async () => {
            if (!apiKey.trim()) return;
            await mutate({ insight_api_key: apiKey.trim() });
            setApiKey("");
          }}
        />
        {settings.insight_api_key_configured && (
          <button
            type="button"
            disabled={disabled || busy}
            className="text-xs text-red-600 hover:underline"
            onClick={() => void mutate({ clear_insight_api_key: true })}
          >
            Remove stored API key
          </button>
        )}
      </PanelCard>

      <PanelCard
        title="GitHub"
        description="Personal access token or fine-grained token for fetching artifacts and linking repositories."
      >
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            disabled={disabled}
            checked={ghEn}
            onChange={(e) => setGhEn(e.target.checked)}
          />
          Enable GitHub integration
        </label>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">Token</span>
          <SecretStatus configured={settings.github.pat_configured} />
        </div>
        <input
          type="password"
          disabled={disabled}
          autoComplete="off"
          value={ghPat}
          onChange={(e) => setGhPat(e.target.value)}
          placeholder="ghp_…"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none disabled:bg-slate-50"
        />
        <label className="block text-xs font-medium text-slate-600">Default org or owner (optional)</label>
        <input
          type="text"
          disabled={disabled}
          value={ghOrg}
          onChange={(e) => setGhOrg(e.target.value)}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
        />
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">Webhook secret</span>
          <SecretStatus configured={settings.github.webhook_secret_configured} />
        </div>
        <input
          type="password"
          disabled={disabled}
          autoComplete="off"
          value={ghHook}
          onChange={(e) => setGhHook(e.target.value)}
          placeholder="For verifying inbound GitHub webhooks"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
        />
        <SaveRow
          busy={busy}
          disabled={disabled}
          onSave={async () => {
            await mutate({
              github: {
                enabled: ghEn,
                default_org: ghOrg || "",
                ...(ghPat.trim() ? { pat: ghPat.trim() } : {}),
                ...(ghHook.trim() ? { webhook_secret: ghHook.trim() } : {}),
              },
            });
            setGhPat("");
            setGhHook("");
          }}
        />
        <div className="flex gap-4 text-xs">
          {settings.github.pat_configured && (
            <button
              type="button"
              disabled={disabled || busy}
              className="text-red-600 hover:underline"
              onClick={() => void mutate({ github: { clear_pat: true } })}
            >
              Remove GitHub token
            </button>
          )}
          {settings.github.webhook_secret_configured && (
            <button
              type="button"
              disabled={disabled || busy}
              className="text-red-600 hover:underline"
              onClick={() => void mutate({ github: { clear_webhook_secret: true } })}
            >
              Clear webhook secret
            </button>
          )}
        </div>
      </PanelCard>

      <PanelCard
        title="GitLab"
        description="Private token and base URL for self-managed or GitLab.com."
      >
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            disabled={disabled}
            checked={glEn}
            onChange={(e) => setGlEn(e.target.checked)}
          />
          Enable GitLab integration
        </label>
        <label className="block text-xs font-medium text-slate-600">GitLab base URL</label>
        <input
          type="url"
          disabled={disabled}
          value={glUrl}
          onChange={(e) => setGlUrl(e.target.value)}
          placeholder="https://gitlab.com"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
        />
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">Private token</span>
          <SecretStatus configured={settings.gitlab.token_configured} />
        </div>
        <input
          type="password"
          disabled={disabled}
          autoComplete="off"
          value={glTok}
          onChange={(e) => setGlTok(e.target.value)}
          placeholder="glpat-…"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
        />
        <SaveRow
          busy={busy}
          disabled={disabled}
          onSave={async () => {
            await mutate({
              gitlab: {
                enabled: glEn,
                base_url: glUrl.trim(),
                ...(glTok.trim() ? { token: glTok.trim() } : {}),
              },
            });
            setGlTok("");
          }}
        />
        {settings.gitlab.token_configured && (
          <button
            type="button"
            disabled={disabled || busy}
            className="text-xs text-red-600 hover:underline"
            onClick={() => void mutate({ gitlab: { clear_token: true } })}
          >
            Remove GitLab token
          </button>
        )}
      </PanelCard>
    </div>
  );
}

function RepositoryPanel({
  settings,
  disabled,
  mutate,
  busy,
}: {
  settings: ProjectSettings;
  disabled: boolean;
  mutate: (p: ProjectSettingsPatch) => Promise<ProjectSettings>;
  busy: boolean;
}) {
  const [provider, setProvider] = useState(settings.repository.provider);
  const [cloneUrl, setCloneUrl] = useState(settings.repository.clone_url);
  const [branch, setBranch] = useState(settings.repository.default_branch);

  return (
    <PanelCard
      title="Code repository"
      description="Used for deep links, future PR annotations, and matching CI jobs to this workspace."
    >
      <label className="block text-xs font-medium text-slate-600">Provider</label>
      <select
        disabled={disabled}
        value={provider}
        onChange={(e) => setProvider(e.target.value)}
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white outline-none disabled:bg-slate-50"
      >
        {REPO_PROVIDERS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <label className="block text-xs font-medium text-slate-600">Clone URL</label>
      <input
        type="url"
        disabled={disabled}
        value={cloneUrl}
        onChange={(e) => setCloneUrl(e.target.value)}
        placeholder="https://github.com/org/repo.git"
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
      />
      <label className="block text-xs font-medium text-slate-600">Default branch</label>
      <input
        type="text"
        disabled={disabled}
        value={branch}
        onChange={(e) => setBranch(e.target.value)}
        placeholder="main"
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
      />
      <SaveRow
        busy={busy}
        disabled={disabled}
        onSave={() => {
          void mutate({
            repository: {
              provider,
              clone_url: cloneUrl.trim(),
              default_branch: branch.trim() || "main",
            },
          });
        }}
      />
    </PanelCard>
  );
}

function CiPanel({
  settings,
  disabled,
  mutate,
  busy,
}: {
  settings: ProjectSettings;
  disabled: boolean;
  mutate: (p: ProjectSettingsPatch) => Promise<ProjectSettings>;
  busy: boolean;
}) {
  const [provider, setProvider] = useState(settings.ci.provider);
  const [glob, setGlob] = useState(settings.ci.artifact_glob);
  const [jenkins, setJenkins] = useState(settings.ci.jenkins_base_url);
  const [hookPath, setHookPath] = useState(settings.ci.generic_webhook_path);
  const [whSecret, setWhSecret] = useState("");

  return (
    <PanelCard
      title="CI & test artifacts"
      description="How automated jobs deliver Robot/XML reports into this project. Upload UI always works regardless of these settings."
    >
      <label className="block text-xs font-medium text-slate-600">Primary CI system</label>
      <select
        disabled={disabled}
        value={provider}
        onChange={(e) => setProvider(e.target.value)}
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white outline-none disabled:bg-slate-50"
      >
        {CI_PROVIDERS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <label className="block text-xs font-medium text-slate-600">Artifact glob (Robot output.xml)</label>
      <input
        type="text"
        disabled={disabled}
        value={glob}
        onChange={(e) => setGlob(e.target.value)}
        placeholder="**/output.xml"
        className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs outline-none disabled:bg-slate-50"
      />
      <label className="block text-xs font-medium text-slate-600">Jenkins base URL</label>
      <input
        type="url"
        disabled={disabled}
        value={jenkins}
        onChange={(e) => setJenkins(e.target.value)}
        placeholder="https://jenkins.example.com"
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
      />
      <label className="block text-xs font-medium text-slate-600">Generic webhook path suffix</label>
      <input
        type="text"
        disabled={disabled}
        value={hookPath}
        onChange={(e) => setHookPath(e.target.value)}
        placeholder="/hooks/project-upload"
        className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs outline-none disabled:bg-slate-50"
      />
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-500">Inbound webhook HMAC secret</span>
        <SecretStatus configured={settings.ci.webhook_secret_configured} />
      </div>
      <input
        type="password"
        disabled={disabled}
        autoComplete="off"
        value={whSecret}
        onChange={(e) => setWhSecret(e.target.value)}
        placeholder="Shared secret for verifying payloads"
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
      />
      <SaveRow
        busy={busy}
        disabled={disabled}
        onSave={async () => {
          await mutate({
            ci: {
              provider,
              artifact_glob: glob.trim(),
              jenkins_base_url: jenkins.trim(),
              generic_webhook_path: hookPath.trim(),
              ...(whSecret.trim() ? { webhook_secret: whSecret.trim() } : {}),
            },
          });
          setWhSecret("");
        }}
      />
      {settings.ci.webhook_secret_configured && (
        <button
          type="button"
          disabled={disabled || busy}
          className="text-xs text-red-600 hover:underline"
          onClick={() => void mutate({ ci: { clear_webhook_secret: true } })}
        >
          Clear CI webhook secret
        </button>
      )}
    </PanelCard>
  );
}

function DataRetentionPanel({
  settings,
  projectId,
  disabled,
  mutate,
  busy,
}: {
  settings: ProjectSettings;
  projectId: string;
  disabled: boolean;
  mutate: (p: ProjectSettingsPatch) => Promise<ProjectSettings>;
  busy: boolean;
}) {
  const queryClient = useQueryClient();
  const [retEnabled, setRetEnabled] = useState(settings.retention.enabled);
  const [retDays, setRetDays] = useState(String(settings.retention.delete_runs_after_days));
  const [purgePhrase, setPurgePhrase] = useState("");
  const purgeOk = purgePhrase === "DELETE_ALL_TEST_DATA";

  useEffect(() => {
    setRetEnabled(settings.retention.enabled);
    setRetDays(String(settings.retention.delete_runs_after_days));
  }, [settings.retention.enabled, settings.retention.delete_runs_after_days]);

  const applyRetentionMut = useMutation<{ deleted_runs: number }, Error, void>({
    mutationFn: () => projectsApi.applyRetention(projectId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      void queryClient.invalidateQueries({ queryKey: ["trends-pass-rate"] });
      void queryClient.invalidateQueries({ queryKey: ["trends-flaky"] });
      void queryClient.invalidateQueries({ queryKey: ["trends-suite-health"] });
      void queryClient.invalidateQueries({ queryKey: ["failure-groups"] });
      void queryClient.invalidateQueries({ queryKey: ["run"] });
    },
  });

  const purgeMut = useMutation<{ deleted_runs: number }, Error, void>({
    mutationFn: () => projectsApi.purgeTestData(projectId, "DELETE_ALL_TEST_DATA"),
    onSuccess: () => {
      setPurgePhrase("");
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      void queryClient.invalidateQueries({ queryKey: ["trends-pass-rate"] });
      void queryClient.invalidateQueries({ queryKey: ["trends-flaky"] });
      void queryClient.invalidateQueries({ queryKey: ["trends-suite-health"] });
      void queryClient.invalidateQueries({ queryKey: ["failure-groups"] });
      void queryClient.invalidateQueries({ queryKey: ["run"] });
      void queryClient.invalidateQueries({ queryKey: ["project-settings", projectId] });
    },
  });

  const daysNum = Math.min(3650, Math.max(1, Number.parseInt(retDays, 10) || 90));

  return (
    <div className="space-y-6">
      <PanelCard
        title="Retention policy"
        description="Automatically remove old test runs (database rows and uploaded artifacts). Trend charts are computed from runs in the database — old runs disappear from trends once deleted."
      >
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            disabled={disabled}
            checked={retEnabled}
            onChange={(e) => setRetEnabled(e.target.checked)}
          />
          Enable automatic deletion
        </label>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Delete runs older than (days)</label>
          <input
            type="number"
            min={1}
            max={3650}
            disabled={disabled}
            value={retDays}
            onChange={(e) => setRetDays(e.target.value)}
            className="w-full max-w-xs rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
          />
          <p className="mt-2 text-xs text-slate-500 leading-relaxed">
            Completed runs use <span className="font-medium">completed at</span>; runs still pending or without a
            completion time use <span className="font-medium">created at</span>. Identities and failure-group metadata
            are kept so new uploads can still link history.
          </p>
          <p className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
            Scheduled cleanup runs daily at <span className="font-semibold">03:00 UTC</span> when the{" "}
            <span className="font-mono">beat</span> service is running (<span className="font-mono">docker compose</span>
            ). Without Beat, use &quot;Run retention now&quot; below or deploy your own scheduler calling the API.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={disabled || applyRetentionMut.isPending}
            onClick={() => void applyRetentionMut.mutate()}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50 disabled:opacity-50"
          >
            {applyRetentionMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Run retention now
          </button>
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() =>
              void mutate({
                retention: {
                  enabled: retEnabled,
                  delete_runs_after_days: daysNum,
                },
              })
            }
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save changes
          </button>
        </div>
        {applyRetentionMut.isSuccess ? (
          <p className="text-xs text-emerald-700">
            Removed {applyRetentionMut.data.deleted_runs} run(s) matching the current age rule.
          </p>
        ) : null}
        {applyRetentionMut.isError ? (
          <p className="text-xs text-red-600">Retention run failed. Check permissions and API logs.</p>
        ) : null}
      </PanelCard>

      <PanelCard
        title="Danger zone"
        description="Permanently wipe all test results for this workspace. Project members and settings are not removed."
      >
        <div className="rounded-lg border border-red-200 bg-red-50/80 px-4 py-3 space-y-3">
          <div className="flex items-start gap-2">
            <Trash2 className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden />
            <div className="text-sm text-red-950 space-y-1">
              <p className="font-semibold">Delete all test data</p>
              <p className="text-xs text-red-900/90 leading-relaxed">
                Hard-deletes every test run (including soft-deleted rows), uploaded XML folders, test identities,
                failure groups, suite priorities, and tags for this project only.
              </p>
            </div>
          </div>
          {!settings.can_purge_data ? (
            <p className="text-xs text-red-800">Only project owners can purge all data.</p>
          ) : (
            <>
              <label className="block text-xs font-medium text-red-900">
                Type <span className="font-mono select-all">DELETE_ALL_TEST_DATA</span> to confirm
              </label>
              <input
                type="text"
                disabled={purgeMut.isPending}
                value={purgePhrase}
                onChange={(e) => setPurgePhrase(e.target.value)}
                placeholder="DELETE_ALL_TEST_DATA"
                className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-mono outline-none"
                autoComplete="off"
              />
              <button
                type="button"
                disabled={!purgeOk || purgeMut.isPending}
                onClick={() => void purgeMut.mutate()}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {purgeMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Purge all test data
              </button>
            </>
          )}
          {purgeMut.isSuccess ? (
            <p className="text-xs text-red-800 font-medium">
              Deleted {purgeMut.data.deleted_runs} run upload folder(s) and related records.
            </p>
          ) : null}
          {purgeMut.isError ? (
            <p className="text-xs text-red-700">Purge failed. You must be an owner.</p>
          ) : null}
        </div>
      </PanelCard>
    </div>
  );
}

function TimeoutsPanel({
  settings,
  disabled,
  mutate,
  busy,
}: {
  settings: ProjectSettings;
  disabled: boolean;
  mutate: (p: ProjectSettingsPatch) => Promise<ProjectSettings>;
  busy: boolean;
}) {
  const [upload, setUpload] = useState(String(settings.timeouts.upload_seconds));
  const [ingest, setIngest] = useState(String(settings.timeouts.ingest_seconds));
  const [sse, setSse] = useState(String(settings.timeouts.sse_idle_seconds));

  return (
    <PanelCard
      title="Processing timeouts"
      description="Upper bounds for uploads and analysis. Align workers and reverse proxies with these values in production."
    >
      <div className="grid sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Upload (seconds)</label>
          <input
            type="number"
            min={30}
            max={86400}
            disabled={disabled}
            value={upload}
            onChange={(e) => setUpload(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Ingest job (seconds)</label>
          <input
            type="number"
            min={60}
            max={172800}
            disabled={disabled}
            value={ingest}
            onChange={(e) => setIngest(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">SSE idle (seconds)</label>
          <input
            type="number"
            min={30}
            max={3600}
            disabled={disabled}
            value={sse}
            onChange={(e) => setSse(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none disabled:bg-slate-50"
          />
        </div>
      </div>
      <SaveRow
        busy={busy}
        disabled={disabled}
        onSave={() => {
          void mutate({
            timeouts: {
              upload_seconds: Number(upload) || undefined,
              ingest_seconds: Number(ingest) || undefined,
              sse_idle_seconds: Number(sse) || undefined,
            },
          });
        }}
      />
    </PanelCard>
  );
}
