import { HttpResponse, http, type RequestHandler } from "msw";
import type {
  FolderDetail,
  FolderDraft,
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

export const resetSlideEdits = () => {
  slideEdits.clear();
  folderOrders.clear();
  for (const [id, label] of movedFrom) {
    const slide = slides.find((item) => item.id === id);
    if (slide !== undefined) slide.caseLabel = label;
  }
  movedFrom.clear();
};

const heldBySignedOffTask = (slide: ScenarioSlide) =>
  slide.project === "P07" && slide.caseLabel === "S26-04812" && slide.label === "A1";

const projectIdOf = (idOrCode: string) =>
  projects.find((item) => item.id === idOrCode || item.code === idOrCode)?.id ?? idOrCode;

const problem = (status: number, title: string, code: string) =>
  HttpResponse.json(
    { type: "about:blank", title, status, code },
    { status, headers: { "content-type": "application/problem+json" } },
  );

export const editedSlideLabel = (slide: ScenarioSlide): string =>
  slideEdits.get(slide.id)?.label ?? slide.label;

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
  const inFolder = slides.filter((slide) =>
    borrowed
      ? slide.caseLabel === overlay.label && slide.project === "P07"
      : slide.caseLabel === found.label && slide.project === found.project,
  );
  const order = folderOrders.get(folderId) ?? [];
  const rank = (slide: ScenarioSlide) => {
    const at = order.indexOf(slide.id);
    return at === -1 ? order.length + inFolder.indexOf(slide) : at;
  };
  return [...inFolder].sort((first, second) => rank(first) - rank(second));
};

export const toFolderDetail = (folderId: string): FolderDetail | null => {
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
  folders.find((item) => item.label === slide.caseLabel && item.project === slide.project);

export const folderHandlers = (): RequestHandler[] => [
  http.get<{ projectId: string }>("*/api/projects/:projectId/folders", ({ params }) => {
    const summaries = folders.flatMap((item) => {
      const project = projects.find((candidate) => candidate.code === item.project);
      if (project === undefined || project.id !== projectIdOf(params.projectId)) return [];
      return [{ id: item.id, project_id: project.id, name: item.label, created_at: scenarioNow }];
    });
    return HttpResponse.json(summaries);
  }),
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
      if (folders.some((item) => item.project === project.code && item.label === draft.name)) {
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
        specimen: "",
        folder: "",
      };
      folders.push(created);
      project.counts.folders += 1;
      const detail = toFolderDetail(created.id);
      return detail === null
        ? problem(500, "The folder was not saved", "internal")
        : HttpResponse.json(detail, { status: 201 });
    },
  ),
  http.patch<{ slideId: string }>("*/api/slides/:slideId", async ({ params, request }) => {
    const slide = slides.find((item) => item.id === params.slideId);
    if (slide === undefined) return problem(404, "Slide not found", "not-found");
    const change = (await request.json()) as SlideDetailsChange;
    const before = toSlideDetail(slide);
    if (change.label != null && change.label !== before.label) {
      const owner = folderOfSlide(slide);
      const siblings = owner ? slidesOfFolder(owner.id) : [];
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
    if (target.label === slide.caseLabel)
      return problem(400, "The slide is already in this folder", "slide-already-in-folder");
    if (heldBySignedOffTask(slide))
      return problem(
        409,
        "A task that holds this slide is signed off. An owner can reopen it",
        "task-signed-off",
      );
    const from = folderOfSlide(slide);
    if (!movedFrom.has(slide.id)) movedFrom.set(slide.id, slide.caseLabel);
    slide.caseLabel = target.label;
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
