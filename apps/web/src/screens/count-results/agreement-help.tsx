import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Popover, PopoverContent, PopoverTrigger } from "@parfocal/ui/components/popover";
import { Hint } from "@parfocal/ui/components/zone";

export function AgreementHelp() {
  const { t } = useLingui();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t`How to read the agreement`}
            title={t`How to read the agreement`}
          />
        }
      >
        <Icon name="help" size="sm" className="size-4!" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-2 p-3.5" data-testid="agreement-about">
        <strong className="text-body-sm font-semibold">
          <Trans>How to read the agreement</Trans>
        </strong>
        <Hint>
          <Trans>
            Kappa is the agreement beyond chance. 1 is full agreement and 0 is what chance alone
            would give.
          </Trans>
        </Hint>
        <Hint>
          <Trans>
            A cell that one person kept undefined lowers Same state but is not in kappa, so kappa
            can be higher.
          </Trans>
        </Hint>
        <Hint>
          <Trans>
            The first row holds only cells that someone set by hand or that lie close to a cutoff.
            Read it first, because clear background cells make every agreement look good.
          </Trans>
        </Hint>
        <Hint>
          <Trans>The first submitted count of each person is compared.</Trans>
        </Hint>
      </PopoverContent>
    </Popover>
  );
}
