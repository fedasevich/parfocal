import { plural } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { StatusTag } from "@parfocal/ui/components/tag";
import { cellsText, rangeText, shareText, standsOnFew } from "./count-numbers.ts";

export function FewCells({ cells }: { cells: number }) {
  return (
    <small className="text-caption whitespace-nowrap text-warn" data-testid="few-cells">
      {plural(cells, { one: "Only # cell", other: "Only # cells" })}
    </small>
  );
}

export function FromCells({ cells, of }: { cells: number; of: number }) {
  if (standsOnFew(cells)) return <FewCells cells={cells} />;
  if (cells === of) return null;
  return (
    <small className="text-caption whitespace-nowrap text-fg-dim">
      <Trans>from {cellsText(cells)} cells</Trans>
    </small>
  );
}

export function ShareCell({
  share,
  low,
  high,
  cells,
}: {
  share: number | null | undefined;
  low: number | null | undefined;
  high: number | null | undefined;
  cells: number;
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
      {standsOnFew(cells) ? <FewCells cells={cells} /> : null}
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
