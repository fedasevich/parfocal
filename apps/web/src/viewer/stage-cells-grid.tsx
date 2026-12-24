import { useLingui } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { actionOf } from "../keys/actions.ts";
import { useEscInside } from "../keys/esc-inside.ts";
import { escLayer } from "../keys/esc-ladder.ts";
import { useEscRegistry } from "../keys/esc-owner.tsx";
import { useBindings } from "../keys/personal-keys.ts";
import { type Fired, isTyping } from "../keys/registry.ts";
import { useHotkeys } from "../keys/use-hotkeys.ts";
import { inLayer } from "../screens/review/answer-keys.ts";
import { type Direction, stripStep } from "../screens/review/cell-jump.ts";
import { CellsGrid, stripColumns } from "../screens/review/cells-grid.tsx";
import { currentType, type TypeFix } from "../screens/review/current-type.ts";
import { rawFor } from "../screens/review/decision-mapping.ts";
import { answersOf, showsClaim } from "../screens/review/decision-style.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { baseAnswers } from "../screens/review/review-state.ts";
import type { useDecisionSaves } from "../screens/review/use-decision-saves.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { cellsInTissueOrder } from "./stage-geometry.ts";
import { holdCellArrows } from "./viewer-keys.ts";

type Saves = Pick<ReturnType<typeof useDecisionSaves>, "saveAll" | "clearAll">;

const stripActions = ["dnear", "drest"];
const directions = new Set<string>(["left", "right", "up", "down"]);

export function StageCellsGrid({
  engine,
  session,
  saves,
  slideId,
  current,
  lastCell,
  fixed,
  readOnly = false,
  onPick,
  onStep,
  onClose,
}: {
  engine: object;
  session: ReviewSession;
  saves: Saves;
  slideId: string;
  current: string | null;
  lastCell: string | null;
  fixed: ReadonlyMap<string, TypeFix>;
  readOnly?: boolean;
  onPick: (object: string) => void;
  onStep: (object: string) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const escRegistry = useEscRegistry();
  const escInside = useEscInside();
  const [folded, setFolded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const cells = useMemo(() => cellsInTissueOrder<ReviewObject>(session.objects), [session.objects]);
  const answers = baseAnswers(
    session.objects,
    session.decisions,
    session.style,
    "review",
    {},
    session.classes,
  );
  const answer = (object: string) => answers.get(object);
  const currentCell = cells.find((cell) => cell.object === current);
  const agreeRest = () => {
    if (readOnly) return;
    setConfirming(false);
    const items = cells
      .filter((cell) => !answer(cell.object))
      .map((cell) => ({ objectId: cell.object, raw: rawFor(session.style, "agree", cell) }));
    if (items.length === 0) return;
    const count = items.length;
    saves.saveAll(items, "agree").then(
      () =>
        showUndoToast({
          message: t`${count} cells marked agree`,
          undo: () => {
            saves
              .clearAll(items.map((item) => item.objectId))
              .catch(() => showUndoToast({ message: t`The undo was not saved. Try again.` }));
          },
        }),
      () =>
        showUndoToast({ message: t`${count} cells were not saved. Nothing changed, try again.` }),
    );
  };
  const order = cells.map((cell) => cell.object);
  const picked = current !== null && order.includes(current) ? current : undefined;
  const firstOpen = cells.find((cell) => !answer(cell.object))?.object;
  const canAgreeRest = !readOnly && showsClaim(session.style) && firstOpen !== undefined;
  const stepping = !folded && !confirming;
  useEffect(() => (stepping ? holdCellArrows(engine) : undefined), [engine, stepping]);
  const bindings = useBindings(["review"], stripActions);
  useHotkeys(bindings, (fired: Fired) => {
    if (fired.phase !== "press" || inLayer()) return;
    const { id, suffix } = actionOf(fired.action);
    if (id === "drest") {
      if (canAgreeRest && !folded) setConfirming(true);
      return;
    }
    if (!stepping || !directions.has(suffix)) return;
    const from = picked ?? (lastCell !== null && order.includes(lastCell) ? lastCell : undefined);
    const next =
      from === undefined
        ? (firstOpen ?? order[0])
        : stripStep(order, from, suffix as Direction, stripColumns);
    if (next !== undefined && next !== picked) onStep(next);
  });
  useEffect(() => {
    if (!confirming) return;
    return escRegistry?.add("draft", {
      open: () => !escInside.current,
      peel: () => setConfirming(false),
    });
  }, [escRegistry, escInside, confirming]);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isTyping(event.target) || inLayer()) return;
    if (event.key === "Escape") {
      if (escInside.current) return;
      if (escRegistry !== null && escLayer(escRegistry.state()) !== null) return;
      onClose();
    } else if (event.key === "Enter" && confirming) {
      event.preventDefault();
      agreeRest();
    }
  });
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (current === null) return;
    const grid = frame.current?.querySelector<HTMLElement>('[data-slot="cells-panel-grid"]');
    const tile = grid?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!grid || !tile) return;
    const view = grid.getBoundingClientRect();
    const box = tile.getBoundingClientRect();
    if (box.top < view.top) grid.scrollTop -= view.top - box.top;
    else if (box.bottom > view.bottom) grid.scrollTop += box.bottom - view.bottom;
  }, [current]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  return (
    <div
      ref={frame}
      data-testid="stage-cells-grid"
      className="absolute bottom-18 left-1/2 z-10 flex max-h-[calc(100%-6rem)] w-fit max-w-[calc(100%-2rem)] -translate-x-1/2 flex-col"
    >
      <CellsGrid
        slideId={slideId}
        cells={cells}
        current={current ?? undefined}
        answer={answer}
        classes={session.classes}
        typeOf={(cell) =>
          currentType(
            cell,
            session.classes,
            session.decisions.get(cell.object),
            fixed.get(cell.object),
          )
        }
        answerKeys={
          readOnly || currentCell === undefined
            ? []
            : answersOf(session.style, session.classes, currentCell).map((item) => item.key)
        }
        claimHidden={!showsClaim(session.style)}
        readOnly={readOnly}
        escUnselects={current !== null}
        folded={folded}
        confirming={confirming}
        onPick={onPick}
        onAgreeRest={() => setConfirming(true)}
        onApplyRest={agreeRest}
        onCancelRest={() => setConfirming(false)}
        onFoldChange={setFolded}
        onClose={onClose}
      />
    </div>
  );
}
