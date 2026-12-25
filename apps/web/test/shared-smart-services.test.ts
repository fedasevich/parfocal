import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SamStartError } from "@parfocal/viewer-engine";
import { createFakeReader, createFakeSam } from "../src/aiseg/fake-sam.ts";
import { planPresetPatch } from "../src/aiseg/scale-presets.ts";
import {
  type SmartServices,
  type SmartServicesContext,
  shareServices,
} from "../src/aiseg/smart-services.ts";
import { createLazyEmbeddingFeatures } from "../src/screens/viewer/lazy-embedding-features.ts";
import { loadLearnerServices } from "../src/screens/viewer/load-learner-services.ts";

const slide = { width: 20_000, height: 20_000 };
const context: SmartServicesContext = { slide, open: () => Promise.reject(new Error("unused")) };
const pixels = () => new Float32Array(0);

function firstStartFails() {
  const log = { workers: 0, closed: [] as number[] };
  const shared = shareServices(() => {
    log.workers += 1;
    const worker = log.workers;
    const sam = createFakeSam();
    let failed = false;
    if (worker === 1) {
      sam.encode = () => {
        failed = true;
        return Promise.reject(new SamStartError("offline"));
      };
    }
    const services: SmartServices = {
      reader: createFakeReader(slide),
      sam,
      plan: () => Promise.resolve(planPresetPatch([{ downsample: 1 }], null, "nuclei")),
      failed: () => failed,
      close: () => log.closed.push(worker),
    };
    return Promise.resolve(services);
  });
  return { shared, log };
}

describe("shared model services after a failed start", () => {
  it("gives the next caller a new model while the failed one is still held", async () => {
    const { shared, log } = firstStartFails();
    const first = await shared(context);
    const other = await shared(context);
    await assert.rejects(first.sam.encode("a", pixels()), SamStartError);

    const again = await shared(context);
    await again.sam.encode("a", pixels());
    assert.equal(log.workers, 2);

    assert.deepEqual(log.closed, [1]);
    first.close();
    other.close();
    assert.deepEqual(log.closed, [1]);

    const joined = await shared(context);
    assert.equal(log.workers, 2);
    again.close();
    joined.close();
    assert.deepEqual(log.closed, [1, 2]);
  });

  it("lets the type learner leave the failed model on its next correction", async () => {
    const { shared, log } = firstStartFails();
    const lazy = createLazyEmbeddingFeatures({
      preset: "nuclei",
      ringOf: () => Float32Array.from([10, 10, 20, 10, 20, 20, 10, 20]),
      load: () => loadLearnerServices(shared, context.open),
    });
    const cell = { object: "A1", class_name: "Tumor", other_class: "Immune", score: 0.5 };
    await assert.rejects(lazy.features([cell]), SamStartError);
    const found = await lazy.features([cell]);
    assert.equal(found.size, 1);
    assert.equal(log.workers, 2);
    assert.deepEqual(log.closed, [1]);
    lazy.close();
  });
});
