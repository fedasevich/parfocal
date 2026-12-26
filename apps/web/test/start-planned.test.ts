import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModelRunDraft } from "@parfocal/api-client";
import { type RunKeys, startPlanned } from "../src/screens/jobs/start-planned.ts";

const draft = (slide: string): ModelRunDraft =>
  ({ slide_ids: [slide], scope: { kind: "slide" }, parameters: {} }) as unknown as ModelRunDraft;

test("a second press after a failure sends the same keys, so no paid run starts twice", async () => {
  const keys: RunKeys = new Map();
  const sent: [string, string][] = [];
  let broken = true;
  const send = (item: ModelRunDraft, key: string) => {
    const slide = item.slide_ids[0] ?? "";
    sent.push([slide, key]);
    if (slide === "cells" && broken) return Promise.reject(new Error("offline"));
    return Promise.resolve({ status: 201 });
  };
  const drafts = [draft("tumor"), draft("cells")];
  assert.equal(await startPlanned(drafts, {}, keys, send), false);
  broken = false;
  assert.equal(await startPlanned(drafts, { name: "Renamed" }, keys, send), true);
  assert.deepEqual(
    sent.map(([slide]) => slide),
    ["tumor", "cells", "tumor", "cells"],
  );
  assert.equal(sent[2]?.[1], sent[0]?.[1]);
  assert.equal(sent[3]?.[1], sent[1]?.[1]);
  assert.notEqual(sent[0]?.[1], sent[1]?.[1]);
});

test("a run the server refuses is reported as not started", async () => {
  const refused = () => Promise.resolve({ status: 409 });
  assert.equal(await startPlanned([draft("tumor")], {}, new Map(), refused), false);
});
