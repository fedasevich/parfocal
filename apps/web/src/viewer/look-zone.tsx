import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Zone } from "@parfocal/ui/components/zone";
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
        title={title}
        sub={<span className="@max-[230px]:hidden">{sub}</span>}
        end={
          <Button
            size="sm"
            variant="ghost"
            aria-label={resetLabel}
            disabled={!changed}
            onClick={onReset}
          >
            {t`Reset`}
          </Button>
        }
        data-testid={testId}
      >
        {children}
      </Zone>
    </div>
  );
}
