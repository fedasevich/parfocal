import { faker } from "@faker-js/faker";
import type { RequestHandler } from "msw";
import { getParfocalAPIMock } from "../generated/api.msw.ts";
import { adjudicationHandlers } from "./adjudication-handlers.ts";
import { adminHandlers } from "./admin-handlers.ts";
import { aiRunsHandlers } from "./ai-runs-handlers.ts";
import { annotationHandlers } from "./annotation-handlers.ts";
import { passwordSignInHandlers } from "./auth-handlers.ts";
import { bestEmbeddingHandlers } from "./best-embedding-handlers.ts";
import { connectModelHandlers } from "./connect-model-handlers.ts";
import { consoleHandlers } from "./console-handlers.ts";
import { correctionsHandlers } from "./corrections-handlers.ts";
import { countTaskHandlers } from "./count-task-handlers.ts";
import { coverageHandlers, tissueHandlers } from "./coverage-handlers.ts";
import { createdRecordHandlers } from "./create-handlers.ts";
import { datasetHandlers } from "./dataset-handlers.ts";
import { deletedResultSetHandlers } from "./deleted-result-sets.ts";
import { checklistHandlers, draftHandlers } from "./draft-handlers.ts";
import { evaluationVersionHandlers } from "./evaluation-version-handlers.ts";
import { finishedTaskHandlers } from "./finished-tasks.ts";
import { folderHandlers } from "./folder-handlers.ts";
import { jobHandlers } from "./job-handlers.ts";
import { paintedMapHandlers } from "./painted-map-handlers.ts";
import { peopleHandlers } from "./people-handlers.ts";
import { projectHandlers } from "./project-handlers.ts";
import { projectTaskStatesHandler } from "./project-task-states.ts";
import { reportLinkHandlers } from "./report-link-handlers.ts";
import { reportPreviewHandlers } from "./report-preview-handlers.ts";
import { rescoreHandlers } from "./rescore-handlers.ts";
import { resultSetDownloadHandlers } from "./result-set-downloads.ts";
import { resultSetEditHandlers } from "./result-set-edit-handlers.ts";
import { resumeHandlers } from "./resume-handlers.ts";
import { reviewHandlers } from "./review-handlers.ts";
import { runStreamHandlers } from "./run-stream-handlers.ts";
import { scenarioHandlers } from "./scenario-handlers.ts";
import { settingsHandlers } from "./settings-handlers.ts";
import { sharedLayerHandlers } from "./shared-layer-handlers.ts";
import { signUpHandlers } from "./sign-up-handlers.ts";
import { slideDeleteHandlers } from "./slide-delete-handlers.ts";
import { slideProjectMoveHandlers } from "./slide-project-move-handlers.ts";
import { stainHandlers } from "./stain-handlers.ts";
import { statusHandlers } from "./status-handlers.ts";
import { studyLinkHandlers } from "./study-link-handlers.ts";
import { studyRunHandlers } from "./study-run-handlers.ts";
import { taskActivityHandlers } from "./task-activity-handlers.ts";
import { taskCheckStatusesHandler } from "./task-check-statuses.ts";
import { taskExportHandlers } from "./task-export-handlers.ts";
import { taskHandlers } from "./task-handlers.ts";
import { teamActionHandlers } from "./team-handlers.ts";
import { tileAccessHandlers } from "./tile-access-handlers.ts";
import { timingHandlers } from "./timing-handlers.ts";
import { tourSwitchHandlers } from "./tour-switch-handlers.ts";
import { uploadHandlers } from "./upload-handlers.ts";
import { viewerHandlers } from "./viewer-handlers.ts";
import { viewerIssueHandlers } from "./viewer-issue-handlers.ts";
import { viewerToolsHandlers } from "./viewer-tools-handlers.ts";
import { workHandlers } from "./work-handlers.ts";
import { workspaceJoinHandlers } from "./workspace-join-handlers.ts";

export type FakeApiScope = "all" | "drafts";

export const fakeDataSeed = 4812;

