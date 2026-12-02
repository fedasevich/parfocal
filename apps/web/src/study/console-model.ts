import type { LinkRow } from "./study-links.ts";
import { round5Tasks, type StudySession, type StudyTask } from "./study-model.ts";
import type { ServerSession } from "./study-results.ts";
import { type TaskSpan, type TraceEvent, taskSpans } from "./trace/trace-model.ts";

export type ParticipantState =
  | "link-waiting"
  | "link-expired"
  | "joined"
  | "in-progress"
  | "done"
  | "dry-run";

export type ConsoleRow = {
  code: string;
  sessionKey: string | undefined;
  state: ParticipantState;
  done: number;
  total: number;
  outcomes: ("done" | "gave-up")[];
  traceParts: number;
  updatedAt: string | undefined;
  expiresAt: string | undefined;
  dryRun: boolean;
};

const round5Ids = round5Tasks.map((task) => task.id);

export const isRound5Set = (tasks: readonly Pick<StudyTask, "id">[]): boolean =>
  tasks.length === round5Ids.length && tasks.every((task, index) => task.id === round5Ids[index]);

export const tasksDone = (session: StudySession | undefined): number => session?.tasks?.length ?? 0;

export function sessionState(entry: ServerSession): ParticipantState {
  if (entry.dryRun) return "dry-run";
  if (entry.session?.final?.finishedAt != null) return "done";
  return "in-progress";
}

function sessionRow(entry: ServerSession, total: number): ConsoleRow {
  const records = entry.session?.tasks ?? [];
  return {
    code: entry.participant,
    sessionKey: entry.key,
    state: sessionState(entry),
    done: Math.min(records.length, total),
    total,
    outcomes: records.slice(0, total).map((record) => (record.success ? "done" : "gave-up")),
    traceParts: entry.traceParts,
    updatedAt: entry.updatedAt,
    expiresAt: undefined,
    dryRun: entry.dryRun,
  };
}

const linkState = (link: LinkRow): ParticipantState =>
  link.state === "joined" ? "joined" : link.state === "expired" ? "link-expired" : "link-waiting";

export function consoleRows(
  sessions: readonly ServerSession[],
  links: readonly LinkRow[],
  total: number,
): ConsoleRow[] {
  const rows = [...sessions]
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
    .map((entry) => sessionRow(entry, total));
  const seen = new Set(rows.map((row) => row.code));
  for (const link of links) {
    if (seen.has(link.code)) continue;
    seen.add(link.code);
    rows.push({
      code: link.code,
      sessionKey: undefined,
      state: linkState(link),
      done: 0,
      total,
      outcomes: [],
      traceParts: 0,
      updatedAt: undefined,
      expiresAt: link.expires_at,
      dryRun: false,
    });
  }
  return rows;
}

export type ReplayTask = {
  taskId: string;
  title: string;
  goal: string;
  number: number;
  span: TaskSpan;
};

export function replayTasks(
  events: readonly TraceEvent[],
  session: StudySession | undefined,
  tasks: readonly StudyTask[] = round5Tasks,
): ReplayTask[] {
  const records = session?.tasks ?? [];
  const merged: TaskSpan[] = [];
  for (const span of taskSpans([...events])) {
    const last = merged[merged.length - 1];
    if (last !== undefined && last.taskId === span.taskId) {
      merged[merged.length - 1] = {
        ...last,
        to: Math.max(last.to, span.to),
        outcome: span.outcome ?? last.outcome,
      };
    } else {
      if (last !== undefined) last.to = Math.min(last.to, span.from);
      merged.push({ ...span });
    }
  }
  return merged.map((span) => {
    const record = records.find((known) => known.id === span.taskId);
    const index = tasks.findIndex((task) => task.id === span.taskId);
    const task = tasks[index];
    return {
      taskId: span.taskId,
      title: record?.title ?? task?.title ?? span.taskId,
      goal: record?.goal ?? task?.instruction ?? "",
      number: record === undefined ? index + 1 : record.idx + 1,
      span,
    };
  });
}
