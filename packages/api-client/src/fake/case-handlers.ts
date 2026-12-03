import { HttpResponse, http, type RequestHandler } from "msw";
import type {
  CaseDetail,
  SlideDetail,
  SlideDetailsChange,
  SlideMove,
  SlideMoved,
  SlideOrder,
  SpecimenDetail,
} from "../generated/api.ts";
import { cases, projects, type ScenarioSlide, scenarioNow, slides } from "./scenario.ts";
import { type ClinicalCase, clinicalCases, clinicalProject } from "./scenario-clinical.ts";
import { participantRequester } from "./study-participant.ts";

type SlideEdit = Partial<Pick<SlideDetail, "label" | "stain" | "block_id" | "level">>;

const slideEdits = new Map<string, SlideEdit>();
const caseOrders = new Map<string, string[]>();
const movedFrom = new Map<string, string | null>();
const clinicalNotes = new Map<string, string | null>();
const requesters = new Map<string, string>();

export const setFakeRequester = (caseId: string, requestedBy: string | null | undefined) => {
  const trimmed = requestedBy?.trim();
  if (trimmed) requesters.set(caseId, trimmed);
  else requesters.delete(caseId);
};

export const resetSlideEdits = () => {
  slideEdits.clear();
  caseOrders.clear();
  clinicalNotes.clear();
  requesters.clear();
  for (const [id, label] of movedFrom) {
    const slide = slides.find((item) => item.id === id);
    if (slide !== undefined) slide.caseLabel = label;
  }
  movedFrom.clear();
};

const heldBySignedOffTask = (slide: ScenarioSlide) =>
  slide.project === "P07" && slide.caseLabel === "S26-04812" && slide.label === "A1";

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
  block_id: null,
  barcode: null,
  stain: slide.stain,
  level: null,
  restricted_images: [],
  ...slideEdits.get(slide.id),
});

const clinicalCaseOf = (caseId: string): ClinicalCase | undefined => {
  const found = cases.find((item) => item.id === caseId);
  if (found === undefined) return undefined;
  if (found.project !== clinicalProject)
    return clinicalCases.find((item) => item.label === found.label);
  const siblings = cases.filter((item) => item.project === clinicalProject);
  return clinicalCases[siblings.indexOf(found)];
};

const slidesOfCase = (caseId: string): ScenarioSlide[] => {
  const found = cases.find((item) => item.id === caseId);
  if (found === undefined) return [];
  const clinical = clinicalCaseOf(caseId);
  const borrowed =
    clinical !== undefined && found.project === clinicalProject && clinical.label !== found.label;
  const inCase = slides.filter((slide) =>
    borrowed
      ? slide.caseLabel === clinical.label && slide.project === "P07"
      : slide.caseLabel === found.label && slide.project === found.project,
  );
  const order = caseOrders.get(caseId) ?? [];
  const rank = (slide: ScenarioSlide) => {
    const at = order.indexOf(slide.id);
    return at === -1 ? order.length + inCase.indexOf(slide) : at;
  };
  return [...inCase].sort((first, second) => rank(first) - rank(second));
};

const specimensOf = (label: string): SpecimenDetail[] => {
  const clinical = clinicalCases.find((item) => item.label === label);
  if (clinical === undefined) return [];
  return [
    {
      id: `fake-specimen-${label}`,
      letter: "A",
      type: null,
      site: clinical.site,
      laterality: "unknown",
      procedure: null,
      collected_at: null,
      received_at: clinical.receivedAt,
      blocks: [],
    },
  ];
};

const clinicalNoteOf = (caseId: string, label: string): string | null => {
  if (clinicalNotes.has(caseId)) return clinicalNotes.get(caseId) ?? null;
  const shown = clinicalCaseOf(caseId)?.label ?? label;
  return clinicalCases.find((item) => item.label === shown)?.clinical ?? null;
};

export const toCaseDetail = (caseId: string): CaseDetail | null => {
  const found = cases.find((item) => item.id === caseId);
  if (found === undefined) return null;
  const project = projects.find((item) => item.code === found.project);
  if (project === undefined) return null;
  const index = cases.indexOf(found) + 1;
  return {
    id: found.id,
    project_id: project.id,
    label: clinicalCaseOf(caseId)?.label ?? found.label,
    source: "manual",
    patient:
      project.privacy === "clinical"
        ? {
            id: `fake-patient-${index}`,
            name: `Fake Patient ${index}`,
            mrn: `FAKE-${String(index).padStart(4, "0")}`,
            birth_date: null,
            sex: "unknown",
            age_years: null,
          }
        : null,
    clinical_note: project.privacy === "clinical" ? clinicalNoteOf(caseId, found.label) : null,
    requested_by: requesters.get(caseId) ?? participantRequester(found.label),
    specimens: specimensOf(clinicalCaseOf(caseId)?.label ?? found.label),
    slides: slidesOfCase(caseId).map(toSlideDetail),
  };
};

const caseOfSlide = (slide: ScenarioSlide) =>
  cases.find((item) => item.label === slide.caseLabel && item.project === slide.project);

