import { Trans } from "@lingui/react/macro";
import { changeAiObject, type ProjectClass, useListProjectClasses } from "@parfocal/api-client";
import { useMemo, useRef, useState } from "react";
import { type AnnotateTask, taskClassesOf } from "../annotations/annotate-task.ts";
import { okData } from "../screens/placeholder.tsx";
import type { PickedCell } from "./result-cell-pick.ts";

export type CellRetype = {
  readonly taskId: string;
  readonly slideId: string;
  readonly resultSetId: string;
  readonly classes: readonly ProjectClass[];
  readonly readOnly?: boolean;
};

export function useCellRetype(projectId: string, task: AnnotateTask | null): CellRetype | null {
  const listed = useListProjectClasses(projectId, {
    query: { enabled: task !== null && task.classes === null },
  });
  const fetched = okData(listed.data);
  return useMemo(() => {
    if (task === null || task.resultSetId === null) return null;
    return {
      taskId: task.taskId,
      slideId: task.slideId,
      resultSetId: task.resultSetId,
      classes: taskClassesOf(task.classes, fetched ?? []),
      readOnly: task.readOnly === true,
    };
  }, [task, fetched]);
}

export type RetypeState = "idle" | "saving" | "saved" | "failed";

export function aiCellChange(cell: PickedCell, classId: string) {
  const points: [number, number][] = [];
  for (let at = 0; at + 1 < cell.ring.length; at += 2) {
    points.push([cell.ring[at] ?? 0, cell.ring[at + 1] ?? 0]);
  }
  const first = points[0] ?? [0, 0];
  return {
    object: `C${cell.number}`,
    body: {
      class_id: classId,
      geometry: { type: "Polygon" as const, coordinates: [[...points, first]] },
    },
  };
}

export function RetypeAiCell({
  retype,
  cell,
  onTyped,
}: {
  retype: CellRetype;
  cell: PickedCell;
  onTyped: (name: string | null) => void;
}) {
  const [state, setState] = useState<RetypeState>("idle");
  const [lost, setLost] = useState<ProjectClass | null>(null);
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(0);
  const saved = useRef(cell.typeName);
  const save = (picked: ProjectClass) => {
    const { object, body } = aiCellChange(cell, picked.id);
    const press = latest.current + 1;
    latest.current = press;
    setLost(null);
    setState("saving");
    onTyped(picked.name);
    const work = sending.current.then(() =>
      changeAiObject(retype.taskId, retype.slideId, object, body).then(
        (response) => response.status === 201,
        () => false,
      ),
    );
    sending.current = work;
    void work.then((ok) => {
      if (ok) saved.current = picked.name;
      if (press !== latest.current) return;
      if (ok) return setState("saved");
      setState("failed");
      setLost(picked);
      onTyped(saved.current);
    });
  };
  return (
    <div className="grid gap-1.5" data-testid="picked-cell-retype" data-state={state}>
      <fieldset className="flex flex-wrap gap-1.5">
        <legend className="mb-1.5 text-fg-dim">
          <Trans>Change its type in this task</Trans>
        </legend>
        {retype.classes.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid="picked-cell-class"
            data-class={item.id}
            aria-pressed={cell.typeName === item.name}
            className="inline-flex items-center gap-1.5 rounded border border-line px-2 py-0.5 text-fg hover:bg-chrome-2 aria-pressed:border-accent disabled:opacity-60"
            onClick={() => save(item)}
          >
            <span
              aria-hidden
              className="size-2.5 rounded-full"
              style={{ backgroundColor: item.colour }}
            />
            {item.name}
          </button>
        ))}
      </fieldset>
      {state === "failed" && lost !== null ? (
        <p className="flex items-center gap-2 text-danger" role="alert">
          <Trans>The type was not saved and is back as it was.</Trans>
          <button
            type="button"
            data-testid="picked-cell-retry"
            className="rounded border border-line px-2 py-0.5 text-fg hover:bg-chrome-2"
            onClick={() => save(lost)}
          >
            <Trans>Try again</Trans>
          </button>
        </p>
      ) : null}
    </div>
  );
}
