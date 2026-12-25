import { useListProjectResultSets } from "@parfocal/api-client";
import { okData } from "../placeholder.tsx";
import type { ReviewSession } from "./review-data.ts";

export function useSetName(session: ReviewSession) {
  const sets = okData(
    useListProjectResultSets(session.task?.project_id ?? "", {
      query: { enabled: session.task !== undefined },
    }).data,
  );
  const id = session.task?.slides[0]?.result_set_id;
  const set = (sets ?? []).find((item) => item.id === id) ?? sets?.[0];
  return set ? `${set.name.split(" ")[0]} ${set.model_version ?? ""}`.trim() : "the AI";
}
