import { Trans, useLingui } from "@lingui/react/macro";
import {
  ApiError,
  useGetProject,
  useGetProjectOverview,
  useListFolders,
  useListProjectResultSets,
  useListReviewTasks,
} from "@parfocal/api-client";
import { Banner } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { DropOverlay } from "@parfocal/ui/components/drop-overlay";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { Icon } from "@parfocal/ui/components/icon";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { PageTitle } from "@parfocal/ui/components/page-header";
import { AvatarStack } from "@parfocal/ui/components/person";
import { Skeleton, SkeletonLine } from "@parfocal/ui/components/skeleton";
import { SkeletonTableRows, SkeletonZones } from "@parfocal/ui/components/skeleton-layouts";
import { Table, TableBody } from "@parfocal/ui/components/table";
import { TableCard } from "@parfocal/ui/components/table-card";
import { TabCount, Tabs, TabsList, TabsTrigger } from "@parfocal/ui/components/tabs";
import { cn } from "@parfocal/ui/lib/utils";
import { Link, useNavigate } from "@tanstack/react-router";
import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { useEverySlide } from "../../every-slide.ts";
import { useFormat } from "../../format.ts";
import { justAskedMs } from "../../session/ask-ahead.ts";
import { lazyPart } from "../../shell/lazy-part.ts";
import { usePageTitleDetail } from "../../shell/page-title.ts";
import { readDropped } from "../../upload/drop.ts";
import { dropStore } from "../../upload/drop-store.ts";
import {
  useCanRunModels,
  useCanStartTask,
  useReadsWholeProject,
} from "../../viewer/start-task-with-slide.tsx";
import { ownsOpenProject } from "../../viewer/viewer-access.ts";
import { markTried } from "../home/getting-started.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { NewFolderDialog } from "./drawers.tsx";
import { automaticImportsId } from "./model.ts";
import { usePeople } from "./people.ts";
import { ProjectNoAccess } from "./project-no-access.tsx";
import { reviewedShare, reviewedShareText } from "./reviewed-share.ts";
import { useScreenToast } from "./screen-toast.tsx";
import { SlidesTab } from "./slides-tab.tsx";
import { TasksTab } from "./tasks-tab.tsx";

const WaitingImport = lazy(async () => ({
  default: (await import("./waiting-import.tsx")).WaitingImport,
}));

export type ProjectTab = "slides" | "tasks" | "settings";

export type ProjectView = {
  tab: ProjectTab;
  open?: string | undefined;
  folder?: string | undefined;
  importFailed?: boolean | undefined;
  addClass?: boolean | undefined;
  addPerson?: string | undefined;
  movedFrom?: string | undefined;
};

const isNotFound = (error: unknown) => error instanceof ApiError && error.kind === "not-found";

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

const settingsTab = () => import("./settings-tab.tsx");
const fetchSettings = () => void settingsTab().catch(() => {});
const SettingsTab = lazyPart(async () => ({ default: (await settingsTab()).SettingsTab }));

