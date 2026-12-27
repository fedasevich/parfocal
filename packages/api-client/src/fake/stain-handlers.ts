import { HttpResponse, http, type RequestHandler } from "msw";
import type {
  AllStainMarks,
  CellStainState,
  Mark,
  StainCount,
  StainCountChange,
  StainLock,
  StainMarkChanges,
  StainMarks,
  StainRow,
  StainStatus,
  StainTable,
} from "../generated/api.ts";
import { cellBytes, fakeSetCellCount, fakeSetCells } from "./fake-set-cells.ts";

const storageKey = "parfocal.fake.stain-counts";

type Stored = {
  status: StainStatus | null;
  count: StainCount;
  marks: [cell: number, mark: Mark][];
};
type Store = Record<string, Stored>;

let memory: Store = {};

const session = () => (typeof sessionStorage === "undefined" ? null : sessionStorage);

function readStore(): Store {
  const stored = session()?.getItem(storageKey);
  return stored ? (JSON.parse(stored) as Store) : memory;
}

export function resetFakeStainCounts(): void {
  memory = {};
  session()?.removeItem(storageKey);
}

const fresh: Stored = {
  status: null,
  count: {
    revision: 0,
    rules: {
      cutoffs: [0.2],
      undefined: 0.03,
      hematoxylin: [0.65, 0.704, 0.286],
      dab: [0.268, 0.57, 0.776],
      classes_left_out: [],
    },
    changed_by_user_id: null,
    changed_at: null,
    locked_at: null,
    locked_by_user_id: null,
  },
  marks: [],
};

const countOf = (setId: string): Stored => readStore()[setId] ?? fresh;

function keep(setId: string, next: Stored): Stored {
  memory = { ...readStore(), [setId]: next };
  session()?.setItem(storageKey, JSON.stringify(memory));
  return next;
}

const stateOf = ({ status, count }: Stored): CellStainState => ({
  status,
  measured: status === "ready" ? fakeSetCellCount : null,
  cells: fakeSetCellCount,
  brown_outside: status === "ready" ? 0.08 : null,
  count,
  can_change: true,
  can_lock: true,
});

const refused = (code: string, title: string, status: number) =>
  HttpResponse.json(
    { type: `https://parfocal.eu/problems/${code}`, title, status, code },
    { status, headers: { "content-type": "application/problem+json" } },
  );

const lockedAnswer = () => refused("stain-count-locked", "This count is locked", 409);

const cellsMarked = ({ marks }: Stored, wanted: Mark) =>
  marks.filter(([, mark]) => mark === wanted).map(([cell]) => cell);

const rowOf = (
  source: StainRow["source"],
  object: string | null,
  [positive, negative, undefined_]: readonly [number, number, number],
  area: number | null,
): StainRow => ({
  source,
  object,
  area_mm2: area,
  positive,
  negative,
  undefined: undefined_,
  weak: null,
  moderate: null,
  strong: null,
  left_out: 0,
  unmeasured: 0,
  positive_share: positive / (positive + negative),
  h_score: null,
  counted_per_mm2: area === null ? null : (positive + negative) / area,
  positive_per_mm2: area === null ? null : positive / area,
});

const tableOf = ({ count, marks }: Stored): StainTable => ({
  slide_label: "Demo slide",
  pixel_size_known: true,
  revision: count.revision,
  locked: count.locked_at !== null,
  rules: count.rules,
  set_by_hand: marks.length,
  whole: rowOf("slide", null, [250, 620, 30], null),
  regions: [rowOf("drawn", "ROI 1", [84, 131, 9], 0.21)],
});

const base = "*/api/result-sets/:resultSetId/stain";
type Named = { resultSetId: string };

export const stainHandlers = (): RequestHandler[] => [
  http.get<Named>(base, ({ params }) => {
    const stored = countOf(params.resultSetId);
    if (stored.status === "queued") keep(params.resultSetId, { ...stored, status: "ready" });
    return HttpResponse.json(stateOf(stored));
  }),
  http.post<Named>(base, ({ params }) =>
    HttpResponse.json(
      stateOf(keep(params.resultSetId, { ...countOf(params.resultSetId), status: "queued" })),
      { status: 202 },
    ),
  ),
  http.get<Named>(`${base}/cells`, async () => cellBytes(await fakeSetCells.stain(), "cell-stain")),
  http.get<Named>(`${base}/table`, ({ params }) =>
    HttpResponse.json(tableOf(countOf(params.resultSetId))),
  ),
  http.put<Named, StainCountChange>(`${base}/count`, async ({ params, request }) => {
    const stored = countOf(params.resultSetId);
    const change = await request.json();
    if (stored.count.locked_at !== null) return lockedAnswer();
    if (change.revision !== stored.count.revision)
      return refused("stain-count-changed", "Someone else changed this count", 409);
    const count: StainCount = {
      ...stored.count,
      revision: change.revision + 1,
      rules: change.rules,
      changed_at: new Date().toISOString(),
    };
    keep(params.resultSetId, { ...stored, count });
    return HttpResponse.json(count);
  }),
  http.put<Named, StainLock>(`${base}/lock`, async ({ params, request }) => {
    const stored = countOf(params.resultSetId);
    const { locked } = await request.json();
    const count = { ...stored.count, locked_at: locked ? new Date().toISOString() : null };
    keep(params.resultSetId, { ...stored, count });
    return HttpResponse.json(count);
  }),
  http.get<Named>(`${base}/marks`, ({ params }) => {
    const stored = countOf(params.resultSetId);
    const marks: AllStainMarks = {
      negative: cellsMarked(stored, "negative"),
      undefined: cellsMarked(stored, "undefined"),
      positive: cellsMarked(stored, "positive"),
      left_out: cellsMarked(stored, "left-out"),
    };
    return HttpResponse.json(marks);
  }),
  http.put<Named, StainMarkChanges>(`${base}/marks`, async ({ params, request }) => {
    const stored = countOf(params.resultSetId);
    if (stored.count.locked_at !== null) return lockedAnswer();
    const { marks } = await request.json();
    const kept = new Map(stored.marks);
    const before: StainMarks = {
      marks: marks.map(({ cell }) => ({ cell, mark: kept.get(cell) ?? null })),
    };
    for (const { cell, mark } of marks) {
      if (mark === null) kept.delete(cell);
      else kept.set(cell, mark);
    }
    keep(params.resultSetId, { ...stored, marks: [...kept] });
    return HttpResponse.json(before);
  }),
];
