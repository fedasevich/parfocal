import { Trans, useLingui } from "@lingui/react/macro";
import { type ReviewObject, useGetSlideAiProgress } from "@parfocal/api-client";
import { useEffect, useState } from "react";
import { okData } from "../screens/placeholder.tsx";
import { RunningObjects, TellMeWhenReady } from "../screens/viewer/objects-panel.tsx";
import { showUndoToast } from "../shell/undo-toasts.tsx";

const progressPollMs = 3000;

export function StageAiReading({
  slideId,
  resultSetId,
  objects,
}: {
  slideId: string;
  resultSetId: string | null | undefined;
  objects: readonly ReviewObject[];
}) {
  const { t } = useLingui();
  const progress = okData(
    useGetSlideAiProgress(slideId, resultSetId ? { result_set_id: resultSetId } : undefined, {
      query: {
        refetchInterval: (query) =>
          okData(query.state.data)?.state === "running" ? progressPollMs : false,
      },
    }).data,
  );
  const running = progress?.state === "running";
  const [tellMe, setTellMe] = useState(false);
  const [wasRunning, setWasRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  if (running !== wasRunning) {
    setWasRunning(running);
    if (!running && wasRunning && tellMe) setFinished(true);
  }
  useEffect(() => {
    if (finished) showUndoToast({ message: t`The AI finished reading this slide.` });
  }, [finished, t]);
  return (
    <div
      data-testid="stage-ai-reading"
      data-state={running ? "running" : "ready"}
      className="contents"
    >
      <p role="status" className="sr-only">
        {finished ? <Trans>The AI finished reading this slide.</Trans> : ""}
      </p>
      {running && progress !== undefined ? (
        <div className="flex flex-col gap-3">
          <RunningObjects progress={progress} objects={[...objects]} />
          <TellMeWhenReady on={tellMe} onChange={setTellMe} />
        </div>
      ) : null}
    </div>
  );
}
