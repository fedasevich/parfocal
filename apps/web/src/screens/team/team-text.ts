import type { TaskKind, TeamReviewer, TeamTask, TeamWorkload } from "@parfocal/api-client";
import {
  andJoin,
  daysBetween,
  formatClock,
  formatDayMonth,
  formatDue,
  parseDay,
  plural,
} from "../format.ts";
import { minutesLeft } from "../my-work/review-progress.ts";

const dayOf = (at: string) => parseDay(at.slice(0, 10));

export const dayWord = (count: number) => plural(count, "day");

export function dueText(task: Pick<TeamTask, "due_on">, asOf: string) {
  if (task.due_on === null) return { due: undefined, dueIn: undefined, overdue: false };
  const days = daysBetween(dayOf(asOf), parseDay(task.due_on));
  return {
    due: formatDue(task.due_on),
    dueIn: days < 0 ? `overdue by ${dayWord(-days)}` : days === 0 ? "today" : `in ${dayWord(days)}`,
    overdue: days < 0,
  };
}

export const durationText = (minutes: number) =>
  minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;

const justNowMinutes = 5;

function decisionWhen(at: string, asOf: string): string {
  const then = new Date(at);
  const minutes = Math.round((new Date(asOf).getTime() - then.getTime()) / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} min ago`;
  const days = daysBetween(dayOf(at), dayOf(asOf));
  if (days === 0) return `today, ${formatClock(then)}`;
  if (days === 1) return `yesterday, ${formatClock(then)}`;
  return formatDayMonth(then);
}

export function reviewerDetail(row: TeamReviewer, asOf: string, kind?: TaskKind): string {
  const left = row.slides_assigned - row.slides_done;
  if (row.status === "done") return `all ${row.slides_assigned} submitted`;
  if (row.status === "away") return row.away_until ? `until ${formatDue(row.away_until)}` : "";
  if (row.status === "behind") {
    const minutes = minutesLeft(row.slides_done, row.slides_assigned);
    if (minutes === null) return `${plural(left, "slide")} left`;
    return `${plural(left, "slide")} left · about ${durationText(minutes)}`;
  }
  const sinceAssigned = (new Date(asOf).getTime() - new Date(row.assigned_at).getTime()) / 60000;
  if (row.slides_done === 0 && sinceAssigned <= justNowMinutes) return "told just now";
  if (row.last_decision_at) {
    const last = kind === "count" ? "last change" : "last decision";
    return `${last} ${decisionWhen(row.last_decision_at, asOf)}`;
  }
  return "not opened yet";
}

export const firstName = (name: string) => name.split(" ")[0] ?? name;

export function nudgeMessage(
  name: string,
  task: Pick<TeamTask, "code" | "due_on">,
  row: Pick<TeamReviewer, "slides_done" | "slides_assigned">,
  asOf: string,
) {
  const left = row.slides_assigned - row.slides_done;
  if (task.due_on === null) {
    return `Hi ${firstName(name)}, ${task.code} has ${plural(left, "slide")} left. Could you fit some in this week?`;
  }
  const verb = dueText(task, asOf).overdue ? "was" : "is";
  const are = left === 1 ? "is" : "are";
  return `Hi ${firstName(name)}, ${task.code} ${verb} due ${formatDue(task.due_on)} and ${plural(left, "slide")} ${are} left. Could you fit some in this week?`;
}

export const projectLine = (task: TeamTask) =>
  `${task.project.name} · ${plural(task.slides, "slide")}${task.split === "even" ? ", split evenly" : ""}`;

export function headerLine(workload: TeamWorkload): string {
  const rows = workload.open.flatMap((task) => task.reviewers);
  const behind = rows.filter((row) => row.status === "behind").length;
  const away = rows.filter((row) => row.status === "away").length;
  const overdue = workload.open.filter((task) => dueText(task, workload.as_of).overdue).length;
  return [
    plural(workload.open.length, "open task"),
    `${behind || "no"} reviewer${behind === 1 ? "" : "s"} behind`,
    ...(away ? [`${away} away`] : []),
    ...(overdue ? [`${overdue} overdue`] : []),
  ].join(" · ");
}

export const behindRows = (tasks: TeamTask[]) =>
  tasks.flatMap((task) =>
    task.reviewers
      .filter((row) => row.status === "behind" && row.nudged_at === null)
      .map((row) => ({ task, row })),
  );

export function nudgeAllQuestion(names: string[], count: number) {
  return `Nudge ${count === 1 ? andJoin(names) : `${count} people`}?`;
}

export const mostBehind = (task: TeamTask) =>
  task.reviewers.reduce<TeamReviewer | undefined>(
    (worst, row) =>
      worst === undefined ||
      row.slides_assigned - row.slides_done > worst.slides_assigned - worst.slides_done
        ? row
        : worst,
    undefined,
  );

export type PersonTask = { task: TeamTask; row: TeamReviewer };

export type PersonLoad = {
  userId: string;
  tasks: PersonTask[];
  assigned: number;
  done: number;
  left: number;
  status: TeamReviewer["status"];
  behindTasks: number;
  overdueTasks: number;
};

const slidesLeft = (row: TeamReviewer) => row.slides_assigned - row.slides_done;

function personStatus(rows: TeamReviewer[]): TeamReviewer["status"] {
  if (rows.some((row) => row.status === "behind")) return "behind";
  if (rows.every((row) => row.status === "done")) return "done";
  if (rows.every((row) => row.status === "done" || row.status === "away")) return "away";
  if (rows.some((row) => row.status === "on-track")) return "on-track";
  return "not-started";
}

const statusOrder: Record<TeamReviewer["status"], number> = {
  behind: 0,
  "not-started": 1,
  "on-track": 2,
  away: 3,
  done: 4,
};

export function personLoads(tasks: TeamTask[], asOf: string, only?: string): PersonLoad[] {
  const byPerson = new Map<string, PersonTask[]>();
  for (const task of tasks) {
    for (const row of task.reviewers) {
      if (only && row.user_id !== only) continue;
      byPerson.set(row.user_id, [...(byPerson.get(row.user_id) ?? []), { task, row }]);
    }
  }
  return [...byPerson.entries()]
    .map(([userId, list]) => {
      const rows = list.map((item) => item.row);
      return {
        userId,
        tasks: [...list].sort((a, b) => slidesLeft(b.row) - slidesLeft(a.row)),
        assigned: rows.reduce((sum, row) => sum + row.slides_assigned, 0),
        done: rows.reduce((sum, row) => sum + row.slides_done, 0),
        left: rows.reduce((sum, row) => sum + slidesLeft(row), 0),
        status: personStatus(rows),
        behindTasks: rows.filter((row) => row.status === "behind").length,
        overdueTasks: list.filter(
          ({ task, row }) => row.status !== "done" && dueText(task, asOf).overdue,
        ).length,
      };
    })
    .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || b.left - a.left);
}

export const nudgeTarget = (load: PersonLoad) =>
  load.tasks.find(
    ({ row }) => row.status !== "done" && row.status !== "away" && row.nudged_at === null,
  );

export const reassignTarget = (load: PersonLoad) =>
  load.tasks.find(({ row }) => row.status !== "done");

export function personDetail(load: PersonLoad): string {
  if (load.status === "done") return `all ${load.assigned} submitted`;
  const parts = [`${plural(load.left, "slide")} left`];
  if (load.behindTasks > 0) parts.push(`${load.behindTasks} behind`);
  if (load.overdueTasks > 0) parts.push(`${load.overdueTasks} overdue`);
  return parts.join(" · ");
}

const foldText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export function matchLoads(
  loads: PersonLoad[],
  query: string,
  nameOf: (userId: string) => string,
): PersonLoad[] {
  const needle = foldText(query.trim());
  if (!needle) return loads;
  return loads.flatMap((load) => {
    if (foldText(nameOf(load.userId)).includes(needle)) return [load];
    const tasks = load.tasks.filter(({ task }) =>
      foldText(`${task.code} ${task.name} ${task.project.code} ${task.project.name}`).includes(
        needle,
      ),
    );
    return tasks.length > 0 ? [{ ...load, tasks }] : [];
  });
}

export function sortLoads(
  loads: PersonLoad[],
  sort: "attention" | "left" | "name",
  nameOf: (userId: string) => string,
): PersonLoad[] {
  if (sort === "attention") return loads;
  return [...loads].sort((a, b) =>
    sort === "left" ? b.left - a.left : nameOf(a.userId).localeCompare(nameOf(b.userId)),
  );
}
