import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  ApiError,
  useAddReviewObject,
  useGetReviewTask,
  useSubmitFirstRead,
} from "@parfocal/api-client";
import { InlineError } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { SidePanel } from "@parfocal/ui/components/side-panel";
import { type OpinionQuestion, QuestionControl } from "@parfocal/ui/components/slide-done-card";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { polygonToGeoJson } from "../../annotations/geojson.ts";
import { closeDraft, type Point, type PolygonDraft } from "../../annotations/polygon-draft.ts";
import { showUndoToast } from "../../shell/undo-toasts.tsx";
import { useSlideStepsOff } from "../../viewer/slide-steps.ts";
import { AnswersNotSaved } from "./answers-not-saved.tsx";
import { scaleField } from "./guided-blockers.ts";
import { imageOfKind, stillToSlide } from "./outline-coords.ts";
import { RedrawLayer } from "./redraw-layer.tsx";
import type { ReviewSession } from "./review-data.ts";
import { ReviewTop } from "./review-top.tsx";
import { type Camera, SlideStill } from "./slide-still.tsx";
import { opinionQueueFor, useOpinionDraft } from "./use-opinion-draft.ts";

const asksInFirstRead = (asked: string | undefined) => asked !== "aided";

type Drawn = {
  id: string;
  shape: PolygonDraft;
  geometry: ReturnType<typeof polygonToGeoJson>;
  state: "saving" | "saved" | "failed";
  again?: boolean;
};

type Stopped = "answers" | "changed" | "objects" | "required" | "failed";

const warnOnLeave = (event: BeforeUnloadEvent) => event.preventDefault();

