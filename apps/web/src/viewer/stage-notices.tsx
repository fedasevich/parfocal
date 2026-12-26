import { SaveStatusWord, ViewerNotices } from "@parfocal/ui/components/viewer-notices";
import { planNotices, type SavePhase } from "@parfocal/ui/lib/viewer-notices";
import { createContext, type ReactNode, useContext, useState } from "react";
import { createPortal } from "react-dom";
import { ConflictPreview, conflictId, conflictText } from "../annotations/conflict-preview.tsx";
import type { ChangeSummary } from "../annotations/live-batch.ts";
import { describeChanges } from "../annotations/live-changes-text.ts";
import type { Choice } from "../annotations/save-queue.ts";
import type { SaveConflict, SaveState } from "../annotations/use-saved-annotations.ts";
import { usePeople } from "../screens/people.ts";
import type { DecisionQueueStatus } from "../screens/review/decision-queue.ts";

export type NoticeSlots = {
  readonly banner: HTMLElement | null;
  readonly status: HTMLElement | null;
  readonly lock?: ReactNode;
  readonly finish?: HTMLElement | null;
  readonly placeBanner?: ((node: HTMLElement | null) => void) | undefined;
};

const NoticeSlotsContext = createContext<NoticeSlots | null>(null);

export const NoticeSlotsProvider = NoticeSlotsContext.Provider;

export const useFinishSlot = () => useContext(NoticeSlotsContext)?.finish ?? null;

function Into({ node, children }: { node: HTMLElement | null | undefined; children: ReactNode }) {
  return node ? createPortal(children, node) : null;
}

export type ShownConflict = {
  readonly id: string;
  readonly title: string;
  readonly preview: ReactNode;
  readonly outlines: { readonly mine: boolean; readonly theirs: boolean };
  readonly onKeepMine: (() => void) | undefined;
  readonly onKeepTheirs: () => void;
};

type StageNoticesProps = {
  showSave: boolean;
  saveState: SaveState;
  unsaved: number;
  attempt: number;
  refused: number;
  onRetry: () => void;
  incoming: readonly ChangeSummary[];
  onShowIncoming: () => void;
  conflicts: readonly SaveConflict[];
  onResolve: (conflict: SaveConflict, choice: Choice) => void;
  reviewConflicts?: readonly ShownConflict[];
  decisions?: DecisionSaves;
};

type DecisionSaves = DecisionQueueStatus & {
  readonly retry: () => void;
  readonly discard: () => void;
};

const busyPhases: readonly SavePhase[] = ["saving", "retrying", "failed", "conflict"];

function phaseWith(saveState: SaveState, decisions: DecisionSaves | undefined): SavePhase {
  if (decisions === undefined || busyPhases.includes(saveState)) return saveState;
  if (decisions.waiting > 0) return "saving";
  if (saveState === "idle" && decisions.phase !== "idle") return "saved";
  return saveState;
}

function shownConflictOf(
  conflict: SaveConflict,
  onResolve: (conflict: SaveConflict, choice: Choice) => void,
): ShownConflict {
  const hasMine = conflict.action === "update" || !conflict.theirs.deleted;
  const outlines = {
    mine: conflict.mine !== null,
    theirs: !conflict.theirs.deleted,
  };
  return {
    outlines,
    id: conflictId(conflict),
    title: conflictText(conflict),
    preview: <ConflictPreview conflict={conflict} />,
    onKeepMine: hasMine ? () => onResolve(conflict, "mine") : undefined,
    onKeepTheirs: () => onResolve(conflict, "theirs"),
  };
}

export function StageNotices({
  showSave,
  saveState,
  unsaved,
  attempt,
  refused,
  onRetry,
  incoming,
  onShowIncoming,
  conflicts,
  onResolve,
  reviewConflicts = [],
  decisions,
}: StageNoticesProps) {
  const open = [
    ...conflicts.map((conflict) => shownConflictOf(conflict, onResolve)),
    ...reviewConflicts,
  ];
  const [first] = open;
  const slots = useContext(NoticeSlotsContext);
  const personOf = usePeople();
  const [dismissed, setDismissed] = useState(0);
  const failedDecisions = decisions?.failed ?? 0;
  const waiting = unsaved + (decisions?.waiting ?? 0);
  const plan = planNotices({
    phase: phaseWith(saveState, decisions),
    attempt,
    conflicts: open.length,
    lost: refused > dismissed || failedDecisions > 0,
    incoming: incoming.length,
  });
  const changes =
    incoming.length === 0
      ? undefined
      : {
          text: describeChanges(incoming, (userId) => personOf(userId)?.name),
          onShow: onShowIncoming,
        };
  return (
    <>
      {slots?.placeBanner ? (
        <div
          ref={slots.placeBanner}
          data-testid="viewer-banner"
          className="absolute inset-x-0 top-0 z-19 empty:hidden"
        />
      ) : null}
      <Into node={slots?.status}>
        {showSave ? <SaveStatusWord word={plan.word} unsaved={waiting} /> : null}
      </Into>
      <Into node={slots?.banner}>
        <ViewerNotices
          plan={plan}
          unsaved={waiting}
          conflict={first === undefined ? undefined : { ...first, more: open.length - 1 }}
          changes={changes}
          decisions={
            decisions === undefined || failedDecisions === 0
              ? undefined
              : { count: failedDecisions, onRetry: decisions.retry, onDismiss: decisions.discard }
          }
          onRetry={onRetry}
          onDismissNotSaved={() => setDismissed(refused)}
        />
        {plan.shown === null ? slots?.lock : null}
      </Into>
    </>
  );
}
