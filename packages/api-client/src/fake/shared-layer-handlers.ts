import { delay, HttpResponse, http, type RequestHandler } from "msw";
import type {
  AiObjectChanges,
  AiObjectEdit,
  AnnotateSlideStatus,
  AnnotationDraft,
  AnnotationEdit,
  CheckDraft,
  CheckProgress,
  CheckState,
  LayerObject,
  OrderedObject,
  ProjectClass,
  SharedAiObject,
  SharedAiObjects,
  SharedLayer,
  VersionedLayerGroups,
} from "../generated/api.ts";
import { fakeRefusal } from "./refusal-scene.ts";
import { type FakeRunCell, fakeRunCells } from "./run-stream-handlers.ts";
import { people, resultSets } from "./scenario.ts";
import { annotateStubTaskId } from "./scenario-review.ts";
import { resetFakeSentShapes, storedOnce } from "./sent-shapes.ts";
import { fakeView } from "./view.ts";

type LayerGroups = Omit<VersionedLayerGroups, "version">;

const storageKey = "parfocal.fake.shared-layer";

const uuid = (group: number, index: number) =>
  `00000000-0000-4000-8${String(group).padStart(3, "0")}-${String(index).padStart(12, "0")}`;

export const annotateTaskSlides = {
  withResults: uuid(5, 5),
  byHand: uuid(5, 14),
} as const;

export const annotateTaskClasses: ProjectClass[] = [
  { id: uuid(21, 1), key: 1, name: "Tumor cell", colour: "#f87171" },
  { id: uuid(21, 2), key: 2, name: "Lymphocyte", colour: "#c084fc" },
  { id: uuid(21, 3), key: 3, name: "Mitosis", colour: "#fbbf24" },
];

const resultSet = resultSets.find((set) => set.key === "sam") ?? resultSets[0];

const builtInSetOf = (slideId: string) =>
  slideId === annotateTaskSlides.withResults ? (resultSet?.id ?? null) : null;

const joinedRunsOf = (taskId: string, slideId: string): string[] =>
  readStore().runs[keyOf(taskId, slideId)] ?? [];

const resultSetOf = (taskId: string, slideId: string) =>
  builtInSetOf(slideId) ?? joinedRunsOf(taskId, slideId)[0] ?? null;

const runObjectOf = (cell: FakeRunCell): SharedAiObject => ({
  object: `C${cell.number}`,
  kind: "cell",
  number: cell.number,
  class_id: annotateTaskClasses[cell.classIndex % annotateTaskClasses.length]?.id ?? null,
  score: cell.score,
  probabilities: null,
  geometry: {
    type: "Polygon",
    coordinates: [[...cell.ring, cell.ring[0] ?? [0, 0]].map(([x, y]) => [x, y])],
  },
  check: "unchecked",
});

let bigAiCount = 0;
let bigCells: SharedAiObject[] = [];
const bigOpenTail = 5;

export function setFakeBigAiResult(count: number): void {
  bigAiCount = count > aiCells.length ? Math.floor(count) : 0;
  bigCells =
    bigAiCount === 0
      ? []
      : Array.from({ length: bigAiCount }, (_, index) => {
          const cell = aiCells[index];
          if (cell !== undefined) return cell;
          const column = index % 40;
          const row = Math.floor(index / 40);
          return {
            ...(aiCells[0] as SharedAiObject),
            object: `C${index + 1}`,
            number: index + 1,
            score: 0.5,
            geometry: square(100 + column * 60, 100 + row * 60, 40),
          };
        });
  bigLayer = [];
}

let bigLayer: LayerObject[] = [];

function bigSeededLayer(key: string): LayerObject[] {
  if (bigAiCount === 0 || !key.endsWith(`/${annotateTaskSlides.withResults}`)) return [];
  if (bigLayer.length > 0) return bigLayer;
  const now = stamp();
  bigLayer = bigCells.slice(0, bigAiCount - bigOpenTail).map((cell) => ({
    id: `seed-${cell.object}`,
    slide_id: annotateTaskSlides.withResults,
    kind: "cell",
    number: cell.number,
    code: cell.object,
    origin: "ai-confirmed",
    source: cell.object,
    geometry: { ...cell.geometry },
    class_id: null,
    text: null,
    version: 1,
    created_by_user_id: viewerId(),
    changed_by_user_id: viewerId(),
    created_at: now,
    updated_at: now,
    deleted_at: null,
  }));
  return bigLayer;
}

