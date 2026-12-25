import { Trans } from "@lingui/react/macro";
import { AiAnswer, TypeBadge } from "@parfocal/ui/components/ai-call";
import { ObjectIdTag } from "@parfocal/ui/components/tag";
import type { AiCertainty } from "@parfocal/ui/lib/ai-call";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";

type NamedType = { readonly name: string; readonly colour: string };

export type HoverCall = NamedType & { readonly probability: number };

export type HoverCell = {
  readonly id: string;
  readonly type: NamedType | null;
  readonly aiType: NamedType | null;
  readonly certainty: AiCertainty | null;
  readonly calls?: readonly HoverCall[] | undefined;
};

const shownCalls = 5;

const percent = (probability: number) => `${Math.round(probability * 100)}%`;

export function CellHoverCard({
  cell,
  className,
  ...props
}: { cell: HoverCell } & React.ComponentProps<"div">) {
  const { certainty, calls = [] } = cell;
  const answer = cell.aiType ?? cell.type;
  const others = calls.filter((call) => call.name !== answer?.name).slice(0, shownCalls);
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
        {cell.aiType === null || cell.type === null ? null : (
          <TypeBadge colour={cell.type.colour}>{cell.type.name}</TypeBadge>
        )}
      </div>
      {answer === null ? null : (
        <div data-slot={cell.aiType === null ? undefined : "hover-ai-type"} className="grid gap-1">
          {cell.aiType === null ? null : (
            <span className="text-caption text-fg-dim">
              <Trans>The AI called it</Trans>
            </span>
          )}
          <AiAnswer type={answer.name} colour={answer.colour} certainty={certainty} />
        </div>
      )}
      {others.length === 0 ? null : (
        <ul className="m-0 grid list-none gap-1 p-0 text-caption text-fg-dim">
          {others.map((call) => (
            <li
              key={call.name}
              data-slot="hover-call"
              data-class={call.name}
              className="flex items-center gap-1.5"
            >
              <i
                aria-hidden="true"
                className="size-2 shrink-0 rounded-[2px] shadow-[0_0_0_1px_var(--line-strong)]"
                style={{ background: call.colour }}
              />
              <span className="min-w-0 flex-1 truncate">{call.name}</span>
              <span className="tabular-nums">{percent(call.probability)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
