import { Trans, useLingui } from "@lingui/react/macro";
import { InlineError } from "@parfocal/ui/components/banner";
import { FlowPageSkeleton } from "@parfocal/ui/components/flow-page";
import type { ReactNode } from "react";
import { failedToLoad, LoadFailed } from "./load-failed.tsx";

type FlowQueryStateProps = {
  label: string;
  pending: boolean;
  steps?: number;
  queries: Parameters<typeof LoadFailed>[0]["queries"];
  children: ReactNode;
};

export function FlowQueryState({
  label,
  pending,
  steps = 0,
  queries,
  children,
}: FlowQueryStateProps) {
  const { t } = useLingui();

  if (queries.some(failedToLoad)) {
    return (
      <main className="p-8">
        <LoadFailed title={<Trans>Could not load {label}.</Trans>} queries={queries} />
      </main>
    );
  }
  if (pending) {
    return (
      <FlowPageSkeleton className="h-full" label={t`Loading ${label}`} steps={steps}>
        {children}
      </FlowPageSkeleton>
    );
  }
  return (
    <main className="p-8">
      <InlineError>
        <Trans>Could not load {label}.</Trans>
      </InlineError>
    </main>
  );
}
