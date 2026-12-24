import { Trans } from "@lingui/react/macro";
import { InlineState } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import type { ReactNode } from "react";

type Loaded = {
  isPending: boolean;
  isFetching: boolean;
  data: { status: number } | undefined;
  refetch: () => Promise<unknown>;
};

export const failedToLoad = (query: Loaded) => !query.isPending && query.data?.status !== 200;

export function LoadFailed({ title, queries }: { title: ReactNode; queries: readonly Loaded[] }) {
  const failed = queries.filter(failedToLoad);
  return (
    <InlineState
      role="alert"
      icon="warn"
      className="max-w-2xl"
      data-testid="load-failed"
      title={title}
      action={
        <Button
          busy={failed.some((query) => query.isFetching)}
          onClick={() => void Promise.all(failed.map((query) => query.refetch()))}
        >
          <Trans>Try again</Trans>
        </Button>
      }
    >
      <Trans>Nothing is lost. Try again, or come back in a moment.</Trans>
    </InlineState>
  );
}
