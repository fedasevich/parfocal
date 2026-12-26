import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import type { ReactNode } from "react";

export function LookZone({
  title,
  sub,
  resetLabel,
  changed,
  onReset,
  testId,
  children,
}: {
  title: string;
  sub: string;
  resetLabel: string;
  changed: boolean;
  onReset: () => void;
  testId: string;
  children: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <div className="@container min-w-0">
      <Zone
        className="@max-[230px]:p-3"
        title={<span className="whitespace-nowrap">{title}</span>}
        end={
          <Button
            size="sm"
            variant="ghost"
            className="disabled:opacity-70"
            aria-label={resetLabel}
            disabled={!changed}
            onClick={onReset}
          >
            {t`Reset`}
          </Button>
        }
        data-testid={testId}
      >
        <Hint>{sub}</Hint>
        {children}
      </Zone>
    </div>
  );
}
