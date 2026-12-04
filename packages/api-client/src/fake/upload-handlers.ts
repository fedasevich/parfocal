import { HttpResponse, http, type RequestHandler } from "msw";
import {
  Certainty,
  FileKind,
  FolderRule,
  FoldersFrom,
  type HeatmapFacts,
  type ImportCheck,
  IngestStatus,
  Outcome,
  PairBy,
  type ResultPairing,
  type ResultSet,
  Rule,
  type SlideChoice,
  SlideOutcome,
  type SortedSlide,
  type Sorting,
  type SortingRequest,
  UploadKind,
  type UploadState,
  UploadStatus,
} from "../generated/api.ts";
import { folders, projects, slides, uuid } from "./scenario.ts";

const slideExtensions = new Set([
  "svs",
  "ndpi",
  "scn",
  "mrxs",
  "vms",
  "vmu",
  "bif",
  "tif",
  "tiff",
  "czi",
  "vsi",
  "qptiff",
  "isyntax",
  "dcm",
]);
const resultExtensions = new Set([
  "geojson",
  "json",
  "csv",
  "tsv",
  "png",
  "jpg",
  "jpeg",
  "parquet",
  "npy",
  "npz",
]);

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const dirOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const stemOf = (path: string) => {
  const name = nameOf(path);
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? name : name.slice(0, dot);
};
const extensionOf = (path: string) => {
  const name = nameOf(path);
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
};

const kindOf = (path: string, given: FileKind | null | undefined): FileKind => {
  if (given) return given;
  if (slideExtensions.has(extensionOf(path))) return FileKind.slide;
  if (resultExtensions.has(extensionOf(path))) return FileKind.result;
  return FileKind.other;
};

const sameStem = (result: string, slide: string) => {
  const a = result.toLowerCase();
  const b = slide.toLowerCase();
  if (a === b) return true;
  return a.startsWith(b) && /[^a-z0-9]/.test(a.charAt(b.length));
};

const longest = (paths: string[]) =>
  paths.toSorted((a, b) => stemOf(b).length - stemOf(a).length)[0] ?? null;

const pairOf = (
  path: string,
  slidePaths: string[],
  by: PairBy,
): { slide: string | null; rule: Rule | null } => {
  if (by === PairBy.embedded) return { slide: null, rule: null };
  const stem = stemOf(path);
  const dir = dirOf(path);
  if (by === PairBy.auto) {
    const beside = longest(
      slidePaths.filter((slide) => dirOf(slide) === dir && sameStem(stem, stemOf(slide))),
    );
    if (beside !== null) return { slide: beside, rule: Rule["next-to-slide"] };
    const folder = nameOf(dir).toLowerCase();
    const inFolder = slidePaths.find(
      (slide) =>
        folder !== "" && dirOf(slide) === dirOf(dir) && stemOf(slide).toLowerCase() === folder,
    );
    if (inFolder !== undefined) return { slide: inFolder, rule: Rule["folder-named-like-slide"] };
  }
  const named = longest(slidePaths.filter((slide) => sameStem(stem, stemOf(slide))));
  return named === null ? { slide: null, rule: null } : { slide: named, rule: Rule["file-name"] };
};

const foldersOf = (path: string) => {
  const dir = dirOf(path);
  return dir === "" ? [] : dir.split("/");
};

const sharedFolders = (paths: string[]) => {
  const first = paths[0];
  if (first === undefined) return [];
  const shared = foldersOf(first);
  for (const path of paths.slice(1)) {
    const folders = foldersOf(path);
    let length = 0;
    while (length < Math.min(shared.length, folders.length) && shared[length] === folders[length]) {
      length += 1;
    }
    shared.length = length;
  }
  return shared;
};

