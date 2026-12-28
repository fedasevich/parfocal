import { useEverySlide } from "../../every-slide.ts";

export function useResultsSlide(projectId: string, wanted: boolean) {
  const rows = useEverySlide({ project_id: projectId }, { enabled: wanted }).slides ?? [];
  return rows.find((row) => row.result_sets.length > 1)?.id;
}
