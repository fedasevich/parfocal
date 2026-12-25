import { Trans } from "@lingui/react/macro";

export type Regrouped = {
  readonly who: string;
  readonly merged_with: readonly string[];
  readonly parts: number;
};

export function RegroupedLines({
  object,
  drawn,
  made,
}: {
  object: string;
  drawn: boolean;
  made: readonly Regrouped[];
}) {
  if (made.length === 0) return null;
  return (
    <div data-testid="regrouped" className="grid gap-1 text-body-sm">
      {made.map(({ who, merged_with, parts }) => {
        const others = merged_with.join(", ");
        return (
          <span key={who}>
            {others ? (
              <Trans>
                {who} merged {object} with {others}.
              </Trans>
            ) : null}{" "}
            {parts ? (
              <Trans>
                {who} split {object} into {parts} parts.
              </Trans>
            ) : null}
          </span>
        );
      })}
      <small className="text-caption text-fg-dim">
        {made.some((item) => item.merged_with.length) ? (
          drawn ? (
            <Trans>To keep the regions apart, use the original outline.</Trans>
          ) : (
            <Trans>To keep the regions apart, use the AI's outline.</Trans>
          )
        ) : null}{" "}
        {made.some((item) => item.parts) ? (
          drawn ? (
            <Trans>To keep {object} whole, use the original outline.</Trans>
          ) : (
            <Trans>To keep {object} whole, use the AI's outline.</Trans>
          )
        ) : null}
      </small>
    </div>
  );
}
