import { Zone } from "@parfocal/ui/components/zone";
import type { ReactNode } from "react";

export function SideCard({
  title,
  end,
  children,
}: {
  title: string;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Zone aria-label={title} title={title} end={end}>
      {children}
    </Zone>
  );
}

export function DotRow({
  colour,
  title,
  sub,
  onClick,
}: {
  colour: string;
  title: string;
  sub: string;
  onClick?: () => void;
}) {
  const body = (
    <>
      <i aria-hidden="true" className="mt-1.5 size-2 rounded-full" style={{ background: colour }} />
      <span className="text-left">
        <span className="text-fg">{title}</span>
        <small className="mt-0.5 block text-caption text-fg-faint">{sub}</small>
      </span>
    </>
  );
  const layout = "grid grid-cols-[8px_minmax(0,1fr)] items-start gap-3 text-body-sm";
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={`${layout} cursor-pointer border-0 bg-transparent p-0`}
    >
      {body}
    </button>
  ) : (
    <div className={layout}>{body}</div>
  );
}
