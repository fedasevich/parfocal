import { Trans, useLingui } from "@lingui/react/macro";
import { useSendFeedback } from "@parfocal/api-client";
import { FormField, TextAreaInput } from "@parfocal/ui/components/form-field";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useState } from "react";

const maxLength = 4000;
const pngPrefix = "data:image/png;base64,";

export type Captured = { screenshot: string | null; viewport: [number, number] };

export default function FeedbackDialog({
  feedback,
  route,
  onClose,
}: {
  feedback: Captured;
  route: string;
  onClose: () => void;
}) {
  const { t } = useLingui();

  const send = useSendFeedback();
  const [text, setText] = useState("");
  const [attach, setAttach] = useState(feedback.screenshot !== null);
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [sent, setSent] = useState(false);
  const trimmed = text.trim();
  const problem =
    trimmed === ""
      ? t`Write what happened or what you would like`
      : trimmed.length > maxLength
        ? t`Keep it under ${maxLength} characters`
        : undefined;
  const screenshot = attach && feedback.screenshot ? feedback.screenshot : null;
  return (
    <SmallModal
      open
      dirty={!sent && trimmed !== ""}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={sent ? t`Thanks, the team has it` : t`Send feedback`}
      subtitle={
        sent
          ? t`We read every message. Nothing else from this screen was sent.`
          : t`Goes to the Parfocal team. Slides, images, names and folder details are blurred in your browser before anything is sent.`
      }
      width={560}
      primaryLabel={sent ? t`Done` : t`Send`}
      showCancel={!sent}
      primaryBusy={send.isPending}
      blockers={
        tried && problem
          ? [{ id: "text", text: problem, goTo: t`Go to the text` }]
          : failure
            ? [{ id: "failure", text: failure, goTo: t`Try again` }]
            : []
      }
      blockersTitle={t`Before you can send`}
      onPrimary={() => {
        if (sent) {
          onClose();
          return;
        }
        setTried(true);
        setFailure(undefined);
        if (problem) return;
        send.mutate(
          {
            data: {
              text: trimmed,
              route,
              viewport: feedback.viewport,
              screenshot_png: screenshot ? screenshot.slice(pngPrefix.length) : null,
            },
          },
          {
            onSuccess: (response) => {
              if (response.status !== 200) {
                setFailure(t`The team did not get it. Try again in a moment.`);
                return;
              }
              setSent(true);
            },
            onError: () => setFailure(t`The team did not get it. Try again in a moment.`),
          },
        );
      }}
    >
      {sent ? null : (
        <>
          <FormField
            label={t`What happened, or what would help?`}
            error={tried ? problem : undefined}
            count={t`${trimmed.length} of ${maxLength}`}
          >
            <TextAreaInput
              rows={4}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={t`Leave out identifying names and slide numbers.`}
            />
          </FormField>
          {feedback.screenshot ? (
            <>
              <label className="flex cursor-pointer items-center gap-2.5 text-body-sm text-fg">
                <input
                  type="checkbox"
                  checked={attach}
                  onChange={(event) => setAttach(event.target.checked)}
                />
                <Trans>Attach the blurred screenshot</Trans>
              </label>
              {attach ? (
                <img
                  src={feedback.screenshot}
                  alt={t`The screenshot that will be sent, with slides and personal details blurred`}
                  data-testid="feedback-screenshot"
                  className="max-h-56 w-full rounded-sm border border-line object-contain"
                />
              ) : null}
            </>
          ) : (
            <p className="text-body-sm text-fg-dim">
              <Trans>This browser could not take a screenshot, so only your text is sent.</Trans>
            </p>
          )}
        </>
      )}
    </SmallModal>
  );
}
