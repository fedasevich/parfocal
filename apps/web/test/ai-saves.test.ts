import assert from "node:assert/strict";
import { test } from "node:test";
import type { LayerObject } from "@parfocal/api-client";
import type { AiState } from "../src/annotations/ai-edit.ts";
import { type AiServer, createAiSaves } from "../src/annotations/ai-saves.ts";
import { warnWhileUnsaved } from "../src/annotations/unsaved-warning.ts";

const ring = [
  [0, 0],
  [4, 0],
  [4, 4],
] as const;
const wide = [
  [0, 0],
  [9, 0],
  [9, 9],
] as const;
const outline = { type: "Polygon" as const, coordinates: [[[0, 0]]] as [number, number][][] };

const state = (object: string, classId: string, change: Partial<AiState> = {}): AiState => ({
  object,
  classId,
  ring,
  deleted: false,
  ...change,
});

const retype = (object: string, from: string, to: string) => ({
  label: "Retype",
  before: [state(object, from)],
  after: [state(object, to)],
});

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

function setUp() {
  const calls: string[] = [];
  const waiting: { ok: () => void; no: (error: unknown) => void }[] = [];
  const refusals: unknown[] = [];
  const keys: (string | null | undefined)[] = [];
  const gone: string[] = [];
  let drawn = true;
  let broken = false;
  const wait = <T>(call: string, value: T) => {
    calls.push(call);
    return new Promise<T>((resolve, no) => waiting.push({ ok: () => resolve(value), no }));
  };
  const server: AiServer = {
    change: (states, added, removed) => {
      keys.push(...added.map((draft) => draft.client_id));
      const made = added.map((_, index) => ({ id: `part${index}`, version: 1 }) as LayerObject);
      const names = states.map((item) => `${item.object}:${item.classId}`).join(",");
      const parts = `${"+".repeat(added.length)}${"-".repeat(removed.length)}`;
      return wait(names + parts, { objects: [], added: made });
    },
    confirm: (object) => wait(`confirm ${object}`, {} as LayerObject),
    keep: (_, removed) => gone.push(...removed.map((item) => item.id)),
    refresh: () => (broken ? Promise.reject(new Error("offline")) : Promise.resolve()),
    drawnSaved: () => (broken ? Promise.reject(new Error("offline")) : Promise.resolve(drawn)),
    isConflict: (error) => error === "conflict",
    refused: (error) => refusals.push(error),
  };
  const saves = createAiSaves(() => server);
  const next = async (error?: string) => {
    await settle();
    const first = waiting.shift();
    assert.ok(first, "a request is waiting");
    if (error === undefined) first.ok();
    else first.no(error);
    await settle();
  };
  const check = () =>
    saves.finish(() => {
      calls.push("check");
      return Promise.resolve();
    });
  return {
    saves,
    calls,
    refusals,
    keys,
    gone,
    next,
    check,
    breakServer: (now: boolean) => {
      broken = now;
    },
    loseDrawn: () => {
      drawn = false;
    },
  };
}

test("saves go one at a time and a check waits for edits made while it waited", async () => {
  const { saves, calls, next, check } = setUp();
  saves.edit(retype("C1", "a", "b"));
  const checked = check();
  assert.equal(await check(), "busy");
  saves.confirm("C2", outline);
  saves.confirm("C2", outline);
  assert.deepEqual([...saves.state().confirming], ["C2"]);
  await settle();
  assert.deepEqual(calls, ["C1:b"]);
  await next();
  await next();
  assert.equal(await checked, "done");
  assert.deepEqual(calls, ["C1:b", "confirm C2", "check"]);
  assert.equal(saves.state().pending.size, 0);
});

test("a check stops when an edit, a confirmation or a drawn shape was not saved", async () => {
  const { saves, calls, next, check, loseDrawn, refusals } = setUp();
  saves.confirm("C1", outline);
  const checked = check();
  await next("offline");
  assert.equal(await checked, "stopped");
  assert.deepEqual(refusals, ["offline"]);
  loseDrawn();
  assert.equal(await check(), "stopped");
  assert.deepEqual(calls, ["confirm C1"]);
});