const sortFiles = (request: SortingRequest): Sorting => {
  const kinds = new Map(request.files.map((file) => [file.path, kindOf(file.path, file.kind)]));
  const paths = request.files.map((file) => file.path);
  const slidePaths = paths.filter((path) => kinds.get(path) === FileKind.slide);
  const root = sharedFolders(paths);
  const flat =
    root.length > 0 && slidePaths.every((path) => foldersOf(path).length === root.length);
  const above = flat ? root.length - 1 : root.length;
  const labelOf = (path: string): string | null => {
    const decision = request.slide_decisions?.find((item) => item.path === path);
    if (decision?.in_project) return null;
    if (decision?.folder_name) return decision.folder_name;
    if (request.folders === FoldersFrom.none) return null;
    const dir = dirOf(path);
    return foldersOf(path).length > above ? nameOf(dir) : null;
  };
  const project = projects.find((candidate) => candidate.id === request.project_id);
  const slides: SortedSlide[] = slidePaths.map((path) => {
    const label = labelOf(path);
    const known =
      label === null
        ? undefined
        : folders.find((item) => item.label === label && item.project === project?.code);
    const copy = stemOf(path).startsWith("dup-");
    const keep = request.slide_decisions?.find((item) => item.path === path)?.keep;
    const skipped = copy ? keep !== true : keep === false;
    return {
      path,
      outcome: skipped
        ? SlideOutcome["left-out"]
        : label === null
          ? SlideOutcome["in-project"]
          : SlideOutcome["in-folder"],
      folder: label === null ? null : { name: label, folder_id: known?.id ?? null },
      rule: label === null ? null : FolderRule.folder,
      duplicate_of: copy ? uuid(5, 1) : null,
    };
  });
  const results: ResultPairing[] = paths
    .filter((path) => kinds.get(path) === FileKind.result)
    .map((path) => {
      const picked = request.result_decisions?.find((item) => item.path === path);
      const found =
        picked?.slide_path != null
          ? { slide: picked.slide_path, rule: Rule.picked }
          : pairOf(path, slidePaths, request.by ?? PairBy.auto);
      return {
        path,
        outcome: found.slide === null ? Outcome.unmatched : Outcome.paired,
        slide: found.slide === null ? null : { path: found.slide, slide_id: null },
        rule: found.rule,
        certainty: found.slide === null ? null : Certainty.sure,
        candidates: [],
      };
    });
  const others = paths.filter((path) => kinds.get(path) === FileKind.other);
  const sizeOf = (path: string) => request.files.find((file) => file.path === path)?.size ?? 0;
  const needed = [
    ...slides
      .filter((slide) => slide.outcome !== SlideOutcome["left-out"])
      .map((slide) => slide.path),
    ...results.filter((result) => result.slide !== null).map((result) => result.path),
  ].reduce((sum, path) => sum + sizeOf(path), 0);
  const full = slidePaths.some((path) => stemOf(path).startsWith("full-"));
  const room = full
    ? { used_bytes: 3_800_000_000, needed_bytes: needed, allowance_bytes: 3_800_000_000 }
    : { used_bytes: 0, needed_bytes: needed, allowance_bytes: null };
  return { slides, results, others, new_folders: [], room };
};

const apply = (request: SortingRequest): Sorting => {
  const sorting = sortFiles(request);
  const project = projects.find((candidate) => candidate.id === request.project_id);
  if (project === undefined) return sorting;
  const fresh: string[] = [];
  for (const slide of sorting.slides) {
    if (slide.folder === null) continue;
    const label = slide.folder.name;
    let item = folders.find(
      (candidate) => candidate.label === label && candidate.project === project.code,
    );
    if (item === undefined) {
      item = {
        id: uuid(4, 100 + folders.length),
        label,
        project: project.code,
        specimen: "",
        folder: "",
      };
      folders.push(item);
      project.counts.folders += 1;
      fresh.push(label);
    }
    slide.folder = { name: label, folder_id: item.id };
  }
  return { ...sorting, new_folders: fresh };
};

const stateOf = (uploadId: string, choice: SlideChoice): UploadState => ({
  upload_id: uploadId,
  project_id: projects[0]?.id ?? "",
  folder_id: null,
  kind: UploadKind.result,
  status: IngestStatus.uploading,
  upload_status: UploadStatus.open,
  job_id: null,
  step: null,
  slide_id: choice.slide_id ?? null,
  reason: null,
  failure_class: null,
  message: null,
  notices: [],
  result_format: null,
  slide_upload_id: choice.slide_upload_id ?? null,
  pairing_rule: Rule.picked,
  pairing_certainty: Certainty.sure,
  result_set_id: null,
});

const ingestLadder: { status: IngestStatus; step: string | null }[] = [
  { status: IngestStatus.waiting, step: null },
  { status: IngestStatus.processing, step: "tiles" },
  { status: IngestStatus.processing, step: "tissue" },
  { status: IngestStatus.processing, step: "results" },
  { status: IngestStatus.processing, step: "place" },
  { status: IngestStatus.processing, step: "place" },
  { status: IngestStatus.processing, step: "place" },
  { status: IngestStatus.ready, step: null },
];

const polls = new Map<string, number>();

