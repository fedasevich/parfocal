import {
  LoadFailed as KitLoadFailed,
  type LoadFailedProps,
} from "@parfocal/ui/components/load-failed";

export type Loaded = {
  isPending: boolean;
  isFetching: boolean;
  isPaused: boolean;
  errorUpdateCount: number;
  data: { status: number } | undefined;
  refetch: () => Promise<unknown>;
};

export const failedToLoad = (query: Loaded) =>
  query.data?.status !== 200 && (!query.isPending || query.errorUpdateCount > 0 || query.isPaused);

export function LoadFailed({
  queries,
  ...props
}: Omit<LoadFailedProps, "busy" | "onRetry"> & { queries: readonly Loaded[] }) {
  const failed = queries.filter(failedToLoad);
  return (
    <KitLoadFailed
      busy={failed.some((query) => query.isFetching)}
      onRetry={() => void Promise.all(failed.map((query) => query.refetch()))}
      {...props}
    />
  );
}
