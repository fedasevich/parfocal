import type { ReviewTask } from "@parfocal/api-client";

export type TaskSort = "due" | "newest" | "code";

export type TaskLookup = Map<string, { status: string; reviewers: string[] }>;

export const taskStatusLabels = ["Assigned", "In review", "Ready to sign off", "Signed off"];

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

const byDue = (a: ReviewTask, b: ReviewTask) =>
  (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") || b.number - a.number;

const sorters: Record<TaskSort, (a: ReviewTask, b: ReviewTask) => number> = {
  due: byDue,
  newest: (a, b) => b.created_at.localeCompare(a.created_at),
  code: (a, b) => a.number - b.number,
};

export function taskListView(
  tasks: ReviewTask[],
  looks: TaskLookup,
  filters: { query: string; status: string | undefined; kind: string | undefined; sort: TaskSort },
) {
  const needle = fold(filters.query.trim());
  const searched = tasks.filter((task) => {
    if (filters.kind && task.kind !== filters.kind) return false;
    if (!needle) return true;
    const reviewers = looks.get(task.id)?.reviewers ?? [];
    return fold(`${task.code} ${task.name} ${reviewers.join(" ")}`).includes(needle);
  });
  const counts = new Map<string, number>();
  for (const task of searched) {
    const status = looks.get(task.id)?.status;
    if (status) counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  const shown = searched
    .filter((task) => !filters.status || looks.get(task.id)?.status === filters.status)
    .sort(sorters[filters.sort]);
  return { tasks: shown, counts };
}
