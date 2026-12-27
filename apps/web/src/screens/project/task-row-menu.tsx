import { Trans, useLingui } from "@lingui/react/macro";
import type { TaskKind } from "@parfocal/api-client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { Icon } from "@parfocal/ui/components/icon";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { slideLink } from "../../shell/slide-link.ts";
import type { ViewerMode } from "../../viewer/viewer-mode.ts";
import { dataFiles, dataFormats, saveExports } from "../evaluation/task-outputs.tsx";

export function TaskRowMenu({
  taskId,
  code,
  kind,
  signedOff,
  manages,
  projectId,
  firstSlide,
  slidesMode,
  nudgeTitle,
  onNudge,
  onReassign,
  notify,
  onDetails,
  onEdit,
  onDuplicate,
  onDelete,
  onRestore,
  testId = "task-row-menu",
}: {
  projectId: string;
  firstSlide: string | undefined;
  slidesMode: ViewerMode | undefined;
  nudgeTitle?: string | undefined;
  onNudge?: (() => void) | undefined;
  onReassign?: (() => void) | undefined;
  taskId: string;
  code: string;
  kind: TaskKind | undefined;
  signedOff: boolean;
  manages: boolean;
  notify?: ((message: ReactNode) => void) | undefined;
  onDetails: () => void;
  onEdit?: (() => void) | undefined;
  onDuplicate?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  onRestore?: (() => void) | undefined;
  testId?: string;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const save = async (formats: string[]) => {
    setBusy(true);
    await saveExports(taskId, formats, notify ?? (() => {}));
    setBusy(false);
  };
  const review = kind === "review";
  const outputs = review && signedOff;
  const hasDataset = kind === "annotate" || (signedOff && kind !== "count");
  const count = dataFiles.length;
  const hasTeamActions = onNudge !== undefined || onReassign !== undefined;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <IconButton
            icon="more"
            label={t`More actions for ${code}`}
            size="sm"
            variant="secondary"
            title={t`More`}
            data-testid={testId}
          />
        }
      />
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuItem data-testid="task-details-item" onClick={onDetails}>
            <Icon name="info" />
            <Trans>Details</Trans>
          </DropdownMenuItem>
          {firstSlide ? (
            <DropdownMenuItem
              data-testid="task-slides"
              render={
                <Link
                  {...slideLink({ projectId, slideId: firstSlide, taskId, mode: slidesMode })}
                />
              }
            >
              <Icon name="eye" />
              <Trans>Slides</Trans>
            </DropdownMenuItem>
          ) : null}
          {review ? (
            <>
              <DropdownMenuItem
                onClick={() =>
                  void navigate({ to: "/tasks/$taskId/evaluation", params: { taskId } })
                }
              >
                <Icon name="board" />
                <Trans>Evaluation</Trans>
              </DropdownMenuItem>
              {manages ? (
                <DropdownMenuItem
                  onClick={() =>
                    void navigate({ to: "/tasks/$taskId/disagreements", params: { taskId } })
                  }
                >
                  <Icon name="flag" />
                  <Trans>Disagreements</Trans>
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}
          {kind === "count" ? (
            <DropdownMenuItem
              data-testid="task-results-item"
              onClick={() => void navigate({ to: "/tasks/$taskId/results", params: { taskId } })}
            >
              <Icon name="board" />
              <Trans>Results</Trans>
            </DropdownMenuItem>
          ) : null}
          {hasDataset ? (
            <DropdownMenuItem
              onClick={() => void navigate({ to: "/tasks/$taskId/dataset", params: { taskId } })}
            >
              <Icon name="database" />
              <Trans>Dataset</Trans>
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
        {hasTeamActions ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {onNudge ? (
                <DropdownMenuItem onClick={onNudge}>
                  <Icon name="bell" />
                  {nudgeTitle ?? <Trans>Nudge</Trans>}
                </DropdownMenuItem>
              ) : null}
              {onReassign ? (
                <DropdownMenuItem onClick={onReassign}>
                  <Icon name="users" />
                  <Trans>Reassign</Trans>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
          </>
        ) : null}
        {outputs ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                <Trans>Download</Trans>
              </DropdownMenuLabel>
              <DropdownMenuItem disabled={busy} onClick={() => void save(["pdf"])}>
                <Icon name="file" />
                <Trans>Evaluation report, PDF</Trans>
              </DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger disabled={busy}>
                  <Icon name="download" />
                  <Trans>Data files</Trans>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-72" aria-label={t`Data files`}>
                  {dataFiles.map((item) => (
                    <DropdownMenuItem
                      key={item.format}
                      disabled={busy}
                      className="items-start"
                      aria-label={t`Download ${item.file}`}
                      onClick={() => void save([item.format])}
                    >
                      <Icon name="download" className="mt-0.5" />
                      <span className="grid min-w-0">
                        <span>{item.title}</span>
                        <small className="font-mono text-caption text-fg-faint">{item.file}</small>
                      </span>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={busy} onClick={() => void save(dataFormats())}>
                    <Icon name="download" />
                    <Trans>Download all {count} files</Trans>
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </DropdownMenuGroup>
          </>
        ) : null}
        {onRestore ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem data-testid="task-restore-item" onClick={onRestore}>
              <Icon name="undo" />
              <Trans>Restore task</Trans>
            </DropdownMenuItem>
          </>
        ) : null}
        {onEdit || onDuplicate || onDelete ? <DropdownMenuSeparator /> : null}
        {onEdit ? (
          <DropdownMenuItem onClick={onEdit}>
            <Icon name="text" />
            <Trans>Edit task</Trans>
          </DropdownMenuItem>
        ) : null}
        {onDuplicate ? (
          <DropdownMenuItem data-testid="task-duplicate-item" onClick={onDuplicate}>
            <Icon name="layers" />
            <Trans>Duplicate task</Trans>
          </DropdownMenuItem>
        ) : null}
        {onDelete ? (
          <>
            {onEdit || onDuplicate ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Icon name="close" />
              <Trans>Delete task</Trans>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
