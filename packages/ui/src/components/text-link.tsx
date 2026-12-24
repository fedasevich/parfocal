import { Button } from "@parfocal/ui/components/button";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";
import { cloneElement, isValidElement } from "react";

type TextLinkTone = "accent" | "quiet" | "title";

type TextLinkSize = "body-sm" | "caption";

const base =
  "cursor-pointer rounded-xs p-0 text-left font-medium underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent";

const tones: Record<TextLinkTone, string> = {
  accent: "text-accent",
  quiet: "text-fg-dim hover:text-fg",
  title: "font-semibold text-fg",
};

const sizes: Record<TextLinkSize, string> = {
  "body-sm": "text-body-sm",
  caption: "text-caption",
};

const placed = {
  alone: "inline-flex min-h-6 w-fit shrink whitespace-normal items-center gap-1.5",
  inline: "inline h-auto whitespace-normal underline",
};

type TextLinkLook = {
  tone?: TextLinkTone | undefined;
  size?: TextLinkSize | undefined;
  inline?: boolean | undefined;
};

function textLinkClass({ tone = "accent", size = "body-sm", inline = false }: TextLinkLook = {}) {
  return cn(base, tones[tone], inline ? placed.inline : cn(placed.alone, sizes[size]));
}

type TextLinkProps = Omit<
  React.ComponentProps<typeof Button>,
  "variant" | "size" | "block" | "render" | "className"
> &
  TextLinkLook & {
    className?: string | undefined;
    render?: React.ReactElement<{ className?: string; children?: React.ReactNode }> | undefined;
  };

function TextLink({ tone, size, inline, render, className, children, ...props }: TextLinkProps) {
  const look = cn(textLinkClass({ tone, size, inline }), className);
  if (isValidElement(render)) {
    return cloneElement(render, { className: look, children, "data-slot": "text-link" } as object);
  }
  return (
    <Button variant="link" size="text" data-slot="text-link" className={look} {...props}>
      {children}
    </Button>
  );
}

export { TextLink, type TextLinkProps, textLinkClass };
