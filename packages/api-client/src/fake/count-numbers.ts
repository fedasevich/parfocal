import type {
  CountAgreement,
  CountPair,
  PairNumbers,
  PersonCounted,
  ReviewTaskDetail,
  StainRow,
  StainRules,
  StainTable,
} from "../generated/api.ts";
import type { FakeCount } from "./count-store.ts";
import { fakeSetCellCount, fakeSetCells } from "./fake-set-cells.ts";

type CountedBody = Omit<FakeCount, "first">;
type CellState = "positive" | "negative" | "undefined" | "left-out";
type Vector = readonly [number, number, number];
type Densities = readonly [Uint16Array, Uint16Array, Uint16Array];

let densities: Promise<Densities> | null = null;

async function readDensities(): Promise<Densities> {
  const bytes = await fakeSetCells.stain();
  const headLength = new DataView(bytes.buffer).getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.slice(8, 8 + headLength))) as {
    fields: { name: string; offset: number; length: number }[];
  };
  const read = (name: string) => {
    const field = header.fields.find((item) => item.name === name);
    const start = 8 + headLength + (field?.offset ?? 0);
    return new Uint16Array(bytes.slice(start, start + 2 * (field?.length ?? 0)).buffer);
  };
  return [read("red"), read("green"), read("blue")];
}

const unit = (vector: Vector): Vector => {
  const length = Math.hypot(...vector);
  return [vector[0] / length, vector[1] / length, vector[2] / length];
};

const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

async function darknessOfCells(rules: StainRules): Promise<number[]> {
  densities ??= readDensities();
  const [red, green, blue] = await densities;
  const blueStain = unit((rules.hematoxylin ?? [0.65, 0.704, 0.286]) as unknown as Vector);
  const brown = unit((rules.dab ?? [0.268, 0.57, 0.776]) as unknown as Vector);
  const against = cross(cross(blueStain, brown), blueStain);
  const scale = dot(against, brown) * 25_000;
  return Array.from(
    red,
    (value, index) => dot([value, green[index] ?? 0, blue[index] ?? 0], against) / scale,
  );
}

const insideCount = fakeSetCellCount / 2;

export const cellsInside = (task: ReviewTaskDetail): number[] | null =>
  task.only_inside ? Array.from({ length: insideCount }, (_, index) => index + 1) : null;

export const outlineInside = (task: ReviewTaskDetail, outline: number[]) =>
  !task.only_inside || (outline[1] ?? 0) < 450;

type Stated = { states: CellState[]; doubtful: Set<number> };

async function statesOf(count: CountedBody): Promise<Stated> {
  const darkness = await darknessOfCells(count.rules);
  const cutoff = count.rules.cutoffs?.[0] ?? 0.2;
  const band = count.rules.undefined ?? 0;
  const doubtful = new Set<number>();
  const states = darkness.map((value, index): CellState => {
    if (value < cutoff - band) return "negative";
    if (value >= cutoff + band) return "positive";
    doubtful.add(index + 1);
    return "undefined";
  });
  for (const { cell, mark } of count.marks) {
    states[cell - 1] = mark;
    doubtful.add(cell);
  }
  for (const edit of count.edits)
    for (const cell of edit.hides) {
      states[cell - 1] = edit.state;
      doubtful.add(cell);
    }
  return { states, doubtful };
}

const rowOf = (
  states: CellState[],
  source: StainRow["source"],
  object: string | null,
  notCountable: string | null,
): StainRow => {
  const many = (wanted: CellState) => states.filter((state) => state === wanted).length;
  const [positive, negative, open] = [many("positive"), many("negative"), many("undefined")];
  const share = (part: number, whole: number) =>
    notCountable !== null || whole === 0 ? null : part / whole;
  return {
    source,
    object,
    area_mm2: null,
    positive,
    negative,
    undefined: open,
    weak: null,
    moderate: null,
    strong: null,
    left_out: many("left-out"),
    unmeasured: 0,
    positive_share: share(positive, positive + negative),
    share_low: share(positive, positive + negative + open),
    share_high: share(positive + open, positive + negative + open),
    h_score: null,
    counted_per_mm2: null,
    positive_per_mm2: null,
  };
};

