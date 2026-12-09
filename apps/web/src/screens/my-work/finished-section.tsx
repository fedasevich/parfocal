import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import {
  type FinishedTask,
  type ProjectRole,
  useListMyFinishedTasks,
  useListProjects,
} from "@parfocal/api-client";
import { Icon } from "@parfocal/ui/components/icon";
import { StatusTag } from "@parfocal/ui/components/tag";
import { useState } from "react";
import { useFinishedFold } from "../../devices/finished-fold.ts";
import { destinations } from "../../shell/destinations.ts";
import { useGoTo } from "../../shell/router-link.tsx";
import { formatDue } from "../format.ts";
import { projectColour } from "../palette.ts";
import { okData } from "../placeholder.tsx";
import { TaskCard } from "./task-card.tsx";

const firstPage = 5;
const restPage = 200;

export function finishedPath(task: FinishedTask, role: ProjectRole | null | undefined): string {
  return role === "owner" && task.signed_off
    ? destinations.evaluation(task.id)
    : destinations.submitted(task.id);
}

function FinishedRow({
  task,
  colour,
  role,
}: {
  task: FinishedTask;
  colour: string;
  role: ProjectRole | null | undefined;
}) {
  const goTo = useGoTo();
  return (
    <TaskCard
      quiet
      colour={colour}
      title={task.name}
      sub={`${task.project.name} · ${plural(task.slides, { one: "# slide", other: "# slides" })} · ${formatDue(task.finished_at.slice(0, 10))}`}
      tags={
        <StatusTag tone={task.signed_off ? "ok" : "neutral"}>
          {task.signed_off ? t`Signed off` : t`Submitted`}
        </StatusTag>
      }
      onSelect={() => void goTo(finishedPath(task, role))}
    />
  );
}

export function FinishedSection() {
  const [open, setOpen] = useFinishedFold();
  const [all, setAll] = useState(false);
  const projects = okData(useListProjects().data) ?? [];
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
        aria-controls={open ? "finished-tasks" : undefined}
        onClick={() => setOpen(!open)}
        className="flex min-h-6 w-fit cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent p-0 font-[inherit] text-caption font-semibold text-fg-dim focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Icon name="caret" className={`size-3 ${open ? "rotate-90" : ""}`} />
        <Trans>Finished</Trans>
        <span className="font-normal text-fg-faint">{first.total}</span>
      </button>
      {open ? (
        <div id="finished-tasks">
          <ul aria-label={t`Finished tasks`} className="m-0 flex list-none flex-col gap-3 p-0">
            {tasks.map((task) => {
              const project = projects.find((candidate) => candidate.id === task.project.id);
              return (
                <FinishedRow
                  key={task.id}
                  task={task}
                  colour={projectColour(project?.colour ?? 0)}
                  role={project?.my_role}
                />
              );
            })}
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
      ) : null}
    </section>
  );
}
