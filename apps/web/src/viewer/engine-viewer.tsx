import { useLingui } from "@lingui/react/macro";
import {
  type Thread,
  useGetMe,
  useGetOpinion,
  useGetProject,
  useGetReviewTask,
  useGetReviewTaskStates,
  useListReviewObjects,
  useListSlideResultSets,
} from "@parfocal/api-client";
import { shownObjectId } from "@parfocal/ui/lib/object-id";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { annotateTaskOf, layerKnownOf, withLookOnly } from "../annotations/annotate-task.ts";
import { slideStatusOf, taskStatusQuery } from "../annotations/annotate-task-api.ts";
import { readBuildConfig } from "../config.ts";
import { PanelLink } from "../popout/panel-link.ts";
import { openPopout } from "../popout/popout-channel.ts";
import { useRememberResume } from "../screens/home/remember-resume.ts";
import { usePeople } from "../screens/people.ts";
import { okData } from "../screens/placeholder.tsx";
import { useRefusals } from "../screens/refusals.ts";
import { AboutTask } from "../screens/review/about-task.tsx";
import { useInspectorLayout } from "../screens/review/inspector-layout.ts";
import { NextSlideCard } from "../screens/review/next-slide-card.tsx";
import { useReviewSession } from "../screens/review/review-data.ts";
import { recallSlideCamera, rememberSlideCamera } from "../screens/review/slide-switch.ts";
import type { ViewerTab } from "../screens/viewer/viewer-tabs.ts";
import { usePeekKey } from "../screens/viewer-tools/slide-peek.tsx";
import { ConnectionBanner } from "../shell/connection-banner.tsx";
import { usePageTitleDetail } from "../shell/page-title.ts";
import { isRecordedWindow } from "../study/recorded-window.ts";
import { useChromeSampling, useTaskRun } from "../telemetry/use-task-timing.ts";
import { ReviewCommentObjects, SlideReferences } from "./comment-reach.tsx";
import { CompareHost, useStageCompare } from "./compare-host.tsx";
import type { CompareInput } from "./compare-panes.tsx";
import { type CountProgress, CountScreen } from "./count/count-screen.tsx";
import { useEarlyResultSets } from "./early-result-sets.ts";
import { FirstReadGuard } from "./first-read-guard.tsx";
import { LiveTopBar } from "./live-top-bar.tsx";
import { useModeCorrection } from "./mode-correction.ts";
import { useCellRetype } from "./picked-cell-retype.tsx";
import { CopyIntoParfocal, RemoteSlideTag } from "./remote-slide-notice.tsx";
import { setsOfTask } from "./result-set-state.ts";
import { SlideNoticeList } from "./slide-notice-list.tsx";
import { SlideStage } from "./slide-stage.tsx";
import { useSlideStepsOff } from "./slide-steps.ts";
import { ReviewStageComments, StageComments } from "./stage-comments.tsx";
import { StageFocusPill, useFocusKey } from "./stage-focus.tsx";
import type { StageSession } from "./stage-inspector.tsx";
import {
  AccessNotice,
  ReadOnlyNotice,
  SignedOffNotice,
  StageIssueLayer,
  useReviewerNames,
} from "./stage-issue-cards.tsx";
import {
  isWithdrawn,
  nothingFoundOf,
  othersReviewOf,
  resultMissingOf,
  type StageIssue,
  signedOffOf,
} from "./stage-issues.ts";
import { StageMinimap } from "./stage-minimap.tsx";
import { NoticeSlotsProvider } from "./stage-notices.tsx";
import type { NoteRequest } from "./stage-object-notes.tsx";
import { StageObjectNotes } from "./stage-object-notes.tsx";
import { StageOpenStateProvider } from "./stage-open-state.tsx";
import { LiveSubmitDialog, type SlideSubmit, useSlideSubmit } from "./stage-opinion.tsx";
import { StageResultCells } from "./stage-result-cells.tsx";
import { StageReviewObjects } from "./stage-review-objects.tsx";
import { KeepPlace, type StageStart, StageStartCamera, usePersonTouched } from "./stage-start.tsx";
import { SubmittedNotice } from "./stage-submitted.tsx";
import { useStageTabCounts } from "./stage-tab-counts.ts";
import { type ArmTool, StageToolLink } from "./stage-tool-link.tsx";
import type { ThreadFocusRequest } from "./thread-focus.tsx";
import type { SlideStorageNote } from "./tile-grant.ts";
import { useSlideAreas } from "./use-slide-areas.ts";
import { useSlideLoad } from "./use-slide-load.ts";
import {
  assignedTo,
  lookOnlyLayer,
  readOnlyCodeOf,
  viewerAccessOf,
  workspaceRoleOf,
} from "./viewer-access.ts";
import type { ViewerEngine } from "./viewer-engine.ts";
import { stageLayoutOf, type ViewerLayout } from "./viewer-layout.ts";
import {
  cellSampleOf,
  type ModeChoice,
  panelTabOf,
  type ViewerMode,
  viewerModeOf,
  viewerPanelOf,
} from "./viewer-mode.ts";

