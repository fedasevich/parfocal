import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible";
import { Icon } from "@parfocal/ui/components/icon";
import { cn } from "@parfocal/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

const surfaceVariants = cva("min-w-0 text-fg", {
  variants: {
    level: {
      page: "bg-surf-page",
      panel: "bg-surf-panel",
      section: "bg-surf-section",
      highlight: "bg-surf-hl",
    },
  },
  defaultVariants: { level: "panel" },
});

type SurfaceProps = React.ComponentProps<"div"> & VariantProps<typeof surfaceVariants>;

function Surface({ level, className, ...props }: SurfaceProps) {
  return (
    <div
      data-slot="surface"
      data-level={level ?? "panel"}
      className={cn(surfaceVariants({ level }), className)}
      {...props}
    />
  );
}

function Zones({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="zones"
      className={cn("grid min-w-0 content-start gap-(--space-zone)", className)}
      {...props}
    />
  );
}

type ZoneProps = Omit<React.ComponentProps<"section">, "title"> & {
  title?: React.ReactNode;
  sub?: React.ReactNode;
  end?: React.ReactNode;
  highlight?: boolean | "warn";
  plain?: boolean;
  dense?: boolean;
  as?: "section" | "aside" | "li";
};

const zoneSurface = "rounded-zone border border-surf-edge bg-surf-section";

const zoneHighlight = "border-[color-mix(in_srgb,var(--accent)_45%,transparent)] bg-surf-hl";

const ZoneTitleTag = React.createContext<"h2" | "h3">("h3");

function ZoneHeading({ title, sub, end }: Pick<ZoneProps, "title" | "sub" | "end">) {
  const Title = React.useContext(ZoneTitleTag);
  if (!title && !end) return null;
  return (
    <div
      className={cn("flex min-h-5 justify-between gap-2.5", sub ? "items-start" : "items-center")}
    >
      <div className="grid gap-0.5">
        {title ? <Title className="m-0 text-body font-semibold text-fg">{title}</Title> : null}
        {sub ? <p className="m-0 text-body-sm text-fg-dim">{sub}</p> : null}
      </div>
      {end}
    </div>
  );
}

function Zone({
  title,
  sub,
  end,
  highlight,
  plain,
  dense,
  as = "section",
  className,
  children,
  ...props
}: ZoneProps) {
  const Tag = as as "section";
  return (
    <Tag
      data-slot="zone"
      data-highlight={highlight || undefined}
      className={cn(
        "grid min-w-0 content-start gap-(--space-in)",
        plain ? "" : cn(zoneSurface, "p-(--pad-zone)"),
        dense && "gap-2 p-3 text-caption",
        highlight === true && zoneHighlight,
        highlight === "warn" &&
          "border-[color-mix(in_srgb,var(--warn)_45%,transparent)] bg-[color-mix(in_srgb,var(--warn)_12%,var(--chrome))]",
        className,
      )}
      {...props}
    >
      <ZoneHeading title={title} sub={sub} end={end} />
      {children}
    </Tag>
  );
}

function ZoneButton({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-slot="zone-button"
      className={cn(
        zoneSurface,
        "cursor-pointer text-left text-fg outline-none hover:border-accent focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-accent",
        className,
      )}
      {...props}
    />
  );
}

type ZonePartProps = React.ComponentProps<"section"> & {
  label?: string | undefined;
  divided?: boolean;
  heading?: boolean;
};

function ZonePart({
  label,
  divided = false,
  heading = false,
  className,
  children,
  ...props
}: ZonePartProps) {
  const Label = heading ? "h3" : "span";
  return (
    <section
      data-slot="zone-part"
      aria-label={label}
      className={cn(
        "grid gap-3",
        divided && "border-t border-line pt-4 first:border-t-0 first:pt-0",
        className,
      )}
      {...props}
    >
      {label ? <Label className="m-0 text-caption font-semibold text-fg-dim">{label}</Label> : null}
      {children}
    </section>
  );
}

type ZoneHeroProps = Omit<React.ComponentProps<"div">, "title"> & {
  media?: React.ReactNode;
  title: React.ReactNode;
  start?: React.ReactNode;
  actions: React.ReactNode;
  highlight?: boolean;
};

function ZoneHero({
  media,
  title,
  start,
  actions,
  highlight = false,
  className,
  children,
  ...props
}: ZoneHeroProps) {
  return (
    <div
      data-slot="zone-hero"
      data-highlight={highlight || undefined}
      className={cn(
        zoneSurface,
        "grid overflow-hidden text-body-sm text-fg-dim",
        media ? "grid-cols-[220px_minmax(0,1fr)]" : "",
        highlight && zoneHighlight,
        className,
      )}
      {...props}
    >
      {media}
      <div className="grid content-center gap-2 px-5 py-4.5">
        <div className="flex items-center gap-2.5">
          {start}
          <h3 className="m-0 text-title-sm font-semibold text-fg">{title}</h3>
        </div>
        {children}
        <div className="mt-1.5 flex flex-wrap gap-2">{actions}</div>
      </div>
    </div>
  );
}

type FoldingZoneProps = Omit<CollapsiblePrimitive.Root.Props, "title"> & {
  title: React.ReactNode;
  summary: React.ReactNode;
};

function FoldingZone({ title, summary, className, children, ...props }: FoldingZoneProps) {
  return (
    <CollapsiblePrimitive.Root
      data-slot="folding-zone"
      className={cn(
        "group/fold grid min-w-0 content-start rounded-zone border border-surf-edge bg-surf-section",
        className,
      )}
      {...props}
    >
      <CollapsiblePrimitive.Trigger className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-zone border-0 bg-transparent p-(--pad-zone) text-left text-fg outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent">
        <span className="grid min-w-0 gap-0.5">
          <span className="text-body font-semibold">{title}</span>
          <small className="hidden truncate text-caption text-fg-dim group-data-closed/fold:block">
            {summary}
          </small>
        </span>
        <Icon
          name="down"
          className="text-fg-dim transition-transform group-data-closed/fold:-rotate-90"
        />
      </CollapsiblePrimitive.Trigger>
      <CollapsiblePrimitive.Panel className="grid grid-cols-[minmax(0,1fr)] gap-(--space-in) px-(--pad-zone) pb-(--pad-zone)">
        {children}
      </CollapsiblePrimitive.Panel>
    </CollapsiblePrimitive.Root>
  );
}

function SectionLabel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="section-label"
      className={cn(
        "text-label font-semibold tracking-[0.07em] text-fg-faint uppercase",
        className,
      )}
      {...props}
    />
  );
}

function Hint({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="hint"
      className={cn("m-0 text-body-sm leading-[1.45] text-fg-dim", className)}
      {...props}
    />
  );
}

export {
  FoldingZone,
  type FoldingZoneProps,
  Hint,
  SectionLabel,
  Surface,
  type SurfaceProps,
  surfaceVariants,
  Zone,
  ZoneButton,
  ZoneHero,
  type ZoneHeroProps,
  ZonePart,
  type ZonePartProps,
  type ZoneProps,
  Zones,
  ZoneTitleTag,
};
