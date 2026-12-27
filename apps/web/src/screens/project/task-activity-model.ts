import type { ActivityEvent, TaskStates } from "@parfocal/api-client";
import { daysBetween } from "../format.ts";
import { doneStates } from "./model.ts";

export type ActivityLine = {
  key: string;
  kind: ActivityEvent["kind"];
  userIds: string[];
  count: number;
  at: string;
  changes: string[];
  slideIds: string[];
};

export type ActivityDay = {
  key: string;
  daysAgo: number;
  at: Date;
  lines: ActivityLine[];
};

const fieldPhrase: Record<string, string> = {
  name: "the name",
  description: "the description",
  due_on: "the due date",
  reminder_days: "the reminders",
  scope: "the scope",
  extra_scopes: "the scope",
  blinded: "blinding",
  blind_first: "blinding",
  ai_hidden_first_read: "blinding",
  start_mode: "the start",
  decision: "the decision options",
  display: "the display",
  check: "the checks",
  preset: "the preset",
  kind: "the kind",
  outline_overlap: "the outline overlap",
  run_set_ids: "the runs",
  slide_ids: "the slides",
  result_sets: "the slides",
  reviewers: "the reviewers",
  count: "the counting rules",
  only_inside: "where to look",
};

export function changeLabels(detail: string | null | undefined): string[] {
  const labels = (detail ?? "")
    .split(",")
    .map((field) => field.trim())
    .filter((field) => field !== "")
    .map((field) => fieldPhrase[field] ?? "the settings");
  return [...new Set(labels)];
}

const dayKey = (at: Date) =>
  `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;

const unite = <T>(items: readonly T[], more: readonly T[]): T[] => [
  ...new Set([...items, ...more]),
];

function joins(line: ActivityLine, event: ActivityEvent): boolean {
  if (line.kind !== event.kind) return false;
  if (event.kind === "edited") return line.userIds[0] === (event.user_id ?? undefined);
  return event.kind !== "created" && event.kind !== "signed-off";
}

const lineOf = (event: ActivityEvent): ActivityLine => ({
  key: `${event.kind}-${event.user_id ?? ""}-${event.at}`,
  kind: event.kind,
  userIds: event.user_id ? [event.user_id] : [],
  count: 1,
  at: event.at,
  changes: event.kind === "edited" ? changeLabels(event.detail) : [],
  slideIds: event.slide_id ? [event.slide_id] : [],
});

export function foldActivity(
  events: readonly ActivityEvent[],
  today: Date,
  hidden: ActivityEvent["kind"][] = ["created"],
): ActivityDay[] {
  const days: ActivityDay[] = [];
  for (const event of events) {
    if (hidden.includes(event.kind)) continue;
    const at = new Date(event.at);
    const daysAgo = daysBetween(at, today);
    const key = daysAgo <= 0 ? "today" : dayKey(at);
    let day = days.at(-1);
    if (day?.key !== key) {
      day = { key, daysAgo, at, lines: [] };
      days.push(day);
    }
    const line = day.lines.at(-1);
    if (line !== undefined && joins(line, event)) {
      line.count += 1;
      line.userIds = unite(line.userIds, event.user_id ? [event.user_id] : []);
      line.changes = unite(line.changes, event.kind === "edited" ? changeLabels(event.detail) : []);
      line.slideIds = unite(line.slideIds, event.slide_id ? [event.slide_id] : []);
    } else {
      day.lines.push(lineOf(event));
    }
  }
  return days;
}

export type Attention =
  | { kind: "disagreements"; open: number }
  | { kind: "behind"; names: string[] }
  | { kind: "sign-off" };

export function attentionOf(input: {
  open: number;
  signedOff: boolean;
  allDone: boolean;
  dueOn: string | null;
  today: Date;
  behind: { name: string; done: number; total: number }[];
}): Attention | null {
  if (input.signedOff) return null;
  if (input.open > 0) return { kind: "disagreements", open: input.open };
  if (input.allDone) return { kind: "sign-off" };
  const late =
    input.dueOn !== null && daysBetween(new Date(`${input.dueOn}T12:00:00`), input.today) > 0;
  const names = input.behind.filter((row) => row.done < row.total).map((row) => row.name);
  if (late && names.length > 0) return { kind: "behind", names };
  return null;
}

export function slidesDone(states: TaskStates | undefined): { done: number; total: number } {
  const slides = states?.slides ?? [];
  const done = slides.filter(
    (slide) =>
      slide.reviewers.length > 0 &&
      slide.reviewers.every((reviewer) => doneStates.has(reviewer.state)),
  );
  return { done: done.length, total: slides.length };
}
