import { Trans } from "@lingui/react/macro";
import { InlineState } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { cn } from "@parfocal/ui/lib/utils";
import type { ReactNode } from "react";

type LoadFailedProps = {
  title: ReactNode;
  detail?: ReactNode;
  busy?: boolean;
  onRetry: () => void;
  action?: ReactNode;
  className?: string | undefined;
  "aria-label"?: string | undefined;
};

function LoadFailed({
  title,
  detail,
  busy,
  onRetry,
  action,
  className,
  ...props
}: LoadFailedProps) {
  return (
    <InlineState
      role="alert"
      icon="warn"
      className={cn("max-w-2xl", className)}
      data-testid="load-failed"
      title={title}
      action={
        action ?? (
          <Button busy={busy} onClick={onRetry}>
            <Trans>Try again</Trans>
          </Button>
        )
      }
      {...props}
    >
      {detail ?? <Trans>Nothing is lost. Try again, or come back in a moment.</Trans>}
    </InlineState>
  );
}

export { LoadFailed, type LoadFailedProps };
