import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type OpeningEngine,
  primeOpening,
  startOpening,
  takeOpening,
} from "../src/viewer/slide-opening.ts";
import { type Grant, primedGrantLifetimeMs } from "../src/viewer/tile-grant.ts";

const grant = (token: string, offline = false): Grant => ({
  token,
  lifetimeSeconds: 600,
  basePath: "/tiles/slide/",
  original: "original.tif",
  format: null,
  storage: "uploaded",
  offline,
});

function fakes(failing = false) {
  const asked: string[] = [];
  const tables: string[] = [];
  const engine = {
    createSlideAccess: (load: (previous: string | null) => Promise<Grant>) => ({
      access: {},
      grant: () => load(null),
    }),
    signedOpenRequest: ({ basePath }: { basePath: string }) => {
      tables.push(basePath);
      return failing
        ? Promise.reject(new Error("no level table"))
        : Promise.resolve({ url: basePath });
    },
  } as unknown as OpeningEngine;
  const asking = {
    first: (slideId: string) => {
      asked.push(`first ${slideId}`);
      return Promise.resolve(grant("t1"));
    },
    next: (slideId: string) => {
      asked.push(`next ${slideId}`);
      return Promise.resolve(grant("t2", true));
    },
  };
  return { asked, tables, engine, asking };
}

const settle = () => new Promise((done) => setTimeout(done, 0));

test("the level table is asked for before the stage is there and only once", async () => {
  const { asked, tables, engine, asking } = fakes();
  primeOpening(engine, "a", asking, 1_000);
  await settle();
  assert.equal(tables.length, 1);
  const opening = takeOpening(engine, "a", asking, 1_200);
  await opening.request();
  assert.equal(tables.length, 1);
  assert.deepEqual(asked, ["first a"]);
});

test("a second open of the same stage asks again", async () => {
  const { asked, tables, engine, asking } = fakes();
  const opening = startOpening(engine, "a", asking);
  await opening.request();
  await opening.request();
  assert.equal(tables.length, 2);
  assert.deepEqual(asked, ["first a", "next a"]);
});

test("an opening of another slide or past its age is not used", () => {
  const { asked, engine, asking } = fakes();
  primeOpening(engine, "a", asking, 1_000);
  takeOpening(engine, "b", asking, 1_100);
  primeOpening(engine, "a", asking, 1_000);
  takeOpening(engine, "a", asking, 1_001 + primedGrantLifetimeMs);
  assert.deepEqual(asked, ["first a", "first b", "first a", "first a"]);
});

test("the stage hears of a grant that came before it and of every later one", async () => {
  const { engine, asking } = fakes();
  primeOpening(engine, "a", asking, 1_000);
  await settle();
  const heard: boolean[] = [];
  const opening = takeOpening(engine, "a", asking, 1_100);
  opening.onGrant(({ offline }) => heard.push(offline));
  await opening.request();
  await opening.request();
  assert.deepEqual(heard, [false, true]);
});

test("a level table that fails is told to the stage", async () => {
  const { engine, asking } = fakes(true);
  primeOpening(engine, "a", asking, 1_000);
  await settle();
  await assert.rejects(takeOpening(engine, "a", asking, 1_100).request(), /no level table/);
});
