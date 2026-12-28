import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetProjectOverviewQueryKey,
  getListFoldersQueryKey,
  type getProjectOverviewResponse,
  type Project,
  type ProjectOverview,
  type ResultSet,
  type SlideRow as SlideRowData,
  useGetProjectOverview,
  useListProjectResultSets,
  useListProjectSlides,
  useListSlideResultSets,
  useOrderFolders,
  useSetFolderStart,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Checkbox } from "@parfocal/ui/components/checkbox";
import { FilterChip as FilterPicker } from "@parfocal/ui/components/filter-chip";
import { Icon } from "@parfocal/ui/components/icon";
import { Person, type PersonSubTone } from "@parfocal/ui/components/person";
import { SearchField } from "@parfocal/ui/components/search-field";
import { SkeletonTableRows } from "@parfocal/ui/components/skeleton-layouts";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { TableCard } from "@parfocal/ui/components/table-card";
import { CategoryTag, FilterChip, ResultSetTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { cn } from "@parfocal/ui/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Fragment, type ReactNode, useRef, useState } from "react";
import { useEverySlide } from "../../every-slide.ts";
import { useFormat } from "../../format.ts";
import { SlideViewers, useProjectViewers } from "../../presence/viewing-now.tsx";
import { ResultSetDownloadMenu } from "../../results/result-set-download.tsx";
import { type SlideLinkTarget, slideLink } from "../../shell/slide-link.ts";
import {
  useCanRunModels,
  useCanStartTask,
  useReadsWholeProject,
} from "../../viewer/start-task-with-slide.tsx";
import { ownsOpenProject } from "../../viewer/viewer-access.ts";
import { dotJoin } from "../format.ts";
import { failureText as runFailureText } from "../jobs/model.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { ReviewedThumb } from "../reviewed-mark.tsx";
import { compareTarget, folderSlidesOf } from "./compare-setup.ts";
import { CompareSetupDialog } from "./compare-setup-dialog.tsx";
import { DeletedSlidesButton, DeletedSlidesDialog } from "./deleted-slides-dialog.tsx";
import { FolderDeleteDialog } from "./folder-delete-dialog.tsx";
import { FolderDropRow } from "./folder-drop-row.tsx";
import { moveFolderTo, stepFolderOrder } from "./folder-order-model.ts";
import { FolderRenameDialog } from "./folder-rename-dialog.tsx";
import { FolderRowMenu } from "./folder-row-menu.tsx";
import { FolderSlidesEditor } from "./folder-slides-editor.tsx";
import { failureText } from "./new-forms-model.ts";
import { usePeople } from "./people.ts";
import { ResultSetDeleteDialog } from "./result-set-delete-dialog.tsx";
import { ResultSetEditDialog } from "./result-set-edit-dialog.tsx";
import { summaryOf } from "./result-set-summary.ts";
import { SlideDeleteDialog } from "./slide-delete-dialog.tsx";
import { useSlideDraggable } from "./slide-drag.ts";
import { SlideEditDialog } from "./slide-edit-dialog.tsx";
import {
  isFiltering,
  matchesFilters,
  noFilters,
  noMatchOf,
  resultSetChoices,
  type SlideFilters,
} from "./slide-filter-model.ts";
import { type SlideToast, useSlideMove } from "./slide-move-action.ts";
import { SlideMoveDialog } from "./slide-move-dialog.tsx";
import { canDrop, dragReason } from "./slide-move-model.ts";
import { SlideProjectMoveDialog } from "./slide-project-move-dialog.tsx";
import { reviewersOf } from "./slide-reviews.ts";
import { SlideRowMenu } from "./slide-row-menu.tsx";
import { FolderSlidesEmpty, ProjectSlidesEmpty, SlidesNoMatch } from "./slides-empty.tsx";

type SlideFolder = { id: string; name: string };

type ProjectSlide = SlideRowData & {
  file: string;
  stain: string;
  remote: string | null;
  folder: SlideFolder | null;
};

type Group = {
  folder: SlideFolder | null;
  startsCollapsed: boolean;
  label: ReactNode;
  sub: string;
  count: number;
  slides: ProjectSlide[];
};

const reviewLook: Record<string, { text: string; tone: PersonSubTone }> = {
  submitted: { text: "submitted", tone: "ok" },
  "in-review": { text: "in review", tone: "accent" },
  assigned: { text: "assigned", tone: "faint" },
};

const withVersion = (name: string, version: string | null) =>
  version ? `${name} ${version}` : name;

const setName = (set: Pick<ResultSet, "name" | "model_version">) =>
  withVersion(set.name.split(" ")[0] ?? set.name, set.model_version);

const checkHit = "-m-1 flex min-h-6 min-w-6 flex-none cursor-pointer items-center justify-center";

const slideTitle = (slide: ProjectSlide) => `${slide.label} · ${slide.stain}`;

const headRow = "[&>th]:sticky [&>th]:top-0 [&>th]:z-1 [&>th]:bg-surf-panel";
const headCell = "px-4 py-(--density-head-y)";

export function useProjectSlides(projectId: string): ProjectSlide[] {
  return useProjectSlideRows(projectId).slides;
}

function useProjectSlideRows(projectId: string) {
  const listed = useEverySlide({ project_id: projectId });
  const whole = useReadsWholeProject(projectId);
  const overviewQuery = useGetProjectOverview(projectId, { query: { enabled: whole } });
  const placedQuery = useListProjectSlides(projectId);
  const rows = listed.slides ?? [];
  const files = okData(overviewQuery.data)?.slide_files ?? [];
  const placed = okData(placedQuery.data) ?? [];
  const slides = rows.map((row) => {
    const file = files.find((item) => item.slide_id === row.id);
    return {
      ...row,
      file: file?.file ?? row.label,
      stain: file?.stain ?? "H&E",
      remote: file?.remote ?? null,
      folder: placed.find((item) => item.id === row.id)?.folder ?? null,
    };
  });
  const queries = whole ? [listed.query, overviewQuery, placedQuery] : [listed.query, placedQuery];
  return {
    slides,
    queries,
    complete: listed.complete,
    loading: queries.some((query) => query.isPending),
  };
}

const groupKey = (group: Pick<Group, "folder">) => group.folder?.id ?? "";

function foldersOf(slides: ProjectSlide[]): ProjectOverview["folder_groups"] {
  const folders = new Map(
    slides.flatMap(({ folder }) => (folder === null ? [] : [[folder.id, folder.name] as const])),
  );
  return [...folders].map(([id, name]) => ({
    id,
    name,
    slide_count: slides.filter((slide) => slide.folder?.id === id).length,
    starts_collapsed: false,
  }));
}

function groupSlides(slides: ProjectSlide[], overview: ProjectOverview | undefined): Group[] {
  const known = overview?.folder_groups ?? foldersOf(slides);
  const groups: Group[] = known.map((item) => ({
    folder: { id: item.id, name: item.name },
    startsCollapsed: item.starts_collapsed,
    label: (
      <>
        <Trans>
          Folder <span className="font-mono">{item.name}</span>
        </Trans>
      </>
    ),
    sub: t`${item.slide_count} slide${item.slide_count === 1 ? "" : "s"}`,
    count: item.slide_count,
    slides: slides.filter((slide) => slide.folder?.id === item.id),
  }));
  const outside = slides.filter((slide) => slide.folder === null);
  if (outside.length > 0) {
    groups.push({
      folder: null,
      startsCollapsed: false,
      label: t`Outside any folder`,
      sub: t`${outside.length} slide${outside.length === 1 ? "" : "s"}`,
      count: outside.length,
      slides: outside,
    });
  }
  return groups;
}

function useKeptSelection(projectId: string): [string[], (ids: string[]) => void] {
  const key = `parfocal.slide-selection.${projectId}`;
  const [selected, setSelected] = useState<string[]>(() => {
    try {
      const kept: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? "[]");
      return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : [];
    } catch {
      return [];
    }
  });
  const keep = (ids: string[]) => {
    setSelected(ids);
    try {
      window.sessionStorage.setItem(key, JSON.stringify(ids));
    } catch {
      return;
    }
  };
  return [selected, keep];
}