export function ProjectPage({
  projectId,
  view,
  overlay,
}: {
  projectId: string;
  view: ProjectView;
  overlay?: ReactNode;
}) {
  const { t } = useLingui();

  const projectQuery = useGetProject(projectId);
  const project = okData(projectQuery.data);
  usePageTitleDetail(project?.name);
  const isSample = project?.sample === true;
  useEffect(() => {
    if (isSample) markTried("open-sample");
  }, [isSample]);
  const format = useFormat();
  const wholeProject = useReadsWholeProject(projectId);
  const overview = okData(
    useGetProjectOverview(projectId, {
      query: { staleTime: justAskedMs, enabled: wholeProject },
    }).data,
  );
  const share = overview ? reviewedShare(overview) : null;
  const tasksQuery = useListReviewTasks(projectId);
  const tasks = okData(tasksQuery.data) ?? [];
  const slidesFirst = { query: { enabled: view.tab === "slides" } };
  useEverySlide({ project_id: projectId }, slidesFirst.query);
  useListFolders(projectId, slidesFirst);
  useListProjectResultSets(projectId, slidesFirst);
  const people = usePeople();
  const mayStart = useCanStartTask(projectId, false);
  const mayRun = useCanRunModels(projectId);
  const navigate = useNavigate();
  const toast = useScreenToast();
  const movedFrom = view.movedFrom;
  const showToast = useRef(toast.show);
  showToast.current = toast.show;
  useEffect(() => {
    if (movedFrom === undefined) return;
    const names: Record<string, string> = {
      results: t`Results`,
      report: t`Report`,
      people: t`People`,
    };
    const where = view.tab === "settings" ? t`Settings` : t`Slides`;
    showToast.current(t`The ${names[movedFrom] ?? movedFrom} tab moved to ${where}.`);
  }, [movedFrom, view.tab, t]);
  const [bannerShut, setBannerShut] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [newFolder, setNewFolder] = useState(false);
  const failure = view.importFailed && !bannerShut ? overview?.import_failure : null;
  const goTab = (tab: ProjectTab) =>
    void navigate({ to: "/projects/$projectId", params: { projectId }, search: { tab } });

  if (project === undefined && isNotFound(projectQuery.error)) {
    return <ProjectNoAccess projectId={projectId} />;
  }

  if (failedToLoad(projectQuery)) {
    return (
      <main className="flex min-h-0 min-w-0 flex-1 flex-col p-8">
        <LoadFailed title={<Trans>The project could not load</Trans>} queries={[projectQuery]} />
      </main>
    );
  }

  if (project === undefined) {
    return (
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-(--page) text-fg">
        <div className="flex min-h-0 flex-1 flex-col pt-5.5 pr-8 pb-4.5 pl-7">
          <header className="flex flex-none flex-wrap items-start justify-between gap-x-6 gap-y-3 pt-0.5 pb-5.5">
            <div aria-hidden="true" className="grid min-w-64 flex-1 basis-80 gap-2">
              <SkeletonLine width="20rem" className="text-page-title" />
              <SkeletonLine width="14rem" className="text-body-sm" />
            </div>
            <div aria-hidden="true" className="flex flex-none items-center gap-2">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-8 w-28" />
              <Skeleton className="h-8 w-40" />
            </div>
          </header>
          <Tabs value="slides">
            <TabsList variant="page">
              <TabsTrigger value="slides" disabled>
                <Trans>Slides</Trans>
              </TabsTrigger>
              <TabsTrigger value="tasks" disabled>
                <Trans>Review tasks</Trans>
              </TabsTrigger>
              <TabsTrigger value="settings" disabled>
                <Trans>Settings</Trans>
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex min-h-0 flex-1 flex-col pt-5">
            <TableCard
              fill
              toolbar={
                <span aria-hidden="true" className="flex items-center gap-2">
                  <Skeleton className="h-7 w-64" />
                  <Skeleton className="h-7 w-32" />
                  <Skeleton className="h-7 w-28" />
                </span>
              }
            >
              <Table>
                <TableBody>
                  <SkeletonTableRows label={t`Loading the project`} rows={8} columns={4} />
                </TableBody>
              </Table>
            </TableCard>
          </div>
        </div>
      </main>
    );
  }

  const members =
    people.members.length > 0 ? project.members.map((member) => people.byId(member.user_id)) : [];
  const mayChange = ownsOpenProject(project);
  return (
    <main
      data-testid="project-page"
      className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-(--page) text-fg"
      onDragOver={(event) => {
        if (!mayChange || !Array.from(event.dataTransfer.types).includes("Files")) return;
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={(event) => {
        if (!mayChange || !Array.from(event.dataTransfer.types).includes("Files")) return;
        event.preventDefault();
        setDragOver(false);
        void readDropped(event.dataTransfer).then((items) => {
          if (items.length === 0) return;
          dropStore.add(projectId, items);
          void navigate({
            to: "/projects/$projectId/upload",
            params: { projectId },
            search: { scene: "files", flow: "live" },
          });
        });
      }}
    >
      {failure ? (
        <Banner
          tone="bad"
          icon="x-circle"
          actions={
            <>
              <Button
                size="sm"
                nativeButton={false}
                render={
                  <Link
                    to="/projects/$projectId/upload"
                    params={{ projectId }}
                    search={{ scene: "check" }}
                  />
                }
              >
                <Trans>See the fix</Trans>
              </Button>
              <IconButton
                icon="close"
                label={t`Dismiss. The message stays in the bell`}
                size="sm"
                onClick={() => setBannerShut(true)}
              />
            </>
          }
        >
          <Trans>
            <b>{failure.file} was not imported.</b> All {failure.objects} objects fall outside slide{" "}
            {failure.slide_label}
          </Trans>
          , <Trans>{failure.reason}. Nothing was changed.</Trans>
        </Banner>
      ) : null}
      {!view.importFailed && mayChange && overview?.import_failure ? (
        <Suspense fallback={null}>
          <WaitingImport
            key={overview.import_failure.upload_id}
            file={overview.import_failure}
            projectId={projectId}
          />
        </Suspense>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col pt-5.5 pr-8 pb-4.5 pl-7">
        <header className="flex flex-none flex-wrap items-start justify-between gap-x-6 gap-y-3 pt-0.5 pb-5.5">
          <div className="grid min-w-64 flex-1 basis-80 gap-2">
            <div className="flex min-w-0 items-center gap-3.5">
              <PageTitle level={2} className="truncate">
                {project.name}
              </PageTitle>
              <AvatarStack people={members} max={4} size={26} />
            </div>
            <p className="m-0 flex flex-wrap text-body-sm text-fg-dim [&>span+span]:before:mx-2 [&>span+span]:before:text-fg-faint [&>span+span]:before:content-['·']">
              <span className="font-mono">{project.code}</span>
              {overview && overview.folders > 0 ? (
                <span>{plural(overview.folders, "folder")}</span>
              ) : null}
              {overview ? <span>{plural(overview.slides, "slide")}</span> : null}
              {overview ? <span>{plural(overview.result_sets, "result set")}</span> : null}
              {overview ? (
                <span>
                  <Trans>{format.integer(overview.objects)} objects with an ID</Trans>
                </span>
              ) : null}
              {share ? (
                <span data-testid="project-reviewed-share">{reviewedShareText(share)}</span>
              ) : null}
            </p>
          </div>
          <div className="flex flex-none flex-wrap items-center gap-2 max-md:flex-initial">
            {mayChange ? (
              <>
                <Button
                  nativeButton={false}
                  data-tour="project-upload"
                  render={<Link to="/projects/$projectId/upload" params={{ projectId }} />}
                >
                  <Icon name="upload" />
                  <Trans>Upload</Trans>
                </Button>
                <Button
                  variant="primary"
                  data-testid="new-folder"
                  onClick={() => setNewFolder(true)}
                >
                  <Icon name="folder" />
                  <Trans>New folder</Trans>
                </Button>
              </>
            ) : null}
            {mayStart ? (
              <Button
                nativeButton={false}
                data-tour="project-new-task"
                render={<Link to="/projects/$projectId/tasks/new" params={{ projectId }} />}
              >
                <Icon name="users" />
                <Trans>New review task</Trans>
              </Button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <IconButton
                    icon="more"
                    label={t`More project actions`}
                    variant="secondary"
                    title={t`More`}
                  />
                }
              />
              <DropdownMenuContent align="end" className="w-65">
                {mayRun ? (
                  <DropdownMenuItem
                    onClick={() =>
                      void navigate({
                        to: "/projects/$projectId/run-model",
                        params: { projectId },
                      })
                    }
                  >
                    <Icon name="smart" />
                    <Trans>Run a model</Trans>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  onClick={() =>
                    void navigate({
                      to: "/projects/$projectId",
                      params: { projectId },
                      search: { tab: "settings" },
                      hash: automaticImportsId,
                    })
                  }
                >
                  <Icon name="link" />
                  <Trans>Automatic imports</Trans>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => goTab("settings")}>
                  <Icon name="gear" />
                  <Trans>Project settings</Trans>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <Tabs value={view.tab} onValueChange={(value) => goTab(value as ProjectTab)}>
          <TabsList variant="page" data-tour="project-tabs">
            <TabsTrigger value="slides">
              <Trans>Slides</Trans>
              {overview ? <TabCount>{overview.slides}</TabCount> : null}
            </TabsTrigger>
            <TabsTrigger value="tasks">
              <Trans>Review tasks</Trans>
              {failedToLoad(tasksQuery) ? null : <TabCount>{tasks.length}</TabCount>}
            </TabsTrigger>
            <TabsTrigger value="settings" onPointerEnter={fetchSettings} onFocus={fetchSettings}>
              <Trans>Settings</Trans>
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col gap-3.5 pt-5",
            view.tab === "settings" ? "overflow-auto" : "overflow-hidden",
          )}
        >
          {view.tab === "slides" ? (
            <SlidesTab project={project} open={view.open} folder={view.folder} toast={toast.show} />
          ) : view.tab === "tasks" && failedToLoad(tasksQuery) ? (
            <LoadFailed title={<Trans>Review tasks could not load</Trans>} queries={[tasksQuery]} />
          ) : view.tab === "tasks" ? (
            <TasksTab
              project={project}
              tasks={tasks}
              loading={tasksQuery.isPending}
              toast={toast.show}
            />
          ) : (
            <Suspense fallback={<SkeletonZones label={t`Loading the settings`} />}>
              <SettingsTab
                project={project}
                addClass={view.addClass ?? false}
                addPerson={view.addPerson}
                toast={toast.show}
              />
            </Suspense>
          )}
        </div>
      </div>
      {overlay}
      {newFolder && project ? (
        <NewFolderDialog project={project} onClose={() => setNewFolder(false)} />
      ) : null}
      {dragOver ? (
        <DropOverlay
          projectCode={project.code}
          onDrop={() => void navigate({ to: "/projects/$projectId/upload", params: { projectId } })}
        />
      ) : null}
      {toast.node}
    </main>
  );
}
