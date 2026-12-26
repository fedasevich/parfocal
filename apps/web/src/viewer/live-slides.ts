import { submittedStates } from "../presence/blinded.ts";

export type LiveSlideRow = {
  readonly id: string;
  readonly label: string;
  readonly folder: { readonly id: string; readonly name: string } | null;
  readonly status: string;
  readonly result_sets: readonly { readonly name: string }[];
  readonly reviews?: readonly {
    readonly task_id: string;
    readonly user_id?: string | undefined;
    readonly state: string;
  }[];
};

export type LiveSlideScope = "task" | "folder" | "project";

export type LiveSlideList = {
  readonly scope: LiveSlideScope;
  readonly slides: readonly LiveSlideRow[];
  readonly position: number;
  readonly total: number;
  readonly previousId?: string | null;
  readonly nextId?: string | null;
};

const labelOrder = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

const byLabel = (slides: readonly LiveSlideRow[]): readonly LiveSlideRow[] =>
  [...slides].sort((a, b) => labelOrder.compare(a.label, b.label));

export function liveSlideList(input: {
  readonly slideId: string;
  readonly slides: readonly LiveSlideRow[];
  readonly taskSlideIds: readonly string[] | undefined;
  readonly folderSlideIds: readonly string[] | undefined;
}): LiveSlideList {
  const byId = new Map(input.slides.map((slide) => [slide.id, slide]));
  const pick = (ids: readonly string[]) =>
    ids.map(
      (id, index): LiveSlideRow =>
        byId.get(id) ?? {
          id,
          label: `Slide ${index + 1}`,
          folder: null,
          status: "",
          result_sets: [],
        },
    );
  const scoped: [LiveSlideScope, readonly LiveSlideRow[]] =
    input.taskSlideIds !== undefined && input.taskSlideIds.length > 0
      ? ["task", pick(input.taskSlideIds)]
      : input.folderSlideIds !== undefined && input.folderSlideIds.length > 0
        ? ["folder", byLabel(pick(input.folderSlideIds))]
        : ["project", byLabel(input.slides)];
  const [scope, slides] = scoped;
  const index = slides.findIndex((slide) => slide.id === input.slideId);
  return { scope, slides, position: index + 1, total: slides.length };
}

export function stepLiveSlide(
  list: LiveSlideList,
  slideId: string,
  delta: 1 | -1,
): string | undefined {
  const known = delta === 1 ? list.nextId : list.previousId;
  if (known !== undefined) return known ?? undefined;
  const at = list.slides.findIndex((slide) => slide.id === slideId);
  return at < 0 ? undefined : list.slides[at + delta]?.id;
}

export type LiveDecisionSplit = {
  readonly agree: number;
  readonly disagree: number;
  readonly unsure: number;
  readonly open: number;
  readonly answered?: number;
};

export function liveDecisionSplit(
  decisions: readonly { readonly value: string | null }[],
  objectTotal: number,
): LiveDecisionSplit & { readonly decided: number; readonly total: number } {
  const count = (value: string | null) => decisions.filter((item) => item.value === value).length;
  const agree = count("agree");
  const disagree = count("disagree");
  const unsure = count("unsure");
  const answered = count(null);
  const decided = agree + disagree + unsure + answered;
  const total = Math.max(objectTotal, decided);
  const split = { agree, disagree, unsure, open: total - decided, decided, total };
  return answered > 0 ? { ...split, answered } : split;
}

export function reviewStateOf(
  slide: LiveSlideRow | undefined,
  taskId: string | undefined,
  me: string | undefined,
): string | undefined {
  const inTask = slide?.reviews?.filter((review) => review.task_id === taskId) ?? [];
  const mine = inTask.find((review) => review.user_id === me);
  return (mine ?? inTask.find((review) => review.user_id === undefined))?.state;
}

export const submittedIn = (
  slides: readonly LiveSlideRow[],
  taskId: string,
  me: string | undefined,
): number =>
  slides.filter((slide) => submittedStates.has(reviewStateOf(slide, taskId, me) ?? "")).length;

const minutesPerSlide = 20;

