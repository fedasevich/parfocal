import { InlineState } from "@parfocal/ui/components/banner";
import { cn } from "@parfocal/ui/lib/utils";
import type { ReactNode } from "react";

export function CoachTip({
  n,
  children,
  className,
}: {
  n: number;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-zone bg-[#0369a1] px-3.5 py-3 text-body-sm leading-[1.45] text-white shadow-pop",
        className,
      )}
    >
      <b className="grid size-5.5 shrink-0 place-items-center rounded-full bg-white text-caption text-[#0369a1]">
        {n}
      </b>
      <span>{children}</span>
    </div>
  );
}

export function CanvasNotice({
  icon,
  title,
  actions,
  children,
}: {
  icon: "warn" | "smart" | "info";
  title: string;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="absolute top-4 left-1/2 z-30 w-[min(760px,calc(100%-2rem))] -translate-x-1/2">
      <InlineState
        icon={icon}
        title={title}
        action={<span className="flex gap-2">{actions}</span>}
        className="border-solid shadow-pop"
      >
        {children}
      </InlineState>
    </div>
  );
}