test("a check that the server refuses rejects and the next one runs", async () => {
  const { saves, check } = setUp();
  await assert.rejects(
    saves.finish(() => Promise.reject(new Error("no"))),
    /no/,
  );
  await settle();
  assert.equal(await check(), "done");
});

test("a later edit of the same cell is moved onto what the server has", async () => {
  const { saves, calls, next } = setUp();
  saves.edit({
    label: "Reshape",
    before: [state("C1", "a")],
    after: [state("C1", "a", { ring: wide })],
  });
  saves.edit({
    label: "Retype",
    before: [state("C1", "a", { ring: wide })],
    after: [state("C1", "b", { ring: wide })],
  });
  await next("offline");
  assert.deepEqual(saves.state().pending.get("C1"), state("C1", "b"));
  await next();
  assert.deepEqual(calls, ["C1:a", "C1:b"]);
  assert.deepEqual(saves.undo()?.before, [state("C1", "a")]);
  await next();
  assert.equal(saves.undo(), null);
});

test("a later edit that ends where the server is needs no request", async () => {
  const { saves, calls, next } = setUp();
  saves.edit(retype("C1", "a", "b"));
  saves.edit(retype("C1", "b", "a"));
  await next("offline");
  assert.deepEqual(calls, ["C1:b"]);
  assert.equal(saves.state().pending.size, 0);
  assert.equal(saves.undo(), null);
});

test("a refused edit that was already undone sends nothing more and can be redone", async () => {
  const { saves, calls, next } = setUp();
  saves.edit(retype("C1", "a", "b"));
  saves.undo();
  await next("offline");
  assert.deepEqual(calls, ["C1:b"]);
  saves.redo();
  await next();
  assert.deepEqual(calls, ["C1:b", "C1:b"]);
});

test("a refused undo leaves the change on the undo side", async () => {
  const { saves, next } = setUp();
  saves.edit(retype("C1", "a", "b"));
  await next();
  saves.undo();
  await next("offline");
  assert.equal(saves.state().history.cursor, 1);
});

test("after a conflict later edits of the same cell stop and others go on", async () => {
  const { saves, calls, next } = setUp();
  saves.edit(retype("C1", "a", "b"));
  saves.edit(retype("C1", "b", "c"));
  saves.edit(retype("C2", "a", "b"));
  await next("conflict");
  await next();
  assert.deepEqual(calls, ["C1:b", "C2:b"]);
  assert.equal(saves.state().pending.size, 0);
  assert.equal(saves.state().history.cursor, 1);
});

test("a split keeps its key when it is sent again and gets a new one after an undo", async () => {
  const { saves, calls, keys, gone, next } = setUp();
  const draft = { kind: "cell" as const, geometry: { type: "Polygon", coordinates: [] } };
  saves.edit({ ...retype("C1", "a", "b"), added: [draft as never] });
  await next("offline");
  saves.redo();
  await next();
  saves.undo();
  await next();
  saves.redo();
  await next();
  assert.deepEqual(calls, ["C1:b+", "C1:b+", "C1:a-", "C1:b+"]);
  assert.deepEqual(gone, ["part0"]);
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[1], keys[2]);
});

test("an error in the reload or in the drawn shapes never blocks later saves", async () => {
  const { saves, calls, next, check, breakServer } = setUp();
  breakServer(true);
  saves.edit(retype("C1", "a", "b"));
  await next("no");
  await assert.rejects(check(), /offline/);
  breakServer(false);
  saves.edit(retype("C1", "a", "c"));
  await next();
  assert.equal(await check(), "done");
  assert.deepEqual(calls, ["C1:b", "C1:c", "check"]);
});

test("leaving asks first while a cell edit is still being saved", async () => {
  const { saves, next } = setUp();
  const page = new EventTarget();
  const asks = () => !page.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  const stop = warnWhileUnsaved(saves, page);
  assert.equal(asks(), false);
  saves.edit(retype("C1", "a", "b"));
  assert.equal(asks(), true);
  stop();
  assert.equal(asks(), true);
  await next();
  assert.equal(asks(), false);
});