async function countedStates(task: ReviewTaskDetail, count: CountedBody): Promise<CellState[]> {
  const { states } = await statesOf(count);
  const inside = cellsInside(task);
  const hidden = new Set(count.edits.flatMap((edit) => edit.hides));
  return [
    ...states.filter(
      (_, index) => !hidden.has(index + 1) && (inside === null || index < insideCount),
    ),
    ...count.edits.filter((edit) => edit.inside).map((edit) => edit.state),
  ];
}

export async function fakeCountTable(
  task: ReviewTaskDetail,
  count: CountedBody,
): Promise<StainTable> {
  const states = await countedStates(task, count);
  return {
    slide_label: "Demo slide",
    pixel_size_known: false,
    revision: count.revision,
    locked: count.submittedAt !== null,
    rules: count.rules,
    set_by_hand: count.marks.length,
    inside: task.only_inside ?? null,
    edited: count.edits.length,
    not_countable: count.notCountable,
    whole: rowOf(states, "slide", null, count.notCountable),
    regions: [rowOf(states.slice(0, 215), "drawn", "ROI 1", count.notCountable)],
  };
}

const compare = (cells: number[], first: CellState[], second: CellState[]): PairNumbers => {
  const pairs = cells.map((cell) => [first[cell - 1], second[cell - 1]] as const);
  const same = pairs.filter(([a, b]) => a === b).length;
  const decided = pairs.filter(([a, b]) => a !== "undefined" && b !== "undefined");
  const total = decided.length;
  const observed = decided.filter(([a, b]) => a === b).length / total;
  const chance = (["positive", "negative", "left-out"] as const).reduce(
    (sum, state) =>
      sum +
      (decided.filter(([a]) => a === state).length *
        decided.filter(([, b]) => b === state).length) /
        total ** 2,
    0,
  );
  return {
    cells: cells.length,
    same_share: cells.length === 0 ? null : same / cells.length,
    kappa: total === 0 || chance === 1 ? null : (observed - chance) / (1 - chance),
    kappa_cells: total,
  };
};

export async function fakeCountAgreement(
  task: ReviewTaskDetail,
  counts: { userId: string; count: CountedBody }[],
): Promise<CountAgreement> {
  const people = await Promise.all(
    counts.map(async ({ userId, count }): Promise<PersonCounted> => {
      const row = (await fakeCountTable(task, count)).whole;
      return {
        user_id: userId,
        positive: row.positive,
        negative: row.negative,
        undefined: row.undefined,
        left_out: row.left_out,
        positive_share: row.positive_share,
        share_low: row.share_low ?? null,
        share_high: row.share_high ?? null,
        not_countable: count.notCountable,
      };
    }),
  );
  const compared = await Promise.all(
    counts
      .filter(({ count }) => count.notCountable === null)
      .map(async ({ userId, count }) => ({ userId, ...(await statesOf(count)) })),
  );
  const doubted = new Set(compared.flatMap((item) => [...item.doubtful]));
  const all = cellsInside(task) ?? Array.from({ length: fakeSetCellCount }, (_, at) => at + 1);
  const doubtful = all.filter((cell) => doubted.has(cell));
  const pairs = compared.flatMap((first, index) =>
    compared.slice(index + 1).map(
      (second): CountPair => ({
        first_user_id: first.userId,
        second_user_id: second.userId,
        all: compare(all, first.states, second.states),
        doubtful: compare(doubtful, first.states, second.states),
      }),
    ),
  );
  const shares = people.flatMap((item) => item.positive_share ?? []);
  return {
    people,
    mean_share: shares.length
      ? shares.reduce((sum, value) => sum + value, 0) / shares.length
      : null,
    lowest_share: shares.length ? Math.min(...shares) : null,
    highest_share: shares.length ? Math.max(...shares) : null,
    pairs,
  };
}
