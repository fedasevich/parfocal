import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type SmartServices,
  type SmartServicesContext,
  shareServices,
} from "../src/aiseg/smart-services.ts";

test("services that failed are closed when new ones replace them, even while another tool holds them", async () => {
  const made: { failed: boolean; closes: number }[] = [];
  const shared = shareServices(() => {
    const own = { failed: false, closes: 0 };
    made.push(own);
    return Promise.resolve({
      failed: () => own.failed,
      close: () => {
        own.closes += 1;
      },
    } as unknown as SmartServices);
  });
  const context = {
    slide: { width: 1, height: 1 },
    tier: "good",
  } as unknown as SmartServicesContext;
  const learner = await shared(context);
  const smart = await shared(context);
  const first = made[0];
  assert.ok(first);
  first.failed = true;
  smart.close();
  assert.equal(first.closes, 0);
  const again = await shared(context);
  assert.equal(made.length, 2);
  assert.equal(first.closes, 1);
  learner.close();
  assert.equal(first.closes, 1);
  again.close();
  assert.equal(made[1]?.closes, 1);
});
