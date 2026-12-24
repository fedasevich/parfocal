import { dragDistancePx, isClickable } from "../task-metrics.ts";
import { type ScreenEvent, textFieldSelector } from "./screen-mask.ts";
import type { CameraSample, TraceEvent } from "./trace-model.ts";
import { loggedKey, maskAddress, sameCamera } from "./trace-model.ts";
import type { Batcher } from "./trace-store.ts";

export type Recorder = {
  attach: (target: Window | null) => void;
  screen: (event: ScreenEvent) => void;
  mark: (taskId: string, edge: "start" | "end", outcome?: string) => void;
  stop: () => Promise<void>;
};

const moveGapMs = 60;
const mutationGapMs = 150;
const pollMs = 250;

function describe(element: Element | null): string {
  if (element === null) return "unknown";
  const hit = element.closest("[data-testid]") ?? element;
  const testId = hit.getAttribute("data-testid");
  const role = hit.getAttribute("role");
  const parts = [hit.tagName.toLowerCase()];
  if (role !== null) parts.push(`[role=${role}]`);
  if (testId !== null) parts.push(`[${testId}]`);
  return parts.join("");
}

const asElement = (target: EventTarget | null): Element | null =>
  target !== null && "closest" in target ? (target as Element) : null;

const readableWindow = (target: Window | null): target is Window => {
  try {
    return target !== null && !target.closed && target.document !== undefined;
  } catch {
    return false;
  }
};

export function createRecorder(options: {
  batcher: Batcher;
  now: () => number;
  cameras?: () => CameraSample[];
}): Recorder {
  const { batcher, now } = options;
  let target: Window | null = null;
  let current: Document | undefined;
  let lastPath = "";
  let press: { t: number; x: number; y: number } | null = null;
  let lastMove = 0;
  let lastMutation = 0;
  let observer: MutationObserver | undefined;
  const lastCameras = new Map<string, CameraSample>();

  const emit = (event: TraceEvent) => batcher.push(event);

  const pathOf = (win: Window) => maskAddress(`${win.location.pathname}${win.location.search}`);

  const onNewDocument = (win: Window) => {
    observer?.disconnect();
    current = win.document;
    lastPath = pathOf(win);
    const navigation = win.performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    emit({
      t: now(),
      k: "load",
      path: lastPath,
      reload: navigation?.type === "reload",
      w: win.innerWidth,
      h: win.innerHeight,
      head: [],
    });
    const doc = win.document;
    doc.addEventListener(
      "pointermove",
      (event) => {
        const stamp = now();
        if (stamp - lastMove < moveGapMs) return;
        lastMove = stamp;
        emit({ t: stamp, k: "move", x: Math.round(event.clientX), y: Math.round(event.clientY) });
      },
      { capture: true, passive: true },
    );
    doc.addEventListener(
      "pointerdown",
      (event) => {
        press = { t: now(), x: event.clientX, y: event.clientY };
      },
      { capture: true, passive: true },
    );
    doc.addEventListener(
      "click",
      (event) => {
        const element = asElement(event.target);
        const stamp = now();
        emit({
          t: stamp,
          k: "click",
          x: Math.round(event.clientX),
          y: Math.round(event.clientY),
          target: describe(element),
          interactive: isClickable(element),
          held: press === null ? 0 : stamp - press.t,
          dragged:
            press !== null &&
            Math.hypot(event.clientX - press.x, event.clientY - press.y) >= dragDistancePx,
        });
        press = null;
      },
      { capture: true, passive: true },
    );
    doc.addEventListener(
      "keydown",
      (event) => {
        const inField = asElement(event.target)?.closest(textFieldSelector) != null;
        emit({ t: now(), k: "key", key: loggedKey(event.key, inField) });
      },
      { capture: true, passive: true },
    );
    const ObserverClass = (win as Window & typeof globalThis).MutationObserver;
    observer = new ObserverClass(() => {
      const stamp = now();
      if (stamp - lastMutation < mutationGapMs) return;
      lastMutation = stamp;
      emit({ t: stamp, k: "mutation" });
    });
    observer.observe(doc.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
  };

  const sampleCameras = () => {
    for (const camera of options.cameras?.() ?? []) {
      if (sameCamera(lastCameras.get(camera.slide), camera)) continue;
      lastCameras.set(camera.slide, camera);
      emit({ t: now(), k: "camera", ...camera });
    }
  };

  const poll = () => {
    if (!readableWindow(target)) return;
    sampleCameras();
    if (target.document !== current) {
      onNewDocument(target);
      return;
    }
    const path = pathOf(target);
    if (path !== lastPath) {
      lastPath = path;
      emit({ t: now(), k: "route", path });
    }
  };

  const timer = window.setInterval(poll, pollMs);

  return {
    attach: (next) => {
      target = next;
      poll();
    },
    screen: (event) => emit({ t: event.timestamp, k: "screen", event }),
    mark: (taskId, edge, outcome) => {
      emit({ t: now(), k: "task", taskId, edge, ...(outcome === undefined ? {} : { outcome }) });
      void batcher.flush();
    },
    stop: () => {
      window.clearInterval(timer);
      observer?.disconnect();
      return batcher.stop();
    },
  };
}