export function timeLeftText(position: number, total: number): string | null {
  const minutes = Math.max(0, total - position) * minutesPerSlide;
  if (minutes === 0) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `about ${rest} min`;
  return `about ${hours} h${rest ? ` ${rest} min` : ""}`;
}

export function withNeighbours(
  list: LiveSlideList,
  neighbours:
    | {
        readonly position: number;
        readonly total: number;
        readonly previous?: { readonly id: string } | null;
        readonly next?: { readonly id: string } | null;
      }
    | undefined,
): LiveSlideList {
  if (neighbours === undefined || list.scope === "folder" || neighbours.total === 0) return list;
  return {
    ...list,
    position: neighbours.position,
    total: neighbours.total,
    previousId: neighbours.previous?.id ?? null,
    nextId: neighbours.next?.id ?? null,
  };
}

export type LivePopoverRow = {
  readonly id: string;
  readonly name: string;
  readonly sub?: string;
  readonly resultSets: number;
  readonly current: boolean;
  readonly building: boolean;
  readonly status: { readonly label: string; readonly tone: "neutral" | "accent" | "ok" };
};

export type LiveSlideGroups = {
  readonly folderRows: readonly LivePopoverRow[];
  readonly outsideRows: readonly LivePopoverRow[];
};

const buildingStates: ReadonlySet<string> = new Set(["uploaded", "ai-running"]);

const sentence = (status: string) => {
  const words = status.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function liveSlideGroups(input: {
  readonly slideId: string;
  readonly list: LiveSlideList;
  readonly slides: readonly LiveSlideRow[];
  readonly folderSlides:
    | readonly { readonly id: string; readonly label: string; readonly stain?: string }[]
    | undefined;
  readonly task: { readonly id: string; readonly slideIds: readonly string[] } | undefined;
  readonly currentSetNames?: readonly string[] | undefined;
  readonly me?: string | undefined;
}): LiveSlideGroups {
  const byId = new Map(
    [...input.list.slides, ...input.slides].map((slide): [string, LiveSlideRow] => [
      slide.id,
      slide,
    ]),
  );
  const inTask = new Set(input.task?.slideIds ?? []);
  const row = (id: string, name: string, outside: boolean): LivePopoverRow => {
    const known = byId.get(id);
    const current = id === input.slideId;
    const building = !current && buildingStates.has(known?.status ?? "");
    const names =
      current && input.currentSetNames !== undefined
        ? input.currentSetNames
        : (known?.result_sets ?? []).map((set) => set.name);
    const mine = reviewStateOf(known, input.task?.id, input.me);
    const status: LivePopoverRow["status"] = current
      ? { label: input.task ? "In review" : "Open", tone: "accent" }
      : building
        ? { label: "Processing", tone: "neutral" }
        : mine !== undefined && submittedStates.has(mine)
          ? { label: "Submitted", tone: "ok" }
          : input.task === undefined
            ? { label: sentence(known?.status ?? ""), tone: "neutral" }
            : inTask.has(id)
              ? { label: "To review", tone: "neutral" }
              : { label: "Not in task", tone: "neutral" };
    const listed = names.join(" · ");
    const otherFolder = known?.folder?.name;
    const sub = outside
      ? otherFolder
        ? listed
          ? `${listed}, folder ${otherFolder}`
          : `Folder ${otherFolder}`
        : listed
          ? `${listed}, outside any folder`
          : "Outside any folder"
      : listed;
    return {
      id,
      name,
      ...(sub ? { sub } : {}),
      resultSets: names.length,
      current,
      building,
      status,
    };
  };
  if (input.folderSlides === undefined || input.folderSlides.length === 0) {
    return {
      folderRows: input.list.slides.map((slide) => row(slide.id, slide.label, false)),
      outsideRows: [],
    };
  }
  const inFolder = new Set(input.folderSlides.map((slide) => slide.id));
  return {
    folderRows: input.folderSlides.map((slide) =>
      row(slide.id, slide.stain ? `${slide.label} · ${slide.stain}` : slide.label, false),
    ),
    outsideRows: [...inTask]
      .filter((id) => !inFolder.has(id))
      .map((id) => row(id, byId.get(id)?.label ?? "Slide", true)),
  };
}
