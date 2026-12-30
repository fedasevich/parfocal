import { useQuery } from "@tanstack/react-query";
import type { PagedCells } from "../viewer-engine.ts";
import type { CellRef } from "./count-model.ts";
import type { CountSession } from "./use-count-session.ts";

export type LoadedCell = {
  readonly ring: readonly number[];
  readonly classIndex: number;
  readonly score: number;
};

export function useCellOutline(
  cell: CellRef | null,
  session: CountSession,
  paged: PagedCells | null,
): { readonly loaded: LoadedCell | null; readonly ring: readonly number[] | null } {
  const number = typeof cell === "number" ? cell : 0;
  const { data = null } = useQuery({
    queryKey: ["counted-outline", session.state?.result_set_id, number],
    enabled: number > 0 && paged !== null,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async (): Promise<LoadedCell | null> => {
      const found = (await paged?.cell(number)) ?? null;
      return found === null
        ? null
        : { ring: Array.from(found.ring), classIndex: found.classIndex, score: found.score / 255 };
    },
  });
  const loaded = number > 0 ? data : null;
  const edit =
    typeof cell === "string" ? session.view?.edits.find((item) => item.key === cell) : undefined;
  return { loaded, ring: edit?.outline ?? loaded?.ring ?? null };
}
