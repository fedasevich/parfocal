import {
  getListMySlidesQueryKey,
  type ListMySlidesParams,
  listMySlides,
} from "@parfocal/api-client";
import { infiniteQueryOptions, useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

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

export function useEverySlide(params?: ListMySlidesParams, { enabled = true } = {}) {
  const result = useInfiniteQuery({ ...everySlideOptions(params), enabled });
  const { data, hasNextPage, isFetching, isError, fetchNextPage } = result;
  const wanted = enabled && hasNextPage && !isError;
  useEffect(() => {
    if (wanted && !isFetching) void fetchNextPage({ cancelRefetch: false });
  }, [wanted, isFetching, fetchNextPage]);
  const slides = useMemo(() => data?.pages.flatMap((page) => page.slides), [data]);
  return {
    slides,
    complete: data?.pages.at(-1)?.next_cursor === null,
    more: hasNextPage && !isError,
    isPending: result.isPending,
    isError,
    fetchStatus: result.fetchStatus,
    query: {
      isPending: result.isPending,
      isFetching,
      isPaused: result.isPaused,
      errorUpdateCount: result.errorUpdateCount,
      error: result.error,
      data: data === undefined || result.isFetchNextPageError ? undefined : { status: 200 },
      refetch: result.refetch,
    },
  };
}
