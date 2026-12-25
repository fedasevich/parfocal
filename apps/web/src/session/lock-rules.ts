import { ApiError } from "@parfocal/api-client";
import { isMaintenanceError } from "../shell/maintenance-notice.ts";

export const activityIntervalMs = 60_000;
export const defaultIdleLockMinutes = 240;

export function isSessionLocked(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.kind === "unauthenticated" &&
    error.problem?.code === "session-locked"
  );
}

export function needsSecondFactor(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.kind === "forbidden" &&
    error.problem?.code === "second-factor-required"
  );
}

export const lockRequestEvent = "lock-screen";

export const secondFactorSetupUrl = "/api/auth/second-factor";

export function createActivityThrottle(intervalMs = activityIntervalMs) {
  let lastSent: number | null = null;
  return {
    shouldSend(at: number): boolean {
      if (lastSent !== null && at - lastSent < intervalMs) return false;
      lastSent = at;
      return true;
    },
  };
}

export function idleCheckDue(lastInput: number, at: number, idleMinutes: number): boolean {
  return at - lastInput >= idleMinutes * 60_000;
}

export const warningCheckMs = 15_000;
export const warningLeadMinutes = 2;

export function idleWarningDue(lastInput: number, at: number, idleMinutes: number): boolean {
  const lead = Math.min(warningLeadMinutes, idleMinutes / 2);
  return at - lastInput >= (idleMinutes - lead) * 60_000;
}

export function reauthUrl(returnTo: string): string {
  const query = new URLSearchParams({ reauth: "true", return_to: returnTo });
  return `/api/auth/login?${query.toString()}`;
}

type SessionGate = "open" | "wait" | "sign-in" | "failed";

type GateInput = {
  guarded: boolean;
  known: boolean;
  settled: boolean;
  error: unknown;
  failedBefore?: boolean;
};

const unreachable = (error: unknown) =>
  error instanceof ApiError &&
  (error.kind === "network" || error.kind === "server") &&
  !isMaintenanceError(error);

export function sessionGate({
  guarded,
  known,
  settled,
  error,
  failedBefore = false,
}: GateInput): SessionGate {
  if (!guarded || known) return "open";
  if (error instanceof ApiError && error.kind === "unauthenticated") return "sign-in";
  if (unreachable(error)) return "failed";
  if (settled) return "open";
  return failedBefore ? "failed" : "wait";
}

export function canShowLock(person: { display_name: string } | undefined): boolean {
  return person !== undefined && person.display_name.trim() !== "";
}

const publicPaths = ["/sign-in", "/sign-up", "/invite", "/shared-reports", "/study/join"];

export function locksAt(pathname: string): boolean {
  return !publicPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
