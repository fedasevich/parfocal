import {
  fakeApiHandlers,
  scenario,
  sessionLockHandlers,
  setFakeAiStreaming,
  setFakeBestScene,
  setFakeBigAiResult,
  setFakeBulkSlides,
  setFakeConnectModelScene,
  setFakeJobsScene,
  setFakeLabModelsAbsent,
  setFakeQueueScene,
  setFakeRefusal,
  setFakeSampleDelay,
  setFakeSearchDelay,
  setFakeSharedAiDelay,
  setFakeSuspendedWorkspace,
  setFakeTeamScene,
  setFakeTyperScene,
  setFakeView,
  setFakeViewerIssue,
  setFakeViewerScene,
} from "@parfocal/api-client/fake";
import { startFakeWorker } from "@parfocal/api-client/fake/browser";
import type { QueryClient } from "@tanstack/react-query";
import { fixClock } from "../clock.ts";
import type { createAppRouter } from "../router.ts";
import { mountFakeDataBadge } from "./badge.tsx";
import type { FakeScope } from "./badge-state.ts";
import { fakeConnectModelSceneFor } from "./connect-model-rules.ts";
import { fakeJobsSceneFor } from "./jobs-scene-rules.ts";
import { fakeQueueSceneFor } from "./queue-scene-rules.ts";
import { fakeTeamSceneFor } from "./team-scene-rules.ts";
import { fakeViewFor } from "./view-rules.ts";
import { fakeViewerIssueFor, fakeViewerSceneFor } from "./viewer-scene-rules.ts";

type AppRouter = ReturnType<typeof createAppRouter>;

function applyFakeState(pathname: string, search: Record<string, unknown>): boolean {
  const viewChanged = setFakeView(fakeViewFor(pathname, search));
  const sceneChanged = setFakeTeamScene(fakeTeamSceneFor(pathname, search));
  const jobsChanged = setFakeJobsScene(fakeJobsSceneFor(pathname, search));
  const modelChanged = setFakeConnectModelScene(fakeConnectModelSceneFor(pathname, search));
  const viewerChanged = setFakeViewerScene(fakeViewerSceneFor(pathname, search));
  const issue = fakeViewerIssueFor(pathname, search);
  const issueChanged = issue === undefined ? false : setFakeViewerIssue(issue);
  const queue = fakeQueueSceneFor(pathname, search);
  const queueChanged = queue === null ? false : setFakeQueueScene(queue);
  const suspended = search["suspended"];
  setFakeSuspendedWorkspace(typeof suspended === "string" ? suspended : null);
  return (
    viewChanged ||
    sceneChanged ||
    jobsChanged ||
    modelChanged ||
    viewerChanged ||
    issueChanged ||
    queueChanged
  );
}

export async function startFakeApi(
  scope: FakeScope,
  queryClient: QueryClient,
  router: AppRouter,
): Promise<void> {
  if (scope === "all") fixClock(new Date(scenario.scenarioNow));
  const search = Object.fromEntries(new URLSearchParams(window.location.search));
  applyFakeState(window.location.pathname, search);
  setFakeAiStreaming(search["stream"] === "1");
  setFakeViewerIssue(search["issue"]);
  setFakeRefusal(search["refuse"]);
  setFakeLabModelsAbsent(search["labModels"]);
  setFakeBestScene(search["best"]);
  setFakeTyperScene(search["typer"]);
  setFakeBulkSlides(Number(search["bulk"] ?? 0) || 0);
  setFakeSampleDelay(Number(search["sampleDelay"] ?? 0) || 0);
  setFakeSearchDelay(Number(search["searchDelay"] ?? 0) || 0);
  setFakeSharedAiDelay(Number(search["aiDelay"] ?? 0) || 0);
  setFakeBigAiResult(Number(search["bigAi"] ?? 0) || 0);
  const sessionLock = scope === "all" ? sessionLockHandlers() : [];
  await startFakeWorker([...sessionLock, ...fakeApiHandlers(scope)]);
  mountFakeDataBadge(scope, queryClient);
  router.subscribe("onBeforeNavigate", ({ toLocation }) => {
    if (applyFakeState(toLocation.pathname, toLocation.search)) {
      void queryClient.resetQueries();
    }
  });
}