export function SlidesTab({
  project,
  open,
  folder,
  toast,
}: {
  project: Project;
  open: string | undefined;
  folder?: string | undefined;
  toast: SlideToast;
}) {
  const { t } = useLingui();

  const { slides, loading, complete, queries: slideQueries } = useProjectSlideRows(project.id);
  const viewersOf = useProjectViewers(project.id);
  const wholeProject = useReadsWholeProject(project.id);
  const overview = okData(
    useGetProjectOverview(project.id, { query: { enabled: wholeProject } }).data,
  );
  const sets = okData(useListProjectResultSets(project.id).data) ?? [];
  const queryClient = useQueryClient();
  const orderFolders = useOrderFolders();
  const setFolderStart = useSetFolderStart();
  const navigate = useNavigate();
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<SlideFolder | undefined>();
  const [renaming, setRenaming] = useState<SlideFolder | undefined>();
  const [deleting, setDeleting] = useState<(SlideFolder & { slideCount: number }) | undefined>();
  const [editingSlide, setEditingSlide] = useState<ProjectSlide | undefined>();
  const [moving, setMoving] = useState<ProjectSlide | undefined>();
  const [deletingSlides, setDeletingSlides] = useState<ProjectSlide[] | undefined>();
  const [showDeleted, setShowDeleted] = useState(false);
  const [movingSlides, setMovingSlides] = useState<ProjectSlide[] | undefined>();
  const owner = ownsOpenProject(project);
  const folderSlideCount = (folderId: string) =>
    overview?.folder_groups.find((item) => item.id === folderId)?.slide_count ??
    slides.filter((slide) => slide.folder?.id === folderId).length;
  const move = useSlideMove(toast);
  const [dragged, setDragged] = useState<ProjectSlide | undefined>();
  const [over, setOver] = useState<string | undefined>();
  const [draggedFolder, setDraggedFolder] = useState<string | undefined>();
  const [folderOver, setFolderOver] = useState<string | undefined>();
  const folderIds = (overview?.folder_groups ?? []).map((item) => item.id);
  const saveFolderOrder = (nextIds: string[] | null) => {
    if (nextIds === null) return;
    const overviewKey = getGetProjectOverviewQueryKey(project.id);
    const previous = queryClient.getQueryData<getProjectOverviewResponse>(overviewKey);
    queryClient.setQueryData<getProjectOverviewResponse>(overviewKey, (current) => {
      if (current?.status !== 200) return current;
      const byId = new Map(current.data.folder_groups.map((item) => [item.id, item]));
      const reordered = nextIds
        .map((id) => byId.get(id))
        .filter((item): item is ProjectOverview["folder_groups"][number] => item !== undefined);
      return { ...current, data: { ...current.data, folder_groups: reordered } };
    });
    orderFolders.mutate(
      { projectId: project.id, data: { folder_ids: nextIds } },
      {
        onSuccess: (response) => {
          if (response.status !== 200) {
            if (previous !== undefined) queryClient.setQueryData(overviewKey, previous);
            toast(t`The folders changed. Reload the page and drag again.`);
            return;
          }
          void queryClient.invalidateQueries({ queryKey: overviewKey });
          void queryClient.invalidateQueries({ queryKey: getListFoldersQueryKey(project.id) });
        },
        onError: (error) => {
          if (previous !== undefined) queryClient.setQueryData(overviewKey, previous);
          toast(failureText(error).failure);
        },
      },
    );
  };
  const saveFolderStart = (folderId: string, startsCollapsed: boolean) => {
    const overviewKey = getGetProjectOverviewQueryKey(project.id);
    const previous = queryClient.getQueryData<getProjectOverviewResponse>(overviewKey);
    setShut((current) => {
      const next = { ...current };
      delete next[folderId];
      return next;
    });
    queryClient.setQueryData<getProjectOverviewResponse>(overviewKey, (current) => {
      if (current?.status !== 200) return current;
      return {
        ...current,
        data: {
          ...current.data,
          folder_groups: current.data.folder_groups.map((item) =>
            item.id === folderId ? { ...item, starts_collapsed: startsCollapsed } : item,
          ),
        },
      };
    });
    setFolderStart.mutate(
      { projectId: project.id, folderId, data: { starts_collapsed: startsCollapsed } },
      {
        onSuccess: (response) => {
          if (response.status !== 200) {
            if (previous !== undefined) queryClient.setQueryData(overviewKey, previous);
            toast(t`The folder setting was not saved. Try again.`);
            return;
          }
          void queryClient.invalidateQueries({ queryKey: overviewKey });
        },
        onError: (error) => {
          if (previous !== undefined) queryClient.setQueryData(overviewKey, previous);
          toast(failureText(error).failure);
        },
      },
    );
  };
  const takes = (group: Group) =>
    dragged !== undefined && canDrop(dragged.folder?.id ?? null, group.folder?.id ?? null);
  const endDrag = () => {
    setDragged(undefined);
    setOver(undefined);
  };
  const endFolderDrag = () => {
    setDraggedFolder(undefined);
    setFolderOver(undefined);
  };
  const dropOn = (group: Group) => {
    const slide = dragged;
    endDrag();
    if (slide === undefined || !takes(group)) return;
    const target = group.folder;
    void move(
      {
        id: slide.id,
        title: slideTitle(slide),
        fromFolderId: slide.folder?.id ?? null,
        fromName: slide.folder?.name ?? null,
      },
      { folderId: target?.id ?? null, name: target?.name ?? null },
      dragReason(target?.name ?? null),
    ).catch((error: unknown) => toast(failureText(error).failure));
  };
  const [filters, setFilters] = useState<SlideFilters>(noFilters);
  const filtering = isFiltering(filters);
  const resultSetOptions = resultSetChoices(sets, setName);
  const matchingSetIds =
    filters.resultSet === "any"
      ? undefined
      : new Set(resultSetOptions.find((choice) => choice.name === filters.resultSet)?.ids ?? []);
  const shown = slides.filter((slide) => matchesFilters(slide, filters, matchingSetIds));
  const groups = groupSlides(shown, overview)
    .map((group) =>
      filtering
        ? {
            ...group,
            count: group.slides.length,
            sub: t`${group.slides.length} matching slide${group.slides.length === 1 ? "" : "s"}`,
          }
        : group,
    )
    .filter((group) => !filtering || group.slides.length > 0);
  if (dragged !== undefined && !groups.some((group) => group.folder === null)) {
    groups.push({
      folder: null,
      startsCollapsed: false,
      label: t`Outside any folder`,
      sub: t`Drop here to take a slide out of its folder`,
      count: 0,
      slides: [],
    });
  }
  const [selected, setSelected] = useKeptSelection(project.id);
  const mayStart = useCanStartTask(project.id, false);
  const mayRun = useCanRunModels(project.id);
  const known = new Set(slides.map((slide) => slide.id));
  const chosen = complete ? selected.filter((id) => known.has(id)) : selected;
  const shownIds = groups.flatMap((group) => group.slides.map((slide) => slide.id));
  const allShown = shownIds.length > 0 && shownIds.every((id) => chosen.includes(id));
  const someShown = shownIds.some((id) => chosen.includes(id));
  const toggleSlide = (id: string, on: boolean) =>
    setSelected(on ? [...new Set([...chosen, id])] : chosen.filter((item) => item !== id));
  const toggleShown = (on: boolean) =>
    setSelected(
      on ? [...new Set([...chosen, ...shownIds])] : chosen.filter((id) => !shownIds.includes(id)),
    );
  const noSlides = !loading && complete && slides.length === 0;
  const hasSlides = complete && !noSlides;
  const noMatch = !loading && complete && !noSlides && filtering && groups.length === 0;
  const isOpen = (group: Group) => {
    if (filtering) return true;
    if (shut[groupKey(group)] === undefined) {
      if (folder !== undefined) return group.folder === null || group.folder.id === folder;
      return group.folder === null || !group.startsCollapsed;
    }
    return !shut[groupKey(group)];
  };
  if (slideQueries.some(failedToLoad)) {
    return <LoadFailed title={<Trans>Slides could not load</Trans>} queries={slideQueries} />;
  }
  return (
    <>
      <TableCard
        id="slides-table"
        data-testid="slides-table"
        fill
        toolbar={
          <>
            <SearchField
              label={t`Filter by slide, file or folder`}
              value={filters.query}
              onValueChange={(query) => setFilters({ ...filters, query })}
            />
            <FilterPicker
              label={t`Result set`}
              anyLabel={t`any`}
              options={resultSetOptions.map((choice) => ({
                value: choice.name,
                label: choice.name,
              }))}
              value={filters.resultSet === "any" ? undefined : filters.resultSet}
              onValueChange={(value) => setFilters({ ...filters, resultSet: value ?? "any" })}
            />
            <FilterChip
              pressed={filters.needsReview}
              onPressedChange={(needsReview) => setFilters({ ...filters, needsReview })}
            >
              <Trans>Needs review</Trans>{" "}
              <span className="font-mono">{overview?.needs_review ?? 0}</span>
            </FilterChip>
            <FilterChip
              pressed={filters.noResults}
              onPressedChange={(noResults) => setFilters({ ...filters, noResults })}
            >
              <Trans>No results</Trans>{" "}
              <span className="font-mono">{overview?.no_results ?? 0}</span>
            </FilterChip>
            <span className="flex-1" />
            {owner ? (
              <DeletedSlidesButton projectId={project.id} onOpen={() => setShowDeleted(true)} />
            ) : null}
            <span className="inline-flex min-w-0 items-center gap-1.5 text-body-sm text-fg-dim">
              <Icon name="upload" />
              <Trans>Drop files anywhere here to upload into {project.code}</Trans>
            </span>
          </>
        }
      >
        {chosen.length > 0 ? (
          <section
            data-testid="slide-selection-bar"
            aria-label={t`Selected slides`}
            className="flex flex-none flex-wrap items-center gap-2.5 border-b border-line bg-surf-hl px-3.5 py-1.5"
          >
            <b data-testid="slide-selection-count" className="text-body-sm font-semibold text-fg">
              {chosen.length === 1 ? t`1 slide selected` : t`${chosen.length} slides selected`}
            </b>
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
              <Trans>Clear</Trans>
            </Button>
            <span className="flex-1" />
            {owner ? (
              <Button
                size="sm"
                onClick={() => setMovingSlides(slides.filter((slide) => chosen.includes(slide.id)))}
              >
                <Trans>Move to project</Trans>
              </Button>
            ) : null}
            {owner ? (
              <Button
                size="sm"
                onClick={() =>
                  setDeletingSlides(slides.filter((slide) => chosen.includes(slide.id)))
                }
              >
                <Trans>Delete slides</Trans>
              </Button>
            ) : null}
            {mayStart ? (
              <>
                <Button
                  size="sm"
                  nativeButton={false}
                  render={
                    <Link
                      to="/projects/$projectId/tasks/new"
                      params={{ projectId: project.id }}
                      search={{ slides: chosen }}
                    />
                  }
                >
                  <Icon name="users" />
                  <Trans>Start a review task</Trans>
                </Button>
                {mayRun ? (
                  <Button
                    size="sm"
                    nativeButton={false}
                    render={
                      <Link
                        to="/projects/$projectId/run-model"
                        params={{ projectId: project.id }}
                        search={{ slides: chosen }}
                      />
                    }
                  >
                    <Icon name="smart" />
                    <Trans>Run a model</Trans>
                  </Button>
                ) : null}
              </>
            ) : null}
          </section>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow className={headRow}>
              <TableHead className={cn(headCell, "w-[27%]")}>
                <span className="flex items-center gap-3">
                  <label className={checkHit}>
                    <Checkbox
                      aria-label={t`Select all shown slides`}
                      data-testid="select-all-slides"
                      disabled={!complete || shownIds.length === 0}
                      checked={allShown}
                      indeterminate={someShown && !allShown}
                      onCheckedChange={(on) => toggleShown(on)}
                    />
                  </label>
                  <Trans>Slide</Trans>
                </span>
              </TableHead>
              <TableHead className={cn(headCell, "w-[33%]")}>
                <Trans>Result sets</Trans>
              </TableHead>
              <TableHead className={headCell}>
                <Trans>Reviews</Trans>
              </TableHead>
              <TableHead className={headCell}>
                <span className="sr-only">
                  <Trans>Open</Trans>
                </span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? <SkeletonTableRows label={t`Loading slides`} rows={6} columns={4} /> : null}
            {noSlides ? <ProjectSlidesEmpty project={project} /> : null}
            {noMatch ? (
              <SlidesNoMatch match={noMatchOf(filters)} onClear={() => setFilters(noFilters)} />
            ) : null}
            {(loading ? [] : groups).map((group) => {
              const expanded = isOpen(group);
              const folderIndex = group.folder === null ? -1 : folderIds.indexOf(group.folder.id);
              const canDragFolder = owner && !filtering && group.folder !== null;
              return (
                <Fragment key={groupKey(group)}>
                  <FolderDropRow
                    data-testid="folder-group"
                    focused={folder !== undefined && group.folder?.id === folder}
                    data-group={group.folder?.name ?? ""}
                    data-outside={group.folder === null ? "" : undefined}
                    data-drop={dragged === undefined ? undefined : takes(group) ? "ready" : "off"}
                    folderId={canDragFolder ? group.folder?.id : undefined}
                    onFolderDragStart={
                      canDragFolder && group.folder !== null
                        ? () => {
                            const id = group.folder?.id;
                            if (id !== undefined) setDraggedFolder(id);
                          }
                        : undefined
                    }
                    onFolderDragEnd={endFolderDrag}
                    className={cn(
                      "cursor-pointer",
                      canDragFolder && "cursor-grab",
                      draggedFolder !== undefined &&
                        draggedFolder === group.folder?.id &&
                        "opacity-50",
                    )}
                    onClick={() => setShut({ ...shut, [groupKey(group)]: expanded })}
                    accepts={() => takes(group)}
                    onEnter={() => setOver(groupKey(group))}
                    onLeave={() =>
                      setOver((current) => (current === groupKey(group) ? undefined : current))
                    }
                    onDropSlide={() => dropOn(group)}
                    acceptsFolder={(fromId) =>
                      canDragFolder && group.folder !== null && fromId !== group.folder.id
                    }
                    onFolderEnter={() => {
                      if (group.folder !== null) setFolderOver(group.folder.id);
                    }}
                    onFolderLeave={() => {
                      if (group.folder !== null) {
                        setFolderOver((current) =>
                          current === group.folder?.id ? undefined : current,
                        );
                      }
                    }}
                    onDropFolder={(fromId) => {
                      endFolderDrag();
                      if (group.folder !== null) {
                        saveFolderOrder(moveFolderTo(folderIds, fromId, group.folder.id));
                      }
                    }}
                  >
                    <TableCell
                      colSpan={4}
                      className={cn(
                        "px-4 py-2.5 whitespace-normal",
                        group.folder === null
                          ? "border-t-2 border-dashed border-line-strong bg-surf-panel"
                          : "bg-surf-section",
                        dragged !== undefined &&
                          takes(group) &&
                          "outline-1 -outline-offset-1 outline-dashed outline-line-strong",
                        (over === groupKey(group) ||
                          (group.folder !== null && folderOver === group.folder.id)) &&
                          "bg-surf-hl outline-2 outline-solid outline-accent",
                      )}
                    >
                      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-fg-dim">
                        <button
                          type="button"
                          aria-expanded={expanded}
                          className="inline-flex min-h-6 cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 text-left text-fg-dim"
                        >
                          <Icon name={expanded ? "down" : "next"} />
                          {group.folder === null ? <Icon name="slides" /> : null}
                          <b
                            className={cn(
                              "font-semibold",
                              group.folder === null ? "text-fg-dim italic" : "text-fg",
                            )}
                          >
                            {group.label}
                          </b>
                        </button>
                        <span>{group.sub}</span>
                        {owner && group.folder !== null ? (
                          <span className="ml-auto flex items-center gap-1">
                            <FolderRowMenu
                              folderName={group.folder.name}
                              canMoveUp={!filtering && folderIndex > 0}
                              canMoveDown={
                                !filtering && folderIndex >= 0 && folderIndex < folderIds.length - 1
                              }
                              startsCollapsed={group.startsCollapsed}
                              onUpload={() => {
                                if (group.folder !== null) {
                                  void navigate({
                                    to: "/projects/$projectId/folders/$folderId/upload",
                                    params: { projectId: project.id, folderId: group.folder.id },
                                  });
                                }
                              }}
                              onEditSlides={() => {
                                if (group.folder !== null) setEditing(group.folder);
                              }}
                              onMoveUp={() => {
                                if (group.folder !== null) {
                                  saveFolderOrder(stepFolderOrder(folderIds, group.folder.id, -1));
                                }
                              }}
                              onMoveDown={() => {
                                if (group.folder !== null) {
                                  saveFolderOrder(stepFolderOrder(folderIds, group.folder.id, 1));
                                }
                              }}
                              onStartsCollapsedChange={(collapsed) => {
                                if (group.folder !== null) {
                                  saveFolderStart(group.folder.id, collapsed);
                                }
                              }}
                              onRename={() => {
                                if (group.folder !== null) setRenaming(group.folder);
                              }}
                              onDelete={() => {
                                if (group.folder !== null) {
                                  setDeleting({
                                    ...group.folder,
                                    slideCount: folderSlideCount(group.folder.id),
                                  });
                                }
                              }}
                            />
                          </span>
                        ) : null}
                      </span>
                    </TableCell>
                  </FolderDropRow>
                  {expanded && group.slides.length === 0 && hasSlides && group.folder !== null ? (
                    <FolderSlidesEmpty folderName={group.folder.name} />
                  ) : null}
                  {expanded
                    ? group.slides.map((slide) => (
                        <SlideRow
                          key={slide.id}
                          project={project}
                          slide={slide}
                          checked={chosen.includes(slide.id)}
                          onCheck={(on) => toggleSlide(slide.id, on)}
                          sets={sets}
                          viewers={viewersOf(slide.id)}
                          expanded={open === slide.id}
                          onEdit={owner ? () => setEditingSlide(slide) : undefined}
                          onDelete={owner ? () => setDeletingSlides([slide]) : undefined}
                          onMove={owner ? () => setMoving(slide) : undefined}
                          onMoveToProject={owner ? () => setMovingSlides([slide]) : undefined}
                          onDragStart={owner ? () => setDragged(slide) : undefined}
                          moving={dragged?.id === slide.id}
                          onDragEnd={endDrag}
                        />
                      ))
                    : null}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </TableCard>
      {moving ? (
        <SlideMoveDialog
          key={moving.id}
          projectId={project.id}
          slideId={moving.id}
          slideTitle={slideTitle(moving)}
          folder={moving.folder}
          toast={toast}
          onClose={() => setMoving(undefined)}
        />
      ) : null}
      {editing ? (
        <FolderSlidesEditor
          projectId={project.id}
          folderId={editing.id}
          onClose={() => setEditing(undefined)}
          onDeleteSlide={(id) => {
            const slide = slides.find((item) => item.id === id);
            if (slide !== undefined) setDeletingSlides([slide]);
          }}
        />
      ) : null}
      {renaming ? (
        <FolderRenameDialog
          key={renaming.id}
          projectId={project.id}
          folder={renaming}
          toast={toast}
          onClose={() => setRenaming(undefined)}
        />
      ) : null}
      {deleting ? (
        <FolderDeleteDialog
          key={deleting.id}
          projectId={project.id}
          folder={deleting}
          slideCount={deleting.slideCount}
          toast={toast}
          onClose={() => setDeleting(undefined)}
        />
      ) : null}
      {editingSlide ? (
        <SlideEditDialog
          key={editingSlide.id}
          slide={editingSlide}
          otherLabels={slides
            .filter(
              (item) => item.folder?.id === editingSlide.folder?.id && item.id !== editingSlide.id,
            )
            .map((item) => item.label)}
          folderName={editingSlide.folder?.name ?? null}
          onClose={() => setEditingSlide(undefined)}
        />
      ) : null}
      {deletingSlides ? (
        <SlideDeleteDialog
          key={deletingSlides.map((slide) => slide.id).join(",")}
          projectId={project.id}
          slides={deletingSlides.map((slide) => ({ id: slide.id, title: slideTitle(slide) }))}
          toast={toast}
          onDeleted={(ids) => setSelected(chosen.filter((id) => !ids.includes(id)))}
          onClose={() => setDeletingSlides(undefined)}
        />
      ) : null}
      {movingSlides ? (
        <SlideProjectMoveDialog
          key={movingSlides.map((slide) => slide.id).join(",")}
          projectId={project.id}
          slides={movingSlides.map((slide) => ({ id: slide.id, title: slideTitle(slide) }))}
          toast={toast}
          onMoved={(ids) => setSelected(chosen.filter((id) => !ids.includes(id)))}
          onClose={() => setMovingSlides(undefined)}
        />
      ) : null}
      {showDeleted ? (
        <DeletedSlidesDialog
          projectId={project.id}
          toast={toast}
          onClose={() => setShowDeleted(false)}
        />
      ) : null}
    </>
  );
}

function SlideRow({
  project,
  slide,
  checked,
  onCheck,
  sets,
  viewers,
  expanded,
  onEdit,
  onMove,
  onMoveToProject,
  onDelete,
  onDragStart,
  onDragEnd,
  moving,
}: {
  project: Project;
  slide: ProjectSlide;
  checked: boolean;
  onCheck: (on: boolean) => void;
  sets: ResultSet[];
  viewers: string[];
  expanded: boolean;
  onEdit: (() => void) | undefined;
  onMove: (() => void) | undefined;
  onMoveToProject: (() => void) | undefined;
  onDelete: (() => void) | undefined;
  onDragStart: (() => void) | undefined;
  onDragEnd: () => void;
  moving: boolean;
}) {
  const { t } = useLingui();
  const mayRun = useCanRunModels(project.id);

  const navigate = useNavigate();
  const people = usePeople();
  const own = slide.result_sets.flatMap((ref) => sets.filter((set) => set.id === ref.id));
  const target = slideLink({ projectId: project.id, slideId: slide.id });
  const open = () => void navigate(target);
  const toggle = () =>
    void navigate({
      to: "/projects/$projectId",
      params: { projectId: project.id },
      search: { tab: "slides", sets: expanded ? undefined : slide.id },
    });
  const rowRef = useRef<HTMLTableRowElement>(null);
  useSlideDraggable(
    rowRef,
    { id: slide.id },
    onDragStart === undefined ? undefined : { onStart: onDragStart, onEnd: onDragEnd },
  );
  return (
    <>
      <TableRow
        ref={rowRef}
        data-testid="slide-row"
        data-filed={slide.folder !== null}
        className={cn(
          "group cursor-pointer [&>td]:px-4 [&>td]:py-(--density-list-row-y) [&>td]:whitespace-normal",
          expanded && "border-b-transparent [&>td]:bg-surf-hl",
          moving && "opacity-40",
        )}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("label") !== null) return;
          open();
        }}
      >
        <TableCell>
          <span
            data-testid="slide-name-cell"
            className="flex min-w-36 flex-wrap items-center gap-x-2 gap-y-1"
          >
            <label className={checkHit}>
              <Checkbox
                aria-label={t`Select ${slideTitle(slide)}`}
                checked={checked}
                onCheckedChange={(on) => onCheck(on)}
              />
            </label>
            <Link
              {...target}
              data-testid="slide-link"
              draggable={false}
              onClick={(event) => event.stopPropagation()}
              className="flex min-w-40 flex-1 items-center gap-3 text-inherit no-underline"
            >
              <ReviewedThumb
                slide={slide}
                title={slideTitle(slide)}
                className="h-7.5 w-11 flex-none overflow-hidden rounded-md border border-line"
              />
              <span className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5">
                <b
                  data-testid="slide-title"
                  title={slideTitle(slide)}
                  className="font-semibold [overflow-wrap:anywhere] text-fg"
                >
                  {slideTitle(slide)}
                </b>
                <small
                  title={slide.file}
                  className="max-w-70 truncate font-mono text-caption text-fg-faint"
                >
                  {slide.file}
                </small>
              </span>
            </Link>
            <SlideViewers viewers={viewers} />
            {slide.remote ? (
              <CategoryTag
                tone="info"
                icon="link"
                title={t`Read in place from ${slide.remote}. Nothing copied.`}
              >
                <Trans>remote</Trans>
              </CategoryTag>
            ) : null}
          </span>
        </TableCell>
        <TableCell>
          {own.length > 0 ? (
            <button
              type="button"
              title={t`${expanded ? "Hide" : "Show"} the result sets of this slide`}
              aria-expanded={expanded}
              onClick={(event) => {
                event.stopPropagation();
                toggle();
              }}
              className="-m-1 inline-flex max-w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-ctl text-left border-0 bg-transparent p-1 text-fg-dim hover:bg-[color-mix(in_srgb,var(--fg)_6%,transparent)]"
            >
              {own.map((set) => (
                <ResultSetTag
                  key={set.id}
                  wrap
                  source={set.source === "import" ? "imported" : "run"}
                  title={`${withVersion(set.name, set.model_version)} · ${set.source === "import" ? t`imported from ${set.source_file ?? "a file"}` : "run here"}`}
                  data-testid="result-set-chip"
                >
                  {setName(set)}
                </ResultSetTag>
              ))}
              <Icon name={expanded ? "down" : "next"} />
            </button>
          ) : (
            <span className="inline-flex items-center gap-2.5">
              <span>
                <Trans>No results yet</Trans>
              </span>
              {mayRun ? (
                <TextLink
                  className="min-h-6"
                  render={
                    <Link
                      to="/projects/$projectId/run-model"
                      params={{ projectId: project.id }}
                      search={{ slides: [slide.id] }}
                      onClick={(event) => event.stopPropagation()}
                    />
                  }
                >
                  <Trans>Run a model</Trans>
                </TextLink>
              ) : null}
            </span>
          )}
        </TableCell>
        <TableCell>
          {slide.reviews.length > 0 ? (
            <span className="flex flex-wrap gap-x-5.5 gap-y-1.5">
              {reviewersOf(slide.reviews).map((review) => (
                <span key={review.user_id}>
                  <Person
                    person={people.byId(review.user_id)}
                    size={22}
                    subTone={reviewLook[review.state]?.tone ?? "faint"}
                    sub={dotJoin([
                      reviewLook[review.state]?.text ?? review.state,
                      review.tasks > 1 ? `${review.tasks} tasks` : null,
                    ])}
                  />
                </span>
              ))}
            </span>
          ) : (
            <span>
              <Trans>Nobody yet</Trans>
            </span>
          )}
        </TableCell>
        <TableCell className="w-px whitespace-nowrap">
          <span
            data-testid="slide-actions"
            className="flex flex-nowrap items-center justify-end gap-1.5"
          >
            <SlideRowMenu
              slideTitle={slideTitle(slide)}
              filed={slide.folder !== null}
              onEdit={onEdit}
              onMove={onMove}
              onMoveToProject={onMoveToProject}
              onDelete={onDelete}
            />
            <Button
              size="sm"
              className="shrink-0"
              nativeButton={false}
              render={<Link {...target} onClick={(event) => event.stopPropagation()} />}
            >
              <Trans>Open</Trans>
            </Button>
          </span>
        </TableCell>
      </TableRow>
      {expanded ? <ResultSetDetail project={project} slide={slide} /> : null}
    </>
  );
}

function ResultSetCounts({ set }: { set: ResultSet }) {
  const { t } = useLingui();
  const format = useFormat();
  const summary = summaryOf(set);
  const text = (() => {
    switch (summary.kind) {
      case "importing":
        return t`Still adding results`;
      case "failed":
        return t`Failed, ${runFailureText(summary.code)}`;
      case "empty":
        if (summary.reason === "no-tissue") return t`Empty, the run found no tissue on the slide`;
        if (summary.reason === "nothing-found") return t`Empty, the model found nothing`;
        return t`No objects counted`;
      case "objects":
        return dotJoin([
          summary.cells ? t`${format.integer(summary.cells)} cells` : null,
          summary.regions ? t`${format.integer(summary.regions)} regions` : null,
          summary.zones ? t`${format.integer(summary.zones)} zones` : null,
        ]);
    }
  })();
  return (
    <span
      className={cn("text-body-sm", summary.kind === "failed" ? "text-bad" : "text-fg-dim")}
      data-testid="result-set-counts"
    >
      {text}
    </span>
  );
}

function ResultSetDetail({ project, slide }: { project: Project; slide: ProjectSlide }) {
  const { t } = useLingui();
  const mayRun = useCanRunModels(project.id);

  const sets = okData(useListSlideResultSets(slide.id).data) ?? [];
  const people = usePeople();
  const format = useFormat();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<ResultSet | undefined>();
  const [editing, setEditing] = useState<ResultSet | undefined>();
  const open = (target: Partial<SlideLinkTarget>) =>
    void navigate(slideLink({ projectId: project.id, slideId: slide.id, ...target }));
  const show = (set: ResultSet) => open({ setId: set.id });
  const folderSlides = folderSlidesOf(useProjectSlides(project.id), slide).map((other) => ({
    id: other.id,
    title: slideTitle(other),
  }));
  const [comparing, setComparing] = useState<ResultSet | undefined>();
  const compare = (set: ResultSet) => setComparing(set);
  return (
    <TableRow>
      <TableCell colSpan={4} className="bg-surf-hl pr-4 pb-3.5 pl-18 whitespace-normal">
        <div className="grid gap-1.5" data-testid="result-sets">
          {sets.map((set) => (
            <div
              key={set.id}
              className="grid grid-cols-[16px_minmax(0,1fr)_170px_170px_auto] items-center gap-3.5 rounded-ctl border border-line bg-surf-panel px-3 py-[calc(var(--density-cell-y)+1px)]"
            >
              <Icon name="layers" className="text-fg-dim" />
              <span className="min-w-0">
                <b className="block text-body-sm text-fg">
                  {set.name} <span className="font-normal text-fg-dim">{set.model_version}</span>
                </b>
                <small className="block truncate text-caption text-fg-dim">
                  {set.source === "import"
                    ? t`Imported from ${set.source_file ?? "a file"}`
                    : t`Run here on the lab server`}
                </small>
                {set.note ? (
                  <small className="block truncate text-caption text-fg-dim">{set.note}</small>
                ) : null}
              </span>
              <ResultSetCounts set={set} />
              <Person
                person={people.byId(set.created_by_user_id)}
                size={20}
                sub={`added ${format.dateShort(new Date(set.created_at))}`}
              />
              <span className="flex gap-0.5">
                <Button size="sm" variant="ghost" onClick={() => show(set)}>
                  <Icon name="eye" />
                  <Trans>Show</Trans>
                </Button>
                <Button size="sm" variant="ghost" onClick={() => compare(set)}>
                  <Icon name="slides" />
                  <Trans>Compare</Trans>
                </Button>
                <ResultSetDownloadMenu set={set} />
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t`Edit ${set.name}`}
                  onClick={() => setEditing(set)}
                >
                  <Trans>Edit</Trans>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t`Delete ${set.name}`}
                  onClick={() => setDeleting(set)}
                >
                  <Trans>Delete</Trans>
                </Button>
              </span>
            </div>
          ))}
          <div className="flex items-center gap-2 rounded-ctl border border-dashed border-line px-3 py-[calc(var(--density-cell-y)+1px)]">
            <span className="text-body-sm text-fg-dim">
              <Trans>Add another result set to {slide.label}</Trans>
            </span>
            <span className="flex-1" />
            <Button
              size="sm"
              nativeButton={false}
              render={<Link to="/projects/$projectId/upload" params={{ projectId: project.id }} />}
            >
              <Icon name="upload" />
              <Trans>Upload a file</Trans>
            </Button>
            {mayRun ? (
              <Button
                size="sm"
                nativeButton={false}
                render={
                  <Link to="/projects/$projectId/run-model" params={{ projectId: project.id }} />
                }
              >
                <Icon name="smart" />
                <Trans>Run a model</Trans>
              </Button>
            ) : null}
          </div>
        </div>
        {deleting ? (
          <ResultSetDeleteDialog set={deleting} onClose={() => setDeleting(undefined)} />
        ) : null}
        {editing ? (
          <ResultSetEditDialog set={editing} onClose={() => setEditing(undefined)} />
        ) : null}
        {comparing ? (
          <CompareSetupDialog
            slide={{ id: slide.id, title: slideTitle(slide) }}
            set={comparing}
            sets={sets}
            folderSlides={folderSlides}
            onClose={() => setComparing(undefined)}
            onOpen={(choice) => open({ layout: "compare", ...compareTarget(comparing.id, choice) })}
          />
        ) : null}
      </TableCell>
    </TableRow>
  );
}
