import { useLingui } from "@lingui/react/macro";
import {
  type Me,
  useGetMe,
  useGetMyHome,
  useListMyAdjudications,
  useListMyReviewTasks,
  useListProjects,
} from "@parfocal/api-client";
import { AppShell, Sidebar, type SidebarSection, TopBar } from "@parfocal/ui/components/app-shell";
import { IconButton } from "@parfocal/ui/components/icon-button";
import type { PersonInfo } from "@parfocal/ui/components/person";
import { personFromProfile } from "@parfocal/ui/lib/avatar-colours";
import { useLocation, useMatches, useParams } from "@tanstack/react-router";
import { type ReactNode, Suspense, useEffect } from "react";
import { canOpenAdmin } from "../screens/admin/admin-access.ts";
import { openAdjudications } from "../screens/my-work/to-review-rows.ts";
import { projectColour } from "../screens/palette.ts";
import { okData } from "../screens/placeholder.tsx";
import { useChangeableProjects } from "../screens/use-changeable-projects.ts";
import { AccountMenu } from "./account-menu.tsx";
import { ConnectionBanner } from "./connection-banner.tsx";
import { destinations } from "./destinations.ts";
import { JobsTrayProvider } from "./jobs-tray.tsx";
import { lazyPart } from "./lazy-part.ts";
import { MaintenanceBanner } from "./maintenance-banner.tsx";
import { useOverlay } from "./overlays.ts";
import { canCreateProjects, mayChangeProjects, seesAiRuns } from "./project-creation.ts";
import { useRoutePending } from "./route-progress.tsx";
import { useGoTo, useRouterLink } from "./router-link.tsx";
import { foldedShellRouteIds } from "./shell-routes.ts";
import { shellStore, useShell } from "./shell-store.ts";
import { ShellSidebarContext } from "./sidebar-toggle.tsx";
import { narrowWindow, useMedia } from "./use-media.ts";
import { ShellWorkspaceSwitcher, workspaceBrand } from "./workspace-switcher.tsx";

const NewProjectDrawer = lazyPart(async () => ({
  default: (await import("../screens/project/drawers.tsx")).NewProjectDrawer,
}));

const Bell = lazyPart(async () => ({
  default: (await import("./bell.tsx")).Bell,
}));

const ShellJobs = lazyPart(async () => ({
  default: (await import("./shell-jobs.tsx")).ShellJobs,
}));

export function personOf(me: Me | undefined): PersonInfo {
  return personFromProfile(me ?? { display_name: "", initials: "", avatar_colour: 0 });
}

export function useToReviewCount(): number {
  const tasks = okData(useListMyReviewTasks().data) ?? [];
  const adjudications = openAdjudications(okData(useListMyAdjudications().data) ?? []);
  const active = tasks.filter(
    (task) => task.status === "in-review" || task.status === "not-started",
  );
  return active.length + adjudications.length;
}

function useActiveItem(): string | undefined {
  const params = useParams({ strict: false });
  const ids = useMatches({ select: (matches) => matches.map((match) => match.routeId as string) });
  if (ids.includes("/")) return "home";
  if (ids.includes("/my-work")) return "my-work";
  if (ids.includes("/team")) return "team";
  if (ids.includes("/ai-runs")) return "ai-runs";
  if (ids.includes("/search")) return "search";
  return params.projectId;
}

