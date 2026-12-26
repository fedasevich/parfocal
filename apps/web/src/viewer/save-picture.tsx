import { useLingui } from "@lingui/react/macro";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { useRef, useState } from "react";
import { saveBlob } from "../annotations/slide-export.ts";
import { loadThroughDrops } from "../shell/stale-chunks.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { pictureSourceOf } from "./picture-source.ts";
import type { PictureProblem, ViewPicture } from "./view-picture.ts";

const waitingToastMs = 500;

async function take(slideId: string): Promise<ViewPicture> {
  const source = pictureSourceOf(slideId);
  if (source === null) return { problem: "still-loading" };
  const { takeViewPicture } = await loadThroughDrops(() => import("./view-picture.ts"));
  return takeViewPicture(source);
}

export function useSavePicture(slideId: string): { busy: boolean; save: () => void } {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const problems: Record<PictureProblem, string> = {
    "still-loading": t`The slide is still loading, so no picture was saved. Try again in a moment.`,
    "missing-tiles": t`Part of this view did not load, so no picture was saved. Press Retry on the slide first.`,
    failed: t`The picture could not be made. Try again.`,
  };
  const save = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    const waiting = window.setTimeout(
      () => showUndoToast({ message: t`Waiting for the slide to be sharp` }),
      waitingToastMs,
    );
    const picture = await take(slideId).catch((): ViewPicture => ({ problem: "failed" }));
    window.clearTimeout(waiting);
    running.current = false;
    setBusy(false);
    if ("problem" in picture) {
      showUndoToast({ message: problems[picture.problem] });
      return;
    }
    const { name } = picture;
    saveBlob(picture.blob, name);
    showUndoToast({
      message: picture.scaled
        ? t`Saved ${name}`
        : t`Saved ${name}. This slide has no pixel size, so the picture has no scale bar.`,
    });
  };
  return { busy, save: () => void save() };
}

export function SavePictureButton({ slideId }: { slideId: string }) {
  const { t } = useLingui();
  const { busy, save } = useSavePicture(slideId);
  return (
    <IconButton
      icon="download"
      label={t`Save a picture of this view`}
      data-testid="save-picture"
      className="shrink-0"
      busy={busy}
      onClick={save}
    />
  );
}
