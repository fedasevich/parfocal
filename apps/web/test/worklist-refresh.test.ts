import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { STILL_FRESH_MS, worklistRefresh } from "../src/worklist-live/worklist-events.ts";

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

const watched = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  const asked: string[] = [];
  for (const [root, age] of [
    ["/api/me/home", 0],
    ["/api/me/slides", STILL_FRESH_MS * 2],
    ["/api/projects", STILL_FRESH_MS * 2],
  ] as const) {
    client.setQueryData([root], "answer", { updatedAt: Date.now() - age });
    new QueryObserver(client, {
      queryKey: [root],
      queryFn: () => {
        asked.push(root);
        return "newer";
      },
    }).subscribe(() => {});
  }
  await settled();
  return { asked, refresh: worklistRefresh(client) };
};

test("the first open asks again only for what could be stale", async () => {
  const { asked, refresh } = await watched();
  refresh.onOpen();
  await settled();
  assert.deepEqual(asked, ["/api/me/slides"]);
});

test("a reconnect asks for everything on the worklist again", async () => {
  const { asked, refresh } = await watched();
  refresh.onOpen();
  await settled();
  asked.length = 0;
  refresh.onOpen();
  await settled();
  assert.deepEqual(asked.sort(), ["/api/me/home", "/api/me/slides"]);
});
