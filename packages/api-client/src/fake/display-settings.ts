import type { TaskDisplaySettings } from "../generated/api.ts";

const defaults = {
  draw_as: "outline",
  width: 2,
  opacity: 100,
  colour_by: "class",
  id_labels: true,
  confidence: "number",
  heatmap: 0,
  score_cutoff: 0.4,
  other_sets: { reviewed_layer: true, result_set_ids: [] },
  order: "ai",
  zoom: "fit",
  move_on: true,
  keep_zoom: true,
  buttons: "card",
} as const satisfies TaskDisplaySettings["defaults"];

const locks: Record<string, TaskDisplaySettings["locks"]> = {
  "RT-14": { order: "Everyone sees the objects in the same order, so agreement is fair" },
};

const addMissedKey = "parfocal.fake.add-missed-off";

let addMissedOffMemory: string[] = [];

const addMissedStore = (): Storage | null =>
  typeof sessionStorage === "undefined" ? null : sessionStorage;

const addMissedOff = (): string[] => {
  const stored = addMissedStore()?.getItem(addMissedKey);
  return stored === null || stored === undefined
    ? addMissedOffMemory
    : (JSON.parse(stored) as string[]);
};

export const setAddMissed = (code: string, on: boolean) => {
  const off = addMissedOff().filter((item) => item !== code);
  addMissedOffMemory = on ? off : [...off, code];
  addMissedStore()?.setItem(addMissedKey, JSON.stringify(addMissedOffMemory));
};

const sentDisplayKey = "parfocal.fake.sent-task-display";

type SentDisplay = {
  defaults: TaskDisplaySettings["defaults"] | undefined;
  locks: TaskDisplaySettings["locks"] | undefined;
  slide_look?: TaskDisplaySettings["slide_look"];
};

let sentDisplayMemory: Record<string, SentDisplay> = {};

const sentDisplays = (): Record<string, SentDisplay> => {
  const stored = addMissedStore()?.getItem(sentDisplayKey);
  return stored ? (JSON.parse(stored) as Record<string, SentDisplay>) : sentDisplayMemory;
};

export const setSentDisplay = (code: string, display: TaskDisplaySettings) => {
  sentDisplayMemory = {
    ...sentDisplays(),
    [code]: {
      defaults: display.defaults,
      locks: display.locks,
      ...(display.slide_look ? { slide_look: display.slide_look } : {}),
    },
  };
  addMissedStore()?.setItem(sentDisplayKey, JSON.stringify(sentDisplayMemory));
};

export const taskDisplayFor = (code: string): TaskDisplaySettings => ({
  defaults: {
    ...defaults,
    other_sets: { reviewed_layer: true, result_set_ids: [] },
    ...sentDisplays()[code]?.defaults,
  },
  locks: sentDisplays()[code]?.locks ?? locks[code] ?? {},
  add_missed: !addMissedOff().includes(code),
  slide_look: sentDisplays()[code]?.slide_look ?? null,
});