export function fakeApiHandlers(scope: FakeApiScope): RequestHandler[] {
  if (scope === "drafts") return draftHandlers();
  faker.seed(fakeDataSeed);
  const handlers = [
    ...statusHandlers(),
    ...aiRunsHandlers(),
    ...bestEmbeddingHandlers(),
    ...runStreamHandlers(),
    ...viewerIssueHandlers(),
    ...draftHandlers(),
    ...signUpHandlers(),
    ...passwordSignInHandlers(),
    ...tourSwitchHandlers(),
    ...countTaskHandlers(),
    ...finishedTaskHandlers(),
    ...scenarioHandlers(),
    ...reviewHandlers(),
    ...projectHandlers(),
    ...workHandlers(),
    ...checklistHandlers(),
    ...taskActivityHandlers(),
    ...taskHandlers(),
    ...jobHandlers(),
    ...adminHandlers(),
    ...peopleHandlers(),
    ...workspaceJoinHandlers(),
    ...connectModelHandlers(),
    ...adjudicationHandlers(),
    ...reportPreviewHandlers(),
    ...folderHandlers(),
    ...slideDeleteHandlers(),
    ...slideProjectMoveHandlers(),
    ...createdRecordHandlers(),
    ...uploadHandlers(),
    ...deletedResultSetHandlers(),
    ...resultSetEditHandlers(),
    ...resultSetDownloadHandlers(),
    ...settingsHandlers(),
    ...correctionsHandlers(),
    ...timingHandlers(),
    ...studyLinkHandlers(),
    ...studyRunHandlers(),
    ...consoleHandlers(),
    ...teamActionHandlers(),
    ...tileAccessHandlers(),
    ...coverageHandlers(),
    ...stainHandlers(),
    ...tissueHandlers(),
    ...annotationHandlers(),
    ...taskExportHandlers(),
    ...datasetHandlers(),
    ...paintedMapHandlers(),
    ...sharedLayerHandlers(),
    ...resumeHandlers(),
    ...evaluationVersionHandlers(),
    ...rescoreHandlers(),
    ...reportLinkHandlers(),
    ...viewerHandlers(),
    ...viewerToolsHandlers(),
    ...getParfocalAPIMock(),
  ];
  return [projectTaskStatesHandler(handlers), taskCheckStatusesHandler(handlers), ...handlers];
}

