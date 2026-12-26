import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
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
      <Icon name="table" />
      {children}
    </Button>
  );
}
