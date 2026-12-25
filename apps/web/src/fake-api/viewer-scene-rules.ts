import type { FakeViewerScene } from "@parfocal/api-client/fake";

const slidePath = /^\/projects\/[^/]+\/slides\/[^/]+\/?$/;
const livePath = /^\/projects\/[^/]+\/slides\/[^/]+\/live\/?$/;

export function fakeViewerSceneFor(
  pathname: string,
  search: Record<string, unknown>,
): FakeViewerScene | null {
  if (livePath.test(pathname)) return search["scene"] === "streaming" ? "streaming" : null;
  if (!slidePath.test(pathname)) return null;
  if (search["run"] === "streaming") return "streaming";
  return search["scene"] === "streaming" ? "streaming" : "ready";
}

const indexPath = /^\/(prototype|issue-states|flow-map)(\/|$)/;

export function fakeViewerIssueFor(
  pathname: string,
  search: Record<string, unknown>,
): string | null | undefined {
  if (indexPath.test(pathname)) return null;
  return typeof search["issue"] === "string" ? search["issue"] : undefined;
}