export type FakeOverrides = {
  statuses?: Record<string, Partial<UploadState>>;
  problems?: ImportCheck;
  chosen?: unknown[];
  left?: string[];
  sets?: ResultSet[];
  heatmaps?: Record<string, { facts: HeatmapFacts; grid: number[] }>;
};

const overrides = (): FakeOverrides =>
  (globalThis as { __parfocalFake?: FakeOverrides }).__parfocalFake ?? {};

export const addedResultSets = (slideId: string): ResultSet[] => {
  const fake = overrides();
  const ready = new Set(
    Object.values(fake.statuses ?? {})
      .filter((state) => state.status === IngestStatus.ready)
      .map((state) => state.result_set_id),
  );
  return (fake.sets ?? []).filter((set) => set.slide_id === slideId && ready.has(set.id));
};

const overriddenState = (uploadId: string): UploadState | null => {
  const found = overrides().statuses?.[uploadId];
  return found === undefined
    ? null
    : {
        ...stateOf(uploadId, {}),
        upload_status: UploadStatus.completed,
        ...found,
      };
};

const statusOf = (uploadId: string): UploadState => {
  const forced = overriddenState(uploadId);
  if (forced !== null) return forced;
  const count = polls.get(uploadId) ?? 0;
  polls.set(uploadId, count + 1);
  const rung = ingestLadder[Math.min(count, ingestLadder.length - 1)];
  return {
    ...stateOf(uploadId, {}),
    kind: UploadKind.slide,
    upload_status: UploadStatus.completed,
    status: rung?.status ?? IngestStatus.ready,
    step: rung?.step ?? null,
    slide_id: slides[0]?.id ?? null,
  };
};

const noHeatmap = () =>
  HttpResponse.json(
    {
      type: "no-heatmap",
      code: "no-heatmap",
      title: "This result set has no heatmap",
      status: 404,
    },
    { status: 404 },
  );

export const uploadHandlers = (): RequestHandler[] => [
  http.get<{ setId: string }>("*/api/result-sets/:setId/heatmap", ({ params }) => {
    const found = overrides().heatmaps?.[params.setId];
    return found === undefined ? HttpResponse.json(null) : HttpResponse.json(found.facts);
  }),
  http.get<{ setId: string }>("*/api/result-sets/:setId/heatmap/grid", ({ params }) => {
    const found = overrides().heatmaps?.[params.setId];
    return found === undefined
      ? noHeatmap()
      : new HttpResponse(new Uint8Array(found.grid), {
          headers: { "content-type": "application/vnd.parfocal.heatmap-grid" },
        });
  }),
  http.get<{ uploadId: string }>("*/api/uploads/:uploadId/status", ({ params }) =>
    HttpResponse.json(statusOf(params.uploadId)),
  ),
  http.get<{ uploadId: string }>("*/api/uploads/:uploadId/problems", ({ params }) =>
    HttpResponse.json(
      overrides().problems ?? { upload_id: params.uploadId, readable: null, problems: [] },
    ),
  ),
  http.put<{ uploadId: string }>(
    "*/api/uploads/:uploadId/import-choices",
    async ({ params, request }) => {
      const fake = overrides();
      fake.chosen?.push(await request.json());
      if (fake.statuses !== undefined) {
        fake.statuses[params.uploadId] = {
          kind: UploadKind.result,
          status: IngestStatus.processing,
          reason: null,
          message: null,
        };
      }
      return HttpResponse.json(overriddenState(params.uploadId) ?? stateOf(params.uploadId, {}));
    },
  ),
  http.post<{ uploadId: string }>("*/api/uploads/:uploadId/leave-out", ({ params }) => {
    const fake = overrides();
    fake.left?.push(params.uploadId);
    if (fake.statuses !== undefined) {
      fake.statuses[params.uploadId] = {
        kind: UploadKind.result,
        status: IngestStatus.failed,
        reason: "upload-aborted",
        message: "Left out",
      };
    }
    return HttpResponse.json(overriddenState(params.uploadId) ?? stateOf(params.uploadId, {}));
  }),
  http.post("*/api/uploads/sorting", async ({ request }) =>
    HttpResponse.json(sortFiles((await request.json()) as SortingRequest)),
  ),
  http.post("*/api/uploads/sorting/apply", async ({ request }) =>
    HttpResponse.json(apply((await request.json()) as SortingRequest)),
  ),
  http.put<{ uploadId: string }>("*/api/uploads/:uploadId/slide", async ({ params, request }) =>
    HttpResponse.json(stateOf(params.uploadId, (await request.json()) as SlideChoice)),
  ),
];
