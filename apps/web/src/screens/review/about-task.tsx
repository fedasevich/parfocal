import { Trans, useLingui } from "@lingui/react/macro";
import { FoldingZone } from "@parfocal/ui/components/zone";
import { useEffect, useState } from "react";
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
  useEffect(
    () => rememberAboutTaskSeen(window.localStorage, taskId, description),
    [taskId, description],
  );
  return (
    <FoldingZone
      render={<section aria-label={t`About this task`} />}
      data-phi=""
      title={<Trans>About this task</Trans>}
      summary={null}
      open={open}
      onOpenChange={(next) => {
        shown.set(entry, next);
        setOpen(next);
      }}
    >
      <p className="m-0 text-body-sm leading-[1.45] whitespace-pre-line text-fg-dim [@media(max-height:760px)]:max-h-15 [@media(max-height:760px)]:overflow-y-auto">
        {description}
      </p>
    </FoldingZone>
  );
}
