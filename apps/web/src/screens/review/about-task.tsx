import { Trans, useLingui } from "@lingui/react/macro";
import { Icon } from "@parfocal/ui/components/icon";
import { useEffect, useId, useState } from "react";
import { rememberAboutTaskSeen, seenTaskEntry, shouldOpenAboutTask } from "./about-task-seen.ts";

const shown = new Map<string, boolean>();

export function AboutTask({ taskId, description }: { taskId: string; description: string }) {
  const entry = seenTaskEntry(taskId, description);
  const [open, setOpen] = useState(() => {
    const first = shown.get(entry) ?? shouldOpenAboutTask(window.localStorage, taskId, description);
    shown.set(entry, first);
    return first;
  });
  const { t } = useLingui();
  const bodyId = useId();
  useEffect(
    () => rememberAboutTaskSeen(window.localStorage, taskId, description),
    [taskId, description],
  );
  return (
    <section
      aria-label={t`About this task`}
      data-phi=""
      className="grid gap-2 rounded-xl border border-line bg-chrome px-3.5 py-2.5"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          shown.set(entry, !open);
          setOpen(!open);
        }}
        className="flex cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent p-0 text-left text-body font-semibold text-fg"
      >
        <Icon name={open ? "down" : "next"} className="text-fg-dim" />
        <Trans>About this task</Trans>
      </button>
      {open ? (
        <p id={bodyId} className="m-0 text-body-sm leading-[1.45] whitespace-pre-line text-fg-dim">
          {description}
        </p>
      ) : null}
    </section>
  );
}
