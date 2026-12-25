import { useLingui } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import { useBindings } from "../keys/personal-keys.ts";
import type { Fired } from "../keys/registry.ts";
import { useHotkeys } from "../keys/use-hotkeys.ts";
import { inLayer } from "../screens/review/answer-keys.ts";
import { rawFor } from "../screens/review/decision-mapping.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import type { useDecisionSaves } from "../screens/review/use-decision-saves.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { type SampledPlaces, type ZoneRest, zoneRestOf } from "./sampled-places.ts";

export type BatchSaves = Pick<ReturnType<typeof useDecisionSaves>, "saveAll" | "history">;

const restActions = ["drest"];

export function useAgreeRest(
  session: ReviewSession,
  saves: BatchSaves,
  onMarked: (order: number | null, message: string) => void,
) {
  const { t } = useLingui();
  return (cells: readonly ReviewObject[]) => {
    const count = cells.length;
    if (count === 0) return;
    const items = cells.map((cell) => ({
      objectId: cell.object,
      raw: rawFor(session.style, "agree", cell),
    }));
    saves.saveAll(items, "agree").then(
      (order) => {
        if (order === saves.history.last()) onMarked(order, t`${count} cells marked agree`);
      },
      () =>
        showUndoToast({ message: t`${count} cells were not saved. Nothing changed, try again.` }),
    );
  };
}

function useRestKey(onRest: (() => void) | undefined) {
  const bindings = useBindings(["review"], restActions, onRest !== undefined);
  useHotkeys(bindings, (fired: Fired) => {
    if (fired.phase === "press" && !inLayer()) onRest?.();
  });
}

export function useZoneRest(
  session: ReviewSession,
  saves: BatchSaves,
  onMarked: (order: number | null, message: string) => void,
  places: SampledPlaces,
  answersOn: boolean,
  keyOn: boolean,
): ZoneRest | undefined {
  const agree = useAgreeRest(session, saves, onMarked);
  const zoneRest = zoneRestOf(session, places, answersOn, agree);
  useRestKey(keyOn ? zoneRest?.onRest : undefined);
  return zoneRest;
}
