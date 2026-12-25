import { Trans } from "@lingui/react/macro";
import { useGetMe } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { TileHint as TileHintCard } from "@parfocal/ui/components/visualize";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useStageRect } from "../annotations/stage-size.ts";
import { canOpenAdmin } from "../screens/admin/admin-access.ts";
import { okData } from "../screens/placeholder.tsx";
import { destinations } from "../shell/destinations.ts";
import { clipToStage, hintCopy, type TileHint, tileHintOf } from "./tile-hint.ts";
import {
  type FailedTile,
  slideToScreen,
  type ViewerEngine,
  type VivRoute,
} from "./viewer-engine.ts";

const pollMs = 200;

type Shown = { readonly hint: TileHint | null; readonly percent: number };

const hintCopyOf = (hint: TileHint | null) => (hint === null ? "" : hintCopy(hint));

const openingPercent = 6;

function useTileHint(route: VivRoute | null): Shown {
  const [shown, setShown] = useState<Shown>({ hint: null, percent: 0 });
  const peak = useRef(0);
  const mountedAt = useRef(performance.now());
  useEffect(() => {
    const read = () => {
      if (route === null) {
        const waited = performance.now() - mountedAt.current;
        const hint = tileHintOf({ pending: 0, waitingMs: waited, answerMs: waited }, true);
        setShown((old) =>
          hintCopyOf(old.hint) === hintCopyOf(hint) ? old : { hint, percent: openingPercent },
        );
        return;
      }
      const state = route.loadState();
      peak.current = state.pending === 0 ? 0 : Math.max(peak.current, state.pending);
      const hint = tileHintOf(state);
      const percent = peak.current === 0 ? 0 : Math.round((1 - state.pending / peak.current) * 100);
      setShown((old) =>
        hintCopyOf(old.hint) === hintCopyOf(hint) && old.percent === percent
          ? old
          : { hint, percent },
      );
    };
    read();
    const timer = window.setInterval(read, pollMs);
    return () => window.clearInterval(timer);
  }, [route]);
  return shown;
}

export function TileHintChip({
  route,
  opening = false,
}: {
  route: VivRoute | null;
  opening?: boolean;
}) {
  const router = useRouter();
  const { hint, percent } = useTileHint(route);
  const admin = canOpenAdmin(okData(useGetMe().data));
  if (hint === null || (opening && hint.kind === "opening")) return null;
  return (
    <TileHintCard
      data-testid="tile-hint"
      data-kind={hint.kind}
      percent={hint.kind === "slow" ? 70 : percent}
      className={`absolute bottom-[4.5rem] left-1/2 -translate-x-1/2${hint.kind === "slow" ? " w-112" : ""}`}
      action={
        hint.kind === "slow" && admin ? (
          <Button
            size="sm"
            onClick={() =>
              void router.navigate({ href: `${destinations.admin()}?section=storage` })
            }
          >
            <Trans>Source status</Trans>
          </Button>
        ) : undefined
      }
    >
      {hintCopy(hint)}
    </TileHintCard>
  );
}

const minRetryTilePx = 56;

function useFailedTiles(route: VivRoute | null): readonly FailedTile[] {
  const [failed, setFailed] = useState<readonly FailedTile[]>([]);
  useEffect(() => {
    if (route === null) return;
    const read = () => {
      const next = route.failedTiles();
      setFailed((old) =>
        old.length === next.length && old.every((tile, index) => tile.key === next[index]?.key)
          ? old
          : next,
      );
    };
    read();
    const timer = window.setInterval(read, pollMs);
    return () => window.clearInterval(timer);
  }, [route]);
  return failed;
}

export function FailedTilePlaceholders({
  engine,
  route,
  stage,
}: {
  engine: ViewerEngine;
  route: VivRoute;
  stage: HTMLElement;
}) {
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const rect = useStageRect(stage);
  const failed = useFailedTiles(route);
  return (
    <>
      {failed.map((tile) => {
        const from = slideToScreen(camera, rect, { x: tile.left, y: tile.top });
        const to = slideToScreen(camera, rect, {
          x: tile.left + tile.width,
          y: tile.top + tile.height,
        });
        const box = clipToStage(
          { left: from.x, top: from.y, width: to.x - from.x, height: to.y - from.y },
          rect,
        );
        if (box.width <= 0 || box.height <= 0) return null;
        return (
          <div
            key={tile.key}
            data-testid="tile-placeholder"
            data-tile={tile.key}
            className="pointer-events-none absolute flex items-center justify-center bg-line/70"
            style={box}
          >
            {box.width >= minRetryTilePx && box.height >= minRetryTilePx ? (
              <Button
                size="sm"
                className="pointer-events-auto"
                onClick={() => route.retryTile(tile.key)}
              >
                <Trans>Retry</Trans>
              </Button>
            ) : null}
          </div>
        );
      })}
    </>
  );
}

const checkerCell = 16;

export function SlideChecker({ engine, stage }: { engine: ViewerEngine; stage: HTMLElement }) {
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const slide = engine.getSlide();
  const rect = useStageRect(stage);
  if (slide === null) return null;
  const from = slideToScreen(camera, rect, { x: 0, y: 0 });
  const to = slideToScreen(camera, rect, { x: slide.width, y: slide.height });
  const box = clipToStage(
    { left: from.x, top: from.y, width: to.x - from.x, height: to.y - from.y },
    rect,
  );
  return (
    <div
      aria-hidden="true"
      data-testid="slide-checker"
      className="pointer-events-none absolute"
      style={{
        ...box,
        backgroundColor: "var(--color-canvas)",
        backgroundImage:
          "conic-gradient(var(--color-line) 25%, transparent 25% 50%, var(--color-line) 50% 75%, transparent 75%)",
        backgroundSize: `${checkerCell * 2}px ${checkerCell * 2}px`,
        opacity: 0.5,
      }}
    />
  );
}
