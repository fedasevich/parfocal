import {
  getListMySlidesQueryKey,
  type ListMySlidesParams,
  listMySlides,
} from "@parfocal/api-client";
import { infiniteQueryOptions } from "@tanstack/react-query";

const slidePage = 200;

export const everySlideOptions = (params: ListMySlidesParams = {}) => {
  const query = { ...params, limit: slidePage };
  return infiniteQueryOptions({
    queryKey: [...getListMySlidesQueryKey(query), "every page"] as const,
    queryFn: async ({ pageParam, signal }) => {
      const answer = await listMySlides(
        pageParam === "" ? query : { ...query, cursor: pageParam },
        { signal },
      );
      if (answer.status !== 200) throw new Error("The slides could not be listed");
      return answer.data;
    },
    initialPageParam: "",
    getNextPageParam: (page) =>
      page.slides.length === 0 ? undefined : (page.next_cursor ?? undefined),
  });
};
