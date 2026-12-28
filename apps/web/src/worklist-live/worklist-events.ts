import type { RoomMessage } from "@parfocal/edge/room-client";
import type { QueryClient } from "@tanstack/react-query";

export const WORKLIST_CHANGED = "worklist.changed";

const worklistQueryRoots: ReadonlySet<string> = new Set([
  "/api/me/review-tasks",
  "/api/adjudications",
  "/api/me/assigned-tasks",
  "/api/me/slides",
  "/api/me/home",
]);

export function changesWorklist(event: RoomMessage): boolean {
  return event.kind === WORKLIST_CHANGED;
}

export function isWorklistQuery(queryKey: readonly unknown[]): boolean {
  const root = queryKey[0];
  if (typeof root !== "string") return false;
  return worklistQueryRoots.has(root) || root.startsWith("/api/me/notifications");
}

export const STILL_FRESH_MS = 5000;

export function worklistRefresh(queryClient: QueryClient) {
  let opened = false;
  const everything = () =>
    void queryClient.invalidateQueries({ predicate: (query) => isWorklistQuery(query.queryKey) });
  const onOpen = () => {
    if (opened) return everything();
    opened = true;
    const stale = Date.now() - STILL_FRESH_MS;
    void queryClient.invalidateQueries(
      {
        predicate: (query) => isWorklistQuery(query.queryKey) && query.state.dataUpdatedAt < stale,
      },
      { cancelRefetch: false },
    );
  };
  return { onOpen, everything };
}

export function userRoom(userId: string): string {
  return `user:${userId}`;
}