export const caseHandlers = (): RequestHandler[] => [
  http.get("*/api/cases", ({ request }) => {
    const projectId = new URL(request.url).searchParams.get("project_id");
    const summaries = cases.flatMap((item) => {
      const project = projects.find((candidate) => candidate.code === item.project);
      if (project === undefined || (projectId !== null && project.id !== projectId)) return [];
      return [{ id: item.id, project_id: project.id, label: item.label, created_at: scenarioNow }];
    });
    return HttpResponse.json(summaries);
  }),
  http.get<{ caseId: string }>("*/api/cases/:caseId", ({ params }) => {
    const detail = toCaseDetail(params.caseId);
    if (detail !== null) return HttpResponse.json(detail);
    return params.caseId.startsWith("00000000-0000-4000-8004-")
      ? problem(404, "Case not found", "not-found")
      : undefined;
  }),
  http.patch<{ slideId: string }>("*/api/slides/:slideId", async ({ params, request }) => {
    const slide = slides.find((item) => item.id === params.slideId);
    if (slide === undefined) return problem(404, "Slide not found", "not-found");
    const change = (await request.json()) as SlideDetailsChange;
    const before = toSlideDetail(slide);
    if (change.label != null && change.label !== before.label) {
      const owner = caseOfSlide(slide);
      const siblings = owner ? slidesOfCase(owner.id) : [];
      if (
        siblings.some((item) => item.id !== slide.id && toSlideDetail(item).label === change.label)
      )
        return problem(
          409,
          "Another slide in this case already has this label",
          "slide-label-taken",
        );
    }
    const edit: SlideEdit = { ...slideEdits.get(slide.id) };
    if (change.label != null) edit.label = change.label;
    if (change.stain != null) edit.stain = change.stain;
    if (change.block_id !== undefined) edit.block_id = change.block_id;
    if (change.level !== undefined) edit.level = change.level;
    slideEdits.set(slide.id, edit);
    return HttpResponse.json(toSlideDetail(slide));
  }),
  http.post<{ slideId: string }>("*/api/slides/:slideId/move", async ({ params, request }) => {
    const slide = slides.find((item) => item.id === params.slideId);
    if (slide === undefined) return problem(404, "Slide not found", "not-found");
    const move = (await request.json()) as SlideMove;
    const target =
      move.case_id === null
        ? { id: null, label: null, project: slide.project }
        : cases.find((item) => item.id === move.case_id);
    if (target === undefined) return problem(404, "Case not found", "not-found");
    if (target.project !== slide.project)
      return problem(
        400,
        "A slide moves only to another case in its own project",
        "case-outside-project",
      );
    if (target.label === slide.caseLabel)
      return problem(400, "The slide is already in this case", "slide-already-in-case");
    if (heldBySignedOffTask(slide))
      return problem(
        409,
        "A task that holds this slide is signed off. An owner can reopen it",
        "task-signed-off",
      );
    const from = caseOfSlide(slide);
    if (!movedFrom.has(slide.id)) movedFrom.set(slide.id, slide.caseLabel);
    slide.caseLabel = target.label;
    const moved: SlideMoved = {
      slide_id: slide.id,
      from_case_id: from?.id ?? null,
      to_case_id: target.id,
      result_set_ids: [],
      task_ids: [],
      block_cleared: false,
    };
    return HttpResponse.json(moved);
  }),
  http.put<{ caseId: string }>("*/api/cases/:caseId/slide-order", async ({ params, request }) => {
    const current = slidesOfCase(params.caseId).map((slide) => slide.id);
    if (toCaseDetail(params.caseId) === null) return problem(404, "Case not found", "not-found");
    const { slide_ids: listed } = (await request.json()) as SlideOrder;
    if (new Set(listed).size !== listed.length || listed.some((id) => !current.includes(id)))
      return problem(
        400,
        "Every slide in the order must belong to this case, once",
        "slide-outside-case",
      );
    caseOrders.set(params.caseId, [...listed, ...current.filter((id) => !listed.includes(id))]);
    return HttpResponse.json(toCaseDetail(params.caseId));
  }),
  http.put<{ caseId: string }>("*/api/cases/:caseId/clinical-note", async ({ params, request }) => {
    const detail = toCaseDetail(params.caseId);
    if (detail === null) return problem(404, "Case not found", "not-found");
    const project = projects.find((item) => item.id === detail.project_id);
    if (project?.privacy !== "clinical")
      return problem(400, "A de-identified project holds no patient data", "de-identified-project");
    const { note } = (await request.json()) as { note: string | null };
    clinicalNotes.set(params.caseId, note?.trim() || null);
    return HttpResponse.json(toCaseDetail(params.caseId));
  }),
  http.put<{ caseId: string }>("*/api/cases/:caseId/requested-by", async ({ params, request }) => {
    if (toCaseDetail(params.caseId) === null) return problem(404, "Case not found", "not-found");
    const { requested_by: requestedBy } = (await request.json()) as {
      requested_by: string | null;
    };
    setFakeRequester(params.caseId, requestedBy);
    return HttpResponse.json(toCaseDetail(params.caseId));
  }),
];
