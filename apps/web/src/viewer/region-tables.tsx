import { Button } from "@parfocal/ui/components/button";
import { createContext, type ReactNode, useMemo, useState } from "react";

type OpenTable = { readonly open: string | null; readonly toggle: (setId: string) => void };

export const RegionTables = createContext<OpenTable | null>(null);

export function RegionTableScope({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const tables = useMemo(
    () => ({ open, toggle: (id: string) => setOpen((now) => (now === id ? null : id)) }),
    [open],
  );
  return <RegionTables value={tables}>{children}</RegionTables>;
}

export function TableToggle({
  open,
  onToggle,
  children,
  ...props
}: {
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <Button
      size="sm"
      variant={open ? "selected" : "secondary"}
      aria-pressed={open}
      onClick={onToggle}
      {...props}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinejoin="round"
      >
        <path d="M3.5 6.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM3.5 9.5h17M9.5 9.5v10" />
      </svg>
      {children}
    </Button>
  );
}
