import { Trans, useLingui } from "@lingui/react/macro";
import { useListProjectResultSets } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { DecisionButtons } from "@parfocal/ui/components/decision-buttons";
import { Icon } from "@parfocal/ui/components/icon";
import { Loader } from "@parfocal/ui/components/loader";
import { MagnificationBar } from "@parfocal/ui/components/magnification-bar";
import { ObjectIdTag } from "@parfocal/ui/components/tag";
import { useState } from "react";
import { flushSync } from "react-dom";
import { useResolvedSettings } from "../../shell/resolved-settings.ts";
import { viewTransitions } from "../../shell/view-transitions.ts";
import { taskTimer } from "../../telemetry/app-events.ts";
import { useCellTiming } from "../../telemetry/use-task-timing.ts";
import { useReviewConfidence } from "../../viewer/use-score-hidden.ts";
import { failedToLoad } from "../load-failed.tsx";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import type { SceneOf } from "../scenes.ts";
import { NoteBlock, type NoteState } from "../viewer/objects-panel.tsx";
import { MeasuredBlock } from "../viewer-tools/measured-block.tsx";
import type { ScreenRect } from "../viewer-tools/minimap-placement.ts";
import { SlidePeek, usePeekKey } from "../viewer-tools/slide-peek.tsx";
import { ViewerMinimap } from "../viewer-tools/viewer-minimap.tsx";
import { AiClaimAnswer } from "./ai-claim.tsx";
import { CellsGrid } from "./cells-grid.tsx";
import { answersOf, cardText, countsAs, rawFor, showsClaim } from "./decision-style.ts";
import { DisplayTab } from "./display-tab.tsx";
import { useNoteKey } from "./note-key.ts";
import { hasNote, withNote } from "./note-model.ts";
import { answerLabel, SavedNote } from "./object-card.tsx";
import { ObjectComments } from "./object-comments.tsx";
import { type ReviewSession, useReviewSession } from "./review-data.ts";
import { type Answers, answerOf, baseAnswers, countAnswers } from "./review-state.ts";
import { SessionFailed } from "./session-failed.tsx";
import { cellShapes } from "./slide-geometry.ts";
import { type Camera, SlideStill } from "./slide-still.tsx";
import { AiSays, ObjectList, ObjectsSummary, ViewerFrame } from "./viewer-frame.tsx";

export type GalleryScene = SceneOf<"gallery">;

const peekPickReach = 70;

function cellNear(point: readonly [number, number], objects: string[]): string | undefined {
  let best: { object: string; distance: number } | undefined;
  for (const object of objects) {
    const shape = cellShapes[object];
    if (!shape) continue;
    const distance = Math.hypot(shape.x - point[0], shape.y - point[1]);
    if (distance <= peekPickReach && (best === undefined || distance < best.distance))
      best = { object, distance };
  }
  return best?.object;
}

type CellsOnSlideProps = {
  taskId: string;
  slideId: string;
  scene: GalleryScene | undefined;
};

export function CellsOnSlide(props: CellsOnSlideProps) {
  const { t } = useLingui();
  const session = useReviewSession(props.taskId, props.slideId);
  if (session.needed.some(failedToLoad)) return <SessionFailed queries={session.needed} />;
  if (!session.ready) {
    return <Loader label={t`Loading the slide`} size="page" />;
  }
  return <CellsBody key={props.scene ?? "grid"} session={session} scene={props.scene} />;
}

export function useSetName(session: ReviewSession) {
  const sets = okData(
    useListProjectResultSets(session.task?.project_id ?? "", {
      query: { enabled: session.task !== undefined },
    }).data,
  );
  const id = session.task?.slides[0]?.result_set_id;
  const set = (sets ?? []).find((item) => item.id === id) ?? sets?.[0];
  return set ? `${set.name.split(" ")[0]} ${set.model_version ?? ""}`.trim() : "the AI";
}

