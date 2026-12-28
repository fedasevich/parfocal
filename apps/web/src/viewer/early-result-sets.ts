import {
  getGetResultSetQueryOptions,
  getListResultSetRegionsQueryOptions,
  useListSlideResultSets,
} from "@parfocal/api-client";
import { noop, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { okData } from "../screens/placeholder.tsx";
import { chosenAmong, drawableSets, shownByDefault } from "./result-set-state.ts";
import { regionPageLimit } from "./stage-geometry.ts";

export function useEarlyResultSets(
  slideId: string,
  chosenSetId: string | undefined,
  { enabled, inTask }: { enabled: boolean; inTask: boolean },
): void {
  const client = useQueryClient();
  const listed = okData(useListSlideResultSets(slideId, { query: { enabled } }).data);
  useEffect(() => {
    if (!enabled || listed === undefined) return;
    const drawable = drawableSets(listed, inTask);
    const chosen = chosenAmong(drawable, chosenSetId);
    for (const set of drawable) {
      if (!shownByDefault(chosen, set.id)) continue;
      client.query(getGetResultSetQueryOptions(set.id)).catch(noop);
      if (inTask || set.region_count === 0 || set.region_count > regionPageLimit) continue;
      client.query(getListResultSetRegionsQueryOptions(set.id)).catch(noop);
    }
  }, [client, listed, chosenSetId, enabled, inTask]);
}
