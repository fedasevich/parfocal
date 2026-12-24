import { useLingui } from "@lingui/react/macro";
import {
  getGetSlideAiProgressQueryOptions,
  type ReviewTaskDetail,
  useGetFolder,
  useGetMe,
} from "@parfocal/api-client";
import { type SlideRowData, SlidesPopover } from "@parfocal/ui/components/review-popovers";
import { useQueries } from "@tanstack/react-query";
import { okData } from "../screens/placeholder.tsx";
import { slideThumbUrl } from "../screens/slide-thumb-url.ts";
import { destinations } from "../shell/destinations.ts";
import { useGoTo } from "../shell/router-link.tsx";
import {
  type LiveSlideList,
  type LiveSlideRow,
  type LiveSlideScope,
  liveSlideGroups,
} from "./live-slides.ts";
import type { SlideLoad } from "./slide-load.ts";

type LiveSlidesPopoverProps = {
  projectId: string;
  slideId: string;
  slideLabel: string;
  list: LiveSlideList;
  slides: readonly LiveSlideRow[];
  load: SlideLoad | null;
  task: ReviewTaskDetail | undefined;
  onPick: (slideId: string) => void;
  onResultSets: (() => void) | undefined;
  onCompare: (() => void) | undefined;
};

export function LiveSlidesPopover({
  projectId,
  slideId,
  slideLabel,
  list,
  slides,
  load,
  task,
  onPick,
  onResultSets,
  onCompare,
}: LiveSlidesPopoverProps) {
  const { t } = useLingui();
  const goTo = useGoTo();
  const me = okData(useGetMe().data)?.user_id;
  const scopeHeading: Record<LiveSlideScope, string> = {
    task: t`Slides in this task`,
    folder: t`Slides in this folder`,
    project: t`Slides in this project`,
  };
  const folderId = load?.folder?.id ?? "";
  const folderDetail = okData(
    useGetFolder(projectId, folderId, { query: { enabled: folderId !== "" } }).data,
  );
  const byId = new Map(slides.map((slide) => [slide.id, slide]));
  const folderSlides =
    load?.folder == null
      ? undefined
      : (folderDetail?.slides ??
        load.folder.slideIds.map((id) => ({ id, label: byId.get(id)?.label ?? t`Slide` })));
  const groups = liveSlideGroups({
    slideId,
    list,
    slides,
    folderSlides,
    task:
      task === undefined
        ? undefined
        : { id: task.id, slideIds: task.slides.map((slide) => slide.slide_id) },
    me,
    currentSetNames: load?.resultSets.map((set) => set.name),
  });
  const building = [...groups.folderRows, ...groups.outsideRows]
    .filter((row) => row.building)
    .map((row) => row.id);
  const progress = useQueries({
    queries: building.map((id) => getGetSlideAiProgressQueryOptions(id)),
  });
  const progressOf = (id: string) => {
    const found = okData(progress[building.indexOf(id)]?.data);
    if (found === undefined) return { percent: 0, label: t`Waiting for the AI` };
    const percent =
      found.state === "ready"
        ? 100
        : Math.round(
            found.steps.reduce((sum, step) => sum + step.percent, 0) /
              Math.max(1, found.steps.length),
          );
    return { percent, label: t`The AI is reading` };
  };
  const rowsOf = (rows: typeof groups.folderRows): SlideRowData[] =>
    rows.map((row) => ({
      id: row.id,
      name: row.name,
      thumb: slideThumbUrl(row.id),
      resultSets: row.resultSets,
      current: row.current,
      status: row.status,
      ...(row.building
        ? { progress: progressOf(row.id) }
        : row.sub === undefined
          ? {}
          : { sub: row.sub }),
    }));
  const grouped = folderSlides !== undefined && folderSlides.length > 0;
  return (
    <SlidesPopover
      folderTitle={
        grouped && load?.folder
          ? t`Folder ${load.folder.name}`
          : load
            ? t`Outside any folder`
            : undefined
      }
      folderSub={load?.project.name}
      onOpenFolder={() => void goTo(destinations.project(projectId))}
      openFolderLabel={grouped ? t`Open the folder` : t`Open the project`}
      folderHeading={grouped ? scopeHeading.folder : scopeHeading[list.scope]}
      folderSlides={rowsOf(groups.folderRows)}
      outsideHeading={task ? t`Slides outside this folder in task ${task.code}` : undefined}
      outsideSlides={rowsOf(groups.outsideRows)}
      onPick={(id) => {
        if (id !== slideId) onPick(id);
      }}
      footer={{
        resultSetsLabel: t`Result sets of ${slideLabel}`,
        onResultSets,
        compareLabel: t`Compare`,
        onCompare,
        compareTitle: t`Open this slide beside another one`,
        onAddSlides: () => void goTo(destinations.upload(projectId)),
        addSlidesTitle: grouped ? t`Add slides to this folder` : t`Add slides to this project`,
      }}
    />
  );
}
