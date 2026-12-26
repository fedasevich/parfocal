import {
  type DropRecord,
  dirOf,
  extensionOf,
  type PairMode,
  pairResult,
  sortDrop,
  stemOf,
  totalBytes,
} from "../../upload/drop.ts";

export type LiveState = {
  removed: Record<string, true>;
  placed: Record<string, string>;
  left: Record<string, true>;
  duplicate: Record<string, "skip" | "keep">;
  pair: PairMode;
  folders: "names" | "none";
  ruleOpen: boolean;
  shapeOpen: boolean;
  maxStep: number;
};

export const freshLiveState = (): LiveState => ({
  removed: {},
  placed: {},
  left: {},
  duplicate: {},
  pair: "auto",
  folders: "names",
  ruleOpen: false,
  shapeOpen: false,
  maxStep: 0,
});

export function withTaken(state: LiveState, paths: readonly string[]): LiveState {
  const taken = new Set(paths);
  const removed = Object.entries(state.removed).filter(([path]) => !taken.has(path));
  return { ...state, removed: Object.fromEntries(removed) };
}

export type LiveResult<T> = {
  item: T;
  slide: number | null;
  how: string;
  picked: boolean;
  left: boolean;
};

export function createLiveModel<T extends DropRecord>(items: readonly T[], state: LiveState) {
  const kept = items.filter((item) => !state.removed[item.path]);
  const sorted = sortDrop(kept);
  const slides = sorted.slides;
  const folderOf = (index: number) =>
    state.folders === "none" ? null : (sorted.folderOf[index] ?? null);
  const results: LiveResult<T>[] = sorted.results.map((item) => {
    const target = state.placed[item.path];
    const pickedIndex =
      target === undefined ? -1 : slides.findIndex((slide) => slide.path === target);
    if (pickedIndex >= 0) {
      return { item, slide: pickedIndex, how: "Picked by you", picked: true, left: false };
    }
    const found = pairResult(item, slides, state.pair);
    return { item, ...found, picked: false, left: Boolean(state.left[item.path]) };
  });
  const unplaced = results.filter((result) => result.slide === null && !result.left);
  const leftOut = results.filter((result) => result.slide === null && result.left);
  const resultsOf = (slide: number) => results.filter((result) => result.slide === slide);
  const names: (string | null)[] = [];
  slides.forEach((_, index) => {
    const name = folderOf(index);
    if (!names.includes(name)) names.push(name);
  });
  const groups = names
    .toSorted((a, b) => (a === null ? 1 : b === null ? -1 : 0))
    .map((name) => ({
      name,
      slides: slides.map((_, index) => index).filter((index) => folderOf(index) === name),
    }));
  const empty = [...slides, ...results.map((result) => result.item)].filter(
    (item) => item.size === 0,
  );
  const dataFolderOf = (slide: DropRecord) => {
    const dir = dirOf(slide.path);
    return `${dir === "" ? "" : `${dir}/`}${stemOf(slide.path)}/`;
  };
  const needsDataFolder = (slide: DropRecord) =>
    extensionOf(slide.path) === "mrxs" &&
    !kept.some((item) => item.path.startsWith(dataFolderOf(slide)));
  const noDataFolder = slides.filter((slide) => slide.size > 0 && needsDataFolder(slide));
  const mrxsWaiting = noDataFolder.filter((slide) => !state.left[slide.path]);
  const mrxsLeftOut = noDataFolder.filter((slide) => state.left[slide.path]);
  const slideIsOut = (slide: DropRecord) =>
    noDataFolder.some((candidate) => candidate.path === slide.path);
  const uploadSlides = slides.filter((slide) => slide.size > 0 && !slideIsOut(slide));
  const uploadResults = results.filter((result) => {
    if (result.slide === null || result.item.size === 0) return false;
    const slide = slides[result.slide];
    return slide !== undefined && !slideIsOut(slide);
  });
  const matched = results.filter((result) => result.slide !== null).length;
  const folderCount = groups.filter((group) => group.name !== null).length;
  const projectCount = groups.find((group) => group.name === null)?.slides.length ?? 0;
  return {
    slides,
    results,
    others: sorted.others.filter(
      (item) =>
        !slides.some(
          (slide) =>
            extensionOf(slide.path) === "mrxs" && item.path.startsWith(dataFolderOf(slide)),
        ),
    ),
    groups,
    folderOf,
    resultsOf,
    unplaced,
    leftOut,
    empty,
    uploadSlides,
    uploadResults,
    matched,
    folderCount,
    projectCount,
    bytes: totalBytes(uploadSlides) + totalBytes(uploadResults.map((result) => result.item)),
    fileCount: uploadSlides.length + uploadResults.length,
    mrxsWaiting,
    mrxsLeftOut,
    dataFolderOf,
    problems: unplaced.length + empty.length + mrxsWaiting.length,
  };
}

export type LiveModel<T extends DropRecord = DropRecord> = ReturnType<typeof createLiveModel<T>>;
