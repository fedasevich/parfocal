import { useLingui } from "@lingui/react/macro";
import { startTransition, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type AisOutliner, createAisOutliner } from "../aiseg/ais-outliner.ts";
import { plainFailure } from "../aiseg/plain-message.ts";
import { autoFallback, type OutlineTier, qualityForTier } from "../aiseg/prompt-fallback.ts";
import {
  clickTile,
  planRegionTiles,
  type RegionNucleus,
  RegionPassAbortedError,
  type RegionProgress,
  runRegionPass,
  type SlideRect,
} from "../aiseg/region-pass.ts";
import { nextRunId } from "../aiseg/smart-run.ts";
import type {
  SmartServices,
  SmartServicesContext,
  SmartServicesLoader,
} from "../aiseg/smart-services.ts";
import { fingerPans } from "../devices/pen-touch.ts";
import { useEscRegistry } from "../keys/esc-owner.tsx";
import type { ViewerEngine } from "../viewer/viewer-engine.ts";
import { screenToSlide, slideToScreen } from "../viewer/viewer-engine.ts";
import { ContextExtra, contextChip } from "./context-extras.tsx";
import { type AnnotationDocument, addRun, removeRun } from "./document.ts";
import { ModelTierChoice } from "./model-tier-choice.tsx";
import { runFromProposals } from "./runs.ts";
import { stateWordOf } from "./smart-status.ts";
import {
  buttonReleased,
  capturePointer,
  interruptMotion,
  keepCapture,
  releasePointer,
  slideAt,
  stagePoint,
} from "./stage-pointer.ts";
import { useStageRect } from "./stage-size.ts";
import { useToastOnce } from "./use-toast-once.ts";
import { pointFrame, WorkingFrame, type WorkingState } from "./working-frame.tsx";

export const autoModel = "pathosam-ais";
export const autoSource = "auto-region";
export const maxAutoTiles = 64;
const dragThreshold = 4;

type AutoLayerProps = {
  engine: ViewerEngine;
  stage: HTMLElement;
  active: boolean;
  document: AnnotationDocument;
  activeClass: string | null;
  loader: SmartServicesLoader;
  openRequest: SmartServicesContext["open"];
  tier: OutlineTier;
  onTierChange?: (tier: OutlineTier) => void;
  onDocumentChange: (next: AnnotationDocument) => void;
};

type Press = {
  id: number;
  start: { x: number; y: number };
  startScreen: { x: number; y: number };
  pointer: { x: number; y: number };
  moved: number;
};

type Status = {
  progress: RegionProgress | null;
  word: string | null;
  text: string | null;
};

type Working = {
  kind: "box" | "point";
  area: SlideRect;
  tiles: readonly SlideRect[];
  state: WorkingState;
};

const failedShownMs = 2500;

const idle: Status = { progress: null, word: null, text: null };

const noteOf = (word: string, text: string): Status => ({ progress: null, word, text });

function runOf(id: number, classKey: string | null, nuclei: readonly RegionNucleus[]) {
  return runFromProposals(
    { id, model: autoModel, label: "Auto region", source: autoSource, classKey },
    nuclei.map((nucleus) => ({ points: nucleus.ring, confidence: nucleus.score })),
  );
}

