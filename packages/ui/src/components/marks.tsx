import type { Decision } from "@parfocal/tokens";
import { Icon } from "@parfocal/ui/components/icon";
import type { CountsAs } from "@parfocal/ui/lib/decision-answers";
import { decisionGlyph } from "@parfocal/ui/lib/decision-glyph";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";

type DecisionMark = Decision | "added" | "answered";
type BadgeMark = CountsAs | "answered";

const dotTones: Record<DecisionMark, string> = {
  agree: "bg-decision-agree",
  disagree: "bg-decision-disagree",
  unsure: "bg-decision-unsure",
  answered: "bg-fg-dim",
  open: "bg-transparent shadow-[inset_0_0_0_1.5px_var(--line-strong)]",
  added: "bg-(--accent)",
};

type DecisionDotProps = Omit<React.ComponentProps<"i">, "children"> & {
  decision: DecisionMark;
  size?: "sm" | "md";
};

function DecisionDot({ decision, size = "md", className, ...props }: DecisionDotProps) {
  return (
    <i
      aria-hidden="true"
      data-slot="decision-dot"
      data-decision={decision}
      className={cn(
        "inline-block shrink-0 rounded-full",
        size === "sm" ? "size-2" : "size-2.5",
        dotTones[decision],
        className,
      )}
      {...props}
    />
  );
}

const badgeTones: Record<BadgeMark, string> = {
  agree: "bg-decision-agree text-black",
  disagree: "bg-decision-disagree text-black",
  unsure: "bg-decision-unsure text-black",
  answered: "bg-fg-dim text-chrome",
};

const badgeLook = "grid shrink-0 place-items-center rounded-full border-0 p-0 text-label font-bold";

const openRing = "bg-transparent shadow-[inset_0_0_0_1.5px_var(--fg-dim)]";

function BadgeGlyph({ decision }: { decision: BadgeMark | undefined }) {
  if (decision === undefined) return null;
  const glyph = decisionGlyph[decision];
  if (glyph === "question") return "?";
  return <Icon name={glyph === "check" ? "check" : "close"} size="xs" />;
}

type DecisionBadgeProps = Omit<React.ComponentProps<"span">, "children"> & {
  decision: BadgeMark | undefined;
  size?: "sm" | "md";
};

const badgeSizes = { sm: "size-5.5", md: "size-6" } as const;

function DecisionBadge({ decision, size = "md", className, ...props }: DecisionBadgeProps) {
  return (
    <span
      aria-hidden="true"
      data-slot="decision-badge"
      className={cn(
        badgeLook,
        badgeSizes[size],
        decision ? badgeTones[decision] : openRing,
        className,
      )}
      {...props}
    >
      <BadgeGlyph decision={decision} />
    </span>
  );
}

type DecisionBadgeButtonProps = Omit<React.ComponentProps<"button">, "children"> & {
  decision: BadgeMark | undefined;
  skipped?: boolean;
};

function DecisionBadgeButton({
  decision,
  skipped = false,
  className,
  ...props
}: DecisionBadgeButtonProps) {
  return (
    <button
      type="button"
      data-slot="decision-badge"
      className={cn(
        badgeLook,
        badgeSizes.sm,
        "cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-accent",
        decision ? badgeTones[decision] : openRing,
        skipped && "shadow-[inset_0_0_0_1.5px_var(--warn)]",
        "aria-[current=true]:shadow-[0_0_0_2px_var(--chrome),0_0_0_4px_color-mix(in_srgb,var(--accent)_75%,white)]",
        className,
      )}
      {...props}
    >
      <BadgeGlyph decision={decision} />
    </button>
  );
}

type ClassSwatchProps = Omit<React.ComponentProps<"i">, "children" | "color"> & {
  color: string | undefined;
};

function ClassSwatch({ color, className, style, ...props }: ClassSwatchProps) {
  return (
    <i
      aria-hidden="true"
      data-slot="class-swatch"
      className={cn("inline-block size-2.5 shrink-0 rounded-[3px]", className)}
      style={{ background: color, ...style }}
      {...props}
    />
  );
}

export {
  ClassSwatch,
  type ClassSwatchProps,
  DecisionBadge,
  DecisionBadgeButton,
  type DecisionBadgeButtonProps,
  type DecisionBadgeProps,
  DecisionDot,
  type DecisionDotProps,
  type DecisionMark,
};
