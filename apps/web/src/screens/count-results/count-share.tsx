import { Trans } from "@lingui/react/macro";
import { StatusTag } from "@parfocal/ui/components/tag";
import { rangeText, shareText } from "./count-numbers.ts";

export function ShareCell({
  share,
  low,
  high,
}: {
  share: number | null | undefined;
  low: number | null | undefined;
  high: number | null | undefined;
}) {
  const text = shareText(share);
  const range = rangeText(low, high);
  if (text === null) {
    return (
      <span className="text-fg-dim">
        <Trans>No cells counted</Trans>
      </span>
    );
  }
  return (
    <span className="grid" data-testid="count-share">
      <b className="font-semibold tabular-nums text-fg">{text}</b>
      {range === null ? null : (
        <small className="text-caption tabular-nums text-fg-dim">
          <Trans>{range} with the undefined cells</Trans>
        </small>
      )}
    </span>
  );
}

export function NotCountable({ reason }: { reason: string }) {
  return (
    <span
      className="flex flex-wrap items-center gap-2 whitespace-normal"
      data-testid="not-countable"
    >
      <StatusTag tone="warn">
        <Trans>Not countable</Trans>
      </StatusTag>
      <span className="text-body-sm text-fg">{reason}</span>
    </span>
  );
}
