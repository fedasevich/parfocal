import assert from "node:assert/strict";
import { test } from "node:test";
import type { LayerGroups } from "@parfocal/api-client";
import { addGroup, addShape, createDocument } from "../src/annotations/document.ts";
import { createGroupSaves } from "../src/annotations/group-saves.ts";
import { createSaveQueue, type Outcome, type Remote } from "../src/annotations/save-queue.ts";
import { layerGroupsOf } from "../src/annotations/saved-groups.ts";
import { warnWhileUnsaved } from "../src/annotations/unsaved-warning.ts";

const square = new Float32Array([0, 0, 10, 0, 10, 10, 0, 10]);

function groupedShape() {
  const group = addGroup(createDocument(), "Margins");
  const added = addShape(group.document, {
    kind: "polygon",
    points: square,
    groupId: group.group.id,
  });
  return { document: added.document, shape: added.shape, group: group.group };
}

type Created = Outcome<{ id: string; version: number }>;

function slowQueue() {
  let answer: (outcome: Created) => void = () => undefined;
  const queue = createSaveQueue<string>(
    {
      create: () =>
        new Promise<Created>((resolve) => {
          answer = resolve;
        }),
      update: () => Promise.resolve({ kind: "done", value: { version: 2 } }),
      remove: () => Promise.resolve({ kind: "done", value: null }),
    },
    { batchMs: 0 },
  );
  return {
    queue,
    created: (id: string) => answer({ kind: "done", value: { id, version: 1 } }),
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 15));

test("leaving a slide saves its groups once the new shapes have their ids", async () => {
  const sent: LayerGroups[] = [];
  const saves = createGroupSaves(
    (body) => {
      sent.push(body);
      return Promise.resolve({ status: 200, data: body });
    },
    () => null,
    1,
  );
  const { document, shape, group } = groupedShape();
  const remote: Remote = { id: null, version: 1 };
  const { queue, created } = slowQueue();
  queue.enqueueCreate(remote, "shape");
  queue.flushNow();
  saves.expect(true);
  const left = saves.finish(queue, document, new Map([[shape.id, remote]]));
  await settle();
  assert.equal(sent.length, 0);
  assert.equal(saves.status().waiting, 1);
  created("made-1");
  await left;
  assert.deepEqual(
    sent.map((body) => body.members),
    [[{ annotation_id: "made-1", group_id: group.id }]],
  );
  assert.equal(saves.status().waiting, 0);
});

test("leaving a slide without a change sends nothing", async () => {
  let calls = 0;
  const saves = createGroupSaves(
    (body) => {
      calls += 1;
      return Promise.resolve({ status: 200, data: body });
    },
    () => null,
    1,
  );
  const { document, shape } = groupedShape();
  const remotes = new Map([[shape.id, { id: "kept" }]]);
  saves.saved = JSON.stringify(layerGroupsOf(document, remotes));
  await saves.finish(slowQueue().queue, document, remotes);
  await createdEmpty();
  assert.equal(calls, 0);

  async function createdEmpty() {
    saves.reset();
    await saves.finish(slowQueue().queue, createDocument(), new Map());
  }
});

test("a save that fails after leaving is sent again, and a refused one is not", async () => {
  const answers = [500, "offline", 200] as const;
  let calls = 0;
  const { document, shape } = groupedShape();
  const remotes = new Map([[shape.id, { id: "kept" }]]);
  const saves = createGroupSaves(
    (body) => {
      const answer = answers[calls];
      calls += 1;
      if (answer === "offline") return Promise.reject(new Error("offline"));
      return Promise.resolve({ status: answer ?? 200, data: body });
    },
    () => null,
    1,
  );
  await saves.finish(slowQueue().queue, document, remotes);
  assert.equal(calls, 3);

  let refused = 0;
  const strict = createGroupSaves(
    () => {
      refused += 1;
      return Promise.reject(new Error("changed by someone else"));
    },
    () => 409,
    1,
  );
  await strict.finish(slowQueue().queue, document, remotes);
  assert.equal(refused, 1);
});

test("the browser warns before the page closes while groups wait to be saved", () => {
  const page = new EventTarget();
  const closing = () => {
    const event = new Event("beforeunload", { cancelable: true });
    page.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const saves = createGroupSaves(
    (body) => Promise.resolve({ status: 200, data: body }),
    () => null,
    1,
  );
  const stop = warnWhileUnsaved(saves, page);
  assert.equal(closing(), false);
  saves.expect(true);
  assert.equal(closing(), true);
  stop();
  assert.equal(closing(), true);
  saves.expect(false);
  assert.equal(closing(), false);
});
