import { Icon } from "@parfocal/ui/components/icon";
import {
  type AiCallParts,
  isLowCertainty,
  splitSure,
  typeTintShare,
} from "@parfocal/ui/lib/ai-call";
import type { ConfidenceBand } from "@parfocal/ui/lib/confidence-words";
import { cn } from "@parfocal/ui/lib/utils";
import type { ReactNode } from "react";

const bandShare: Record<ConfidenceBand, number> = {
  confident: 1,
  likely: 0.75,
  unsure: 0.5,
  doubtful: 0.25,
};

export function TypeBadge({
  colour,
  className,
  children,
}: {
  colour: string;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <span
      data-slot="type-badge"
      data-colour={colour}
      className={cn(
        "rounded-sm border border-line-strong box-decoration-clone px-1.25 py-px whitespace-nowrap text-fg",
        className,
      )}
      style={{
        background: `color-mix(in srgb, ${colour} ${typeTintShare}%, var(--chrome))`,
        borderColor: colour,
      }}
    >
      <i
        aria-hidden="true"
        className="mr-1.25 inline-block size-[0.6em] rounded-[2px] shadow-[0_0_0_1px_var(--line-strong)]"
        style={{ background: colour }}
      />
      {children}
    </span>
  );
}

export function CertaintyBar({
  band,
  share = bandShare[band],
  className,
}: {
  band: ConfidenceBand;
  share?: number | undefined;
  className?: string | undefined;
}) {
  const low = isLowCertainty(band);
  return (
    <span
      aria-hidden="true"
      data-slot="certainty-bar"
      data-band={band}
      data-low={low || undefined}
      className={cn(
        "inline-flex items-center gap-1 align-middle",
        low ? "text-warn" : "text-fg-dim",
        className,
      )}
    >
      <span className="inline-block h-1.5 w-12 overflow-hidden rounded-full bg-chrome-3 shadow-[inset_0_0_0_1px_var(--line-strong)]">
        <i
          className="block h-full rounded-full bg-current"
          style={{ width: `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%` }}
        />
      </span>
      {low ? <Icon name="warn" size="xs" /> : null}
    </span>
  );
}

export function AiCall({
  parts,
  colour,
  band,
  share,
}: {
  parts: AiCallParts;
  colour: string;
  band: ConfidenceBand;
  share?: number | undefined;
}) {
  const { before, type, after, sure, end } = parts;
  const [head, tail] = splitSure(sure);
  const mark = /^[.,?!]*/.exec(end)?.[0] ?? "";
  return (
    <span data-slot="ai-call">
      {before}
      <TypeBadge colour={colour}>{type}</TypeBadge>
      {after}
      {sure === "" ? (
        end
      ) : (
        <>
          {", "}
          <span
            data-slot="certainty"
            data-band={band}
            className={isLowCertainty(band) ? "text-warn" : undefined}
          >
            {head}
            <span data-slot="certainty-end" className="whitespace-nowrap">
              {tail}
              {mark}
              <CertaintyBar band={band} share={share} className="ml-2" />
            </span>
          </span>
          {end.slice(mark.length)}
        </>
      )}
    </span>
  );
}
