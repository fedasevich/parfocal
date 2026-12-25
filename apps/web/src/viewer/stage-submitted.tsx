import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetOpinionQueryKey,
  getGetReviewTaskStatesQueryKey,
  useReopenSlideReview,
} from "@parfocal/api-client";
import { Banner } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import type { ReviewSession } from "../screens/review/review-data.ts";

export function useHandedInLine(
  session: Pick<ReviewSession, "opinion" | "decisions">,
): string | undefined {
  const { t } = useLingui();
  if (session.opinion?.draft !== false) return undefined;
  const askedAgain = [...session.decisions.values()].some(
    (decision) => (decision.reopened_at ?? null) !== null,
  );
  return askedAgain ? undefined : t`You submitted this slide. Reopen your review to change it.`;
}

export function SubmittedNotice({
  taskId,
  slideId,
  onReopened,
}: {
  taskId: string;
  slideId: string;
  onReopened: () => void;
}) {
  const queryClient = useQueryClient();
  const reopen = useReopenSlideReview({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getGetOpinionQueryKey(taskId, slideId) });
        void queryClient.invalidateQueries({ queryKey: getGetReviewTaskStatesQueryKey(taskId) });
        onReopened();
      },
    },
  });
  return (
    <Banner
      tone="info"
      data-testid="submitted-notice"
      actions={
        <Button
          size="sm"
          busy={reopen.isPending}
          onClick={() => reopen.mutate({ taskId, slideId })}
        >
          <Trans>Reopen my review</Trans>
        </Button>
      }
    >
      <Trans>
        <b>You submitted this slide.</b> Your answers are locked until you reopen your review.
      </Trans>
    </Banner>
  );
}
