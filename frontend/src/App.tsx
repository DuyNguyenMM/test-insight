import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { useAuthStore } from "@/store/authStore";
import { useProjectStore } from "@/store/projectStore";

import Login from "@/pages/Login";
import SelectProject from "@/pages/SelectProject";
import Dashboard from "@/pages/Dashboard";
import RunList from "@/pages/RunList";
import RunDetail from "@/pages/RunDetail";
import FailureGroups from "@/pages/FailureGroups";
import Trends from "@/pages/Trends";
import FlakyTests from "@/pages/FlakyTests";
import ManualCases from "@/pages/ManualCases";
import Settings from "@/pages/Settings";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      // Avoid refetching every visible query on every tab switch (common source of API spam).
      refetchOnWindowFocus: false,
    },
  },
});

const PAGE_TITLES: Record<string, string> = {
  "/":               "Dashboard",
  "/runs":           "Test Runs",
  "/manual-cases":   "Manual test cases",
  "/failure-groups": "Failure Groups",
  "/trends":         "Trends & Analytics",
  "/flaky":          "Flaky Tests",
  "/settings":       "Settings",
};

function AppLayout() {
  const { pathname } = useLocation();
  const isRunDetail  = /^\/runs\/[^/]+$/.test(pathname);
  const title        = isRunDetail ? "Run Analysis" : (PAGE_TITLES[pathname] ?? "Test Insight");
  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header title={title} />
        <main className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function RequireAuth() {
  const { isAuthenticated } = useAuthStore();
  return isAuthenticated ? <Outlet /> : <Navigate to="/login" replace />;
}

const isMockEnv = import.meta.env.VITE_USE_MOCK === "true";

/** Real API: must pick a workspace before loading the shell (mock uses fixed project id). */
function RequireSelectedProject() {
  const projectId = useProjectStore((s) => s.projectId);
  if (isMockEnv) return <Outlet />;
  if (!projectId) return <Navigate to="/select-project" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route element={<RequireAuth />}>
            <Route path="/select-project" element={<SelectProject />} />
            <Route element={<RequireSelectedProject />}>
              <Route element={<AppLayout />}>
                <Route path="/"               element={<Dashboard />} />
                <Route path="/failure-groups" element={<FailureGroups />} />
                <Route path="/trends"         element={<Trends />} />
                <Route path="/runs"           element={<RunList />} />
                <Route path="/runs/:id"       element={<RunDetail />} />
                <Route path="/flaky"          element={<FlakyTests />} />
                <Route path="/manual-cases"   element={<ManualCases />} />
                <Route path="/settings"       element={<Settings />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
