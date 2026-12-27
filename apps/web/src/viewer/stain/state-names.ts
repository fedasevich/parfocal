import { useLingui } from "@lingui/react/macro";
import type { CellState } from "../viewer-engine.ts";

export function useStateNames(): Readonly<Record<CellState, string>> {
  const { t } = useLingui();
  return {
    negative: t`Negative`,
    undefined: t`Undefined`,
    positive: t`Positive`,
    weak: t`Weak`,
    moderate: t`Moderate`,
    strong: t`Strong`,
    "left-out": t`Left out`,
    unmeasured: t`Not measured`,
  };
}