function aiObjectsOf(taskId: string, slideId: string): SharedAiObject[] {
  if (builtInSetOf(slideId) !== null) return bigAiCount === 0 ? aiCells : bigCells;
  const setId = resultSetOf(taskId, slideId);
  if (setId === null) return [];
  return (fakeRunCells(setId) ?? []).map(runObjectOf);
}

const square = (x: number, y: number, size: number): SharedAiObject["geometry"] => ({
  type: "Polygon",
  coordinates: [
    [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
      [x, y],
    ],
  ],
});

const aiCells: SharedAiObject[] = [0.42, 0.61, 0.73, 0.88, 0.55, 0.94].map((score, index) => ({
  object: `C${index + 1}`,
  kind: "cell",
  number: index + 1,
  class_id: annotateTaskClasses[index % 2]?.id ?? null,
  score,
  probabilities: [0, 1].map((position) => ({
    position,
    class_id: annotateTaskClasses[position]?.id ?? null,
    probability: position === index % 2 ? score : 1 - score,
  })),
  geometry: square(420 + index * 90, 380 + (index % 3) * 80, 50),
  check: "unchecked",
}));

const nameOf = (taskId: string, slideId: string) => {
  if (resultSetOf(taskId, slideId) === null) return null;
  return builtInSetOf(slideId) === null ? "HoVer-Net run" : (resultSet?.name ?? null);
};

export const toSharedAiObjects = (taskId: string, slideId: string): SharedAiObjects => {
  const objects = aiObjectsOf(taskId, slideId);
  return {
    task_id: taskId,
    slide_id: slideId,
    result_set_id: resultSetOf(taskId, slideId),
    result_name: nameOf(taskId, slideId),
    total: objects.length,
    offset: 0,
    objects,
  };
};

const scopedScoreBelow = 0.9;

export const annotateStoredOrder = (taskId: string, slideId: string): OrderedObject[] | null =>
  taskId === annotateStubTaskId && builtInSetOf(slideId) !== null
    ? (bigAiCount === 0 ? aiCells : bigCells)
        .filter((cell) => bigAiCount > 0 || (cell.score ?? 1) < scopedScoreBelow)
        .map(({ object, kind, number }) => ({ object, kind, number }))
    : null;

type Check = { checked_at: string | null; nothing_to_mark: boolean };

type SignOff = { at: string; by: string };

type Store = {
  layers: Record<string, LayerObject[]>;
  checks: Record<string, Check>;
  signOffs: Record<string, SignOff>;
  runs: Record<string, string[]>;
  groups: Record<string, LayerGroups>;
};

const empty = (): Store => ({ layers: {}, checks: {}, signOffs: {}, runs: {}, groups: {} });

let memory: Store = empty();

function session(): Storage | null {
  return typeof sessionStorage === "undefined" ? null : sessionStorage;
}

function readStore(): Store {
  const stored = session()?.getItem(storageKey);
  if (stored === null || stored === undefined) return memory;
  return { ...empty(), ...(JSON.parse(stored) as Store) };
}

function writeStore(store: Store): void {
  memory = store;
  session()?.setItem(storageKey, JSON.stringify(store));
}

export function resetFakeSharedLayer(): void {
  resetFakeSentShapes();
  memory = empty();
  session()?.removeItem(storageKey);
}

const keyOf = (taskId: string, slideId: string) => `${taskId}/${slideId}`;

const viewerId = () => people[fakeView().viewer].id;

const letters: Record<LayerObject["kind"], string> = {
  roi: "R",
  measurement: "M",
  region: "T",
  cell: "C",
  arrow: "A",
  text: "N",
};

const problem = (status: number, code: string, title: string) =>
  HttpResponse.json(
    { type: `https://parfocal.eu/problems/${code}`, title, status, code },
    { status, headers: { "content-type": "application/problem+json" } },
  );

