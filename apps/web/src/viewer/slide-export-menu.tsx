import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { Icon } from "@parfocal/ui/components/icon";
import { useNavigate } from "@tanstack/react-router";
import { Suspense, useState } from "react";
import { downloadSlideExport, slideExportChoices } from "../annotations/slide-export.ts";
import {
  downloadTrainingDataset,
  refusalText,
  type TaskExportKind,
  taskExportChoices,
} from "../annotations/task-export.ts";
import { lazyPart } from "../shell/lazy-part.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { useSavePicture } from "./save-picture.tsx";

const PatchExportDialog = lazyPart(async () => ({
  default: (await import("./patch-export-dialog.tsx")).PatchExportDialog,
}));

export function SlideExportMenu({
  slideId,
  taskId,
  slideOnly = false,
}: {
  slideId: string;
  taskId: string | undefined;
  slideOnly?: boolean;
}) {
  const { t } = useLingui();
  const choices = slideExportChoices();
  const picture = useSavePicture(slideId);
  const [patchesOpen, setPatchesOpen] = useState(false);
  const save = async (choice: (typeof choices)[number]) => {
    const name = await downloadSlideExport(slideId, choice.format, taskId).catch(() => null);
    showUndoToast({
      message: name === null ? t`The export could not be made` : t`Saved ${name}`,
    });
  };
  const saveTask = async (taskId: string, kind: TaskExportKind) => {
    if (kind === "patches") {
      setPatchesOpen(true);
      return;
    }
    const result = await downloadTrainingDataset(taskId).catch(
      () => ({ state: "refused", code: null }) as const,
    );
    showUndoToast({
      message: result.state === "saved" ? t`Saved ${result.name}` : refusalText(result.code),
    });
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" data-testid="export-menu" aria-label={t`Export`} />}
        >
          <Icon name="download" />
          <Trans>Export</Trans>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80">
          <DropdownMenuItem
            data-testid="export-picture"
            className="items-start gap-2.5"
            onClick={picture.save}
          >
            <Icon name="download" className="mt-0.5" />
            <span className="grid">
              <span>
                <Trans>Picture of this view (PNG)</Trans>
              </span>
              <small className="text-caption text-fg-dim">
                <Trans>
                  What you see now, with the outlines and a scale bar. Names, comments and text
                  notes are left out.
                </Trans>
              </small>
            </span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {taskId === undefined ? (
            <p
              data-testid="export-not-dataset"
              className="m-0 px-2.5 py-1.5 text-caption text-fg-dim"
            >
              <Trans>
                Slide notes, shared with the project. These files are not a signed off dataset.
              </Trans>
            </p>
          ) : null}
          {choices.map((choice) => (
            <DropdownMenuItem
              key={choice.format}
              data-testid={`export-${choice.format}`}
              className="items-start gap-2.5"
              onClick={() => void save(choice)}
            >
              <Icon name="download" className="mt-0.5" />
              <span className="grid">
                <span>{choice.label}</span>
                <small className="text-caption text-fg-dim">{choice.line}</small>
              </span>
            </DropdownMenuItem>
          ))}
          {slideOnly || taskId === undefined ? null : (
            <TaskExportItems taskId={taskId} onSave={(kind) => saveTask(taskId, kind)} />
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {patchesOpen && taskId !== undefined ? (
        <Suspense fallback={null}>
          <PatchExportDialog taskId={taskId} onClose={() => setPatchesOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}

function TaskExportItems({
  taskId,
  onSave,
}: {
  taskId: string;
  onSave: (kind: TaskExportKind) => Promise<void>;
}) {
  const taskChoices = taskExportChoices();
  const navigate = useNavigate();
  return (
    <>
      <DropdownMenuSeparator />
      {taskChoices.map((choice) => (
        <DropdownMenuItem
          key={choice.kind}
          data-testid={`export-${choice.kind}`}
          className="items-start gap-2.5"
          onClick={() => void onSave(choice.kind)}
        >
          <Icon name="download" className="mt-0.5" />
          <span className="grid">
            <span>{choice.label}</span>
            <small className="text-caption text-fg-dim">{choice.line}</small>
          </span>
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-testid="export-dataset-page"
        className="items-start gap-2.5"
        onClick={() => void navigate({ to: "/tasks/$taskId/dataset", params: { taskId } })}
      >
        <Icon name="database" className="mt-0.5" />
        <span className="grid">
          <span>
            <Trans>Dataset page</Trans>
          </span>
          <small className="text-caption text-fg-dim">
            <Trans>Filter by origin, class and slide, and freeze numbered versions</Trans>
          </small>
        </span>
      </DropdownMenuItem>
    </>
  );
}
