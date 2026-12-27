export const hiddenRestMs = 5 * 60_000;
export const untouchedRestMs = 15 * 60_000;
const noticeMs = 10_000;

type Page = Pick<Window, "addEventListener" | "removeEventListener"> & {
  readonly document: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
};

type Clock = {
  readonly now: () => number;
  readonly set: (run: () => void, ms: number) => unknown;
  readonly clear: (handle: unknown) => void;
};

export type Use = { readonly touch: () => void; readonly end: () => void };

const signs = ["pointerdown", "pointermove", "keydown", "wheel", "focus"] as const;

const realClock: Clock = {
  now: () => Date.now(),
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function whileUsed(
  live: { readonly start: () => void; readonly stop: () => void },
  page: Page = window,
  clock: Clock = realClock,
): Use {
  let resting = false;
  let timer: unknown = null;
  let noticed = 0;
  const hidden = () => page.document.visibilityState === "hidden";
  const rest = () => {
    timer = null;
    resting = true;
    live.stop();
  };
  const wait = () => {
    if (timer !== null) clock.clear(timer);
    noticed = clock.now();
    timer = clock.set(rest, hidden() ? hiddenRestMs : untouchedRestMs);
  };
  const touch = () => {
    if (hidden() || (!resting && clock.now() - noticed < noticeMs)) return;
    wait();
    if (!resting) return;
    resting = false;
    live.start();
  };
  const turned = () => {
    if (!resting) wait();
    else touch();
  };
  for (const sign of signs) page.addEventListener(sign, touch, { passive: true, capture: true });
  page.document.addEventListener("visibilitychange", turned);
  live.start();
  wait();
  return {
    touch,
    end: () => {
      if (timer !== null) clock.clear(timer);
      for (const sign of signs) page.removeEventListener(sign, touch, { capture: true });
      page.document.removeEventListener("visibilitychange", turned);
      live.stop();
    },
  };
}
