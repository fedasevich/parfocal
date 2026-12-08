import { Trans, useLingui } from "@lingui/react/macro";
import { Icon } from "@parfocal/ui/components/icon";
import { useEffect, useId, useState } from "react";

const seenKey = "parfocal.task-about-seen";

function readSeen(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(seenKey) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function rememberSeen(taskId: string) {
  const seen = readSeen();
  if (seen.includes(taskId)) return;
  try {
    window.localStorage.setItem(seenKey, JSON.stringify([...seen, taskId]));
  } catch {
    return;
  }
}

const shown = new Map<string, boolean>();

export function AboutTask({ taskId, description }: { taskId: string; description: string }) {
  const [open, setOpen] = useState(() => {
    const first = shown.get(taskId) ?? !readSeen().includes(taskId);
    shown.set(taskId, first);
    return first;
  });
  const { t } = useLingui();
  const bodyId = useId();
  useEffect(() => rememberSeen(taskId), [taskId]);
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
          shown.set(taskId, !open);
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
