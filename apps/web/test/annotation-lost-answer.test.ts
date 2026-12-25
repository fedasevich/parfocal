import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import {
  type AnnotationDraft,
  getReviewedLayer,
  getSharedLayer,
  listAnnotations,
} from "@parfocal/api-client";
import {
  fakeApiHandlers,
  resetFakeAnnotations,
  resetFakeSharedLayer,
} from "@parfocal/api-client/fake";
import { setupServer } from "msw/node";
import { createSaveQueue, type Remote, type Transport } from "../src/annotations/save-queue.ts";
import {
  annotationTransport,
  reviewTaskTransport,
  sharedLayerTransport,
} from "../src/annotations/save-transport.ts";

const annotateTask = "00000000-0000-4000-8007-000000000021";
const reviewTask = "00000000-0000-4000-8007-000000000001";

const server = setupServer(...fakeApiHandlers("all"));
let served: typeof fetch;
let real: typeof fetch;
let losing = 0;

before(() => {
  real = globalThis.fetch;
  server.listen({ onUnhandledFrame: "error" });
  served = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, "http://app.test");
    const answer = await served(url, init);
    if (init?.method === "POST" && losing > 0) {
      losing -= 1;
      throw new TypeError("Failed to fetch");
    }
    return answer;
  };
});

beforeEach(() => {
  losing = 0;
  resetFakeAnnotations();
  resetFakeSharedLayer();
});

after(() => {
  server.close();
  globalThis.fetch = real;
});

const square = (corner: number): AnnotationDraft => ({
  kind: "region",
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [0, 0],
        [corner, 0],
        [corner, corner],
        [0, 0],
      ],
    ],
  },
});

type Route = {
  readonly name: string;
  readonly slide: string;
  readonly transport: (slide: string) => Transport<AnnotationDraft>;
  readonly stored: (slide: string) => Promise<readonly { id: string; geometry: unknown }[]>;
};

const routes: readonly Route[] = [
  {
    name: "a slide",
    slide: "lost-slide",
    transport: annotationTransport,
    stored: async (slide) => {
      const listed = await listAnnotations(slide);
      return listed.status === 200 ? listed.data : [];
    },
  },
  {
    name: "a review task",
    slide: "lost-review",
    transport: (slide) => reviewTaskTransport(reviewTask, slide),
    stored: async (slide) => {
      const layer = await getReviewedLayer(reviewTask, slide);
      return layer.status === 200 ? layer.data.added : [];
    },
  },
  {
    name: "a shared layer",
    slide: "lost-layer",
    transport: (slide) => sharedLayerTransport(annotateTask, slide),
    stored: async (slide) => {
      const layer = await getSharedLayer(annotateTask, slide);
      return layer.status === 200
        ? layer.data.objects.filter((item) => item.source === null && item.deleted_at === null)
        : [];
    },
  },
];

const waiting = async (done: () => boolean) => {
  for (let turn = 0; turn < 400 && !done(); turn += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.ok(done(), "the queue reached the state in time");
};

describe("a create whose answer is lost", () => {
  for (const route of routes) {
    const start = (retryMs: number) => {
      const queue = createSaveQueue(route.transport(route.slide), {
        batchMs: 0,
        retryMs: [retryMs],
      });
      const remote: Remote = { id: null, version: 1 };
      return { queue, remote };
    };

    test(`leaves one shape on ${route.name}`, async () => {
      const earlier = new Set((await route.stored(route.slide)).map((item) => item.id));
      const { queue, remote } = start(1);
      losing = 2;
      queue.enqueueCreate(remote, square(5));
      await waiting(() => queue.status().phase === "saved");
      assert.equal(losing, 0);
      const stored = (await route.stored(route.slide)).filter((item) => !earlier.has(item.id));
      assert.deepEqual(
        stored.map((item) => item.id),
        [remote.id],
      );
    });

    test(`keeps an edit made before the repeat on ${route.name}`, async () => {
      const { queue, remote } = start(60_000);
      losing = 1;
      queue.enqueueCreate(remote, square(5));
      await waiting(() => queue.status().phase === "retrying");
      queue.enqueueUpdate(remote, square(7));
      queue.enqueueUpdate(remote, square(9));
      queue.flushNow();
      await waiting(() => queue.status().phase === "saved");
      const found = (await route.stored(route.slide)).find((item) => item.id === remote.id);
      assert.deepEqual(found?.geometry, square(9).geometry);
    });

    test(`leaves nothing on ${route.name} when the shape is undone before the repeat`, async () => {
      const earlier = (await route.stored(route.slide)).length;
      const { queue, remote } = start(60_000);
      losing = 1;
      queue.enqueueCreate(remote, square(5));
      await waiting(() => queue.status().phase === "retrying");
      queue.enqueueRemove(remote);
      queue.flushNow();
      await waiting(() => queue.status().phase === "saved");
      assert.equal((await route.stored(route.slide)).length, earlier);
    });
  }

  test("keeps the version it was drawn at, so a colleague's later edit is not overwritten", async () => {
    const sent: string[] = [];
    let turn = 0;
    const transport: Transport<string> = {
      create: (_body, clientId) => {
        sent.push(clientId);
        turn += 1;
        return Promise.resolve(
          turn === 1 ? { kind: "retry" } : { kind: "done", value: { id: "s-1", version: 4 } },
        );
      },
      update: () => Promise.resolve({ kind: "done", value: { version: 2 } }),
      remove: () => Promise.resolve({ kind: "done", value: null }),
    };
    const queue = createSaveQueue(transport, { batchMs: 0, retryMs: [1] });
    const remote: Remote = { id: null, version: 1 };
    queue.enqueueCreate(remote, "a");
    await waiting(() => queue.status().phase === "saved");
    assert.equal(remote.version, 1);
    assert.equal(new Set(sent).size, 1);
    queue.enqueueCreate({ id: null, version: 1 }, "b");
    await waiting(() => sent.length === 3 && queue.status().phase === "saved");
    assert.equal(new Set(sent).size, 2);
  });
});