const signedOff = () => problem(409, "slide-signed-off", "This slide is signed off");

const refusedWrite = () => {
  const refused = fakeRefusal();
  return refused === null ? null : problem(refused.status, refused.code, refused.title);
};

const sharedGroupsOf = (store: Store, params: Params): VersionedLayerGroups => {
  const groups = store.groups[keyOf(params.taskId, params.slideId)] ?? {
    groups: [],
    members: [],
    items: [],
  };
  return { ...groups, version: JSON.stringify(groups) };
};

const layerOf = (store: Store, key: string) => store.layers[key] ?? bigSeededLayer(key);

const live = (objects: readonly LayerObject[]) =>
  objects.filter((item) => item.deleted_at === null);

function progressOf(
  objects: readonly LayerObject[],
  taskId: string,
  slideId: string,
): CheckProgress | null {
  if (resultSetOf(taskId, slideId) === null) return null;
  const scope = aiObjectsOf(taskId, slideId).length;
  const copies = objects.filter((item) => item.source !== null);
  const confirmed = copies.filter((item) => item.origin === "ai-confirmed").length;
  const deleted = copies.filter((item) => item.deleted_at !== null).length;
  const edited = copies.filter(
    (item) => item.origin === "ai-edited" && item.deleted_at === null,
  ).length;
  const checked = confirmed + deleted + edited;
  return {
    scope,
    checked,
    unchecked: scope - checked,
    confirmed,
    edited,
    deleted,
  };
}

export function toAnnotateSlideStatus(taskId: string, slideId: string): AnnotateSlideStatus {
  const store = readStore();
  const key = keyOf(taskId, slideId);
  const check = store.checks[key] ?? { checked_at: null, nothing_to_mark: false };
  const signOff = store.signOffs[key];
  const progress = progressOf(layerOf(store, key), taskId, slideId);
  return {
    task_id: taskId,
    slide_id: slideId,
    experts: [{ user_id: viewerId(), ...check }],
    signed_off_at: signOff?.at ?? null,
    signed_off_by_user_id: signOff?.by ?? null,
    open_threads: 0,
    unchecked_objects: progress?.unchecked ?? 0,
    all_checked_required: false,
    check_progress: progress,
  };
}

const stamp = () => new Date().toISOString();

