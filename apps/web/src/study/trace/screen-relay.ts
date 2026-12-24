import type { ScreenEvent } from "./screen-mask.ts";
import type { CameraSample } from "./trace-model.ts";

const relayName = "parfocal-study-screen";
const relayGapMs = 250;

const openerOf = (win: Window): Window | null => {
  try {
    const opener = win.opener as Window | null;
    return opener !== null && opener.location.origin === win.location.origin ? opener : null;
  } catch {
    return null;
  }
};

type Relayed = { screen: ScreenEvent } | { cameras: CameraSample[] };

const send = (detail: Relayed) =>
  openerOf(window)?.dispatchEvent(new CustomEvent(relayName, { detail }));

export const sendScreen = (screen: ScreenEvent): void => void send({ screen });

export function relayCameras(read: () => CameraSample[]): () => void {
  const timer = window.setInterval(() => send({ cameras: read() }), relayGapMs);
  return () => window.clearInterval(timer);
}

export function receiveTaskWindow(take: {
  screen: (event: ScreenEvent) => void;
  cameras: (cameras: CameraSample[]) => void;
}): () => void {
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<Relayed>).detail;
    if ("screen" in detail) take.screen(detail.screen);
    else take.cameras(detail.cameras);
  };
  window.addEventListener(relayName, listener);
  return () => window.removeEventListener(relayName, listener);
}

export function captureScreen(take: (event: ScreenEvent) => void): () => void {
  let stop: (() => void) | undefined;
  let cancelled = false;
  import("./screen-capture.ts").then(
    (module) => {
      if (!cancelled) stop = module.startScreenCapture(take);
    },
    () => undefined,
  );
  return () => {
    cancelled = true;
    stop?.();
  };
}
