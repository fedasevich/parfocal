import { HttpResponse, http, type RequestHandler } from "msw";
import type {
  FolderDeleted,
  FolderDetail,
  FolderDraft,
  FolderOrder,
  FolderRename,
  FolderStart,
  FolderStartState,
  SlideDetail,
  SlideDetailsChange,
  SlideMove,
  SlideMoved,
  SlideOrder,
} from "../generated/api.ts";
import { folders, projects, type ScenarioSlide, scenarioNow, slides, uuid } from "./scenario.ts";
import { type CaseOverlay, caseOverlays, groupedProject } from "./scenario-case-overlays.ts";

type SlideEdit = Partial<Pick<SlideDetail, "label" | "stain">>;

const slideEdits = new Map<string, SlideEdit>();
const folderOrders = new Map<string, string[]>();
const movedFrom = new Map<string, string | null>();
const movedFromProject = new Map<string, ScenarioSlide["project"]>();
const renamedFrom = new Map<string, string>();
const deletedFolders = new Set<string>();
const deletedSlides = new Map<string, string>();
const folderCountsBefore = new Map<string, number>();

const layoutStorageKey = "parfocal.fake.folder-layout";

type FolderLayoutStore = {
  orders: Record<string, string[]>;
  collapsed: Record<string, boolean>;
};

let layoutMemory: FolderLayoutStore = { orders: {}, collapsed: {} };

const layoutDevice = (): Storage | null =>
  typeof localStorage === "undefined" ? null : localStorage;

const readFolderLayout = (): FolderLayoutStore => {
  try {
    const kept = layoutDevice()?.getItem(layoutStorageKey);
    if (kept === null || kept === undefined) return layoutMemory;
    const parsed = JSON.parse(kept) as Partial<FolderLayoutStore>;
    return {
      orders: parsed.orders ?? {},
      collapsed: parsed.collapsed ?? {},
    };
  } catch {
    return layoutMemory;
  }
};

const writeFolderLayout = (next: FolderLayoutStore): void => {
  layoutMemory = next;
  try {
    layoutDevice()?.setItem(layoutStorageKey, JSON.stringify(next));
  } catch {
    return;
  }
};

export const folderStartsCollapsed = (folderId: string): boolean =>
  readFolderLayout().collapsed[folderId] ?? false;

export const orderProjectFolders = <T extends { id: string }>(
  projectId: string,
  items: T[],
): T[] => {
  const saved = readFolderLayout().orders[projectId];
  if (saved === undefined || saved.length === 0) return items;
  const rank = (item: T, index: number) => {
    const at = saved.indexOf(item.id);
    return at === -1 ? saved.length + index : at;
  };
  return items
    .map((item, index) => ({ item, rank: rank(item, index) }))
    .sort((first, second) => first.rank - second.rank)
    .map(({ item }) => item);
};

const labelLength = 200;

export const resetSlideEdits = () => {
  slideEdits.clear();
  folderOrders.clear();
  for (const [id, label] of renamedFrom) {
    const folder = folders.find((item) => item.id === id);
    if (folder !== undefined) folder.label = label;
  }
  renamedFrom.clear();
  for (const [id, label] of movedFrom) {
    const slide = slides.find((item) => item.id === id);
    if (slide !== undefined) slide.folderName = label;
  }
  movedFrom.clear();
  for (const [id, code] of movedFromProject) {
    const slide = slides.find((item) => item.id === id);
    if (slide !== undefined) slide.project = code;
  }
  movedFromProject.clear();
  deletedFolders.clear();
  deletedSlides.clear();
  for (const [code, count] of folderCountsBefore) {
    const project = projects.find((item) => item.code === code);
    if (project !== undefined) project.counts.folders = count;
  }
  folderCountsBefore.clear();
  layoutMemory = { orders: {}, collapsed: {} };
  try {
    layoutDevice()?.removeItem(layoutStorageKey);
  } catch {
    return;
  }
};

