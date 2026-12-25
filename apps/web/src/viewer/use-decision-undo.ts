import { useLingui } from "@lingui/react/macro";
import { createContext, type RefObject, use, useCallback, useEffect, useRef } from "react";
import type { useDecisionSaves } from "../screens/review/use-decision-saves.ts";
import { dismissUndoToast, showUndoToast } from "../shell/undo-toasts.tsx";
import { type Across, noticeLift, stageMargin } from "./notice-place.ts";

export type DecisionUndoBridge = {
  readonly order: () => number | null;
  readonly undo: () => void;
};

export const idleDecisionUndo: DecisionUndoBridge = {
  order: () => null,
  undo: () => undefined,
};

export const DecisionUndoContext = createContext<RefObject<DecisionUndoBridge> | null>(null);

const placeOn = (stage: HTMLElement | null) =>
  stage === null
    ? {}
    : {
        freeRight: window.innerWidth - stage.getBoundingClientRect().right + stageMargin,
        freeBottom: (across: Across) => noticeLift(stage, across),
      };

export function useDecisionUndo({
  stage,
  saves,
  allowed,
  finished,
  keysHeld,
  settle,
  onUndone,
}: {
  stage: HTMLElement | null;
  saves: Pick<ReturnType<typeof useDecisionSaves>, "undo" | "history">;
  allowed: boolean;
  finished: boolean;
  keysHeld: boolean;
  settle: (go: () => void) => void;
  onUndone: (objects: readonly string[]) => void;
}) {
  const { t } = useLingui();
  const bridge = use(DecisionUndoContext);
  const notice = useRef<number | null>(null);
  const { history } = saves;
  const hideNotice = useCallback(() => {
    if (notice.current !== null) dismissUndoToast(notice.current);
    notice.current = null;
  }, []);
  const undo = (order: number) => {
    if (!allowed || !history.has(order)) return;
    settle(() => {
      const objects = saves.undo(order);
      if (objects === null) return;
      onUndone(objects);
      const count = objects.length;
      const object = objects[0] ?? "";
      notice.current = showUndoToast({
        ...placeOn(stage),
        message:
          count === 1 ? t`The decision on ${object} is undone` : t`${count} decisions are undone`,
      });
    });
  };
  const latest = useRef({ undo, allowed, keysHeld });
  latest.current = { undo, allowed, keysHeld };
  useEffect(() => {
    if (bridge === null) return;
    bridge.current = {
      order: () => (latest.current.allowed ? history.last() : null),
      undo: () => {
        const order = history.last();
        if (order !== null && !latest.current.keysHeld) latest.current.undo(order);
      },
    };
    return () => {
      bridge.current = idleDecisionUndo;
    };
  }, [bridge, history]);
  useEffect(
    () => () => {
      history.clear();
      hideNotice();
    },
    [history, hideNotice],
  );
  useEffect(() => {
    if (!allowed) hideNotice();
    if (finished) history.clear();
  }, [allowed, finished, history, hideNotice]);
  return (order: number | null, message: string) => {
    if (!allowed || order === null || !history.has(order)) return;
    notice.current = showUndoToast({
      ...placeOn(stage),
      message,
      undo: () => latest.current.undo(order),
    });
  };
}
