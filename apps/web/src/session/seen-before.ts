import { ApiError } from "@parfocal/api-client";

const storageKey = "parfocal.opened";
const guarded = /(overview|evaluation)$/;

export type SeenBefore = readonly [person?: string, ...pages: string[]];

export function seenBefore(): SeenBefore {
  try {
    return (localStorage.getItem(storageKey) ?? "").split(" ");
  } catch {
    return [];
  }
}

function keep(...words: string[]): void {
  try {
    localStorage.setItem(storageKey, words.slice(0, 41).join(" "));
  } catch {
    return;
  }
}

export function rememberAnswer(key: unknown, answer: unknown): void {
  const [person, ...pages] = seenBefore();
  const path = String(key);
  if (key === "/api/me") {
    const next = (answer as { data?: { user_id?: string } } | undefined)?.data?.user_id;
    if (next && next !== person) keep(next);
  } else if (person && guarded.test(path) && !pages.includes(path)) {
    keep(person, path, ...pages);
  }
}

export function forgetSignedOut(key: unknown, error: Error): void {
  if (key === "/api/me" && error instanceof ApiError && error.kind === "unauthenticated") keep();
}
