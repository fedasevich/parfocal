import type {
  FolderDetail,
  Project,
  ProjectSlide,
  ResultSet,
  ReviewDecision,
  ReviewTaskDetail,
  SlideRow,
  TaskKind,
} from "@parfocal/api-client";

export type SlideLoadInput = {
  readonly project: Pick<Project, "id" | "code" | "name">;
  readonly slideId: string;
  readonly slides: readonly SlideRow[];
  readonly projectSlides: readonly Pick<ProjectSlide, "id" | "folder">[];
  readonly folderDetail: FolderDetail | undefined;
  readonly resultSets: readonly ResultSet[];
  readonly task: ReviewTaskDetail | undefined;
  readonly decisions: readonly ReviewDecision[];
};

export type SlideLoad = {
  readonly project: { readonly id: string; readonly code: string; readonly name: string };
  readonly slide: {
    readonly id: string;
    readonly label: string;
    readonly highPowerUnreadable: boolean;
  } | null;
  readonly folder: {
    readonly id: string;
    readonly name: string;
    readonly slideIds: readonly string[];
  } | null;
  readonly resultSets: readonly ResultSet[];
  readonly task: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly kind: TaskKind;
  } | null;
  readonly decisions: readonly ReviewDecision[];
};

export function shapeSlideLoad(input: SlideLoadInput): SlideLoad {
  const slide = input.slides.find((candidate) => candidate.id === input.slideId);
  const placed = input.projectSlides.find((candidate) => candidate.id === input.slideId);
  const folderRef = slide ? (placed?.folder ?? null) : null;
  const detail =
    folderRef !== null && input.folderDetail?.id === folderRef.id ? input.folderDetail : undefined;
  return {
    project: { id: input.project.id, code: input.project.code, name: input.project.name },
    slide: slide
      ? {
          id: slide.id,
          label: slide.label,
          highPowerUnreadable: slide.high_power_unreadable === true,
        }
      : null,
    folder: folderRef
      ? {
          id: folderRef.id,
          name: detail?.name ?? folderRef.name,
          slideIds: detail
            ? detail.slides.map((item) => item.id)
            : input.projectSlides
                .filter((item) => item.folder?.id === folderRef.id)
                .map((item) => item.id),
        }
      : null,
    resultSets: input.resultSets,
    task: input.task
      ? { id: input.task.id, code: input.task.code, name: input.task.name, kind: input.task.kind }
      : null,
    decisions: input.task ? input.decisions : [],
  };
}
