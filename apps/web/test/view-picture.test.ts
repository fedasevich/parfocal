import assert from "node:assert/strict";
import { test } from "node:test";
import type { PictureSource } from "../src/viewer/picture-source.ts";
import { pictureName, takeViewPicture } from "../src/viewer/view-picture.ts";

const source = (whenIdle: (signal?: AbortSignal) => Promise<void>) =>
  ({
    engine: {},
    module: {},
    live: () => ({ whenIdle, picture: () => null }),
    host: { parentElement: { querySelector: () => null } },
  }) as unknown as PictureSource;

test("the file name holds only the date and the time", () => {
  assert.equal(pictureName(new Date(2026, 11, 26, 9, 5, 7)), "parfocal-view-2026-12-26-090507.png");
});

test("a view that never gets sharp gives no picture", async () => {
  const never = (signal?: AbortSignal) =>
    new Promise<void>((_, reject) => {
      signal?.addEventListener("abort", () => reject(new Error("aborted")));
    });
  const keepAlive = setTimeout(() => undefined, 5000);
  assert.deepEqual(await takeViewPicture(source(never), { limitMs: 20 }), {
    problem: "still-loading",
  });
  clearTimeout(keepAlive);
});

test("a view with a missing tile gives no picture", async () => {
  const missing = {
    ...source(() => Promise.resolve()),
    host: { parentElement: { querySelector: () => ({}) } } as unknown as HTMLElement,
  };
  assert.deepEqual(await takeViewPicture(missing), { problem: "missing-tiles" });
});

test("the pixels are copied only after the view says it is sharp", async () => {
  const order: string[] = [];
  const watched = {
    ...source(() => Promise.resolve()),
    live: () => ({
      whenIdle: async () => {
        await Promise.resolve();
        order.push("sharp");
      },
      picture: () => {
        order.push("copied");
        return null;
      },
    }),
  };
  assert.deepEqual(await takeViewPicture(watched), { problem: "failed" });
  assert.deepEqual(order, ["sharp", "copied"]);
});
