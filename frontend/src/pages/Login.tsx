import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FlaskConical, Zap } from "lucide-react";
import apiClient from "@/api/client";
import { useAuthStore } from "@/store/authStore";
import { useProjectStore } from "@/store/projectStore";
import { mockAuthApi } from "@/mocks/api";

const isMock = import.meta.env.VITE_USE_MOCK === "true";

function isLikelyAxiosError(err: unknown): err is {
  response?: { status?: number; data?: { detail?: unknown } };
  request?: unknown;
} {
  return typeof err === "object" && err !== null && ("response" in err || "request" in err);
}

/** Map API / network failures to a single string for the login form (FastAPI `detail` shapes). */
function formatLoginError(err: unknown): string {
  if (!isLikelyAxiosError(err)) {
    return "Something went wrong. Try again.";
  }

  const status = err.response?.status;
  const raw = err.response?.data as { detail?: unknown } | undefined;
  const detail = raw?.detail;

  if (detail !== undefined && detail !== null) {
    if (typeof detail === "string") {
      return detail;
    }
    if (Array.isArray(detail)) {
      const parts = detail.map((item: unknown) => {
        if (typeof item === "object" && item !== null && "msg" in item) {
          return String((item as { msg: string }).msg);
        }
        return typeof item === "string" ? item : JSON.stringify(item);
      });
      if (parts.length > 0) {
        return parts.join(" ");
      }
    }
  }

  if (!err.response && err.request !== undefined) {
    return "Cannot reach the server. Check your network and try again.";
  }

  if (!err.response) {
    return "Something went wrong. Try again.";
  }

  if (status === 401) {
    return "Invalid username or password.";
  }
  if (status === 403) {
    return "Your account is disabled or sign-in is not allowed.";
  }
  if (status === 422) {
    return "Invalid input. Check the fields and try again.";
  }
  if (status === 429) {
    return "Too many attempts. Wait a moment and try again.";
  }
  if (status !== undefined && status >= 500) {
    return "The server had a problem. Try again later.";
  }

  return `Sign-in failed (${status}). Try again.`;
}

export default function Login() {
  const [username, setUsername] = useState(isMock ? "qa_lead" : "");
  const [password, setPassword] = useState(isMock ? "demo" : "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { setAuth, isAuthenticated } = useAuthStore();
  const navigate = useNavigate();
  const errorRef = useRef<HTMLDivElement>(null);

  // Auto-login in mock mode
  useEffect(() => {
    if (isMock && !isAuthenticated) {
      mockAuthApi.login("qa_lead", "demo").then((token) =>
        mockAuthApi.me().then((user) => {
          useProjectStore.getState().clearProject();
          setAuth(token.access_token, user);
          navigate(isMock ? "/" : "/select-project");
        })
      );
    }
  }, []);

  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.focus();
    }
  }, [error]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isMock) {
        const token = await mockAuthApi.login(username, password);
        const user = await mockAuthApi.me();
        useProjectStore.getState().clearProject();
        setAuth(token.access_token, user);
        navigate("/");
        return;
      }

      const { data: tokenData } = await apiClient.post(
        "/auth/login",
        { username: username.trim(), password },
        { skipAuthRedirect: true }
      );

      const { data: userData } = await apiClient.get("/auth/me", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
        skipAuthRedirect: true,
      });

      useProjectStore.getState().clearProject();
      setAuth(tokenData.access_token, userData);
      navigate("/select-project");
    } catch (err) {
      setError(formatLoginError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 w-full max-w-sm">
        <div className="flex items-center gap-2 mb-8">
          <FlaskConical className="w-6 h-6 text-indigo-600" />
          <span className="text-xl font-semibold text-gray-900">Test Insight</span>
        </div>

        {isMock && (
          <div className="mb-5 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2 flex items-center gap-2 text-xs text-indigo-700">
            <Zap className="w-3.5 h-3.5 shrink-0" />
            Mock mode — auto-login enabled. Loading…
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && (
            <div
              ref={errorRef}
              tabIndex={-1}
              role="alert"
              aria-live="assertive"
              className="text-sm text-red-800 bg-red-50 border border-red-300 rounded-lg px-3 py-2 outline-none ring-2 ring-red-200"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="login-username" className="block text-sm font-medium text-gray-700 mb-1">
              Username or Email
            </label>
            <input
              id="login-username"
              type="text"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              disabled={loading || isMock}
              required
            />
          </div>
          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-gray-700 mb-1">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              disabled={loading || isMock}
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading || isMock}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2 px-4 rounded-lg text-sm transition-colors disabled:opacity-50"
          >
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
