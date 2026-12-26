const storageKey = "parfocal.seen-before";
const mostPages = 40;
const guarded = /^\/api\/(?:projects|review-tasks)\/[0-9a-f-]{36}\/(?:overview|evaluation)$/;

export type SeenBefore = { readonly person: string; readonly pages: readonly string[] };

const nobody: SeenBefore = { person: "", pages: [] };

function isSeenBefore(stored: unknown): stored is SeenBefore {
  if (typeof stored !== "object" || stored === null) return false;
  if (!("person" in stored) || typeof stored.person !== "string") return false;
  return (
    "pages" in stored &&
    Array.isArray(stored.pages) &&
    stored.pages.every((page) => typeof page === "string")
  );
}

export function seenBefore(): SeenBefore {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? "null");
    return isSeenBefore(stored) ? stored : nobody;
  } catch {
    return nobody;
  }
}

function keep(next: SeenBefore): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    return;
  }
}

export function forgetSeen(): void {
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    return;
  }
}

export function rememberAnswer(path: unknown, answer: unknown): void {
  if (typeof path !== "string") return;
  if (path === "/api/me") {
    const person = (answer as { data?: { user_id?: unknown } } | undefined)?.data?.user_id;
    if (typeof person === "string" && seenBefore().person !== person) keep({ person, pages: [] });
    return;
  }
  const seen = seenBefore();
  if (seen.person === "" || !guarded.test(path) || seen.pages.includes(path)) return;
  keep({ ...seen, pages: [path, ...seen.pages].slice(0, mostPages) });
}

export function rememberRefusal(path: unknown, kind: unknown): void {
  if (path === "/api/me" && kind === "unauthenticated") forgetSeen();
  const seen = seenBefore();
  if (typeof path !== "string" || kind !== "forbidden" || !seen.pages.includes(path)) return;
  keep({ ...seen, pages: seen.pages.filter((page) => page !== path) });
}
