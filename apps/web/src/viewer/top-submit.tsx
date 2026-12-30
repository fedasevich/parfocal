import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@parfocal/ui/components/tooltip";
import { useId } from "react";

export function TopSubmit({
  hint,
  waiting,
  submitted,
  sending = false,
  failed = false,
  large = false,
  halo = false,
  onHaloEnd,
  onSubmit,
}: {
  hint: string;
  waiting: boolean;
  submitted: boolean;
  sending?: boolean;
  failed?: boolean;
  large?: boolean;
  halo?: boolean;
  onHaloEnd?: (() => void) | undefined;
  onSubmit: () => void;
}) {
  const { t } = useLingui();
  const hintId = useId();
  const words = submitted ? t`This slide is submitted` : hint;
  return (
    <>
      <span id={hintId} className="sr-only">
        {words}
      </span>
      <Tooltip>
        <TooltipTrigger
          delay={150}
          render={
            <Button
              variant="primary"
              aria-describedby={hintId}
              data-testid="top-submit"
              data-submitted={submitted}
              className={halo ? "pf-submit-halo" : undefined}
              onAnimationEnd={onHaloEnd}
              {...(large ? { size: "lg" as const } : {})}
              disabled={waiting || submitted}
              focusableWhenDisabled
              busy={sending}
              onClick={onSubmit}
            />
          }
        >
          {sending ? (
            <Trans>Submitting</Trans>
          ) : failed && !submitted ? (
            <Trans>Try again</Trans>
          ) : (
            <Trans>Submit</Trans>
          )}
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end" data-testid="top-submit-tip">
          {words}
        </TooltipContent>
      </Tooltip>
    </>
  );
}
