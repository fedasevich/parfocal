import { Trans } from "@lingui/react/macro";
import { ApiError } from "@parfocal/api-client";
import {
  LoadFailed as KitLoadFailed,
  type LoadFailedProps,
} from "@parfocal/ui/components/load-failed";
import { GoHome } from "../shell/issue-pages.tsx";

export type Loaded = {
  isPending: boolean;
  isFetching: boolean;
  isPaused: boolean;
  errorUpdateCount: number;
  error?: unknown;
  data: { status: number } | undefined;
  refetch: () => Promise<unknown>;
};

export const failedToLoad = (query: Loaded) =>
  query.data?.status !== 200 && (!query.isPending || query.errorUpdateCount > 0 || query.isPaused);

const outOfReach = ({ error }: Loaded) =>
  error instanceof ApiError && [403, 404, 422].includes(error.status);

export function LoadFailed({
  queries,
  ...props
}: Omit<LoadFailedProps, "busy" | "onRetry" | "action"> & { queries: readonly Loaded[] }) {
  const failed = queries.filter(failedToLoad);
  const gone = failed.some(outOfReach)
    ? {
        detail: (
          <Trans>
            It was not found, or you do not have access to it. The address may be wrong, or it was
            deleted.
          </Trans>
        ),
        action: <GoHome />,
      }
    : {};
  return (
    <KitLoadFailed
      busy={failed.some((query) => query.isFetching)}
      onRetry={() => void Promise.all(failed.map((query) => query.refetch()))}
      {...props}
      {...gone}
    />
  );
}
