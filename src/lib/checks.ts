// A computer's readiness checks from /health: macOS permissions and the rest, each with
// where it is fixed. Test connection reports only what fails; the permissions have their own
// section on the computer's General page.
import type { Check, Health } from "@/api/types";

export interface MacPermission {
  key: string;
  label: string;
  required: boolean;
  use: string;
}

/** The macOS permissions mobd asks for (mobd internal/desktop/grants_darwin.go), in that order. */
export const MAC_PERMISSIONS: MacPermission[] = [
  { key: "screenRecording", label: "Screen & System Audio Recording", required: true, use: "Screenshots and the live view" },
  { key: "accessibility", label: "Accessibility", required: true, use: "The agent's clicks and typing, and controlling the Mac from here" },
  { key: "localNetwork", label: "Local Network", required: false, use: "The live view and agents reaching devices on its network" },
  { key: "files", label: "Desktop, Documents and Downloads folders", required: false, use: "Agents working on files in those folders" },
];

const OTHER_LABELS: Record<string, string> = {
  actuation: "Desktop actuation",
  display: "Display",
};

export type CheckState = "ok" | "missing" | "unknown";
export const checkState = (c?: Check): CheckState => (!c || c.unknown ? "unknown" : c.ok ? "ok" : "missing");

/** Whether the computer is a Mac: mobd reports the permissions there, and "not needed" elsewhere. */
export function isMac(checks?: Record<string, Check>): boolean {
  const c = checks?.screenRecording;
  return !!c && !c.detail?.startsWith("not needed");
}

/** The Mac's permissions with their state; [] for other computers. */
export function macPermissions(checks?: Record<string, Check>): (MacPermission & { state: CheckState; detail?: string })[] {
  if (!isMac(checks)) return [];
  return MAC_PERMISSIONS.map((p) => ({ ...p, state: checkState(checks?.[p.key]), detail: checks?.[p.key]?.detail }));
}

/** "all 4 allowed", "3 of 4 allowed". */
export function permissionSummary(rows: { state: CheckState }[]): string {
  const ok = rows.filter((r) => r.state === "ok").length;
  return ok === rows.length ? `all ${rows.length} allowed` : `${ok} of ${rows.length} allowed`;
}

export type FixPlace = "permissions" | "computer";

export interface Problem {
  key: string;
  label: string;
  detail?: string;
  place: FixPlace;
}

/**
 * The computer's own checks: permissions, desktop actuation, display. Agents are left out; people
 * use the ones they want, so a missing agent is no fault of the computer (the Agents page lists them).
 */
export function machineChecks(health?: Health): Record<string, Check> {
  const agents = new Set(["codex", ...(health?.agents ?? []).map((a) => a.name)]);
  return Object.fromEntries(Object.entries(health?.checks ?? {}).filter(([key]) => !agents.has(key)));
}

/** How many of the computer's own checks fail. */
export const failingChecks = (health?: Health): number => Object.values(machineChecks(health)).filter((c) => checkState(c) === "missing").length;

/** The checks that fail, with a readable label and where they are fixed. */
export function problems(health?: Health): Problem[] {
  const perms = new Map(MAC_PERMISSIONS.map((p) => [p.key, p.label]));
  return Object.entries(machineChecks(health))
    .filter(([, c]) => checkState(c) === "missing")
    .map(([key, c]) => {
      if (perms.has(key)) return { key, label: perms.get(key)!, detail: c.detail, place: "permissions" as const };
      return { key, label: OTHER_LABELS[key] ?? key, detail: c.detail, place: "computer" as const };
    });
}

/** How the connection to a mobd address is protected, for Test connection. */
export function transport(url: string): string {
  try {
    const u = new URL(url);
    if (u.protocol === "https:") return "encrypted (HTTPS)";
    if (u.hostname.endsWith(".ts.net") || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(u.hostname)) return "encrypted by Tailscale";
    return "not encrypted";
  } catch {
    return "";
  }
}
