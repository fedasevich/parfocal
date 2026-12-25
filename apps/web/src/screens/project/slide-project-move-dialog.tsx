import { Trans, useLingui } from "@lingui/react/macro";
import {
  moveSlides,
  previewSlideMove,
  type SlideMovePreview,
  useListProjects,
} from "@parfocal/api-client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import type { SlideToDelete } from "./slide-delete-dialog.tsx";
import { reasonOf, taskNames } from "./slide-delete-model.ts";
import type { SlideToast } from "./slide-move-action.ts";

export function SlideProjectMoveDialog({
  projectId,
  slides,
  toast,
  onMoved,
  onClose,
}: {
  projectId: string;
  slides: SlideToDelete[];
  toast: SlideToast;
  onMoved: (ids: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const projectsQuery = useListProjects();
  const projects = okData(projectsQuery.data) ?? [];
  const choices = projects.filter(
    (item) => item.id !== projectId && item.my_role === "owner" && item.archived_at === null,
  );
  const [targetId, setTargetId] = useState("");
  const [preview, setPreview] = useState<SlideMovePreview | undefined>();
  const [refusal, setRefusal] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();
  const ids = slides.map((slide) => slide.id);
  const key = ids.join(",");
  const count = slides.length;
  const first = slides[0]?.title ?? "";
  const target = choices.find((item) => item.id === targetId);

  useEffect(() => {
    setPreview(undefined);
    setRefusal(undefined);
    if (targetId === "") return;
    let current = true;
    previewSlideMove(projectId, { slide_ids: key.split(","), target_project_id: targetId })
      .then((response) => {
        if (current && response.status === 200) setPreview(response.data);
      })
      .catch((error: unknown) => {
        if (current) setRefusal(reasonOf(error));
      });
    return () => {
      current = false;
    };
  }, [projectId, key, targetId]);

  const send = async () => {
    if (target === undefined) return;
    const name = `${target.code} ${target.name}`;
    setBusy(true);
    setFailure(undefined);
    try {
      await moveSlides(projectId, { slide_ids: ids, target_project_id: target.id });
      await queryClient.invalidateQueries();
      onMoved(ids);
      toast(count === 1 ? t`Moved ${first} to ${name}.` : t`Moved ${count} slides to ${name}.`);
      onClose();
    } catch (error) {
      setFailure(reasonOf(error));
    } finally {
      setBusy(false);
    }
  };

  const items = [
    { value: "", label: t`Pick a project` },
    ...choices.map((item) => ({ value: item.id, label: `${item.code} ${item.name}` })),
  ];
  const tasks = preview?.tasks ?? [];
  const names = taskNames(tasks);
  const problem = refusal ?? failure;
  const unmatched = preview?.classes_without_match ?? [];
  const carried = preview
    ? [
        t`${preview.result_sets} AI result sets`,
        t`${preview.drawn_objects} drawn objects`,
        t`${preview.comments} comments`,
      ].join(", ")
    : "";

  return (
    <SmallModal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={
        count === 1 ? t`Move slide ${first} to a project` : t`Move ${count} slides to a project`
      }
      subtitle={t`The slides leave their folders and land outside any folder in the project you pick.`}
      error={problem}
      hint={t`The move is kept in the audit log of both projects.`}
      primaryLabel={t`Move slides`}
      primaryBusy={busy}
      primaryDisabled={target === undefined || preview === undefined || refusal !== undefined}
      onPrimary={() => void send()}
    >
      {failedToLoad(projectsQuery) ? (
        <LoadFailed title={<Trans>Projects could not load</Trans>} queries={[projectsQuery]} />
      ) : null}
      <div className="grid gap-3">
        <div className="grid gap-1 text-body-sm text-fg-dim">
          <span>
            <Trans>Project</Trans>
          </span>
          <Select
            value={targetId}
            onValueChange={(next) => setTargetId(String(next ?? ""))}
            items={items}
          >
            <SelectTrigger size="sm" aria-label={t`Project`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {preview ? (
          <p className="m-0 text-body-sm text-fg-dim" data-testid="slide-project-move-carried">
            {t`They take their ${carried} along.`}
          </p>
        ) : null}
        {tasks.length > 0 ? (
          <p className="m-0 text-body-sm text-fg-dim" data-testid="slide-project-move-tasks">
            {count === 1
              ? t`It has no decisions yet, so it is also removed from ${names}.`
              : t`They have no decisions yet, so they are also removed from ${names}.`}
          </p>
        ) : null}
        {unmatched.length > 0 ? (
          <p className="m-0 text-body-sm text-fg-dim" data-testid="slide-project-move-classes">
            {t`The target project has no class named ${unmatched.join(", ")}, so those objects lose their class.`}
          </p>
        ) : null}
      </div>
    </SmallModal>
  );
}
