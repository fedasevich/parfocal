import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { type FinishedTask, useListMyFinishedTasks } from "@parfocal/api-client";
import { Icon } from "@parfocal/ui/components/icon";
import { useState } from "react";
import { useFinishedFold } from "../../devices/finished-fold.ts";
import { destinations } from "../../shell/destinations.ts";
import { useGoTo } from "../../shell/router-link.tsx";
import { formatDue } from "../format.ts";
import { okData } from "../placeholder.tsx";

const firstPage = 5;
const restPage = 200;

function FinishedRow({ task }: { task: FinishedTask }) {
  const goTo = useGoTo();
  return (
    <li className="m-0 list-none">
      <button
        type="button"
        onClick={() => void goTo(destinations.evaluation(task.id))}
        className="grid w-full cursor-pointer grid-cols-[1fr_auto_auto] items-center gap-4 rounded-md border border-line bg-transparent px-3 py-2 text-left font-[inherit] hover:border-line-strong focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="min-w-0">
          <b className="block truncate text-body-sm font-semibold text-fg">{task.name}</b>
          <small className="block text-caption text-fg-faint">
            {task.project.name} · {plural(task.slides, { one: "# slide", other: "# slides" })}
          </small>
        </span>
        <span className="text-caption text-fg-faint">
          {formatDue(task.finished_at.slice(0, 10))}
        </span>
        <span className={`text-caption ${task.signed_off ? "text-ok" : "text-fg-faint"}`}>
          {task.signed_off ? t`Signed off` : t`Submitted`}
        </span>
      </button>
    </li>
  );
}

export function FinishedSection() {
  const [open, setOpen] = useFinishedFold();
  const [all, setAll] = useState(false);
  const first = okData(useListMyFinishedTasks({ limit: firstPage }).data);
  const cursor = first?.next_cursor ?? null;
  const rest = okData(
    useListMyFinishedTasks(
      { limit: restPage, cursor },
      { query: { enabled: all && cursor !== null } },
    ).data,
  );
  if (!first || first.total === 0) return null;
  const tasks = all && rest ? [...first.tasks, ...rest.tasks] : first.tasks;
  const hasMore = !all && cursor !== null;
  return (
    <section className="mt-4 flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="finished-tasks"
        onClick={() => setOpen(!open)}
        className="flex w-fit cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent p-0 font-[inherit] text-caption font-semibold text-fg-dim focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Icon name="caret" className={`size-3 ${open ? "rotate-90" : ""}`} />
        <Trans>Finished</Trans>
        <span className="font-normal text-fg-faint">{first.total}</span>
      </button>
      <div
        id="finished-tasks"
        className={`grid transition-[grid-template-rows] duration-(--motion-slow) motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="min-h-0 overflow-hidden" inert={!open}>
          <ul aria-label={t`Finished tasks`} className="m-0 flex list-none flex-col gap-1.5 p-0">
            {tasks.map((task) => (
              <FinishedRow key={task.id} task={task} />
            ))}
          </ul>
          {hasMore ? (
            <button
              type="button"
              onClick={() => setAll(true)}
              className="mt-2 cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-caption text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <Trans>Show all</Trans>
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