export function AutoLayer({
  engine,
  stage,
  active,
  document: doc,
  activeClass,
  loader,
  openRequest,
  tier,
  onTierChange,
  onDocumentChange,
}: AutoLayerProps) {
  const { t } = useLingui();
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const rect = useStageRect(stage);
  const [press, setPress] = useState<Press | null>(null);
  const [status, setStatus] = useState<Status>(idle);
  const [working, setWorking] = useState<Working | null>(null);
  const escRegistry = useEscRegistry();
  const latest = useRef({ engine, doc, activeClass, onDocumentChange, loader, openRequest, tier });
  latest.current = { engine, doc, activeClass, onDocumentChange, loader, openRequest, tier };
  const services = useRef<Promise<SmartServices> | null>(null);
  const outliner = useRef<AisOutliner | null>(null);
  const controller = useRef<AbortController | null>(null);
  const runId = useRef<number | null>(null);
  const found = useRef<readonly RegionNucleus[]>([]);

  const writeRun = (classKey: string | null) => {
    const id = runId.current;
    if (id === null) return;
    const current = latest.current;
    const next =
      found.current.length === 0
        ? removeRun(current.doc, id)
        : addRun(current.doc, runOf(id, classKey, found.current));
    if (next === current.doc) return;
    current.doc = next;
    startTransition(() => current.onDocumentChange(next));
  };
  const writeRunNow = useRef(writeRun);
  writeRunNow.current = writeRun;

  useEffect(() => {
    if (!active || controller.current === null) return;
    writeRunNow.current(activeClass);
  }, [active, activeClass]);

  const loadedTier = useRef(tier);
  useEffect(() => {
    if (loadedTier.current === tier) return;
    loadedTier.current = tier;
    if (controller.current !== null) return;
    const loaded = services.current;
    services.current = null;
    void loaded?.then(
      (value) => value.close(),
      () => undefined,
    );
  }, [tier]);

  useEffect(
    () => () => {
      controller.current?.abort();
      const loaded = services.current;
      services.current = null;
      void loaded?.then((value) => value.close());
      outliner.current?.close();
      outliner.current = null;
    },
    [],
  );

  const start = useRef(async (kind: "drag" | "click", from: Press["start"], to: Press["start"]) => {
    if (controller.current !== null) return;
    const abort = new AbortController();
    controller.current = abort;
    found.current = [];
    runId.current = nextRunId(latest.current.doc);
    setStatus(idle);
    const area: SlideRect =
      kind === "click"
        ? { x: from.x, y: from.y, width: 0, height: 0 }
        : {
            x: Math.min(from.x, to.x),
            y: Math.min(from.y, to.y),
            width: Math.abs(to.x - from.x),
            height: Math.abs(to.y - from.y),
          };
    const shown = kind === "click" ? "point" : "box";
    setWorking({ kind: shown, area, tiles: [], state: "working" });
    let failed = false;
    const attemptPass = async (): Promise<"done" | "too-large"> => {
      const slide = latest.current.engine.getSlide();
      const context: SmartServicesContext = {
        slide: { width: slide?.width ?? 0, height: slide?.height ?? 0 },
        tier: latest.current.tier,
        open: latest.current.openRequest,
      };
      services.current ??= latest.current.loader(context);
      const loaded = await services.current;
      const plan = await loaded.plan("nuclei");
      const tiles = kind === "click" ? [clickTile(from)] : planRegionTiles(area, plan);
      if (tiles.length > maxAutoTiles) {
        setStatus(noteOf("Too large", "That area is too large, drag a smaller one"));
        return "too-large";
      }
      setWorking({
        kind: shown,
        area,
        tiles: tiles.flatMap((tile) => (tile.core === "patch" ? [] : [tile.core])),
        state: "working",
      });
      outliner.current ??= createAisOutliner();
      await runRegionPass({
        tiles,
        preset: "nuclei",
        reader: loaded.reader,
        sam: loaded.sam,
        signal: abort.signal,
        outline: outliner.current.outline,
        pixels: outliner.current.pixels,
        fallback: autoFallback(loaded.sam, latest.current.tier),
        onProgress: (progress) => setStatus({ progress, word: null, text: null }),
        onTile: (nuclei) => {
          found.current = [...found.current, ...nuclei];
          writeRunNow.current(latest.current.activeClass);
        },
      });
      setStatus(found.current.length === 0 ? noteOf("None found", "No nuclei found here") : idle);
      return "done";
    };
    const retire = () => {
      const stale = services.current;
      services.current = null;
      void stale?.then(
        (value) => value.close(),
        () => undefined,
      );
    };
    try {
      for (let attempt = 0; ; attempt += 1) {
        const reused = services.current !== null;
        try {
          if ((await attemptPass()) === "too-large") failed = true;
          break;
        } catch (error) {
          const stopped = abort.signal.aborted || error instanceof RegionPassAbortedError;
          if (stopped) {
            setStatus(idle);
            break;
          }
          retire();
          if (reused && attempt === 0) {
            found.current = [];
            continue;
          }
          failed = true;
          console.warn("Auto region failed", error);
          const text = plainFailure(error, "Auto region could not run");
          setStatus(noteOf(stateWordOf(text), text));
          break;
        }
      }
    } finally {
      setWorking((now) => (failed && now !== null ? { ...now, state: "failed" } : null));
      controller.current = null;
      runId.current = null;
      found.current = [];
    }
  });

  const failedShown = working?.state === "failed";
  useEffect(() => {
    if (!failedShown) return;
    const timer = window.setTimeout(() => setWorking(null), failedShownMs);
    return () => window.clearTimeout(timer);
  }, [failedShown]);

  useEffect(() => {
    if (!active) {
      setPress(null);
      return;
    }
    let current: Press | null = null;
    const down = (event: PointerEvent) => {
      if (
        fingerPans(event) ||
        event.button !== 0 ||
        current !== null ||
        controller.current !== null
      )
        return;
      event.stopImmediatePropagation();
      event.preventDefault();
      interruptMotion(latest.current.engine);
      capturePointer(stage, event.pointerId);
      current = {
        id: event.pointerId,
        start: slideAt(latest.current.engine, stage, event),
        startScreen: stagePoint(stage, event),
        pointer: stagePoint(stage, event),
        moved: 0,
      };
      setPress(current);
    };
    const up = (event: PointerEvent) => {
      if (current === null || event.pointerId !== current.id) return;
      event.stopImmediatePropagation();
      const finished = current;
      current = null;
      releasePointer(stage, event.pointerId);
      setPress(null);
      const end = slideAt(latest.current.engine, stage, event);
      const drag = finished.moved > dragThreshold;
      void start.current(drag ? "drag" : "click", finished.start, drag ? end : finished.start);
    };
    const move = (event: PointerEvent) => {
      if (current === null || event.pointerId !== current.id) return;
      event.stopImmediatePropagation();
      if (buttonReleased(event)) {
        up(event);
        return;
      }
      const pointer = stagePoint(stage, event);
      current = {
        ...current,
        pointer,
        moved: Math.max(
          current.moved,
          Math.hypot(pointer.x - current.startScreen.x, pointer.y - current.startScreen.y),
        ),
      };
      setPress(current);
    };
    const cancel = (event: PointerEvent) => {
      if (current === null || event.pointerId !== current.id) return;
      current = null;
      setPress(null);
    };
    const lost = keepCapture(stage, (id) => current?.id === id, cancel);
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    stage.addEventListener("pointerdown", down, true);
    stage.addEventListener("pointermove", move, true);
    stage.addEventListener("pointerup", up, true);
    stage.addEventListener("pointercancel", cancel, true);
    stage.addEventListener("lostpointercapture", lost, true);
    stage.addEventListener("contextmenu", swallow, true);
    stage.addEventListener("dblclick", swallow, true);
    const leaveRung = escRegistry?.add("drag", {
      open: () => current !== null || controller.current !== null,
      peel: () => {
        current = null;
        setPress(null);
        controller.current?.abort();
      },
    });
    return () => {
      stage.removeEventListener("pointerdown", down, true);
      stage.removeEventListener("pointermove", move, true);
      stage.removeEventListener("pointerup", up, true);
      stage.removeEventListener("pointercancel", cancel, true);
      stage.removeEventListener("lostpointercapture", lost, true);
      stage.removeEventListener("contextmenu", swallow, true);
      stage.removeEventListener("dblclick", swallow, true);
      leaveRung?.();
    };
  }, [active, stage, escRegistry]);

  const dragBox =
    press !== null && press.moved > dragThreshold
      ? (() => {
          const a = slideToScreen(camera, rect, press.start);
          const b = screenToSlide(camera, rect, press.pointer.x, press.pointer.y);
          const bScreen = slideToScreen(camera, rect, b);
          return {
            x: Math.min(a.x, bScreen.x),
            y: Math.min(a.y, bScreen.y),
            width: Math.abs(bScreen.x - a.x),
            height: Math.abs(bScreen.y - a.y),
          };
        })()
      : null;
  const progress = status.progress;
  const done = progress?.done ?? 0;
  const screenOf = (area: SlideRect) => {
    const a = slideToScreen(camera, rect, { x: area.x, y: area.y });
    const b = slideToScreen(camera, rect, { x: area.x + area.width, y: area.y + area.height });
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
  };
  useToastOnce(active ? status.text : null);

  return (
    <>
      <svg
        data-testid="auto-layer"
        data-active={active ? "true" : "false"}
        data-running={progress === null ? "false" : "true"}
        data-quality={qualityForTier(tier)}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full overflow-visible"
      >
        {dragBox === null || !active ? null : (
          <rect
            data-testid="auto-box-preview"
            {...dragBox}
            fill="none"
            className="stroke-accent"
            strokeWidth={2}
          />
        )}
        {working === null || !active ? null : (
          <g
            data-testid="auto-working"
            data-state={working.state}
            data-kind={working.kind}
            data-tiles={working.tiles.length}
            data-tiles-done={working.state === "failed" ? 0 : Math.min(done, working.tiles.length)}
          >
            {working.kind === "box" && working.tiles.length > 1
              ? working.tiles.map((tile, index) => (
                  <rect
                    key={`${tile.x}:${tile.y}`}
                    data-testid="auto-tile"
                    data-done={working.state === "working" && index < done ? "true" : "false"}
                    {...screenOf(tile)}
                    strokeWidth={1}
                    className={
                      working.state === "working" && index < done
                        ? "fill-accent/20 stroke-accent/50"
                        : "fill-transparent stroke-accent/30"
                    }
                  />
                ))
              : null}
            <WorkingFrame
              testId="auto-outline"
              kind={working.kind}
              state={working.state}
              frame={
                working.kind === "point"
                  ? pointFrame(slideToScreen(camera, rect, working.area))
                  : screenOf(working.area)
              }
            />
          </g>
        )}
      </svg>
      {active && onTierChange ? <ModelTierChoice tier={tier} onTierChange={onTierChange} /> : null}
      {active && (progress !== null || status.word !== null) ? (
        <ContextExtra>
          <span
            data-testid="auto-status"
            data-bar-state=""
            role="status"
            data-done={progress?.done}
            data-total={progress?.total}
            data-found={progress?.found}
            className={contextChip}
          >
            {progress !== null
              ? t`Tile ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`
              : status.word}
          </span>
        </ContextExtra>
      ) : null}
    </>
  );
}
