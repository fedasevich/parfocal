export type FakeViewerScene = "ready" | "running" | "streaming";

export type FakeViewerIssue =
  | "withdrawn"
  | "noresults"
  | "empty"
  | "running"
  | "slidefail"
  | "preparing"
  | "importing"
  | "importfail"
  | "unassigned"
  | "signedoff"
  | "submitfail"
  | "connlost";

const viewerIssues: readonly FakeViewerIssue[] = [
  "unassigned",
  "withdrawn",
  "noresults",
  "empty",
  "running",
  "slidefail",
  "preparing",
  "importing",
  "importfail",
  "signedoff",
  "submitfail",
  "connlost",
];

let scene: FakeViewerScene = "ready";
let issue: FakeViewerIssue | null = null;
let reads = 0;
let streaming = false;

export function fakeViewerScene(): FakeViewerScene {
  return scene;
}

export function setFakeViewerScene(next: FakeViewerScene | null): boolean {
  if (next === null || next === scene) return false;
  scene = next;
  reads = 0;
  return true;
}

export function fakeViewerIssue(): FakeViewerIssue | null {
  return issue;
}

export function setFakeViewerIssue(next: unknown): boolean {
  const before = issue;
  issue = viewerIssues.find((candidate) => candidate === next) ?? null;
  reads = 0;
  return issue !== before;
}

export function setFakeAiStreaming(on: boolean): void {
  streaming = on;
  reads = 0;
}

export function nextFakeProgressRead(): number {
  if (!streaming) return 1;
  reads += 1;
  return reads;
}