function newObject(
  slideId: string,
  existing: readonly LayerObject[],
  fields: Pick<LayerObject, "kind" | "class_id" | "origin" | "source"> & {
    geometry: object;
    text?: string | null;
    code?: string;
  },
): LayerObject {
  const number = existing.filter((item) => item.kind === fields.kind).length + 1;
  const now = stamp();
  return {
    id: crypto.randomUUID(),
    slide_id: slideId,
    kind: fields.kind,
    number,
    code:
      fields.code ??
      `${letters[fields.kind]}${number}${fields.kind === "region" || fields.kind === "cell" ? "+" : ""}`,
    origin: fields.origin,
    source: fields.source,
    geometry: { ...fields.geometry },
    class_id: fields.class_id,
    text: fields.text ?? null,
    version: 1,
    created_by_user_id: viewerId(),
    changed_by_user_id: viewerId(),
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

type Params = { taskId: string; slideId: string };

const base = "*/api/review-tasks/:taskId/slides/:slideId";

const placeOf = (params: Params) => `${keyOf(params.taskId, params.slideId)}/${viewerId()}`;

type LayerSignal = {
  task: string;
  slide: string;
  annotation: string;
  actor: string;
  objects: LayerObject[];
};

const layerChannelName = "parfocal-fake-layer";

let outgoing: BroadcastChannel | null = null;

const betweenBrowserTabs = (): boolean =>
  typeof window !== "undefined" && typeof BroadcastChannel !== "undefined";

function listenForColleagues(): void {
  if (outgoing !== null || !betweenBrowserTabs()) return;
  outgoing = new BroadcastChannel(layerChannelName);
  const incoming = new BroadcastChannel(layerChannelName);
  incoming.onmessage = ({ data }: MessageEvent<LayerSignal>) => {
    const store = readStore();
    const key = keyOf(data.task, data.slide);
    writeStore({ ...store, layers: { ...store.layers, [key]: data.objects } });
  };
}

function announce(params: Params, before: LayerObject[], after: LayerObject[]): void {
  listenForColleagues();
  if (outgoing === null) return;
  const changed = [
    ...after.filter((item) => !before.includes(item)),
    ...before.filter((item) => !after.some((kept) => kept.id === item.id)),
  ];
  for (const item of changed) {
    outgoing.postMessage({
      task: params.taskId,
      slide: params.slideId,
      annotation: item.id,
      actor: viewerId(),
      objects: after,
    } satisfies LayerSignal);
  }
}

function writeLayer(params: Params, change: (objects: LayerObject[]) => LayerObject[]) {
  const store = readStore();
  const key = keyOf(params.taskId, params.slideId);
  const before = layerOf(store, key);
  const after = change(before);
  writeStore({ ...store, layers: { ...store.layers, [key]: after } });
  announce(params, before, after);
}

export const fakeRunSetIds = (taskId: string, slideId: string): string[] =>
  joinedRunsOf(taskId, slideId).filter((setId) => setId !== resultSetOf(taskId, slideId));

export const taskHasSignedOffSlide = (taskId: string): boolean =>
  Object.keys(readStore().signOffs).some((key) => key.startsWith(`${taskId}/`));

export const signedOffSlidesOf = (taskId: string): string[] =>
  Object.keys(readStore().signOffs)
    .filter((key) => key.startsWith(`${taskId}/`))
    .map((key) => key.slice(taskId.length + 1));

const isSignedOff = (params: Params) =>
  readStore().signOffs[keyOf(params.taskId, params.slideId)] !== undefined;

const lockedWrite = (params: Params, request: Request) => {
  if (!isSignedOff(params)) return null;
  const reason = new URL(request.url).searchParams.get("reason");
  return reason !== null && reason.trim().length >= 10 ? null : signedOff();
};

function aiCopy(
  params: Params,
  objectId: string,
  change: (found: LayerObject | undefined) => LayerObject,
) {
  const store = readStore();
  const key = keyOf(params.taskId, params.slideId);
  const objects = layerOf(store, key);
  const found = objects.find((item) => item.source === objectId);
  const made = change(found);
  writeLayer(params, (current) =>
    found === undefined
      ? [...current, made]
      : current.map((item) => (item === found ? made : item)),
  );
  return made;
}

function pickedCellOf(
  params: Params,
  objectId: string,
  edit: AiObjectEdit,
): SharedAiObject | undefined {
  const number = /^C(\d+)$/.exec(objectId)?.[1];
  if (number === undefined || edit.geometry?.type !== "Polygon") return undefined;
  if (resultSetOf(params.taskId, params.slideId) === null) return undefined;
  return {
    object: objectId,
    kind: "cell",
    number: Number(number),
    class_id: null,
    score: null,
    probabilities: null,
    geometry: edit.geometry,
    check: "unchecked",
  };
}

let sharedAiDelayMs = 0;

export function setFakeSharedAiDelay(ms: number): void {
  sharedAiDelayMs = Math.max(0, Math.floor(ms));
}

export const sharedLayerHandlers = (): RequestHandler[] => {
  listenForColleagues();
  return layerHandlers();
};

const layerHandlers = (): RequestHandler[] => [
  http.get<Params>(`${base}/shared-layer/ai`, async ({ params, request }) => {
    if (sharedAiDelayMs > 0) await delay(sharedAiDelayMs);
    const query = new URL(request.url).searchParams;
    const offset = Number(query.get("offset") ?? 0);
    const limit = Number(query.get("limit") ?? 1000);
    const all = toSharedAiObjects(params.taskId, params.slideId);
    const copies = layerOf(readStore(), keyOf(params.taskId, params.slideId));
    const checkOf = (object: string): CheckState => {
      const copy = copies.find((item) => item.source === object);
      if (copy === undefined) return "unchecked";
      if (copy.origin === "ai-confirmed")
        return copy.deleted_at === null ? "confirmed" : "unchecked";
      return copy.deleted_at === null ? "edited" : "deleted";
    };
    return HttpResponse.json({
      ...all,
      offset,
      objects: all.objects
        .slice(offset, offset + limit)
        .map((item) => ({ ...item, check: checkOf(item.object) })),
    });
  }),
  http.get<Params>(`${base}/shared-layer/groups`, ({ params }) =>
    HttpResponse.json(sharedGroupsOf(readStore(), params)),
  ),
  http.put<Params>(`${base}/shared-layer/groups`, async ({ params, request }) => {
    if (isSignedOff(params)) return signedOff();
    const body = (await request.json()) as VersionedLayerGroups;
    const store = readStore();
    if (body.version != null && body.version !== sharedGroupsOf(store, params).version) {
      return problem(
        409,
        "layer-groups-changed",
        "The groups changed since you loaded them. Reload to see the latest",
      );
    }
    const { version: _sent, ...groups } = body;
    writeStore({
      ...store,
      groups: { ...store.groups, [keyOf(params.taskId, params.slideId)]: groups },
    });
    return HttpResponse.json(sharedGroupsOf(readStore(), params));
  }),
  http.get<Params>(`${base}/shared-layer`, ({ params }) => {
    if (params.taskId !== annotateStubTaskId) return undefined;
    const store = readStore();
    const layer: SharedLayer = {
      task_id: params.taskId,
      slide_id: params.slideId,
      result_set_id: resultSetOf(params.taskId, params.slideId),
      objects: layerOf(store, keyOf(params.taskId, params.slideId)).filter(
        (item) => item.deleted_at === null || item.origin === "ai-edited",
      ),
    };
    return HttpResponse.json(layer);
  }),
  http.post<Params>(`${base}/shared-layer/objects`, async ({ params, request }) => {
    const locked = lockedWrite(params, request);
    if (locked !== null) return locked;
    const draft = (await request.json()) as AnnotationDraft;
    const store = readStore();
    const existing = layerOf(store, keyOf(params.taskId, params.slideId));
    const { item, isNew } = storedOnce(placeOf(params), draft.client_id, existing, () =>
      newObject(params.slideId, existing, {
        kind: draft.kind,
        geometry: draft.geometry,
        class_id: draft.class_id ?? null,
        text: draft.kind === "text" ? (draft.text?.trim() ?? null) : null,
        origin: "human",
        source: null,
      }),
    );
    if (isNew) writeLayer(params, (objects) => [...objects, item]);
    return HttpResponse.json(item, { status: 201 });
  }),
  http.patch<Params & { annotationId: string }>(
    `${base}/shared-layer/objects/:annotationId`,
    async ({ params, request }) => {
      const locked = lockedWrite(params, request);
      if (locked !== null) return locked;
      const edit = (await request.json()) as AnnotationEdit;
      const found = layerOf(readStore(), keyOf(params.taskId, params.slideId)).find(
        (item) => item.id === params.annotationId,
      );
      if (found === undefined) return new HttpResponse(null, { status: 404 });
      if (found.version !== edit.version)
        return problem(409, "annotation-changed", "This shape changed since you loaded it");
      const changed: LayerObject = {
        ...found,
        geometry: edit.geometry ? { ...edit.geometry } : found.geometry,
        class_id: edit.class_id === undefined ? found.class_id : edit.class_id,
        text: edit.text === undefined ? found.text : (edit.text?.trim() ?? null),
        version: found.version + 1,
        changed_by_user_id: viewerId(),
        updated_at: stamp(),
      };
      writeLayer(params, (objects) =>
        objects.map((item) => (item.id === found.id ? changed : item)),
      );
      return HttpResponse.json(changed);
    },
  ),
  http.delete<Params & { annotationId: string }>(
    `${base}/shared-layer/objects/:annotationId`,
    ({ params, request }) => {
      const locked = lockedWrite(params, request);
      if (locked !== null) return locked;
      writeLayer(params, (objects) => objects.filter((item) => item.id !== params.annotationId));
      return new HttpResponse(null, { status: 204 });
    },
  ),
  http.put<Params & { objectId: string }>(
    `${base}/shared-layer/ai/:objectId`,
    async ({ params, request }) => {
      const locked = lockedWrite(params, request);
      if (locked !== null) return locked;
      const edit = (await request.json()) as AiObjectEdit;
      const source =
        aiObjectsOf(params.taskId, params.slideId).find(
          (cell) => cell.object === params.objectId,
        ) ?? pickedCellOf(params, params.objectId, edit);
      if (source === undefined) return new HttpResponse(null, { status: 404 });
      const store = readStore();
      const made = aiCopy(params, params.objectId, (found) => ({
        ...(found ??
          newObject(params.slideId, layerOf(store, keyOf(params.taskId, params.slideId)), {
            kind: source.kind,
            geometry: source.geometry,
            class_id: source.class_id,
            origin: "ai-edited",
            source: source.object,
            code: source.object,
          })),
        origin: "ai-edited",
        geometry: (edit.geometry ?? found?.geometry ?? source.geometry) as LayerObject["geometry"],
        class_id: edit.class_id ?? found?.class_id ?? source.class_id,
        deleted_at: edit.deleted ? stamp() : null,
        version: (found?.version ?? 0) + 1,
      }));
      return HttpResponse.json(made, { status: 201 });
    },
  ),
  http.post<Params>(`${base}/shared-layer/ai-changes`, async ({ params, request }) => {
    const locked = lockedWrite(params, request);
    if (locked !== null) return locked;
    const refusedChange = refusedWrite();
    if (refusedChange !== null) return refusedChange;
    const { changes, added = [], removed = [] } = (await request.json()) as AiObjectChanges;
    const sources = aiObjectsOf(params.taskId, params.slideId);
    let objects = layerOf(readStore(), keyOf(params.taskId, params.slideId));
    const saved: LayerObject[] = [];
    for (const change of changes) {
      const source = sources.find((cell) => cell.object === change.object);
      if (source === undefined) return new HttpResponse(null, { status: 404 });
      const found = objects.find((item) => item.source === change.object);
      if (found !== undefined && found.version !== change.version)
        return problem(409, "annotation-changed", "This shape changed since you loaded it");
      const made: LayerObject = {
        ...(found ??
          newObject(params.slideId, objects, {
            kind: source.kind,
            geometry: source.geometry,
            class_id: null,
            origin: "ai-edited",
            source: source.object,
            code: source.object,
          })),
        origin: "ai-edited",
        geometry: (change.geometry ??
          found?.geometry ??
          source.geometry) as LayerObject["geometry"],
        class_id: change.class_id === undefined ? (found?.class_id ?? null) : change.class_id,
        deleted_at: change.deleted ? stamp() : null,
        version: (found?.version ?? 0) + 1,
        changed_by_user_id: viewerId(),
        updated_at: stamp(),
      };
      objects =
        found === undefined
          ? [...objects, made]
          : objects.map((item) => (item === found ? made : item));
      saved.push(made);
    }
    for (const gone of removed) {
      const found = objects.find((item) => item.id === gone.id && item.deleted_at === null);
      if (found === undefined || found.version !== gone.version)
        return problem(409, "annotation-changed", "This shape changed since you loaded it");
      objects = objects.map((item) =>
        item === found
          ? { ...item, deleted_at: stamp(), version: item.version + 1, updated_at: stamp() }
          : item,
      );
    }
    const parts: LayerObject[] = [];
    for (const draft of added) {
      const drawn = objects;
      const { item, isNew } = storedOnce(placeOf(params), draft.client_id, drawn, () =>
        newObject(params.slideId, drawn, {
          kind: draft.kind,
          geometry: draft.geometry,
          class_id: draft.class_id ?? null,
          origin: "human",
          source: null,
        }),
      );
      if (isNew) objects = [...objects, item];
      parts.push(item);
    }
    const next = objects;
    writeLayer(params, () => next);
    return HttpResponse.json({ objects: saved, added: parts });
  }),
  http.post<Params & { objectId: string }>(
    `${base}/shared-layer/ai/:objectId/confirm`,
    ({ params, request }) => {
      const locked = lockedWrite(params, request);
      if (locked !== null) return locked;
      const refusedConfirm = refusedWrite();
      if (refusedConfirm !== null) return refusedConfirm;
      const source = aiObjectsOf(params.taskId, params.slideId).find(
        (cell) => cell.object === params.objectId,
      );
      if (source === undefined) return new HttpResponse(null, { status: 404 });
      const store = readStore();
      const made = aiCopy(params, params.objectId, (found) => ({
        ...(found ??
          newObject(params.slideId, layerOf(store, keyOf(params.taskId, params.slideId)), {
            kind: source.kind,
            geometry: source.geometry,
            class_id: source.class_id,
            origin: "ai-confirmed",
            source: source.object,
            code: source.object,
          })),
        origin: "ai-confirmed",
        geometry: { ...source.geometry },
        class_id: null,
        deleted_at: null,
        version: (found?.version ?? 0) + 1,
      }));
      return HttpResponse.json(made, { status: 201 });
    },
  ),
  http.delete<Params & { objectId: string }>(
    `${base}/shared-layer/ai/:objectId/confirm`,
    ({ params, request }) => {
      const locked = lockedWrite(params, request);
      if (locked !== null) return locked;
      writeLayer(params, (objects) => objects.filter((item) => item.source !== params.objectId));
      return new HttpResponse(null, { status: 204 });
    },
  ),
  http.get<Params>(`${base}/check-status`, ({ params }) =>
    params.taskId === annotateStubTaskId
      ? HttpResponse.json(toAnnotateSlideStatus(params.taskId, params.slideId))
      : undefined,
  ),
  http.post<Params>(`${base}/check`, async ({ params, request }) => {
    if (isSignedOff(params)) return signedOff();
    const text = await request.text();
    const draft = (text === "" ? {} : JSON.parse(text)) as CheckDraft | null;
    const nothing = draft?.nothing_to_mark === true;
    const store = readStore();
    const key = keyOf(params.taskId, params.slideId);
    if (nothing && live(layerOf(store, key)).length > 0)
      return problem(409, "layer-not-empty", "The shared layer has objects");
    writeStore({
      ...store,
      checks: { ...store.checks, [key]: { checked_at: stamp(), nothing_to_mark: nothing } },
    });
    return HttpResponse.json(toAnnotateSlideStatus(params.taskId, params.slideId));
  }),
  http.post<Params>(`${base}/uncheck`, ({ params }) => {
    if (isSignedOff(params)) return signedOff();
    const store = readStore();
    const { [keyOf(params.taskId, params.slideId)]: _gone, ...checks } = store.checks;
    writeStore({ ...store, checks });
    return HttpResponse.json(toAnnotateSlideStatus(params.taskId, params.slideId));
  }),
  http.post<Params>(`${base}/runs`, async ({ params, request }) => {
    if (params.taskId !== annotateStubTaskId) return undefined;
    const reason = new URL(request.url).searchParams.get("reason");
    if (isSignedOff(params) && (reason === null || reason.trim() === ""))
      return problem(400, "reason-needed", "Give a reason to change a signed-off slide");
    const { result_set_id } = (await request.json()) as { result_set_id: string };
    const key = keyOf(params.taskId, params.slideId);
    const store = readStore();
    const known = joinedRunsOf(params.taskId, params.slideId);
    if (!known.includes(result_set_id))
      writeStore({ ...store, runs: { ...store.runs, [key]: [...known, result_set_id] } });
    return HttpResponse.json({
      slide_id: params.slideId,
      result_set_id: resultSetOf(params.taskId, params.slideId),
      run_set_ids: fakeRunSetIds(params.taskId, params.slideId),
      reviewer_ids: [viewerId()],
    });
  }),
  http.post<Params>(`${base}/sign-off`, ({ params }) => {
    if (params.taskId !== annotateStubTaskId) return undefined;
    const status = toAnnotateSlideStatus(params.taskId, params.slideId);
    if (status.experts.some((expert) => expert.checked_at === null))
      return problem(409, "experts-unchecked", "Every assigned expert must check the slide first");
    const store = readStore();
    writeStore({
      ...store,
      signOffs: {
        ...store.signOffs,
        [keyOf(params.taskId, params.slideId)]: { at: stamp(), by: viewerId() },
      },
    });
    return HttpResponse.json(toAnnotateSlideStatus(params.taskId, params.slideId));
  }),
];
