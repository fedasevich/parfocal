import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createInferenceEngine,
  createSamClient,
  type SamGraph,
  SamMissingEmbeddingError,
  type SamReply,
  type SamRequest,
  SamStartError,
  SamStoppedError,
  type SamWorker,
  SamWorkerError,
  samGraphs,
  startSamWorker,
} from "../../src/index.ts";
import { FakeModelCache, FakeRuntime, FakeTensor, tick } from "./sam-fakes.ts";

type Listener = (event: { data: never }) => void;

function linkedWorker(runtime: FakeRuntime, adapter = true) {
  const toWorker: Listener[] = [];
  const toClient: Listener[] = [];
  const posted: SamRequest[] = [];
  const ended = { count: 0 };
  const scope = {
    addEventListener: (_type: "message", listener: Listener) => toWorker.push(listener),
    postMessage: (message: SamReply) => {
      queueMicrotask(() => {
        for (const listener of toClient) listener({ data: message as never });
      });
    },
  };
  const worker = {
    addEventListener: (type: string, listener: Listener) => {
      if (type === "message") toClient.push(listener);
    },
    postMessage: (message: SamRequest) => {
      posted.push(message);
      queueMicrotask(() => {
        for (const listener of toWorker) listener({ data: message as never });
      });
    },
    terminate: () => {
      ended.count += 1;
    },
  };
  startSamWorker(scope as never, {
    createEngine: (modelsUrl, onStage, onGpuLost) => {
      return createInferenceEngine({
        runtime,
        cache: new FakeModelCache(),
        modelsUrl,
        onStage,
        onGpuLost,
        hasGpuAdapter: () => Promise.resolve(adapter),
      });
    },
  });
  return { worker: worker as unknown as SamWorker, posted, ended };
}

function silentWorker() {
  const failures: ((event: Event) => void)[] = [];
  const ended = { count: 0 };
  const worker = {
    addEventListener: (type: string, listener: (event: Event) => void) => {
      if (type !== "message") failures.push(listener);
    },
    postMessage: () => undefined,
    terminate: () => {
      ended.count += 1;
    },
  };
  return {
    worker: worker as unknown as SamWorker,
    ended,
    fail: (type: "error" | "messageerror") => {
      for (const listener of failures) listener(new Event(type));
    },
  };
}

describe("an inference worker that fails", () => {
  for (const type of ["error", "messageerror"] as const) {
    it(`rejects ready and later requests when the worker fires ${type} before it is ready`, async () => {
      const { worker, fail } = silentWorker();
      const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
      try {
        fail(type);
        await assert.rejects(client.ready, SamWorkerError);
        await assert.rejects(client.segmentAll("view-a"), SamWorkerError);
      } finally {
        client.close();
      }
    });
  }

  it("rejects a request that was waiting when the worker stopped", async () => {
    const { worker, fail } = silentWorker();
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    try {
      const waiting = client.prompt("view-a", { points: [] });
      fail("error");
      await assert.rejects(waiting, SamWorkerError);
    } finally {
      client.close();
    }
  });
});

describe("an inference worker that loses its GPU", () => {
  it("rejects the encode that was running and every later request", async () => {
    const runtime = new FakeRuntime();
    const { worker } = linkedWorker(runtime);
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    await client.ready;
    assert.equal(client.failure(), null);
    runtime.session(samGraphs.encoderQ4).hold = true;
    const running = client.encode("view-a", new Float32Array(3 * 1024 * 1024));
    await tick();
    runtime.gpu.resolve("reset");
    await assert.rejects(running, SamStoppedError);
    await assert.rejects(client.prompt("view-a", { points: [] }), SamStoppedError);
    assert.ok(client.failure() instanceof SamStoppedError);
  });

  it("keeps running on WebAssembly", async () => {
    const runtime = new FakeRuntime();
    const { worker } = linkedWorker(runtime, false);
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    await client.ready;
    runtime.gpu.resolve("reset");
    await client.encode("view-a", new Float32Array(3 * 1024 * 1024));
    assert.equal(client.failure(), null);
  });
});

