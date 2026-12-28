import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useGetMe } from "@parfocal/api-client";
import { AppShell, Sidebar, type SidebarSection } from "@parfocal/ui/components/app-shell";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { type ReactNode, useState } from "react";
import { destinations } from "../../shell/destinations.ts";
import { ShellNewProject, ShellTopBar } from "../../shell/global-shell.tsx";
import { JobsTrayProvider } from "../../shell/jobs-tray.tsx";
import { useRouterLink } from "../../shell/router-link.tsx";
import { narrowWindow, useMedia } from "../../shell/use-media.ts";
import { workspaceBrand } from "../../shell/workspace-switcher.tsx";
import type { AdminSection } from "../onboarding/scenes.ts";
import { okData } from "../placeholder.tsx";

export const adminSectionList: {
  key: AdminSection;
  label: MessageDescriptor;
  icon: NonNullable<SidebarSection["items"][number]["icon"]>;
  sub: MessageDescriptor;
}[] = [
  { key: "overview", label: msg`Overview`, icon: "board", sub: msg`at a glance` },
  {
    key: "people",
    label: msg`People and roles`,
    icon: "users",
    sub: msg`Who can sign in and what each role can do`,
  },
  {
    key: "projects",
    label: msg`Projects`,
    icon: "folder",
    sub: msg`Every project in the workspace and the space it uses`,
  },
  {
    key: "models",
    label: msg`AI models`,
    icon: "smart",
    sub: msg`Parfocal's models are always here. Connect your lab's own models next to them`,
  },
  {
    key: "templates",
    label: msg`Report templates`,
    icon: "file",
    sub: msg`Study templates build the evaluation report from blocks and fill in a new review task`,
  },
  {
    key: "storage",
    label: msg`Storage and sources`,
    icon: "database",
    sub: msg`Space used, and the servers slides are read from`,
  },
  {
    key: "api",
    label: msg`API and webhooks`,
    icon: "link",
    sub: msg`Tokens and webhooks for pipelines`,
  },
  {
    key: "audit",
    label: msg`Audit log`,
    icon: "list",
    sub: msg`Who did what and when. Nobody can change it, people with admin rights included`,
  },
  {
    key: "security",
    label: msg`Security`,
    icon: "shield",
    sub: msg`Sign-in, sessions and where data is kept`,
  },
  {
    key: "settings",
    label: msg`Workspace settings`,
    icon: "sliders",
    sub: msg`Lock times, model tiers, what new work starts with and announcements`,
  },
];

export const adminHref = (section: AdminSection) => `/admin?section=${section}`;

export function AdminShell({
  section,
  folded,
  children,
}: {
  section: AdminSection;
  folded?: boolean;
  children: ReactNode;
}) {
  const { t } = useLingui();

  const me = okData(useGetMe().data);
  const narrow = useMedia(narrowWindow);
  const [opened, setOpened] = useState(false);
  const closeSide = () => setOpened(false);
  const sideLink = useRouterLink(narrow ? closeSide : undefined);
  const workspace = workspaceBrand(me);
  const sections: SidebarSection[] = [
    {
      items: [{ id: "back", href: destinations.home(), label: t`Back to Parfocal`, icon: "back" }],
    },
    {
      title: workspace ? t`Admin · ${workspace.name}` : t`Admin`,
      items: adminSectionList.map((item) => ({
        id: item.key,
        href: adminHref(item.key),
        label: t(item.label),
        icon: item.icon,
      })),
    },
  ];
  return (
    <JobsTrayProvider>
      <AppShell
        className="h-dvh"
        top={
          <ShellTopBar
            narrow={narrow}
            menuSlot={
              narrow && !folded ? (
                <IconButton
                  icon="panel"
                  label={opened ? t`Hide the sidebar` : t`Show the sidebar`}
                  size="sm"
                  aria-expanded={opened}
                  onClick={() => setOpened(!opened)}
                />
              ) : null
            }
          />
        }
        onLeaveSide={narrow ? closeSide : undefined}
        side={
          folded || (narrow && !opened) ? null : (
            <Sidebar
              data-tour="admin-sections"
              aria-label={t`Admin sections`}
              sections={sections}
              active={section}
              renderLink={sideLink}
              className="w-auto"
            />
          )
        }
      >
        {children}
        <ShellNewProject />
      </AppShell>
    </JobsTrayProvider>
  );
}
