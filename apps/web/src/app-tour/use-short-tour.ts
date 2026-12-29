import { useGetMe } from "@parfocal/api-client";
import { useState } from "react";
import { closeHelp } from "../help/tour-state.ts";
import { okData } from "../screens/placeholder.tsx";

export function useShortTour() {
  const me = okData(useGetMe().data);
  const [starting, setStarting] = useState(false);
  const start = async (index: number) => {
    if (me === undefined || starting) return;
    setStarting(true);
    try {
      const [{ shortTourFacts }, { planShortTour }, { playShortTour }] = await Promise.all([
        import("./short-tour-facts.ts"),
        import("./short-tour-plan.ts"),
        import("./tour-store.ts"),
      ]);
      const steps = planShortTour(await shortTourFacts(me));
      playShortTour({ person: me.user_id, workspace: me.active_tenant_id, steps }, index);
      closeHelp();
    } finally {
      setStarting(false);
    }
  };
  return { start, starting };
}