export const isSlideDeleted = (slideId: string): boolean => deletedSlides.has(slideId);

export const deletedSlideEntries = (): [string, string][] => [...deletedSlides];

export const markSlideDeleted = (slideId: string): void => {
  deletedSlides.set(slideId, new Date().toISOString());
};

export const unmarkSlideDeleted = (slideId: string): void => {
  deletedSlides.delete(slideId);
};

export const moveSlideToProject = (slide: ScenarioSlide, code: ScenarioSlide["project"]): void => {
  if (!movedFrom.has(slide.id)) movedFrom.set(slide.id, slide.folderName);
  if (!movedFromProject.has(slide.id)) movedFromProject.set(slide.id, slide.project);
  slide.project = code;
  slide.folderName = null;
};

export const liveSlides = (): ScenarioSlide[] =>
  slides.filter((slide) => !isSlideDeleted(slide.id));

export const isFolderDeleted = (folderId: string): boolean => deletedFolders.has(folderId);

const nextFreeLabel = (label: string, taken: Set<string>): string => {
  if (!taken.has(label)) return label;
  let number = 2;
  while (true) {
    const suffix = ` (${number})`;
    const candidate = `${label.slice(0, labelLength - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
    number += 1;
  }
};

const heldBySignedOffTask = (slide: ScenarioSlide) =>
  slide.project === "P07" && slide.folderName === "S26-04812" && slide.label === "A1";

const projectIdOf = (idOrCode: string) =>
  projects.find((item) => item.id === idOrCode || item.code === idOrCode)?.id ?? idOrCode;

const problem = (status: number, title: string, code: string) =>
  HttpResponse.json(
    { type: "about:blank", title, status, code },
    { status, headers: { "content-type": "application/problem+json" } },
  );

export const editedSlideLabel = (slide: ScenarioSlide): string =>
  slideEdits.get(slide.id)?.label ?? slide.label;

export const editedSlideStain = (slide: ScenarioSlide): string =>
  slideEdits.get(slide.id)?.stain ?? slide.stain;

const toSlideDetail = (slide: ScenarioSlide): SlideDetail => ({
  id: slide.id,
  label: slide.label,
  barcode: null,
  stain: slide.stain,
  ...slideEdits.get(slide.id),
});

const folderOverlayOf = (folderId: string): CaseOverlay | undefined => {
  const found = folders.find((item) => item.id === folderId);
  if (found === undefined) return undefined;
  if (found.project !== groupedProject)
    return caseOverlays.find((item) => item.label === found.label);
  const siblings = folders.filter((item) => item.project === groupedProject);
  return caseOverlays[siblings.indexOf(found)];
};

const slidesOfFolder = (folderId: string): ScenarioSlide[] => {
  const found = folders.find((item) => item.id === folderId);
  if (found === undefined) return [];
  const overlay = folderOverlayOf(folderId);
  const borrowed =
    overlay !== undefined && found.project === groupedProject && overlay.label !== found.label;
  const inFolder = liveSlides().filter((slide) =>
    borrowed
      ? slide.folderName === overlay.label && slide.project === "P07"
      : slide.folderName === found.label && slide.project === found.project,
  );
  const order = folderOrders.get(folderId) ?? [];
  const rank = (slide: ScenarioSlide) => {
    const at = order.indexOf(slide.id);
    return at === -1 ? order.length + inFolder.indexOf(slide) : at;
  };
  return [...inFolder].sort((first, second) => rank(first) - rank(second));
};

export const toFolderDetail = (folderId: string): FolderDetail | null => {
  if (deletedFolders.has(folderId)) return null;
  const found = folders.find((item) => item.id === folderId);
  if (found === undefined) return null;
  const project = projects.find((item) => item.code === found.project);
  if (project === undefined) return null;
  return {
    id: found.id,
    project_id: project.id,
    name: folderOverlayOf(folderId)?.label ?? found.label,
    slides: slidesOfFolder(folderId).map(toSlideDetail),
  };
};

const folderOfSlide = (slide: ScenarioSlide) =>
  folders.find(
    (item) =>
      !deletedFolders.has(item.id) &&
      item.label === slide.folderName &&
      item.project === slide.project,
  );

export const folderHandlers = (): RequestHandler[] => [
  http.get<{ projectId: string }>("*/api/projects/:projectId/folders", ({ params }) => {
    const projectId = projectIdOf(params.projectId);
    const summaries = folders.flatMap((item) => {
      if (deletedFolders.has(item.id)) return [];
      const project = projects.find((candidate) => candidate.code === item.project);
      if (project === undefined || project.id !== projectId) return [];
      return [{ id: item.id, project_id: project.id, name: item.label, created_at: scenarioNow }];
    });
    return HttpResponse.json(orderProjectFolders(projectId, summaries));
  }),
  http.put<{ projectId: string }>(
    "*/api/projects/:projectId/folders/order",
    async ({ params, request }) => {
      const project = projects.find(
        (candidate) => candidate.id === params.projectId || candidate.code === params.projectId,
      );
      if (project === undefined) return problem(404, "Project not found", "not-found");
      const order = (await request.json()) as FolderOrder;
      const live = new Set(
        folders
          .filter((item) => !deletedFolders.has(item.id) && item.project === project.code)
          .map((item) => item.id),
      );
      const unique = new Set(order.folder_ids);
      if (
        order.folder_ids.length !== live.size ||
        unique.size !== live.size ||
        order.folder_ids.some((id) => !live.has(id))
      ) {
        return problem(
          409,
          "The folders changed. Reload the page and drag again",
          "folder-order-stale",
        );
      }
      const layout = readFolderLayout();
      writeFolderLayout({
        ...layout,
        orders: { ...layout.orders, [project.id]: order.folder_ids },
      });
      return HttpResponse.json(order);
    },
  ),
  http.put<{ projectId: string; folderId: string }>(
    "*/api/projects/:projectId/folders/:folderId/start",
    async ({ params, request }) => {
      const project = projects.find(
        (candidate) => candidate.id === params.projectId || candidate.code === params.projectId,
      );
      if (project === undefined) return problem(404, "Project not found", "not-found");
      const folder = folders.find(
        (item) =>
          !deletedFolders.has(item.id) &&
          item.id === params.folderId &&
          item.project === project.code,
      );
      if (folder === undefined) return problem(404, "Folder not found", "folder-not-found");
      const start = (await request.json()) as FolderStart;
      const layout = readFolderLayout();
      writeFolderLayout({
        ...layout,
        collapsed: { ...layout.collapsed, [folder.id]: start.starts_collapsed },
      });
      const result: FolderStartState = {
        id: folder.id,
        starts_collapsed: start.starts_collapsed,
      };
      return HttpResponse.json(result);
    },
  ),
  http.get<{ projectId: string; folderId: string }>(
    "*/api/projects/:projectId/folders/:folderId",
    ({ params }) => {
      const detail = toFolderDetail(params.folderId);
      if (detail !== null && detail.project_id === projectIdOf(params.projectId))
        return HttpResponse.json(detail);
      return params.folderId.startsWith("00000000-0000-4000-8004-")
        ? problem(404, "Folder not found", "folder-not-found")
        : undefined;
    },
  ),
  http.post<{ projectId: string }>(
    "*/api/projects/:projectId/folders",
    async ({ params, request }) => {
      const draft = (await request.json()) as FolderDraft;
      const project = projects.find(
        (candidate) => candidate.id === params.projectId || candidate.code === params.projectId,
      );
      if (project === undefined) return problem(404, "Project not found", "not-found");
      if (
        folders.some(
          (item) =>
            !deletedFolders.has(item.id) &&
            item.project === project.code &&
            item.label === draft.name,
        )
      ) {
        return problem(
          409,
          "This folder name is already used in this project",
          "folder-name-taken",
        );
      }
      const created = {
        id: uuid(4, 100 + folders.length),
        label: draft.name,
        project: project.code,
        folder: "",
      };
      folders.push(created);
      if (!folderCountsBefore.has(project.code))
        folderCountsBefore.set(project.code, project.counts.folders);
      project.counts.folders += 1;
      const detail = toFolderDetail(created.id);
      return detail === null
        ? problem(500, "The folder was not saved", "internal")
        : HttpResponse.json(detail, { status: 201 });
    },
  ),
  http.patch<{ projectId: string; folderId: string }>(
    "*/api/projects/:projectId/folders/:folderId",
    async ({ params, request }) => {
      const project = projects.find(
        (candidate) => candidate.id === params.projectId || candidate.code === params.projectId,
      );
      if (project === undefined) return problem(404, "Project not found", "not-found");
      const folder = folders.find(
        (item) =>
          !deletedFolders.has(item.id) &&
          item.id === params.folderId &&
          item.project === project.code,
      );
      if (folder === undefined) return problem(404, "Folder not found", "folder-not-found");
      const change = (await request.json()) as FolderRename;
      const nextName = change.name.trim();
      if (nextName === "" || nextName === "~" || nextName.length > 100)
        return problem(422, "Give a valid folder name", "validation");
      if (
        folders.some(
          (item) =>
            !deletedFolders.has(item.id) &&
            item.id !== folder.id &&
            item.project === project.code &&
            item.label === nextName,
        )
      ) {
        return problem(
          409,
          "This folder name is already used in this project",
          "folder-name-taken",
        );
      }
      if (slidesOfFolder(folder.id).some(heldBySignedOffTask)) {
        return problem(
          409,
          "A signed-off task holds a slide in this folder. An owner can reopen it",
          "task-signed-off",
        );
      }
      if (nextName !== folder.label) {
        if (!renamedFrom.has(folder.id)) renamedFrom.set(folder.id, folder.label);
        const previous = folder.label;
        folder.label = nextName;
        for (const slide of slides) {
          if (slide.project === project.code && slide.folderName === previous) {
            if (!movedFrom.has(slide.id)) movedFrom.set(slide.id, slide.folderName);
            slide.folderName = nextName;
          }
        }
      }
      const detail = toFolderDetail(folder.id);
      return detail === null
        ? problem(404, "Folder not found", "folder-not-found")
        : HttpResponse.json(detail);
    },
  ),
  http.delete<{ projectId: string; folderId: string }>(
    "*/api/projects/:projectId/folders/:folderId",
    ({ params }) => {
      const project = projects.find(
        (candidate) => candidate.id === params.projectId || candidate.code === params.projectId,
      );
      if (project === undefined) return problem(404, "Project not found", "not-found");
      const folder = folders.find(
        (item) =>
          !deletedFolders.has(item.id) &&
          item.id === params.folderId &&
          item.project === project.code,
      );
      if (folder === undefined) return problem(404, "Folder not found", "folder-not-found");
      const inFolder = slidesOfFolder(folder.id);
      if (inFolder.some(heldBySignedOffTask)) {
        return problem(
          409,
          "A signed-off task holds a slide in this folder. An owner can reopen it",
          "task-signed-off",
        );
      }
      const taken = new Set(
        slides
          .filter((slide) => slide.project === project.code && slide.folderName === null)
          .map(editedSlideLabel),
      );
      const direct = inFolder.filter((slide) => !taken.has(editedSlideLabel(slide)));
      const clashing = inFolder.filter((slide) => taken.has(editedSlideLabel(slide)));
      for (const slide of direct) {
        if (!movedFrom.has(slide.id)) movedFrom.set(slide.id, slide.folderName);
        slide.folderName = null;
        taken.add(editedSlideLabel(slide));
      }
      for (const slide of clashing) {
        if (!movedFrom.has(slide.id)) movedFrom.set(slide.id, slide.folderName);
        const assigned = nextFreeLabel(editedSlideLabel(slide), taken);
        taken.add(assigned);
        slideEdits.set(slide.id, { ...slideEdits.get(slide.id), label: assigned });
        slide.folderName = null;
      }
      deletedFolders.add(folder.id);
      if (!folderCountsBefore.has(project.code))
        folderCountsBefore.set(project.code, project.counts.folders);
      project.counts.folders = Math.max(0, project.counts.folders - 1);
      const deleted: FolderDeleted = { id: folder.id, slides_moved: inFolder.length };
      return HttpResponse.json(deleted);
    },
  ),
  http.patch<{ slideId: string }>("*/api/slides/:slideId", async ({ params, request }) => {
    const slide = slides.find((item) => item.id === params.slideId);
    if (slide === undefined) return problem(404, "Slide not found", "not-found");
    const change = (await request.json()) as SlideDetailsChange;
    const before = toSlideDetail(slide);
    if (change.label != null && change.label !== before.label) {
      const owner = folderOfSlide(slide);
      const siblings = owner
        ? slidesOfFolder(owner.id)
        : slides.filter((item) => item.project === slide.project && item.folderName === null);
      if (
        siblings.some((item) => item.id !== slide.id && toSlideDetail(item).label === change.label)
      )
        return problem(
          409,
          "Another slide in this folder already has this label",
          "slide-label-taken",
        );
    }
    const edit: SlideEdit = { ...slideEdits.get(slide.id) };
    if (change.label != null) edit.label = change.label;
    if (change.stain != null) edit.stain = change.stain;
    slideEdits.set(slide.id, edit);
    return HttpResponse.json(toSlideDetail(slide));
  }),
  http.post<{ slideId: string }>("*/api/slides/:slideId/move", async ({ params, request }) => {
    const slide = slides.find((item) => item.id === params.slideId);
    if (slide === undefined) return problem(404, "Slide not found", "not-found");
    const move = (await request.json()) as SlideMove;
    const target =
      move.folder_id === null
        ? { id: null, label: null, project: slide.project }
        : folders.find((item) => item.id === move.folder_id);
    if (target === undefined) return problem(404, "Folder not found", "folder-not-found");
    if (target.project !== slide.project)
      return problem(
        400,
        "A slide moves only to another folder in its own project",
        "folder-outside-project",
      );
    if (target.label === slide.folderName)
      return problem(400, "The slide is already in this folder", "slide-already-in-folder");
    if (heldBySignedOffTask(slide))
      return problem(
        409,
        "A task that holds this slide is signed off. An owner can reopen it",
        "task-signed-off",
      );
    const from = folderOfSlide(slide);
    if (!movedFrom.has(slide.id)) movedFrom.set(slide.id, slide.folderName);
    slide.folderName = target.label;
    const moved: SlideMoved = {
      slide_id: slide.id,
      from_folder_id: from?.id ?? null,
      to_folder_id: target.id,
      result_set_ids: [],
      task_ids: [],
    };
    return HttpResponse.json(moved);
  }),
  http.put<{ folderId: string }>(
    "*/api/projects/:projectId/folders/:folderId/slide-order",
    async ({ params, request }) => {
      const current = slidesOfFolder(params.folderId).map((slide) => slide.id);
      if (toFolderDetail(params.folderId) === null)
        return problem(404, "Folder not found", "folder-not-found");
      const { slide_ids: listed } = (await request.json()) as SlideOrder;
      if (new Set(listed).size !== listed.length || listed.some((id) => !current.includes(id)))
        return problem(
          400,
          "Every slide in the order must belong to this folder, once",
          "slide-outside-folder",
        );
      folderOrders.set(params.folderId, [
        ...listed,
        ...current.filter((id) => !listed.includes(id)),
      ]);
      return HttpResponse.json(toFolderDetail(params.folderId));
    },
  ),
];
