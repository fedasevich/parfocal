import { Trans } from "@lingui/react/macro";
import { InlineError } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";

export function AnswersNotSaved({ saving, onRetry }: { saving: boolean; onRetry: () => void }) {
  return (
    <InlineError
      data-testid="answers-not-saved"
      actions={
        <Button size="sm" busy={saving} onClick={onRetry}>
          <Trans>Try again</Trans>
        </Button>
      }
    >
      <Trans>Some answers are not saved. They stay in this tab.</Trans>
    </InlineError>
  );
}
