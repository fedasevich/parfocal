import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@parfocal/ui/components/dialog";
import { RadioGroup, RadioRow } from "@parfocal/ui/components/radio-group";
import { Textarea } from "@parfocal/ui/components/textarea";
import { useRef, useState } from "react";
import { type CountNumbers, shareText } from "./count-model.ts";

export type SubmitKind = "count" | "not-countable";

const longestReason = 500;

export function SubmitCountDialog({
  kind,
  slideNumber,
  numbers,
  shared,
  sending,
  failed,
  onClose,
  onCannot,
  onSubmit,
}: {
  kind: SubmitKind | null;
  slideNumber: number;
  numbers: CountNumbers | null;
  shared: boolean;
  sending: boolean;
  failed: boolean;
  onClose: () => void;
  onCannot: () => void;
  onSubmit: (reason: string | null) => void;
}) {
  const { t } = useLingui();
  const [reason, setReason] = useState("");
  const [words, setWords] = useState("");
  const main = useRef<HTMLButtonElement>(null);
  const reasons = [
    { value: "stain", text: t`The stain failed` },
    { value: "tumor", text: t`There is no tumor on the slide` },
    { value: "focus", text: t`The slide is blurred or damaged` },
    { value: "other", text: t`Another reason` },
  ];
  const chosen = reasons.find((item) => item.value === reason);
  const told = reason === "other" ? words.trim() : (chosen?.text ?? "");
  const undefinedCount = numbers?.undefined ?? 0;
  const cannot = kind === "not-countable";
  return (
    <Dialog open={kind !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        data-testid="submit-count"
        className="sm:max-w-md"
        initialFocus={cannot ? undefined : main}
      >
        <DialogHeader>
          <DialogTitle>
            {cannot ? (
              <Trans>This slide cannot be counted</Trans>
            ) : (
              <Trans>Submit slide {slideNumber}</Trans>
            )}
          </DialogTitle>
          <DialogDescription>
            {shared ? (
              <Trans>This locks the count of the slide for everyone who counts it.</Trans>
            ) : (
              <Trans>This locks your count of the slide.</Trans>
            )}{" "}
            <Trans>A project owner can open it again.</Trans>
          </DialogDescription>
        </DialogHeader>
        {cannot ? (
          <div className="grid gap-3">
            <RadioGroup
              aria-label={t`Why it cannot be counted`}
              value={reason}
              onValueChange={(next) => setReason(String(next))}
            >
              {reasons.map((item) => (
                <RadioRow key={item.value} value={item.value} title={item.text} />
              ))}
            </RadioGroup>
            {reason === "other" ? (
              <Textarea
                aria-label={t`The reason in your words`}
                maxLength={longestReason}
                value={words}
                onChange={(event) => setWords(event.target.value)}
              />
            ) : null}
          </div>
        ) : numbers === null ? null : (
          <div className="grid gap-2 text-body text-fg">
            <p className="m-0" data-testid="submit-share">
              {numbers.positiveShare === null ? (
                <Trans>No cells are counted.</Trans>
              ) : (
                <Trans>
                  <strong className="tabular-nums">{shareText(numbers.positiveShare)}</strong>{" "}
                  positive of {numbers.counted.toLocaleString("en-GB")} counted cells.
                </Trans>
              )}
            </p>
            <p className="m-0" data-testid="submit-undefined">
              {undefinedCount === 0 ? (
                <Trans>No undefined cells remain.</Trans>
              ) : (
                <Trans>
                  {undefinedCount.toLocaleString("en-GB")} undefined cells remain. They could move
                  the share to between {shareText(numbers.low)} and {shareText(numbers.high)}.
                </Trans>
              )}
            </p>
          </div>
        )}
        {failed ? (
          <p role="alert" className="m-0 text-body-sm text-warn">
            <Trans>The count was not submitted. Nothing was lost. Try again.</Trans>
          </p>
        ) : null}
        <DialogFooter>
          {cannot ? null : (
            <Button variant="ghost" className="sm:mr-auto" disabled={sending} onClick={onCannot}>
              <Trans>Cannot be counted</Trans>
            </Button>
          )}
          <Button
            variant="secondary"
            data-testid="dialog-cancel"
            disabled={sending}
            onClick={onClose}
          >
            <Trans>Cancel</Trans>
          </Button>
          <Button
            ref={main}
            data-testid="dialog-submit"
            variant="primary"
            busy={sending}
            disabled={cannot && told === ""}
            onClick={() => onSubmit(cannot ? told : null)}
          >
            {cannot ? <Trans>Submit as not countable</Trans> : <Trans>Submit</Trans>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