export type LayoutChange = {
  readonly layout: ViewerLayout | undefined;
  readonly withSlideId?: string | undefined;
  readonly slideId?: string | undefined;
  readonly sets?: { readonly setId: string | undefined; readonly withSetId: string | undefined };
};

function HomeEngine({
  engine,
  onEngine,
}: {
  engine: ViewerEngine;
  onEngine: (engine: ViewerEngine | null) => void;
}) {
  useEffect(() => {
    onEngine(engine);
    return () => onEngine(null);
  }, [engine, onEngine]);
  return null;
}

function ReviewSubmitDialog({
  taskId,
  slideId,
  submit,
  onGoTo,
}: {
  taskId: string;
  slideId: string;
  submit: SlideSubmit;
  onGoTo: (object: string) => void;
}) {
  const session = useReviewSession(taskId, slideId);
  return <LiveSubmitDialog session={session} submit={submit} onGoTo={onGoTo} />;
}

const fakeOutlines = readBuildConfig().fakeApi !== "off";

const listedIssues: readonly StageIssue[] = ["noresults"];

export type EngineViewerProps = {
  projectId: string;
  slideId: string;
  task: string | undefined;
  mode: ViewerMode | undefined;
  tab?: ViewerTab | undefined;
  start?: StageStart | undefined;
  object?: string | undefined;
  tool?: string | undefined;
  layout?: ViewerLayout | undefined;
  withSlideId?: string | undefined;
  setId?: string | undefined;
  withSetId?: string | undefined;
  onLayout?: ((change: LayoutChange) => void) | undefined;
  onOpenSlide: (slideId: string) => void;
  onMode: (mode: ModeChoice, object: string | null) => void;
  onModeCorrect?: ((mode: ViewerMode) => void) | undefined;
  onTab?: ((tab: ViewerTab) => void) | undefined;
  panelOnly?: boolean;
};

export function EngineViewer(props: EngineViewerProps) {
  return (
    <FirstReadGuard taskId={props.task} slideId={props.slideId}>
      <GuardedViewer {...props} />
    </FirstReadGuard>
  );
}

