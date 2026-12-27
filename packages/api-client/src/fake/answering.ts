import { type HttpHandler, HttpResponse, http } from "msw";

const readyPath = "/api/fake-ready";
const readyHeader = "x-fake-api";
const reloadedKey = "parfocal.fake-api-reloaded";
const tries = 20;
const pauseMs = 100;

export const readyHandler = (): HttpHandler =>
  http.get(`*${readyPath}`, () => new HttpResponse(null, { headers: { [readyHeader]: "ready" } }));

export async function fakeAnswers(ask: typeof fetch = fetch): Promise<boolean> {
  try {
    return (await ask(readyPath)).headers.get(readyHeader) === "ready";
  } catch {
    return false;
  }
}

export interface AnsweringPlace {
  readonly ask: () => Promise<boolean>;
  readonly pause: () => Promise<void>;
  readonly storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  readonly reload: () => void;
}

export const answeringPlace = (): AnsweringPlace => ({
  ask: () => fakeAnswers(),
  pause: () => new Promise((resolve) => setTimeout(resolve, pauseMs)),
  storage: window.sessionStorage,
  reload: () => window.location.reload(),
});

export async function untilAnswering({
  ask,
  pause,
  storage,
  reload,
}: AnsweringPlace): Promise<"answers" | "reloads" | "silent"> {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    if (await ask()) {
      storage.removeItem(reloadedKey);
      return "answers";
    }
    await pause();
  }
  if (storage.getItem(reloadedKey) !== null) return "silent";
  storage.setItem(reloadedKey, "yes");
  reload();
  return "reloads";
}
