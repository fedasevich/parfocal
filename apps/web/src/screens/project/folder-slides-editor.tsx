import { useLingui } from "@lingui/react/macro";
import {
  changeSlideDetails,
  type FolderDetail,
  reorderFolderSlides,
  useGetFolder,
} from "@parfocal/api-client";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { Input } from "@parfocal/ui/components/input";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { failedToLoad } from "../load-failed.tsx";
import { LoadFailedModal } from "../load-failed-modal.tsx";
import { okData } from "../placeholder.tsx";
import { failureText } from "./new-forms-model.ts";
import {
  draftOf,
  moveSlide,
  orderChanged,
  type SlideDraft,
  slideChange,
  slideErrors,
} from "./slide-edits.ts";

export function FolderSlidesEditor({
  projectId,
  folderId,
  onClose,
  onDeleteSlide,
}: {
  projectId: string;
  folderId: string;
  onClose: () => void;
  onDeleteSlide: (slideId: string) => void;
}) {
  const { t } = useLingui();
  const query = useGetFolder(projectId, folderId);
  const detail = okData(query.data);
  if (failedToLoad(query)) {
    return (
      <LoadFailedModal
        heading={t`Edit slides`}
        title={t`The folder could not load`}
        queries={[query]}
        onClose={onClose}
      />
    );
  }
  return detail === undefined ? null : (
    <EditorBody detail={detail} onClose={onClose} onDeleteSlide={onDeleteSlide} />
  );
}

function EditorBody({
  detail,
  onClose,
  onDeleteSlide,
}: {
  detail: FolderDetail;
  onClose: () => void;
  onDeleteSlide: (slideId: string) => void;
}) {
  const { t } = useLingui();

  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<SlideDraft[]>(() => detail.slides.map(draftOf));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();
  const blockers = drafts.flatMap((draft) =>
    slideErrors(draft, drafts).map((text, index) => ({
      id: `${draft.id}-${index}`,
      text,
      goTo: t`Go to the slide`,
    })),
  );
  const edit = (id: string, patch: Partial<SlideDraft>) =>
    setDrafts(drafts.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)));
  const save = async () => {
    setTried(true);
    if (blockers.length > 0) return;
    setBusy(true);
    setFailure(undefined);
    try {
      for (const draft of drafts) {
        const before = detail.slides.find((slide) => slide.id === draft.id);
        const change = before ? slideChange(before, draft) : null;
        if (change) await changeSlideDetails(draft.id, change);
      }
      if (orderChanged(detail.slides, drafts))
        await reorderFolderSlides(detail.project_id, detail.id, {
          slide_ids: drafts.map((draft) => draft.id),
        });
      await queryClient.invalidateQueries();
      onClose();
    } catch (error) {
      setFailure(failureText(error).failure);
    } finally {
      setBusy(false);
    }
  };
  return (
    <SmallModal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t`Edit slides`}
      subtitle={t`Folder ${detail.name}. Labels, stains and the order of the slides.`}
      width={560}
      hint={failure ?? t`Every change is kept in the audit log.`}
      primaryLabel={t`Save slides`}
      primaryBusy={busy}
      blockers={tried ? blockers : []}
      blockersTitle={t`Before you can save`}
      onPrimary={() => void save()}
    >
      <ol aria-label={t`Slides in order`} className="grid gap-2">
        {drafts.map((draft, index) => (
          <li
            key={draft.id}
            data-testid="slide-edit-row"
            className="grid grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_auto] items-center gap-2"
          >
            <span className="flex gap-0.5">
              <IconButton
                icon="down"
                label={t`Move ${draft.label} up`}
                size="xs"
                className="[&_svg]:rotate-180"
                disabled={index === 0}
                onClick={() => setDrafts(moveSlide(drafts, draft.id, -1))}
              />
              <IconButton
                icon="down"
                label={t`Move ${draft.label} down`}
                size="xs"
                disabled={index === drafts.length - 1}
                onClick={() => setDrafts(moveSlide(drafts, draft.id, 1))}
              />
            </span>
            <Input
              aria-label={t`Label of slide ${index + 1}`}
              value={draft.label}
              maxLength={200}
              className="h-7 text-body-sm"
              onChange={(event) => edit(draft.id, { label: event.target.value })}
            />
            <Input
              aria-label={t`Stain of slide ${index + 1}`}
              value={draft.stain}
              maxLength={60}
              className="h-7 text-body-sm"
              onChange={(event) => edit(draft.id, { stain: event.target.value })}
            />
            <IconButton
              icon="close"
              label={t`Delete slide ${draft.label}`}
              size="xs"
              onClick={() => {
                onClose();
                onDeleteSlide(draft.id);
              }}
            />
          </li>
        ))}
      </ol>
    </SmallModal>
  );
}
