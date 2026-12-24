import { SkeletonLine } from "@parfocal/ui/components/skeleton";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";

function PageTitle({
  level = 1,
  className,
  ...props
}: React.ComponentProps<"h1"> & { level?: 1 | 2 }) {
  const Tag = level === 1 ? "h1" : "h2";
  return (
    <Tag
      data-slot="page-title"
      className={cn("m-0 text-page-title font-semibold tracking-[-0.01em] text-fg", className)}
      {...props}
    />
  );
}

function PageLead({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="page-lead"
      className={cn("m-0 text-body-sm leading-[1.45] text-fg-dim", className)}
      {...props}
    />
  );
}

type PageHeaderProps = Omit<React.ComponentProps<"header">, "title"> & {
  title: React.ReactNode;
  lead?: React.ReactNode;
  leadTestId?: string;
  leadPending?: boolean;
  start?: React.ReactNode;
  actions?: React.ReactNode;
};

function PageHeader({
  title,
  lead,
  leadTestId,
  leadPending = false,
  start,
  actions,
  className,
  ...props
}: PageHeaderProps) {
  return (
    <header
      data-slot="page-header"
      className={cn("flex flex-wrap items-start justify-between gap-4", className)}
      {...props}
    >
      <div className="grid min-w-0 gap-0.75">
        {start}
        <PageTitle>{title}</PageTitle>
        {leadPending ? (
          <SkeletonLine width="18rem" className="text-body-sm leading-[1.45]" />
        ) : lead ? (
          <PageLead data-testid={leadTestId}>{lead}</PageLead>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

function PageHeaderSkeleton() {
  return (
    <div data-slot="page-header-skeleton" className="grid gap-0.75">
      <SkeletonLine width="18rem" className="text-page-title" />
      <SkeletonLine width="12rem" className="text-body-sm leading-[1.45]" />
    </div>
  );
}

function SectionHeading({ className, ...props }: React.ComponentProps<"h2">) {
  return (
    <h2
      data-slot="section-heading"
      className={cn("m-0 text-caption font-semibold text-fg-dim", className)}
      {...props}
    />
  );
}

export {
  PageHeader,
  type PageHeaderProps,
  PageHeaderSkeleton,
  PageLead,
  PageTitle,
  SectionHeading,
};