export function FirstReadStep({ session }: { session: ReviewSession }) {
  const { t } = useLingui();
  useSlideStepsOff(true);
  const queryClient = useQueryClient();
  const { answers, change, saving, failed, retry, flush } = useOpinionDraft(session);
  const task = useGetReviewTask(session.taskId).data;
  const drawnTask =
    Boolean(session.task?.drawn) || (task?.status === 200 && task.data.drawn === true);
  const [camera, setCamera] = useState<Camera | null>(null);
  const [draft, setDraft] = useState<PolygonDraft | null>(null);
  const [drawn, setDrawn] = useState<Drawn[]>([]);
  const [stopped, setStopped] = useState<Stopped | null>(null);
  const [recording, setRecording] = useState(false);
  const recordingNow = useRef(false);
  const adding = useRef(new Map<string, Promise<boolean>>());
  const adder = useAddReviewObject({
    mutation: { onSuccess: () => void queryClient.invalidateQueries() },
  });
  const recorder = useSubmitFirstRead({
    mutation: { onSuccess: () => void queryClient.invalidateQueries() },
  });
  const notAdded = drawn.filter(
    (item) => item.state === "failed" || (item.again && item.state === "saving"),
  );
  const addingAgain = notAdded.some((item) => item.state === "saving");
  const notAddedCount = notAdded.length;
  const unsentObjects = drawn.some((item) => item.state !== "saved");
  useEffect(() => {
    if (!unsentObjects) return;
    window.addEventListener("beforeunload", warnOnLeave);
    return () => window.removeEventListener("beforeunload", warnOnLeave);
  }, [unsentObjects]);
  const questions: OpinionQuestion[] = (session.opinion?.questions ?? [])
    .filter((question) => asksInFirstRead(question.asked))
    .map((question) => ({
      id: question.key,
      question: question.label,
      required: question.required ?? false,
      kind: question.kind,
      ...(question.kind === "choice" ? { options: question.options } : {}),
      ...scaleField(question),
      ...(answers[question.key] ? { answer: answers[question.key] } : {}),
    }));
  const missing = questions.filter((question) => question.required && !question.answer);
  const added = session.added.length;

  const finishOutline = () => {
    if (draft === null) return;
    const image = imageOfKind("region");
    const closed = closeDraft(draft.map((point) => stillToSlide(point, image)));
    if (closed.kind !== "closed") return;
    const id = crypto.randomUUID();
    const geometry = polygonToGeoJson(closed.points);
    setDrawn((now) => [...now, { id, shape: draft, geometry, state: "saving" }]);
    setDraft(null);
    send(id, geometry);
  };
  const mark = (id: string, state: Drawn["state"]) =>
    setDrawn((now) => now.map((item) => (item.id === id ? { ...item, state } : item)));
  const send = (id: string, geometry: Drawn["geometry"]) => {
    mark(id, "saving");
    const sent = adder
      .mutateAsync({
        taskId: session.taskId,
        slideId: session.slideId,
        data: { kind: "region", geometry, client_id: id },
      })
      .then(
        () => {
          mark(id, "saved");
          showUndoToast({ message: t`Object added to your first read.` });
          return true;
        },
        () => {
          mark(id, "failed");
          return false;
        },
      );
    adding.current.set(id, sent);
  };
  const addAgain = () => {
    setDrawn((now) =>
      now.map((item) => (item.state === "failed" ? { ...item, again: true } : item)),
    );
    for (const item of notAdded) send(item.id, item.geometry);
  };
  const removeNotAdded = () => {
    for (const item of notAdded) adding.current.delete(item.id);
    setDrawn((now) => now.filter((item) => !notAdded.some((gone) => gone.id === item.id)));
  };
  const pickPoint = (point: Point) => {
    if (draft === null) return;
    const last = draft.at(-1);
    if (last?.x === point.x && last.y === point.y) return;
    setDraft([...draft, point]);
  };
  const stopReason = async (): Promise<Stopped | null> => {
    const queue = opinionQueueFor(queryClient, session.taskId, session.slideId);
    const { reloads } = queue.status();
    const added = await Promise.all(adding.current.values());
    const answered = await flush();
    if (queue.status().reloads !== reloads) return "changed";
    if (!answered) return "answers";
    return added.every(Boolean) ? null : "objects";
  };
  const record = async () => {
    if (recordingNow.current) return;
    recordingNow.current = true;
    setRecording(true);
    setStopped(null);
    try {
      const reason = await stopReason();
      if (reason === null) {
        await recorder.mutateAsync({ taskId: session.taskId, slideId: session.slideId });
      }
      setStopped(reason);
    } catch (error) {
      const code = error instanceof ApiError ? error.problem?.code : undefined;
      const required = code === "review-not-done";
      if (required || code === "first-read-recorded") void queryClient.invalidateQueries();
      setStopped(required ? "required" : "failed");
    } finally {
      recordingNow.current = false;
      setRecording(false);
    }
  };
  const stopMessages: Record<Stopped, string> = {
    answers: t`Your first read was not recorded because some answers are not saved.`,
    changed: t`Your first read was not recorded because your answers changed somewhere else. Check them, then record again.`,
    objects: t`Your first read was not recorded because an object is not saved.`,
    required: t`Your first read was not recorded because a required question has no saved answer. Check your answers, then record again.`,
    failed: t`Your first read could not be recorded. Nothing was lost. Try again.`,
  };
  const passed =
    (stopped === "answers" && !failed) || (stopped === "objects" && notAddedCount === 0);

  const body = (
    <div className="flex min-h-full flex-col gap-5" data-testid="first-read-panel">
      <div className="grid justify-items-start gap-2">
        <Icon name="eye-off" size="lg" className="text-fg-dim" />
        <h2 className="m-0 text-title-sm font-semibold">
          {drawnTask ? (
            <Trans>Read the slide without the drawn outlines</Trans>
          ) : (
            <Trans>Read the slide without the AI</Trans>
          )}
        </h2>
        <p className="m-0 text-body-sm leading-[1.45] text-fg-dim">
          {drawnTask ? (
            <Trans>
              The drawn outlines are hidden until you record your first read. Answer the questions,
              add what you find, then record. Your first read stays as it is after that.
            </Trans>
          ) : (
            <Trans>
              The AI result is hidden until you record your first read. Answer the questions, add
              what you find, then record. Your first read stays as it is after that.
            </Trans>
          )}
        </p>
      </div>
      <div className="grid gap-4">
        {questions.map((question, index) => (
          <div key={question.id} className="grid gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <b className="text-body font-semibold">
                {index + 1} · {question.question}
              </b>
              {question.required ? (
                <span className="shrink-0 text-caption text-fg-dim">
                  <Trans>Required</Trans>
                </span>
              ) : null}
            </div>
            <QuestionControl question={question} onAnswerChange={change} disabled={recording} />
          </div>
        ))}
      </div>
      <div className="grid justify-items-start gap-2">
        <b className="text-body font-semibold">
          <Trans>Objects you found</Trans>
        </b>
        <span data-testid="first-read-added" className="text-body-sm text-fg-dim">
          {added === 0 ? t`None added yet.` : t`${added} added.`}
        </span>
        {draft === null ? (
          <Button disabled={recording} onClick={() => setDraft([])}>
            <Icon name="plus" />
            <Trans>Add an object</Trans>
          </Button>
        ) : (
          <div data-testid="add-panel" className="grid gap-2">
            <span className="text-body-sm text-fg-dim">
              <Trans>Click around the object on the slide to outline it.</Trans>
            </span>
            <div className="flex gap-2">
              <Button variant="primary" disabled={draft.length < 3} onClick={finishOutline}>
                <Trans>Finish outline</Trans>
              </Button>
              <Button variant="ghost" onClick={() => setDraft(null)}>
                <Trans>Cancel</Trans>
              </Button>
            </div>
          </div>
        )}
      </div>
      {failed ? <AnswersNotSaved saving={saving} onRetry={retry} /> : null}
      {notAddedCount > 0 ? (
        <InlineError
          data-testid="objects-not-saved"
          actions={
            <>
              <Button size="sm" busy={addingAgain} onClick={addAgain}>
                <Trans>Try again</Trans>
              </Button>
              <Button size="sm" variant="ghost" disabled={addingAgain} onClick={removeNotAdded}>
                <Trans>Remove</Trans>
              </Button>
            </>
          }
        >
          {plural(notAddedCount, {
            one: "# object is not saved. Its outline stays on the slide.",
            other: "# objects are not saved. Their outlines stay on the slide.",
          })}
        </InlineError>
      ) : null}
      {stopped === null || passed ? null : (
        <InlineError data-testid="first-read-stopped">{stopMessages[stopped]}</InlineError>
      )}
      <div className="mt-auto grid gap-2.5">
        <Button
          variant="primary"
          size="lg"
          disabled={missing.length > 0 || draft !== null}
          busy={recording}
          onClick={() => void record()}
        >
          <Trans>Record my first read</Trans>
        </Button>
        <span className="text-center text-body-sm text-fg-dim">
          {missing.length > 0
            ? plural(missing.length, {
                one: "# required question is not answered.",
                other: "# required questions are not answered.",
              })
            : drawnTask
              ? t`After this the drawn outlines appear and you can give your decisions.`
              : t`After this the AI result appears and you can give your decisions.`}
        </span>
      </div>
    </div>
  );

  return (
    <main className="flex h-dvh min-w-0 flex-col bg-page text-fg" data-ai="hidden">
      <ReviewTop
        mode="guided"
        session={session}
        counts={undefined}
        nothingToDecide
        progressSub={t`First read`}
        submitReason={t`Record your first read first`}
      />
      <div className="flex min-h-0 flex-1">
        <SlideStill
          view={{ kind: "whole" }}
          camera={camera}
          onCameraChange={setCamera}
          regionDecisions={{}}
          bare
          minimap={false}
          hint={false}
          slideName={session.slideName}
          onPointPick={draft === null ? undefined : pickPoint}
          overlay={({ camera: shown, size }) => (
            <>
              <RedrawLayer
                camera={shown}
                size={size}
                draft={draft}
                saved={null}
                onClose={() => {}}
              />
              {drawn.map(({ id, shape }) => (
                <RedrawLayer
                  key={id}
                  camera={shown}
                  size={size}
                  draft={null}
                  saved={shape}
                  onClose={() => {}}
                />
              ))}
            </>
          )}
        />
        <SidePanel
          width={470}
          variant="quiet"
          value="first-read"
          onValueChange={() => {}}
          tabs={[{ value: "first-read", label: t`First read`, body }]}
        />
      </div>
    </main>
  );
}
