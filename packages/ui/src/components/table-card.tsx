import { ZoneTitleTag } from "@parfocal/ui/components/zone";
import { cn } from "@parfocal/ui/lib/utils";
import * as React from "react";

type TableCardProps = Omit<React.ComponentProps<"section">, "title"> & {
  title?: React.ReactNode;
  sub?: React.ReactNode;
  end?: React.ReactNode;
  toolbar?: React.ReactNode;
  footer?: React.ReactNode;
  fill?: boolean;
};

const edgeCells =
  "[&_[data-slot=table-head]:first-child]:pl-3.5 [&_[data-slot=table-cell]:first-child]:pl-3.5 [&_[data-slot=table-head]:last-child]:pr-3.5 [&_[data-slot=table-cell]:last-child]:pr-3.5 [&_[data-slot=table-empty]>td]:px-3.5";

const filling =
  "min-h-0 flex-1 [&>[data-slot=table-container]]:min-h-0 [&>[data-slot=table-container]]:flex-1 [&>[data-slot=table-container]]:overflow-auto [&_[data-slot=table-head]]:sticky [&_[data-slot=table-head]]:top-0 [&_[data-slot=table-head]]:z-10 [&_[data-slot=table-head]]:bg-surf-panel [&_[data-slot=table-header]_tr]:border-b-0 [&_[data-slot=table-head]]:shadow-[inset_0_-1px_0_var(--line-strong)]";

function TableCard({
  title,
  sub,
  end,
  toolbar,
  footer,
  fill = false,
  className,
  children,
  ...props
}: TableCardProps) {
  const Title = React.useContext(ZoneTitleTag);
  return (
    <section
      data-slot="table-card"
      className={cn(
        "flex min-w-0 flex-col overflow-clip rounded-zone border border-line bg-surf-panel text-fg",
        edgeCells,
        fill ? filling : "flex-none",
        className,
      )}
      {...props}
    >
      {title || end ? (
        <div
          data-slot="table-card-header"
          className={cn(
            "flex flex-none justify-between gap-2.5 border-b border-line px-3.5 py-3",
            sub ? "items-start" : "items-center",
          )}
        >
          <div className="grid gap-0.5">
            {title ? <Title className="m-0 text-body font-semibold text-fg">{title}</Title> : null}
            {sub ? <p className="m-0 text-body-sm text-fg-dim">{sub}</p> : null}
          </div>
          {end}
        </div>
      ) : null}
      {toolbar ? (
        <div
          data-slot="table-card-toolbar"
          className="flex flex-none flex-wrap items-center gap-2 border-b border-line px-3.5 py-2.5"
        >
          {toolbar}
        </div>
      ) : null}
      {children}
      {footer ? (
        <div
          data-slot="table-card-footer"
          className="flex flex-none flex-wrap items-center justify-between gap-2 border-t border-line px-3.5 py-2 text-caption text-fg-dim"
        >
          {footer}
        </div>
      ) : null}
    </section>
  );
}

export type { TableCardProps };
export { TableCard };
