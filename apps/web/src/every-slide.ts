import type { ListMySlidesParams } from "@parfocal/api-client";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { everySlideOptions } from "./every-slide-options.ts";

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