export * from "../generated/api.msw.ts";
export {
  toDisagreementQueue,
  toEvaluationReport,
  toMyAdjudication,
  toSignOffSummary,
  toTaskEvaluation,
} from "./adjudication-handlers.ts";
export {
  resetAdminActions,
  toAiModels,
  toInvitePreview,
} from "./admin-handlers.ts";
export { annotationHandlers, resetFakeAnnotations } from "./annotation-handlers.ts";
export { type FakeBestScene, setFakeBestScene } from "./best-embedding-handlers.ts";
export {
  brokenLabServer,
  toConnectedModel,
  toLabModelConnection,
  toTestedLabModel,
} from "./connect-model-handlers.ts";
export {
  type FakeConnectModelScene,
  fakeConnectModelScene,
  setFakeConnectModelScene,
} from "./connect-model-scene.ts";
export {
  liveAnnouncements,
  liveWorkspaceSettings,
  resetConsoleActions,
} from "./console-handlers.ts";
export {
  type FakeCountRefusal,
  finishedCountTaskId,
  ownCountTaskId,
  resetFakeTaskCounts,
  setFakeCountRefusal,
  togetherCountTaskId,
} from "./count-store.ts";
export {
  coverageHandlers,
  fakeTissueGrid,
  fakeTissueRows,
  recordFakeCoverage,
  resetFakeCoverage,
  tissueHandlers,
  toSlideCoverage,
  toSlideTissue,
} from "./coverage-handlers.ts";
export { resetCreatedRecords, setFakeSampleDelay } from "./create-handlers.ts";
export { type DraftOperation, draftHandlers, draftOperations } from "./draft-handlers.ts";
export { resetSlideEdits } from "./folder-handlers.ts";
export { forgetFakeSignIn, markFakeSignIn } from "./fresh-sign-in.ts";
export { toProjectModels } from "./job-handlers.ts";
export {
  type FakeJobsScene,
  fakeJobsState,
  resetJobsState,
  setFakeJobsScene,
} from "./jobs-scene.ts";
export { setFakeLabModelsAbsent } from "./lab-models-scene.ts";
export { paintedMapHandlers, resetFakePaintedMaps } from "./painted-map-handlers.ts";
export { resetFakeProfile } from "./profile-changes.ts";
export {
  projectSlideRows,
  toProjectOverview,
  toSlideAreas,
  toUploadBatch,
} from "./project-handlers.ts";
export {
  defaultFakeQueueScene,
  type FakeQueueScene,
  fakeQueueScene,
  type QueueStage,
  resetQueueState,
  setFakeQueueScene,
} from "./queue-scene.ts";
export { setFakeRefusal } from "./refusal-scene.ts";
export {
  reportLinkHandlers,
  resetFakeReportLinks,
  sharedReportOf,
} from "./report-link-handlers.ts";
export { resetFakeResume, resumeHandlers } from "./resume-handlers.ts";
export { resetFakeThreads } from "./review-handlers.ts";
export {
  resetFakeRunStreams,
  runStreamHandlers,
  streamCellsPerTile,
  streamRunPrefix,
  streamTiles,
} from "./run-stream-handlers.ts";
export * as scenario from "./scenario.ts";
export * as scenarioAdjudication from "./scenario-adjudication.ts";
export * as scenarioAdmin from "./scenario-admin.ts";
export * as scenarioCaseOverlays from "./scenario-case-overlays.ts";
export * as scenarioConnectModel from "./scenario-connect-model.ts";
export {
  arriveFakeWorklistTask,
  resetFakeWorklistArrivals,
  scenarioHandlers,
  toHome,
  toMe,
  toMembers,
  toProject,
} from "./scenario-handlers.ts";
export * as scenarioJobs from "./scenario-jobs.ts";
export * as scenarioProject from "./scenario-project.ts";
export * as scenarioReview from "./scenario-review.ts";
export * as scenarioSettings from "./scenario-settings.ts";
export * as scenarioTask from "./scenario-task.ts";
export * as scenarioTeam from "./scenario-team.ts";
export * as scenarioViewer from "./scenario-viewer.ts";
export { sessionLockHandlers } from "./session-lock.ts";
export {
  resetSettingsActions,
  toPreferences,
  toSessions,
} from "./settings-handlers.ts";
export {
  annotateTaskClasses,
  annotateTaskSlides,
  resetFakeSharedLayer,
  setFakeBigAiResult,
  setFakeSharedAiDelay,
  toAnnotateSlideStatus,
  toSharedAiObjects,
} from "./shared-layer-handlers.ts";
export { resetFakeStainCounts } from "./stain-handlers.ts";
export { setFakeMaintenance } from "./status-handlers.ts";
export { fakeStudyRunsKey, resetFakeStudyRuns } from "./study-run-handlers.ts";
export { teamReviewerStatus, toTeamWorkload } from "./team-handlers.ts";
export {
  defaultFakeTeamScene,
  type FakeTeamScene,
  fakeTeamScene,
  resetTeamActions,
  setFakeTeamScene,
} from "./team-scene.ts";
export {
  fakeTileLifetimeSeconds,
  tileAccessHandlers,
  toTileAccess,
} from "./tile-access-handlers.ts";
export { resetFakeTimingEvents } from "./timing-handlers.ts";
export { storedTourPersona } from "./tour-switch-handlers.ts";
export { defaultFakeView, type FakeView, fakeView, setFakeView } from "./view.ts";
export { toSlideAiProgress, toSlideResultStats } from "./viewer-handlers.ts";
export {
  type FakeViewerScene,
  fakeViewerScene,
  setFakeAiStreaming,
  setFakeViewerIssue,
  setFakeViewerScene,
} from "./viewer-scene.ts";
export {
  type FakeTyperScene,
  fakeTypedOutline,
  fakeTyper,
  fakeTyperSlowMs,
  setFakeTyperScene,
  toAnnotationLayers,
  toModelTiers,
  toOutlineTypes,
} from "./viewer-tools-handlers.ts";
export {
  bulkSlideRows,
  searchScenario,
  setFakeBulkSlides,
  setFakeSearchDelay,
  tasksAssignedBy,
  toSlideRow,
} from "./work-handlers.ts";
export { bringWorkersBack, takeWorkersOffline } from "./worker-outage.ts";
export { setFakeSuspendedWorkspace } from "./workspace-scene.ts";
