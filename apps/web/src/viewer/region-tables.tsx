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
