import { useLingui } from "@lingui/react/macro";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { createContext, useContext } from "react";

export type ShellSidebar = { folded: boolean; open: boolean; toggle: () => void };

export const ShellSidebarContext = createContext<ShellSidebar>({
  folded: false,
  open: true,
  toggle: () => undefined,
});

export const useShellSidebar = () => useContext(ShellSidebarContext);

export function SidebarToggle() {
  const { t } = useLingui();

  const sidebar = useShellSidebar();
  if (!sidebar.folded) return null;
  const label = sidebar.open ? t`Hide the sidebar` : t`Show the sidebar`;
  return (
    <IconButton
      icon="panel"
      label={label}
      size="sm"
      aria-pressed={sidebar.open}
      onClick={sidebar.toggle}
    />
  );
}
