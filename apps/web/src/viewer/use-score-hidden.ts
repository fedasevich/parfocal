import { useGetMyDisplay } from "@parfocal/api-client";
import { useLocation } from "@tanstack/react-router";
import { okData } from "../screens/placeholder.tsx";
import type { ReviewConfidence } from "../screens/review/ai-wording.ts";
import { taskDisplayView } from "../screens/review/display-model.ts";
import { myDisplaySettings } from "../screens/review/display-tab.tsx";
import { personalPanelValues, useDisplayDefaults } from "../shell/display-defaults.ts";
import { useResolvedSettings } from "../shell/resolved-settings.ts";

const taskInAddress = /\/tasks\/([0-9a-f-]{36})/;

export function useReviewConfidence(): ReviewConfidence {
  const taskId = useLocation({
    select: (at) =>
      (at.search as { task?: string }).task ?? taskInAddress.exec(at.pathname)?.[1] ?? "",
  });
  const my = okData(useGetMyDisplay(taskId, { query: { enabled: taskId !== "" } }).data);
  const defaults = useDisplayDefaults();
  const wording = useResolvedSettings()?.confidence_wording;
  const locked = taskDisplayView(my, "").locks.find((lock) => lock.setting === "confidence");
  if (locked !== undefined) return asConfidence(String(locked.value));
  if (defaults.confidence === "hidden" || wording === "hidden") return "hidden";
  const shown = my
    ? asConfidence(
        myDisplaySettings(my, undefined, personalPanelValues(defaults)).confidence ?? "number",
      )
    : asConfidence(defaults.confidence);
  if (shown !== "number") return shown;
  return wording === "colour" ? "color" : "number";
}

export const useScoreHidden = () => useReviewConfidence() === "hidden";

function asConfidence(value: string): ReviewConfidence {
  if (value === "colour") return "color";
  return value === "word" || value === "color" || value === "hidden" || value === "frequency"
    ? value
    : "number";
}
