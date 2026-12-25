import { Trans, useLingui } from "@lingui/react/macro";
import { Icon } from "@parfocal/ui/components/icon";
import { type AiCertainty, isLowCertainty, typeTintShare } from "@parfocal/ui/lib/ai-call";
import type { ConfidenceBand } from "@parfocal/ui/lib/confidence-words";
import { cn } from "@parfocal/ui/lib/utils";
import type { ReactNode } from "react";

const certaintyLook: Record<ConfidenceBand, string> = {
  confident: "font-semibold text-fg",
  likely: "text-fg-dim",
  unsure: "font-semibold text-warn",
  doubtful: "font-semibold text-warn",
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

const discFill: Partial<Record<ConfidenceBand, string>> = {
  confident: "M8 2a6 6 0 0 1 0 12a6 6 0 0 1 0-12Z",
  likely: "M8 2a6 6 0 0 1 0 12Z",
};

export function CertaintyMark({
  band,
  className,
}: {
  band: ConfidenceBand;
  className?: string | undefined;
}) {
  const low = isLowCertainty(band);
  return (
    <span
      aria-hidden="true"
      data-slot="certainty-mark"
      data-band={band}
      data-low={low || undefined}
      className={cn("inline-flex shrink-0", low ? "text-warn" : "text-fg", className)}
    >
      {low ? (
        <Icon name="warn" size="sm" />
      ) : (
        <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d={discFill[band]} fill="currentColor" />
        </svg>
      )}
    </span>
  );
}

export function Certainty({ certainty }: { certainty: AiCertainty }) {
  const { t } = useLingui();
  const { form, text, band } = certainty;
  if (form === "color") {
    const label = t`Confidence by colour: ${text}`;
    return (
      <span
        data-slot="certainty"
        data-form={form}
        data-band={band}
        role="img"
        aria-label={label}
        title={label}
        className="inline-flex items-center gap-1.5 text-fg-dim"
      >
        <span className="self-baseline">
          <Trans>Confidence</Trans>
        </span>
        <CertaintyMark band={band} />
      </span>
    );
  }
  return (
    <span
      data-slot="certainty"
      data-form={form}
      data-band={band}
      className={cn("inline-flex items-center gap-1.5 tabular-nums", certaintyLook[band])}
    >
      {isLowCertainty(band) ? <CertaintyMark band={band} /> : null}
      <span className="self-baseline">{text}</span>
    </span>
  );
}

export function AiAnswer({
  type,
  colour,
  certainty,
  other,
  className,
}: {
  type: string;
  colour: string;
  certainty: AiCertainty | null;
  other?: string | null | undefined;
  className?: string | undefined;
}) {
  return (
    <div
      data-slot="ai-answer"
      data-certainty={certainty?.form ?? "hidden"}
      className={cn("grid min-w-0 gap-1", className)}
    >
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <TypeBadge colour={colour}>{type}</TypeBadge>
        {certainty === null ? null : <Certainty certainty={certainty} />}
      </div>
      {other ? (
        <span className="text-caption text-fg-dim">
          <Trans>It could also be {other}</Trans>
        </span>
      ) : null}
    </div>
  );
}