describe("inference worker client", () => {
  it("starts the worker, reports each graph and resolves ready", async () => {
    const stages: SamGraph[] = [];
    const { worker, posted } = linkedWorker(new FakeRuntime());
    const client = createSamClient({
      modelsUrl: "/models",
      spawn: () => worker,
      onStage: (graph) => stages.push(graph),
    });
    const ready = await client.ready;
    assert.equal(ready.provider, "webgpu");
    assert.deepEqual(stages, [samGraphs.decoder, samGraphs.encoderQ4]);
    assert.equal(posted[0]?.type, "init");
  });

  it("returns the stale outcome across the message boundary for an overtaken prompt", async () => {
    const runtime = new FakeRuntime();
    const { worker } = linkedWorker(runtime);
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    await client.ready;
    await client.encode("view-a", new Float32Array(3 * 1024 * 1024));
    const decoder = runtime.session(samGraphs.decoder);
    decoder.hold = true;
    const point = { points: [{ x: 5, y: 6, positive: true }] };
    const first = client.prompt("view-a", point);
    await tick();
    const second = client.prompt("view-a", point);
    await tick();
    decoder.gates[0]?.resolve();
    assert.deepEqual(await first, { status: "stale" });
    await tick();
    decoder.gates[1]?.resolve();
    const answer = await second;
    assert.equal(answer.status, "answer");
  });

  it("pools an outline's feature from the held embedding across the message boundary", async () => {
    const runtime = new FakeRuntime();
    const { worker } = linkedWorker(runtime);
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    await client.ready;
    const plane = 4 * 4;
    const data = new Float32Array(2 * plane);
    data.fill(1, 0, plane);
    data.fill(3, plane);
    runtime.session(samGraphs.encoderQ4).respond = () => ({
      image_embeddings: new FakeTensor([1, 2, 4, 4], data),
    });
    await client.encode("view-a", new Float32Array(3 * 1024 * 1024));
    const square = Float32Array.of(0, 0, 256, 0, 256, 256, 0, 256);
    const [feature] = await client.pool("view-a", [square]);
    assert.deepEqual(Array.from(feature ?? []), [1, 3, 1, 3]);
    await assert.rejects(client.pool("missing", [square]), SamWorkerError);
    client.close();
  });

  it("adopts an outside embedding across the message boundary and prompts on it", async () => {
    const runtime = new FakeRuntime();
    const { worker } = linkedWorker(runtime);
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    await client.ready;
    const adopted = await client.adopt("tile-a", new Float32Array(256 * 64 * 64));
    assert.equal(adopted.id, "tile-a");
    const answer = await client.prompt("tile-a", { points: [{ x: 5, y: 6, positive: true }] });
    assert.equal(answer.status, "answer");
    assert.equal(runtime.session(samGraphs.encoderQ4).feedsSeen.length, 0);
    await assert.rejects(client.adopt("tile-b", new Float32Array(3)), SamWorkerError);
    client.close();
  });

  it("prepares the ViT-L decoder across the message boundary before any embedding comes", async () => {
    const stages: SamGraph[] = [];
    const { worker, posted } = linkedWorker(new FakeRuntime());
    const client = createSamClient({
      modelsUrl: "/models",
      spawn: () => worker,
      onStage: (graph) => stages.push(graph),
    });
    await client.ready;
    client.prepare("vit-l");
    await tick();
    await tick();
    assert.deepEqual(posted.at(-1), { type: "prepare", model: "vit-l" });
    assert.equal(stages.at(-1), samGraphs.largeDecoder);
    client.close();
  });

  it("rejects a request for an unknown embedding with the worker message", async () => {
    const { worker } = linkedWorker(new FakeRuntime());
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    await client.ready;
    await assert.rejects(
      client.prompt("missing", { points: [] }),
      (error: Error) => error instanceof SamMissingEmbeddingError && /missing/.test(error.message),
    );
  });

  it("rejects ready when a session cannot be created", async () => {
    const { worker } = linkedWorker(new FakeRuntime({ failProviders: ["webgpu", "wasm"] }));
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    await assert.rejects(client.ready, SamWorkerError);
  });

  it("ends the worker when its start fails or it breaks, so its memory is free", async () => {
    const start = linkedWorker(new FakeRuntime({ failProviders: ["webgpu", "wasm"] }));
    await assert.rejects(
      createSamClient({ modelsUrl: "/models", spawn: () => start.worker }).ready,
      SamStartError,
    );
    assert.equal(start.ended.count, 1);
    const broken = silentWorker();
    const client = createSamClient({ modelsUrl: "/models", spawn: () => broken.worker });
    broken.fail("error");
    await assert.rejects(client.ready);
    assert.equal(broken.ended.count, 1);
  });

  it("answers requests after a failed start with the start failure, not a not-started error", async () => {
    const { worker } = linkedWorker(new FakeRuntime({ failProviders: ["webgpu", "wasm"] }));
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    const started = await client.ready.then(
      () => null,
      (error: unknown) => error,
    );
    assert.ok(started instanceof SamStartError);
    const later = await client.prompt("view-a", { points: [] }).then(
      () => null,
      (error: unknown) => error,
    );
    assert.equal(later, started);
    assert.ok(later instanceof Error);
    assert.doesNotMatch(later.message, /has not been started/);
  });

  it("settles ready when the client is closed during its start", async () => {
    const { worker } = silentWorker();
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    client.close();
    const outcome = await Promise.race([
      client.ready.then(
        () => "ready",
        (error: unknown) => (error instanceof Error ? error.name : "unknown"),
      ),
      tick().then(() => "waiting"),
    ]);
    assert.equal(outcome, "SamClientClosedError");
  });

  it("rejects pending requests and later ones after close", async () => {
    const { worker } = linkedWorker(new FakeRuntime());
    const client = createSamClient({ modelsUrl: "/models", spawn: () => worker });
    await client.ready;
    const pending = client.prompt("missing", { points: [] });
    client.close();
    await assert.rejects(pending);
    await assert.rejects(client.prompt("missing", { points: [] }), /closed/);
  });
});
