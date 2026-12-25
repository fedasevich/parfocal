import {
  getListMySlidesQueryKey,
  listMySlides,
  type SlidePage,
  type SlideRow,
} from "@parfocal/api-client";
import { useQuery } from "@tanstack/react-query";

const slidePage = 200;

export async function everySlideRow(
  pageAfter: (cursor: string | undefined) => Promise<SlidePage>,
): Promise<readonly SlideRow[]> {
  const rows: SlideRow[] = [];
  let cursor: string | undefined;
  do {
    const page = await pageAfter(cursor);
    rows.push(...page.slides);
    cursor = page.slides.length === 0 ? undefined : (page.next_cursor ?? undefined);
  } while (cursor !== undefined);
  return rows;
}

export function useProjectSlideRows(projectId: string) {
  const query = { project_id: projectId, limit: slidePage };
  return useQuery({
    queryKey: [...getListMySlidesQueryKey(query), "every page"],
    queryFn: ({ signal }) =>
      everySlideRow(async (cursor) => {
        const answer = await listMySlides(cursor === undefined ? query : { ...query, cursor }, {
          signal,
        });
        if (answer.status !== 200) throw new Error("The slides could not be listed");
        return answer.data;
      }),
  });
}
