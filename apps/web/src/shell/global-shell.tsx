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
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { Loader } from "@parfocal/ui/components/loader";
import type { PersonInfo } from "@parfocal/ui/components/person";
import { useReturnFocus } from "@parfocal/ui/hooks/use-return-focus";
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
import { intentPart, lazyPart } from "./lazy-part.ts";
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

const drawer = intentPart(
  async () => (await import("../screens/project/drawers.tsx")).NewProjectDrawer,
);

function NewProjectFrame({ onClose }: { onClose: () => void }) {
  const { t } = useLingui();
  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 z-40 bg-[rgb(0_0_0/0.25)]" />
      <div
        role="dialog"
        aria-label={t`New project`}
        className="fixed top-0 right-0 bottom-0 z-41 flex w-[560px] max-w-full flex-col border-l border-line bg-surf-panel text-body-sm shadow-pop"
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <div className="flex flex-none items-center gap-2.5 border-b border-line px-6 py-4">
          <b className="min-w-0 truncate text-title-sm">{t`New project`}</b>
          <span className="min-w-0 truncate text-body-sm text-fg-dim">
            {t`Gets its number when created`}
          </span>
          <span className="flex-1" />
          <Button autoFocus size="icon" variant="ghost" aria-label={t`Close`} onClick={onClose}>
            <Icon name="close" />
          </Button>
        </div>
        <Loader label={t`Opening the form`} />
      </div>
    </>
  );
}

export function ShellNewProject() {
  return useShell((state) => state.newProjectOpen) ? <OpenNewProject /> : null;
}

function OpenNewProject() {
  const goTo = useGoTo();
  const Drawer = drawer.usePart(true);
  const close = () => shellStore.setState({ newProjectOpen: false });
  useReturnFocus();
  if (Drawer === undefined) return <NewProjectFrame onClose={close} />;
  return (
    <Drawer
      onClose={close}
      onCreated={(created) => {
        close();
        void goTo(destinations.upload(created.id));
      }}
    />
  );
}

export function personOf(me: Me | undefined): PersonInfo {
  return personFromProfile(me ?? { display_name: "", initials: "", avatar_colour: 0 });
}

const Bell = lazyPart(async () => ({
  default: (await import("./bell.tsx")).Bell,
}));

const ShellJobs = lazyPart(async () => ({
  default: (await import("./shell-jobs.tsx")).ShellJobs,
}));

export function useShellUploadHref(openProjectId: string | undefined) {
  const uploadTo = useChangeableProjects().pick(openProjectId);
  return uploadTo === undefined ? destinations.newProject() : destinations.upload(uploadTo);
}

export function ShellTopBar({
  menuSlot,
  narrow,
  openProjectId,
}: {
  menuSlot?: ReactNode;
  narrow: boolean;
  openProjectId?: string | undefined;
}) {
  const me = okData(useGetMe().data);
  const overlay = useOverlay();
  const goTo = useGoTo();
  const renderLink = useRouterLink();
  const uploadHref = useShellUploadHref(openProjectId);
  const person = personOf(me);
  return (
    <div>
      <TopBar
        menuSlot={menuSlot}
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
        onNewProjectIntent={drawer.preload}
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
  );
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
  const active = useActiveItem();
  const openProjectId = useParams({ strict: false }).projectId;
  const folded = useMatches({
    select: (matches) => matches.some((match) => foldedShellRouteIds.has(match.routeId)),
  });
  const navOpen = useShell((state) => state.navOpen);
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
  const uploadHref = useShellUploadHref(openProjectId);
  const slidesIn = (id: string) => homeProjects.find((project) => project.id === id)?.slides;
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
  return (
    <JobsTrayProvider>
      <AppShell
        className="h-dvh"
        pending={routePending}
        top={
          <ShellTopBar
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
            narrow={narrow}
            openProjectId={openProjectId}
          />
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
        <ShellNewProject />
      </AppShell>
    </JobsTrayProvider>
  );
}
