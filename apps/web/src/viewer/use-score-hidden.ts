import { myDisplaySettings } from "../screens/review/display-tab.tsx";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { personalPanelValues, useDisplayDefaults } from "../shell/display-defaults.ts";
import { useResolvedSettings } from "../shell/resolved-settings.ts";

export function useScoreHidden(session: Pick<ReviewSession, "display" | "myDisplay">): boolean {
  const defaults = useDisplayDefaults();
  const wording = useResolvedSettings()?.confidence_wording;
  const locked = session.display?.locks.find((lock) => lock.setting === "confidence");
  if (locked !== undefined) return String(locked.value) === "hidden";
  const shown = myDisplaySettings(session.myDisplay, undefined, personalPanelValues(defaults));
  return shown.confidence === "hidden" || wording === "hidden";
}