function CellsBody({
  session,
  scene,
}: {
  session: ReviewSession;
  scene: GalleryScene | undefined;
}) {
  const { t } = useLingui();
  const confidence = useReviewConfidence();
  const style = scene === "blind" ? { ...session.style, kind: "blind" as const } : session.style;
  const objects = session.objects;
  const cells = objects.filter((item) => item.kind === "cell");
  const base = baseAnswers(objects, session.decisions, style, "review", {}, session.classes);
  const [overrides, setOverrides] = useState<Answers>(new Map());
  const answer = (object: string) => answerOf(base, overrides, object);
  const [current, setCurrent] = useState(
    () => cells.find((cell) => !answer(cell.object))?.object ?? cells[0]?.object ?? "",
  );
  const [tab, setTab] = useState("objects");
  const [folded, setFolded] = useState(scene === "folded");
  const [shut, setShut] = useState(false);
  const [confirming, setConfirming] = useState(scene === "rest");
  const [camera, setCamera] = useState<Camera | null>(null);
  const minimapSetting = useResolvedSettings()?.minimap ?? "useful";
  const [gridRect, setGridRect] = useState<ScreenRect | null>(null);
  const [peek, setPeek] = useState<{ held: boolean } | null>(null);
  usePeekKey(
    peek !== null,
    (held) => setPeek({ held }),
    () => setPeek(null),
  );
  const regions = objects.filter((item) => item.kind === "region");
  const areas = regions.map((region) => ({ object: region.object, size: region.size_mm ?? 0 }));
  const checkedAreas = regions
    .filter((region) => answer(region.object))
    .map((region) => region.object);
  const setName = useSetName(session);
  const counts = countAnswers(objects, answer);
  const object = cells.find((cell) => cell.object === current);
  useCellTiming(current, object !== undefined);
  const openCells = cells.filter((cell) => !answer(cell.object));
  const keys = answersOf(style, session.classes, object).map((item) => item.key);
  const text = object ? cardText(style, object, confidence) : null;
  const decide = (raw: string) => {
    if (object === undefined) return;
    taskTimer.cellDecided(session.slideId);
    const next = new Map(overrides);
    next.set(object.object, {
      value: countsAs(style, raw, object),
      raw,
      reasons: [],
      note: null,
    });
    setOverrides(next);
    const after = cells.find(
      (cell, index) => index > cells.indexOf(object) && !answerOf(base, next, cell.object),
    );
    if (after) {
      setCurrent(after.object);
      setCamera(null);
    }
    setNote({ open: false, reasons: [], text: "" });
  };
  const [note, setNote] = useState<NoteState>({ open: false, reasons: [], text: "" });
  const person = usePeople();
  const saveNote = () => {
    const kept = object ? answer(object.object) : undefined;
    if (object && kept) setOverrides(new Map(overrides).set(object.object, withNote(kept, note)));
    setNote({ ...note, open: false });
  };
  useNoteKey(() => {
    const kept = object ? answer(object.object) : undefined;
    if (kept && tab === "objects")
      setNote({ open: true, reasons: kept.reasons, text: kept.note ?? "" });
  });
  const keptNote = object && hasNote(answer(object.object)) ? answer(object.object) : undefined;
  const slideLabel = session.slideName.split(" ")[0] ?? "";
  const decisionFoot = object ? (
    <div className="grid gap-2.5">
      <div className="flex items-center gap-2">
        <ObjectIdTag>{object.object}</ObjectIdTag>
        <span className="flex-1 text-body-sm text-fg-dim">
          <Trans>Cell in your sample</Trans>
        </span>
        <Button variant="ghost" size="icon-sm" aria-label={t`Close`} onClick={() => setShut(true)}>
          <Icon name="close" />
        </Button>
      </div>
      {text?.hiddenNote ? (
        <small className="inline-flex items-center gap-2 text-caption font-semibold text-fg-dim">
          <Icon name="eye-off" />
          {text.hiddenNote}
        </small>
      ) : null}
      {text?.claim ? (
        <div className="grid gap-1">
          <small className="text-caption font-semibold text-fg-dim">
            <Trans>AI says</Trans>
          </small>
          <AiClaimAnswer claim={text.claim} classes={session.classes} className="text-body-sm" />
        </div>
      ) : null}
      <b className="text-body font-semibold">{text?.question}</b>
      <DecisionButtons
        decisionStyle={style.kind}
        size="large"
        className="[&_button]:h-9.5 [&_button]:text-body"
        value={answer(object.object)?.raw}
        onValueChange={decide}
        classes={session.classes}
        aiClass={object.class_name}
        label={t`Your answer on ${object.object}`}
      />
      <NoteBlock
        object={object}
        style={style}
        classes={session.classes}
        answer={answer(object.object)}
        author={person(session.meId)}
        note={note}
        saveOffReason={undefined}
        onNote={setNote}
        onSaveNote={saveNote}
      />
    </div>
  ) : null;
  return (
    <ViewerFrame
      session={session}
      counts={counts}
      tool="select"
      tab={tab}
      onTabChange={setTab}
      overlay={
        peek ? (
          <SlidePeek
            slideName={session.slideName}
            areas={areas}
            checked={checkedAreas}
            atCell
            held={peek.held}
            onClose={() => setPeek(null)}
            onPick={(point) => {
              const picked = cellNear(
                point,
                cells.map((cell) => cell.object),
              );
              if (picked !== undefined) {
                setCurrent(picked);
                setCamera(null);
              }
              setPeek(null);
            }}
          />
        ) : null
      }
      tabs={[
        {
          value: "objects",
          label: "Objects",
          count: counts.total,
          body: (
            <>
              <ObjectsSummary
                slideLabel={slideLabel}
                counts={counts}
                added={session.added.map((item) => item.object)}
              />
              <AiSays setName={setName} objects={objects} />
              <ObjectList
                objects={objects}
                counts={counts}
                answer={answer}
                current={current}
                onPick={(picked) => setCurrent(picked)}
              />
            </>
          ),
          foot: decisionFoot,
        },
        {
          value: "display",
          label: "Display",
          body: <DisplayTab display={session.display} preset={null} extraLocks={[]} viewer />,
        },
        {
          value: "comments",
          label: "Comments",
          count: session.threads.length,
          body: (
            <ObjectComments
              taskId={session.taskId}
              slideId={session.slideId}
              object={current}
              decisionNotes={
                keptNote ? (
                  <SavedNote
                    answer={keptNote}
                    label={answerLabel(style, keptNote, session.classes)}
                    author={person(session.meId)}
                    onEdit={() => {
                      setNote({ open: true, reasons: keptNote.reasons, text: keptNote.note ?? "" });
                      setTab("objects");
                    }}
                  />
                ) : null
              }
              threads={session.threads}
              meId={session.meId}
              blind={session.task?.blinded ?? false}
              blindReviewers={[]}
            />
          ),
        },
      ]}
    >
      <SlideStill
        view={{ kind: "cell", object: current }}
        camera={camera}
        onCameraChange={setCamera}
        regionDecisions={{}}
        cellDecisions={Object.fromEntries(
          cells.map((cell) => [cell.object, answer(cell.object)?.value]),
        )}
        ringedCells={confirming ? openCells.map((cell) => cell.object) : []}
        claimHidden={!showsClaim(style)}
        minimap={false}
        hint={false}
        slideName={session.slideName}
        overlay={(still) => (
          <>
            <ViewerMinimap
              surface="cells"
              setting={minimapSetting}
              view={{ kind: "cell", object: current }}
              camera={still.camera}
              size={still.size}
              areas={areas}
              checked={checkedAreas}
              blockLeft
              blockToast={false}
              cells={cells.map((cell) => ({
                object: cell.object,
                decided: answer(cell.object) !== undefined,
              }))}
              cellsPanel={shut ? null : gridRect}
              onMoveView={setCamera}
              onOpen={() => setPeek({ held: false })}
              onPopOut={() => undefined}
            />
            {shut ? null : (
              <MeasuredBlock
                className="absolute bottom-18 left-1/2 w-fit -translate-x-1/2"
                onRect={setGridRect}
              >
                <CellsGrid
                  slideId={session.slideId}
                  cells={cells}
                  current={current}
                  answer={answer}
                  classes={session.classes}
                  answerKeys={keys}
                  claimHidden={!showsClaim(style)}
                  folded={folded}
                  confirming={confirming}
                  onPick={(picked) =>
                    void viewTransitions.run(
                      () =>
                        flushSync(() => {
                          setCurrent(picked);
                          setCamera(null);
                        }),
                      "focus",
                    )
                  }
                  onNotNucleus={(flagged) => {
                    const cell = cells.find((item) => item.object === flagged);
                    if (cell === undefined) return;
                    setOverrides(
                      new Map(overrides).set(flagged, {
                        value: "disagree",
                        raw: rawFor(style, "disagree", cell),
                        reasons: ["Not a cell"],
                        note: null,
                      }),
                    );
                  }}
                  onAgreeRest={() => setConfirming(true)}
                  onCancelRest={() => setConfirming(false)}
                  onApplyRest={() => {
                    const next = new Map(overrides);
                    for (const cell of openCells) {
                      next.set(cell.object, {
                        value: "agree",
                        raw: rawFor(style, "agree", cell),
                        reasons: [],
                        note: null,
                      });
                    }
                    setOverrides(next);
                    setConfirming(false);
                  }}
                  onFoldChange={setFolded}
                  onClose={() => setShut(true)}
                />
              </MeasuredBlock>
            )}
            <Button size="lg" className="absolute bottom-4 left-4" onClick={() => setShut(false)}>
              <Icon name="expand" />
              <Trans>Whole slide</Trans>
            </Button>
            <div className="pointer-events-none absolute inset-x-4 bottom-4">
              <MagnificationBar
                magnification={40}
                scaleLabel="10 µm"
                scalePx={92}
                micronsPerPixel={0.11}
                open={folded}
              />
            </div>
          </>
        )}
      />
    </ViewerFrame>
  );
}
