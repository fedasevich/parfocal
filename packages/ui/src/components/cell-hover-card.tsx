import { Trans } from "@lingui/react/macro";
import { CertaintyBar, TypeBadge } from "@parfocal/ui/components/ai-call";
import { ObjectIdTag } from "@parfocal/ui/components/tag";
import type { ConfidenceBand } from "@parfocal/ui/lib/confidence-words";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";

type NamedType = { readonly name: string; readonly colour: string };

export type HoverCall = NamedType & { readonly probability: number };

export type HoverCertainty =
  | { readonly form: "number"; readonly calls: readonly HoverCall[]; readonly band: ConfidenceBand }
  | { readonly form: "word"; readonly text: string; readonly band: ConfidenceBand }
  | { readonly form: "color"; readonly band: ConfidenceBand };

export type HoverCell = {
  readonly id: string;
  readonly type: NamedType | null;
  readonly aiType: NamedType | null;
  readonly certainty: HoverCertainty | null;
};

const shownCalls = 6;

const percent = (probability: number) => `${Math.round(probability * 100)}%`;

export function CellHoverCard({
  cell,
  className,
  ...props
}: { cell: HoverCell } & React.ComponentProps<"div">) {
  const { certainty } = cell;
  return (
    <div
      role="tooltip"
      data-slot="cell-hover-card"
      data-theme="dark"
      data-cell={cell.id}
      data-type={cell.type?.name}
      className={cn(
        "pointer-events-none grid w-60 gap-2 rounded-zone border border-line bg-chrome p-2.5 text-body-sm text-fg shadow-pop",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ObjectIdTag>{cell.id}</ObjectIdTag>
        {cell.type === null ? null : (
          <TypeBadge colour={cell.type.colour}>{cell.type.name}</TypeBadge>
        )}
      </div>
      {cell.aiType === null ? null : (
        <span data-slot="hover-ai-type" className="text-caption text-fg-dim">
          <Trans>The AI called it</Trans>{" "}
          <TypeBadge colour={cell.aiType.colour}>{cell.aiType.name}</TypeBadge>
        </span>
      )}
      {certainty === null ? null : certainty.form === "number" ? (
        <ul className="m-0 grid list-none gap-1 p-0 text-caption">
          {certainty.calls.slice(0, shownCalls).map((call, index) => (
            <li
              key={call.name}
              data-slot="hover-call"
              data-class={call.name}
              className="grid grid-cols-[1fr_auto_2.5rem] items-center gap-2"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <i
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-[2px] shadow-[0_0_0_1px_var(--line-strong)]"
                  style={{ background: call.colour }}
                />
                <span className="truncate">{call.name}</span>
              </span>
              <CertaintyBar
                band={index === 0 ? certainty.band : "confident"}
                share={call.probability}
              />
              <span className="text-right font-mono">{percent(call.probability)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <span className="flex items-center gap-2 text-caption text-fg-dim">
          {certainty.form === "word" ? certainty.text : <Trans>Confidence</Trans>}
          <CertaintyBar band={certainty.band} />
        </span>
      )}
    </div>
  );
}