function GuardedViewer({
  projectId,
  slideId,
  task,
  mode: chosen,
  tab: routeTab,
  start,
  object,
  tool,
  layout,
  withSlideId,
  setId,
  withSetId,
  onLayout,
  onOpenSlide,
  onMode,
  onModeCorrect,
  onTab: onRouteTab,
  panelOnly = false,
}: EngineViewerProps) {
  const focus = layout === "focus";
  useSlideStepsOff(focus);
  const showUi = () => {
    if (focus) onLayout?.({ layout: undefined });
  };
  useFocusKey(() => onLayout?.({ layout: focus ? undefined : "focus" }));
  const [homeEngine, setHomeEngine] = useState<{ slideId: string; engine: ViewerEngine } | null>(
    null,
  );
  const onHomeEngine = useCallback(
    (engine: ViewerEngine | null) => setHomeEngine(engine === null ? null : { slideId, engine }),
    [slideId],
  );
  const [ownTab, setOwnTab] = useState<ViewerTab | undefined>(undefined);
  const tab = onRouteTab === undefined ? ownTab : routeTab;
  const onTab = onRouteTab ?? setOwnTab;
  const loaded = useSlideLoad(projectId, slideId, task);
  const [percent, setPercent] = useState<number | null>(null);
  const [countProgress, setCountProgress] = useState<CountProgress | undefined>(undefined);
  const [peek, setPeek] = useState(false);
  const [shownSetIds, setShownSetIds] = useState<readonly string[]>([]);
  const [openFailed, setOpenFailed] = useState(false);
  const { t } = useLingui();
  const [storage, setStorage] = useState<{ slideId: string; note: SlideStorageNote } | null>(null);
  const [banner, setBanner] = useState<HTMLElement | null>(null);
  const [status, setStatus] = useState<HTMLElement | null>(null);
  const [finish, setFinish] = useState<HTMLElement | null>(null);
  const [, setLayout] = useInspectorLayout();
  const person = usePeople();
  const storageNote = storage?.slideId === slideId ? storage.note : null;
  const closePeek = useCallback(() => setPeek(false), []);
  const openPeek = useCallback(() => setPeek(true), []);
  usePeekKey(peek, openPeek, closePeek);
  const [peekHost, setPeekHost] = useState<HTMLElement | null>(null);
  const viewed = { peek, onPeekClose: closePeek, onPercent: setPercent, host: peekHost };
  const load = loaded.state === "ready" ? loaded.load : null;
  const folderKnown = loaded.state === "ready" ? loaded.folderKnown : loaded.state === "failed";
  const flagged = load !== null && load.resultSets.length > 0;
  const slideAreas = useSlideAreas(slideId, flagged);
  const areas = slideAreas.areas;
  const taskQuery = useGetReviewTask(task ?? "", { query: { enabled: task !== undefined } });
  const taskDetail = okData(taskQuery.data);
  const layerKnown = layerKnownOf(task, taskQuery.isSuccess || taskQuery.isError);
  const projectQuery = useGetProject(projectId);
  const projectRole = okData(projectQuery.data)?.my_role ?? undefined;
  const owner = projectRole === "owner";
  const annotating = task !== undefined && taskDetail?.kind === "annotate";
  useEarlyResultSets(slideId, task === undefined ? setId : undefined, {
    enabled: task === undefined || annotating,
    inTask: task !== undefined,
  });
  const annotateStatus = slideStatusOf(
    useQuery({ ...taskStatusQuery(task ?? ""), enabled: annotating }).data,
    slideId,
  );
  const withdrawn = taskDetail?.kind === "review" && isWithdrawn(taskDetail);
  const reviewTask = task !== undefined && taskDetail?.kind === "review" ? task : null;
  const countTask = task !== undefined && taskDetail?.kind === "count" ? task : null;
  const countedSetId = taskDetail?.slides.find((item) => item.slide_id === slideId)?.result_set_id;
  const countedSet = okData(
    useListSlideResultSets(slideId, { query: { enabled: countTask !== null } }).data,
  )?.find((item) => item.id === countedSetId);
  const statesQuery = useGetReviewTaskStates(task ?? "", {
    query: { enabled: task !== undefined && taskDetail?.kind === "review" },
  });
  const signedOff =
    taskDetail?.kind === "review" ? signedOffOf(okData(statesQuery.data), slideId) : null;
  const resultMissing =
    taskDetail?.kind === "review" && resultMissingOf(taskDetail.slides, slideId);
  const reviewObjects = useListReviewObjects(reviewTask ?? "", slideId, {
    query: { enabled: reviewTask !== null },
  });
  const nothingFound = reviewTask !== null && nothingFoundOf(okData(reviewObjects.data));
  const meQuery = useGetMe();
  const meData = okData(meQuery.data);
  const me = meData?.user_id;
  const reviewLayerTaskId =
    reviewTask !== null &&
    taskDetail !== undefined &&
    !resultMissingOf(taskDetail.slides, slideId) &&
    assignedTo(taskDetail.slides, slideId, me)
      ? reviewTask
      : null;
  const othersReview =
    taskDetail?.kind === "review" ? othersReviewOf(taskDetail.slides, slideId, me) : null;
  const reviewers = useReviewerNames(othersReview?.map((id) => person(id)?.name ?? id) ?? null);
  const access = viewerAccessOf({
    role: workspaceRoleOf(meData),
    projectRole,
    taskKind: task === undefined ? undefined : taskDetail?.kind,
    assigned: taskDetail === undefined ? undefined : assignedTo(taskDetail.slides, slideId, me),
    withdrawn: isWithdrawn(taskDetail),
    signedOff: annotating ? annotateStatus?.signed_off_at != null : signedOff !== null,
  });
  const layerLookOnly = annotating && lookOnlyLayer(access);
  const annotateTask = withLookOnly(
    annotateTaskOf(taskDetail, slideId, owner, object),
    layerLookOnly,
  );
  const retype = useCellRetype(projectId, annotateTask);
  const { sentenceOf } = useRefusals();
  const accessCode = readOnlyCodeOf(access);
  const accessLine = accessCode === undefined ? undefined : sentenceOf(accessCode);
  const lookingOn =
    access.kind === "read-only" &&
    (access.reason === "not-assigned" || access.reason === "no-review-right");
  usePageTitleDetail(
    [load?.folder?.name, load?.slide?.label].filter((part) => !!part).join(" ") || null,
  );
  const cellSample = cellSampleOf(okData(reviewObjects.data));
  const modeRule = viewerModeOf({
    hasTask: task !== undefined,
    taskKind: task === undefined ? undefined : (taskDetail?.kind ?? load?.task?.kind),
    access,
    chosen,
    cellSample,
  });
  const modeFallback = useModeCorrection(
    slideId,
    chosen,
    modeRule,
    meData !== undefined &&
      !projectQuery.isPending &&
      (task === undefined || taskDetail !== undefined) &&
      (chosen !== "cells" || reviewTask === null || cellSample !== undefined),
    onModeCorrect,
  );
  const workspace = modeRule.workspace;
  const guided = modeRule.mode === "guided";
  const cells = modeRule.mode === "cells";
  const taskSlideIds = taskDetail?.slides.map((item) => item.slide_id) ?? [];
  const nextSlideId = taskSlideIds[taskSlideIds.indexOf(slideId) + 1];
  const researcher = person(taskDetail?.created_by_user_id)?.name;
  const { commentsKnown, ...tabCounts } = useStageTabCounts({
    projectId,
    taskId: task,
    reviewTaskId: reviewTask,
    slideId,
  });
  const opinionQuery = useGetOpinion(reviewTask ?? "", slideId, undefined, {
    query: { enabled: reviewTask !== null },
  });
  const opinionForm = okData(opinionQuery.data);
  const handedIn = opinionForm?.draft === false;
  const aidedQuestions =
    opinionForm === undefined
      ? undefined
      : opinionForm.questions.filter(
          (question) => !taskDetail?.ai_hidden_first_read || question.asked !== "first-read",
        ).length;
  const panel = viewerPanelOf(modeRule.mode, access, {
    taskKind: task === undefined ? undefined : (taskDetail?.kind ?? load?.task?.kind),
    hasResults: flagged,
    comments: tabCounts.comments ?? 0,
    layout: stageLayoutOf(layout),
    openFailed,
  });
  const shownTab = panelTabOf(panel, tab);
  const panelSettled =
    meData !== undefined &&
    !projectQuery.isPending &&
    loaded.state === "ready" &&
    (task === undefined || taskDetail !== undefined) &&
    commentsKnown;
  useEffect(() => {
    if (panelSettled && tab !== undefined && shownTab !== tab && onRouteTab !== undefined) {
      onRouteTab(shownTab);
    }
  }, [panelSettled, tab, shownTab, onRouteTab]);
  const openState = useMemo(() => ({ rail: panel.rail, onFailed: setOpenFailed }), [panel.rail]);
  const timing = useTaskRun("review", reviewTask !== null && panel.submit ? slideId : "", "viewer");
  useChromeSampling("viewer", focus ? "focus" : "chrome");
  const submitSlide = useSlideSubmit(
    reviewTask,
    slideId,
    aidedQuestions === undefined ? undefined : aidedQuestions > 0,
    timing.finish,
  );
  const navigate = useNavigate();
  const recordedOpinionReason =
    access.kind === "read-only" && (access.reason === "signed-off" || access.reason === "withdrawn")
      ? accessLine
      : undefined;
  const [noteObject, setNoteObject] = useState<string | null>(object ?? null);
  const [noteRequest, setNoteRequest] = useState<NoteRequest | null>(null);
  const [threadFocus, setThreadFocus] = useState<{
    slideId: string;
    request: ThreadFocusRequest;
  } | null>(null);
  const focusThread = (thread: Thread) =>
    setThreadFocus((before) => ({
      slideId,
      request: {
        count: (before?.request.count ?? 0) + 1,
        anchor: thread.anchor,
      },
    }));
  const [jumpRequest, setJumpRequest] = useState<{
    id: string | null;
    count: number;
    still?: boolean;
  } | null>(null);
  const jumpTo = (id: string | null, still = false) =>
    setJumpRequest((before) => ({ id, still, count: (before?.count ?? 0) + 1 }));
  const listed = okData(reviewObjects.data);
  const isListed = (id: string) => listed?.objects.some((item) => item.object === id) === true;
  const followObject = (id: string | null) => {
    setCurrentObject(id);
    setNoteRequest((before) => (before?.object === id ? before : null));
    setNoteObject((before) => id ?? (before !== null && !isListed(before) ? before : null));
  };
  const openObjectNotes = (id: string) => {
    setNoteRequest(null);
    setNoteObject(id);
    if (isListed(id)) jumpTo(id, true);
    else jumpTo(null);
  };
  const closeObjectNotes = () => {
    setNoteObject(null);
    jumpTo(null);
  };
  const goToThread = (thread: Thread) => focusThread(thread);
  const openThread = (thread: Thread) => {
    focusThread(thread);
    if (reviewTask === null || !thread.anchor.object_id) return;
    openObjectNotes(shownObjectId(thread.anchor.object_id));
  };
  const toolLink = useRef<ArmTool | null>(null);
  const [currentObject, setCurrentObject] = useState<string | null>(object ?? null);
  const [objectsOf, setObjectsOf] = useState(slideId);
  if (objectsOf !== slideId) {
    setObjectsOf(slideId);
    setNoteObject(object ?? null);
    setNoteRequest(null);
    setJumpRequest(null);
    setCurrentObject(object ?? null);
  }
  const touched = usePersonTouched(slideId);
  const rememberPlace = useRememberResume(
    reviewTask === null || reviewers !== null
      ? null
      : {
          task_id: reviewTask,
          slide_id: slideId,
          mode: guided ? "guided" : "viewer",
          object_id: currentObject,
          camera: start === undefined ? null : { x: start.x, y: start.y, z: start.scale },
        },
  );
  const askResearcher = () => {
    showUi();
    setLayout({ hidden: false });
    onTab("comments");
    toolLink.current?.("comment");
  };
  const openNext =
    nextSlideId === undefined || taskSlideIds.indexOf(slideId) < 0
      ? null
      : () => onOpenSlide(nextSlideId);
  const lock =
    reviewers !== null ? (
      <ReadOnlyNotice reviewers={reviewers} />
    ) : signedOff !== null ? (
      <SignedOffNotice at={signedOff.at} researcher={researcher} onAsk={askResearcher} />
    ) : reviewTask !== null && handedIn && panel.submit ? (
      <SubmittedNotice taskId={reviewTask} slideId={slideId} onReopened={submitSlide.dismiss} />
    ) : access.kind === "read-only" &&
      accessLine !== undefined &&
      !withdrawn &&
      (!annotating || layerLookOnly) ? (
      <AccessNotice reason={access.reason} sentence={accessLine} />
    ) : null;
  const notices = useMemo(
    () => ({ banner, status, lock, finish, placeBanner: focus ? undefined : setBanner }),
    [banner, status, lock, finish, focus],
  );
  const extras = (session: StageSession) => (
    <>
      <StageStartCamera
        engine={session.engine}
        slideId={slideId}
        start={start}
        object={object}
        touched={touched}
        remembered={
          me === undefined || guided || cells || stageLayoutOf(layout) === "compare"
            ? undefined
            : () => recallSlideCamera(me, slideId)
        }
      />
      {panelOnly || isRecordedWindow() ? null : (
        <KeepPlace
          touched={touched}
          engine={session.engine}
          slideId={slideId}
          object={reviewTask === null ? undefined : currentObject}
          onPlace={(place) => {
            rememberPlace(slideId, place);
            rememberSlideCamera(me, slideId, place);
          }}
        />
      )}
      <HomeEngine engine={session.engine} onEngine={onHomeEngine} />
      <StageMinimap
        engine={session.engine}
        slideId={slideId}
        overview={session.overview}
        units={session.module}
        surface={cells ? "cells" : "viewer"}
        guided={guided}
        seenPercent={percent}
        {...(reviewTask === null ? {} : { review: { taskId: reviewTask, current: currentObject } })}
        onOpen={openPeek}
      />
      {countTask !== null && countedSet !== undefined ? (
        <CountScreen
          key={`${countTask}/${slideId}`}
          stage={session}
          set={countedSet}
          taskId={countTask}
          slideId={slideId}
          onNext={openNext}
          slideNumber={taskSlideIds.indexOf(slideId) + 1}
          onProgress={setCountProgress}
        />
      ) : null}
      {modeRule.mode === "count" ? null : (
        <StageResultCells
          engine={session.engine}
          module={session.module}
          slideId={slideId}
          projectId={projectId}
          inTask={task !== undefined}
          retype={retype}
          reviewTaskId={reviewTask ?? undefined}
          focusObject={task === undefined ? object : undefined}
          chosenSetId={task === undefined ? setId : undefined}
          onShownSets={setShownSetIds}
        />
      )}
      {reviewTask === null ? null : (
        <ReviewCommentObjects
          taskId={reviewTask}
          slideId={slideId}
          current={currentObject}
          onReachObject={jumpTo}
        />
      )}
      <SlideReferences
        projectId={projectId}
        slideId={slideId}
        within={task === undefined ? null : taskSlideIds}
        onOpenSlide={onOpenSlide}
      />
      <StageToolLink armTool={session.armTool} link={toolLink} armFirst={tool} />
      <SlideNoticeList
        storage={storageNote}
        resultSets={setsOfTask(
          load?.resultSets ?? [],
          reviewTask === null
            ? undefined
            : taskDetail?.slides.find((item) => item.slide_id === slideId)?.result_set_id,
        )}
        noResult={resultMissing}
        micronsPerPixel={session.engine.getSlide()?.micronsPerPixel}
        slideLabel={load?.slide?.label ?? ""}
        onNext={openNext}
        onAsk={askResearcher}
        modeFallback={modeFallback}
      />
      {focus ? (
        <StageFocusPill
          label={load?.folder?.name || load?.slide?.label || ""}
          detail={currentObject ?? ""}
          onShowUi={showUi}
        />
      ) : null}
      <StageIssueLayer
        route={session.route}
        slideId={slideId}
        withdrawn={withdrawn}
        unreadable={load?.slide?.highPowerUnreadable === true}
        resultMissing={resultMissing}
        nothingFound={nothingFound}
        signedOff={signedOff !== null}
        slideLabel={load?.slide?.label ?? ""}
        reviewers={reviewers}
        readOnly={reviewers !== null || lookingOn}
        readOnlyLine={accessLine}
        onAsk={askResearcher}
        onNext={openNext}
        listed={listedIssues}
      >
        {(answersOff, readOnly) =>
          reviewTask === null ? null : (
            <StageReviewObjects
              answersOff={answersOff}
              readOnly={readOnly}
              told={lock !== null && !panelOnly}
              commenting={shownTab === "comments" && noteObject === currentObject}
              recordedOpinionReason={recordedOpinionReason}
              onOpenSubmit={panel.submit ? submitSlide.request : undefined}
              submitBusy={submitSlide.sending && !submitSlide.dialogOpen}
              submitted={submitSlide.submitted}
              sending={submitSlide.sending}
              engine={session.engine}
              module={session.module}
              stage={session.stage}
              taskId={reviewTask}
              slideId={slideId}
              object={object}
              guided={guided}
              cellsGrid={cells}
              jumpRequest={jumpRequest}
              focus={focus ? { onShowUi: showUi } : null}
              drawing={{
                tool: session.tool,
                arm: session.armTool,
                release: session.releaseTool,
              }}
              onCurrent={followObject}
              onComments={(id) => {
                setNoteRequest(null);
                setNoteObject(id);
                onTab("comments");
              }}
              onNote={(id) => {
                showUi();
                setLayout({ hidden: false });
                setNoteRequest((before) => ({ object: id, count: (before?.count ?? 0) + 1 }));
                setNoteObject(id);
                onTab("comments");
              }}
            />
          )
        }
      </StageIssueLayer>
    </>
  );
  const commentsProps = {
    onGoTo: goToThread,
    onOpen: openThread,
    onNewComment: () => toolLink.current?.("comment"),
    projectId,
    taskId: task,
    taskName: taskDetail?.name,
    slideId,
    slideLabel: load?.slide?.label ?? "",
  };
  const inspector = {
    guided,
    panelOnly,
    onPopOut:
      reviewTask === null || panelOnly
        ? undefined
        : () =>
            void openPopout("inspector").then((opened) => {
              if (opened !== null) setLayout({ hidden: true });
            }),
    tab: shownTab,
    tabs: panel.tabs,
    onTab,
    counts: tabCounts,
    about:
      taskDetail?.kind === "review" && taskDetail.description ? (
        <AboutTask taskId={taskDetail.id} description={taskDetail.description} />
      ) : null,
    focus: threadFocus?.slideId === slideId ? threadFocus.request : null,
    extras,
    comments: (
      <div className="grid min-w-0 gap-3">
        {reviewTask !== null && noteObject !== null ? (
          <StageObjectNotes
            key={noteObject}
            editRequest={noteRequest?.object === noteObject ? noteRequest.count : 0}
            taskId={reviewTask}
            slideId={slideId}
            object={noteObject}
            onAllComments={closeObjectNotes}
            reveal={
              threadFocus?.slideId === slideId &&
              shownObjectId(threadFocus.request.anchor.object_id ?? "") === noteObject
                ? threadFocus.request.count
                : 0
            }
          />
        ) : null}
        {reviewTask === null ? (
          <StageComments {...commentsProps} />
        ) : (
          <ReviewStageComments
            {...commentsProps}
            reviewTaskId={reviewTask}
            openObject={noteObject}
            onSelectNote={(id) => {
              jumpTo(id);
              setNoteObject(id);
            }}
          />
        )}
      </div>
    ),
  };
  const openCompare = () => onLayout?.({ layout: "compare", withSlideId });
  const closeCompare = () => onLayout?.({ layout: undefined, withSlideId: undefined });
  const { store: compareStore, compare } = useStageCompare(slideId);
  const compareInput: CompareInput | null =
    layout === "compare" && onLayout !== undefined
      ? {
          projectId,
          slideId,
          taskId: task,
          reviewTaskId: reviewTask,
          withSlideId,
          setId: task === undefined ? setId : undefined,
          withSetId: task === undefined ? withSetId : undefined,
          home: homeEngine?.slideId === slideId ? homeEngine.engine : null,
          onShow: (change) =>
            onLayout({
              layout: "compare",
              slideId: change.slideId,
              withSlideId: change.withSlideId,
              ...(change.sets === undefined ? {} : { sets: change.sets }),
            }),
          onClose: closeCompare,
        }
      : null;
  return (
    <main
      className="flex h-screen flex-col bg-chrome text-fg"
      data-testid={focus ? "focus-mode" : undefined}
    >
      {reviewTask === null || compareInput !== null ? null : (
        <PanelLink
          taskId={reviewTask}
          slideId={slideId}
          object={currentObject}
          panelOnly={panelOnly}
          onObject={jumpTo}
          onPanelClosed={() => setLayout({ hidden: false })}
        />
      )}
      <CompareHost slideId={slideId} input={compareInput} store={compareStore} />
      {focus || panelOnly ? null : (
        <LiveTopBar
          projectId={projectId}
          slideId={slideId}
          load={load}
          scopeKnown={layerKnown && folderKnown}
          task={taskDetail}
          choice={modeRule.choice}
          choices={modeRule.choices}
          guided={guided}
          onMode={(next) => onMode(next, currentObject)}
          onOpenSlide={onOpenSlide}
          onSubmit={panel.submit ? submitSlide.request : undefined}
          submitState={{ ...submitSlide, submitted: submitSlide.submitted || handedIn }}
          onResultSets={() => {
            setLayout({ hidden: false });
            onTab("display");
          }}
          onCompare={onLayout === undefined ? undefined : () => openCompare()}
          percent={percent}
          countProgress={countProgress}
          progressNote={panel.openFailed ? t`Could not open` : undefined}
          objectTotal={areas.length}
          onPeek={() => setPeek(true)}
          statusRef={setStatus}
          finishRef={setFinish}
          resultSetId={setId}
          shownSetIds={shownSetIds}
          storage={
            <>
              <RemoteSlideTag note={storageNote} />
              <CopyIntoParfocal slideId={slideId} note={storageNote} canUpload={owner} />
            </>
          }
        />
      )}
      <ConnectionBanner />
      <div className="relative min-h-0 flex-1">
        {focus ? (
          <div
            data-testid="focus-notices"
            className="pointer-events-none absolute top-14 left-1/2 z-20 flex w-[min(760px,calc(100%-2rem))] -translate-x-1/2 flex-col items-center gap-2"
          >
            <div
              ref={setStatus}
              data-testid="focus-save-status"
              className="pointer-events-auto empty:hidden"
            />
            <div
              ref={setBanner}
              data-testid="viewer-banner"
              className="pointer-events-auto w-full empty:hidden"
            />
          </div>
        ) : null}
        <NoticeSlotsProvider value={notices}>
          <StageOpenStateProvider value={openState}>
            <SlideStage
              key={slideId}
              slideId={slideId}
              projectId={projectId}
              {...(task === undefined ? {} : { taskId: task })}
              areas={areas}
              focusObject={reviewTask === null && annotateTask === null ? object : undefined}
              viewed={viewed}
              outlines={
                fakeOutlines &&
                task !== undefined &&
                annotateTask === null &&
                modeRule.mode !== "count"
              }
              workspace={workspace}
              annotateTask={annotateTask}
              reviewLayerTaskId={reviewLayerTaskId}
              layerKnown={layerKnown && (reviewTask === null || !meQuery.isPending)}
              readOnly={panel.readOnly}
              onOpenSlide={onOpenSlide}
              onStorage={(note) => setStorage({ slideId, note })}
              systematicScan={load !== null && slideAreas.loaded && areas.length === 0}
              inspector={inspector}
              bare={focus}
              toolKeys={panel.toolKeys}
              compare={compare}
              compareToggle={
                onLayout === undefined
                  ? undefined
                  : {
                      on: compare !== null,
                      onChange: (on) => (on ? openCompare() : closeCompare()),
                    }
              }
            />
          </StageOpenStateProvider>
        </NoticeSlotsProvider>
        <div
          ref={setPeekHost}
          data-slot="peek-host"
          className="absolute inset-0 z-30 empty:hidden"
        />
      </div>
      {reviewTask !== null && panel.submit ? (
        <ReviewSubmitDialog
          taskId={reviewTask}
          slideId={slideId}
          submit={submitSlide}
          onGoTo={jumpTo}
        />
      ) : null}
      {reviewTask !== null && submitSlide.submitted ? (
        <NextSlideCard
          taskId={reviewTask}
          slideId={slideId}
          onOpenSlide={onOpenSlide}
          onLeave={() => void navigate({ to: "/my-work" })}
          onDiffer={submitSlide.dismiss}
        />
      ) : null}
    </main>
  );
}
