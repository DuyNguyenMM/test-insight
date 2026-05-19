import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function priorityColor(priority: string): string {
  const map: Record<string, string> = {
    P0: "bg-red-100 text-red-800 border-red-200",
    P1: "bg-orange-100 text-orange-800 border-orange-200",
    P2: "bg-yellow-100 text-yellow-800 border-yellow-200",
    P3: "bg-gray-100 text-gray-700 border-gray-200",
    Flaky: "bg-purple-100 text-purple-800 border-purple-200",
  };
  return map[priority] ?? map["P3"];
}

export function statusColor(status: string): string {
  const map: Record<string, string> = {
    PASS: "text-green-600",
    FAIL: "text-red-600",
    SKIP: "text-gray-400",
    NOT_RUN: "text-slate-500",
  };
  return map[status] ?? "text-gray-500";
}

/** Badge / pill styles for test outcome chips */
export function outcomeBadgeClass(status: string): string {
  const map: Record<string, string> = {
    PASS: "bg-green-50 text-green-700 border-green-200",
    FAIL: "bg-red-50 text-red-700 border-red-200",
    SKIP: "bg-gray-100 text-gray-600 border-gray-200",
    NOT_RUN: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return map[status] ?? "bg-amber-50 text-amber-800 border-amber-200";
}

/**
 * Duration from the test report (e.g. Robot XML), typically sum of suite elapsed times —
 * not the same as server ingest wall-clock.
 */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || seconds <= 0) return "—";
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return s ? `${h}h ${m}m ${s}s` : m ? `${h}h ${m}m` : `${h}h`;
  return `${m}m ${s}s`;
}

/** Wall-clock seconds from ISO timestamps (upload/processing start → completion). */
export function wallClockSecondsBetween(
  startIso: string | null | undefined,
  endIso: string | null | undefined,
): number | null {
  if (!startIso || !endIso) return null;
  const a = Date.parse(startIso);
  const b = Date.parse(endIso);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, (b - a) / 1000);
}

/** Wall-clock elapsed time (e.g. server analysis); 0 renders as "0s". */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  return rem ? `${m}m ${rem}s` : `${m}m`;
}

/** Byte size for uploaded report files */
export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes == null || bytes < 0) return "—";
  const units = ["B", "KB", "MB", "GB"] as const;
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  const digits = i === 0 ? 0 : n < 10 ? 1 : n < 100 ? 1 : 0;
  return `${n.toFixed(digits)} ${units[i]}`;
}

/** Primary label for a run uploader (display name → username → email). */
export function uploaderLabel(
  u: { display_name?: string | null; username?: string | null; email?: string | null } | null | undefined,
): string | null {
  if (!u) return null;
  const s = u.display_name?.trim() || u.username?.trim() || u.email?.trim();
  return s || null;
}

export function passRateColor(rate: number | null | undefined): string {
  if (rate == null) return "text-gray-400";
  if (rate >= 90) return "text-green-600";
  if (rate >= 70) return "text-yellow-600";
  return "text-red-600";
}