export function GlobalShell({ children }: { children: ReactNode }) {
  const { t } = useLingui();

  const me = okData(useGetMe().data);
  const projects = okData(useListProjects().data) ?? [];
  const homeProjects = okData(useGetMyHome().data)?.projects ?? [];
  const toReview = useToReviewCount();
  const overlay = useOverlay();
  const goTo = useGoTo();
  const renderLink = useRouterLink();
  const active = useActiveItem();
  const openProjectId = useParams({ strict: false }).projectId;
  const folded = useMatches({
    select: (matches) => matches.some((match) => foldedShellRouteIds.has(match.routeId)),
  });
  const navOpen = useShell((state) => state.navOpen);
  const newProjectOpen = useShell((state) => state.newProjectOpen);
  const closeNewProject = () => shellStore.setState({ newProjectOpen: false });
  const routePending = useRoutePending();
  const narrow = useMedia(narrowWindow);
  const pathname = useLocation({ select: (location) => location.pathname });
  const showSide = narrow || folded ? navOpen : true;
  const toggleSide = () => shellStore.setState({ navOpen: !navOpen });
  const closeSide = () => shellStore.setState({ navOpen: false });
  useEffect(() => {
    if (narrow && pathname !== "") shellStore.setState({ navOpen: false });
  }, [narrow, pathname]);
  useEffect(() => {
    if (!narrow || !navOpen) return;
    const leave = (event: KeyboardEvent) => {
      if (event.key === "Escape") shellStore.setState({ navOpen: false });
    };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [narrow, navOpen]);
  const sideLink = useRouterLink(narrow ? closeSide : undefined);
  const uploadTo = useChangeableProjects().pick(openProjectId);
  const slidesIn = (id: string) => homeProjects.find((project) => project.id === id)?.slides;
  const uploadHref =
    uploadTo === undefined ? destinations.newProject() : destinations.upload(uploadTo);
  const additions: SidebarSection["items"] = [
    ...(canCreateProjects(me)
      ? [
          {
            id: "new-project",
            href: destinations.newProject(),
            label: t`New project`,
            icon: "folder" as const,
          },
        ]
      : []),
    ...(mayChangeProjects(me)
      ? [{ id: "upload", href: uploadHref, label: t`Upload`, icon: "upload" as const }]
      : []),
  ];
  const sections: SidebarSection[] = [
    {
      items: [
        { id: "home", href: destinations.home(), label: t`Home`, icon: "home" },
        {
          id: "my-work",
          href: destinations.myWork(),
          label: t`My work`,
          icon: "slides",
          ...(toReview > 0 ? { count: toReview } : {}),
        },
        { id: "search", href: destinations.search(), label: t`Search`, icon: "search" },
        ...(narrow ? additions : []),
      ],
    },
    {
      title: t`Projects`,
      items: [
        ...projects.map((project) => {
          const slides = slidesIn(project.id);
          return {
            id: project.id,
            href: destinations.project(project.id),
            label: project.name,
            color: projectColour(project.colour),
            ...(slides === undefined ? {} : { count: slides }),
          };
        }),
      ],
    },
    {
      title: t`Workspace`,
      items: [
        { id: "team", href: destinations.team(), label: t`Team`, icon: "users" },
        ...(seesAiRuns(me, projects.length)
          ? [
              {
                id: "ai-runs",
                href: destinations.aiRuns(),
                label: t`AI runs`,
                icon: "flask" as const,
              },
            ]
          : []),
        ...(canOpenAdmin(me)
          ? [{ id: "admin", href: destinations.admin(), label: t`Admin`, icon: "sliders" as const }]
          : []),
      ],
    },
  ];
  const person = personOf(me);
  return (
    <JobsTrayProvider>
      <AppShell
        className="h-dvh"
        pending={routePending}
        top={
          <div>
            <TopBar
              menuSlot={
                narrow ? (
                  <IconButton
                    icon="panel"
                    label={navOpen ? t`Hide the sidebar` : t`Show the sidebar`}
                    size="sm"
                    aria-expanded={navOpen}
                    onClick={toggleSide}
                  />
                ) : null
              }
              user={person}
              workspace={workspaceBrand(me)}
              workspaceSlot={<ShellWorkspaceSwitcher me={me} />}
              homeHref={destinations.home()}
              renderLink={renderLink}
              jobsSlot={
                <Suspense fallback={<span aria-hidden="true" className="size-8" />}>
                  <ShellJobs />
                </Suspense>
              }
              onSearch={() => void overlay.set("palette")}
              onNewProject={() => void goTo(destinations.newProject())}
              newProject={!narrow && canCreateProjects(me)}
              onUpload={() => void goTo(uploadHref)}
              upload={!narrow && mayChangeProjects(me)}
              bellSlot={
                <Suspense fallback={<span aria-hidden="true" className="size-8" />}>
                  <Bell />
                </Suspense>
              }
              accountSlot={<AccountMenu me={me} person={person} />}
            />
            <ConnectionBanner />
            <MaintenanceBanner />
          </div>
        }
        onLeaveSide={narrow ? closeSide : undefined}
        side={
          showSide ? <Sidebar sections={sections} active={active} renderLink={sideLink} /> : null
        }
      >
        <ShellSidebarContext
          value={{
            folded: folded && !narrow,
            open: showSide,
            toggle: toggleSide,
          }}
        >
          {children}
        </ShellSidebarContext>
        {newProjectOpen ? (
          <Suspense fallback={null}>
            <NewProjectDrawer
              onClose={closeNewProject}
              onCreated={(created) => {
                closeNewProject();
                void goTo(destinations.upload(created.id));
              }}
            />
          </Suspense>
        ) : null}
      </AppShell>
    </JobsTrayProvider>
  );
}
