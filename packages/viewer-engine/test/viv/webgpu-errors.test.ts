import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type DeviceLostInfoLike,
  type UncapturedErrorEventLike,
  type WebGpuDeviceLike,
  type WebGpuError,
  watchWebGpuDevice,
} from "../../src/viv/webgpu-errors.ts";

function fakeDevice() {
  const listeners = new Set<(event: UncapturedErrorEventLike) => void>();
  let resolveLost: (info: DeviceLostInfoLike) => void = () => {};
  const lost = new Promise<DeviceLostInfoLike>((resolve) => {
    resolveLost = resolve;
  });
  const device: WebGpuDeviceLike = {
    lost,
    addEventListener: (_type, listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener);
    },
  };
  return {
    device,
    listeners,
    loseDevice: (info: DeviceLostInfoLike) => resolveLost(info),
    raise: (message: string) => {
      const state = { prevented: false };
      for (const listener of [...listeners]) {
        listener({
          error: { message },
          preventDefault: () => {
            state.prevented = true;
          },
        });
      }
      return state;
    },
  };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test("uncaptured errors are counted, reported and kept out of the console", () => {
  const fake = fakeDevice();
  const seen: WebGpuError[] = [];
  const watch = watchWebGpuDevice(fake.device, { onError: (error) => seen.push(error) });
  assert.equal(watch.uncaptured(), 0);
  const state = fake.raise("buffer too large");
  assert.equal(state.prevented, true);
  fake.raise("bad bind group");
  assert.equal(watch.uncaptured(), 2);
  assert.deepEqual(
    seen.map((error) => [error.source, error.message]),
    [
      ["uncaptured", "buffer too large"],
      ["uncaptured", "bad bind group"],
    ],
  );
  watch.stop();
});

test("stopping removes the listener and silences a later loss", async () => {
  const fake = fakeDevice();
  const seen: WebGpuError[] = [];
  const watch = watchWebGpuDevice(fake.device, { onError: (error) => seen.push(error) });
  assert.equal(fake.listeners.size, 1);
  watch.stop();
  watch.stop();
  assert.equal(fake.listeners.size, 0);
  fake.raise("late");
  fake.loseDevice({ reason: "unknown", message: "gpu crashed" });
  await settle();
  assert.deepEqual(seen, []);
  assert.equal(watch.uncaptured(), 0);
});

test("a lost device is reported unless the loss was a deliberate destroy", async () => {
  const lost = fakeDevice();
  const seen: WebGpuError[] = [];
  watchWebGpuDevice(lost.device, { onError: (error) => seen.push(error) });
  lost.loseDevice({ reason: "unknown", message: "gpu crashed" });
  await settle();
  assert.equal(seen.length, 1);
  assert.equal(seen[0]?.source, "device-lost");
  assert.equal(seen[0]?.message, "gpu crashed");

  const destroyed = fakeDevice();
  const ignored: WebGpuError[] = [];
  watchWebGpuDevice(destroyed.device, { onError: (error) => ignored.push(error) });
  destroyed.loseDevice({ reason: "destroyed", message: "destroy()" });
  await settle();
  assert.deepEqual(ignored, []);
});
