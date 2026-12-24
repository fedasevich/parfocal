import { onWorkerFailure, type WorkerHandle } from "../decode/protocol.ts";
import type {
  SamEncoded,
  SamOutputs,
  SamPrompt,
  SamPromptOutcome,
  SamReady,
} from "./inference-engine.ts";
import type { SamReply, SamRequest } from "./protocol.ts";
import type { SamEncoderModel, SamGraph } from "./variants.ts";

export type SamWorker = WorkerHandle<SamRequest, SamReply>;

export interface SamClientOptions {
  readonly modelsUrl: string;
  readonly spawn?: () => SamWorker;
  readonly onStage?: (graph: SamGraph) => void;
}

export interface SamClient {
  readonly ready: Promise<SamReady>;
  encode(id: string, pixels: Float32Array<ArrayBuffer>): Promise<SamEncoded>;
  adopt(
    id: string,
    embedding: Float32Array<ArrayBuffer>,
    model?: SamEncoderModel,
  ): Promise<SamEncoded>;
  prepare(model: SamEncoderModel): void;
  prompt(id: string, prompt: SamPrompt): Promise<SamPromptOutcome>;
  segmentAll(id: string): Promise<SamOutputs>;
  pool(id: string, outlines: readonly Float32Array[]): Promise<Float32Array[]>;
  drop(id: string): void;
  failure(): SamWorkerError | null;
  close(): void;
}

export class SamWorkerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SamWorkerError";
  }
}

export class SamStartError extends SamWorkerError {
  constructor(message: string) {
    super(message);
    this.name = "SamStartError";
  }
}

export class SamMissingEmbeddingError extends SamWorkerError {
  constructor(message: string) {
    super(message);
    this.name = "SamMissingEmbeddingError";
  }
}

export class SamStoppedError extends SamWorkerError {
  constructor(message: string) {
    super(message);
    this.name = "SamStoppedError";
  }
}

export class SamClientClosedError extends Error {
  constructor() {
    super("The inference client was closed");
    this.name = "SamClientClosedError";
  }
}

export function spawnSamWorker(): SamWorker {
  return new Worker(new URL("../workers/sam.worker.ts", import.meta.url), {
    type: "module",
    name: "parfocal-sam",
  });
}

interface Waiting {
  readonly resolve: (reply: SamReply) => void;
  readonly reject: (error: Error) => void;
}

export function createSamClient(options: SamClientOptions): SamClient {
  const worker = (options.spawn ?? spawnSamWorker)();
  const waiting = new Map<number, Waiting>();
  let nextRequestId = 0;
  let closed = false;
  let failure: SamWorkerError | null = null;
  let startFailure: SamStartError | null = null;

  let refuseReady: (error: Error) => void = () => undefined;

  const ready = new Promise<SamReady>((resolve, reject) => {
    refuseReady = reject;
    const stop = (reason: string) => {
      if (failure !== null || closed) {
        return;
      }
      failure = new SamStoppedError(reason);
      worker.terminate();
      reject(failure);
      for (const waiter of waiting.values()) {
        waiter.reject(failure);
      }
      waiting.clear();
    };
    onWorkerFailure(worker, "inference", stop);
    worker.addEventListener("message", (event) => {
      const reply = event.data;
      if (reply.type === "stage") {
        options.onStage?.(reply.graph);
        return;
      }
      if (reply.type === "gpu-lost") {
        stop(`The GPU was lost: ${reply.message}`);
        return;
      }
      if (reply.type === "ready") {
        resolve(reply.ready);
        return;
      }
      if (reply.type === "failed" && reply.requestId === null) {
        startFailure = new SamStartError(reply.message);
        worker.terminate();
        reject(startFailure);
        return;
      }
      const requestId = reply.requestId;
      if (requestId === null) {
        return;
      }
      const waiter = waiting.get(requestId);
      if (waiter === undefined) {
        return;
      }
      waiting.delete(requestId);
      if (reply.type === "failed") {
        waiter.reject(
          reply.missingEmbedding === true
            ? new SamMissingEmbeddingError(reply.message)
            : new SamWorkerError(reply.message),
        );
      } else {
        waiter.resolve(reply);
      }
    });
  });
  ready.catch(() => undefined);
  worker.postMessage({ type: "init", modelsUrl: options.modelsUrl }, []);

  function request(
    build: (requestId: number) => SamRequest,
    transfer: Transferable[] = [],
  ): Promise<SamReply> {
    if (closed) {
      return Promise.reject(new SamClientClosedError());
    }
    if (failure !== null) {
      return Promise.reject(failure);
    }
    if (startFailure !== null) {
      return Promise.reject(startFailure);
    }
    return new Promise<SamReply>((resolve, reject) => {
      const requestId = nextRequestId++;
      waiting.set(requestId, { resolve, reject });
      worker.postMessage(build(requestId), transfer);
    });
  }

  function unexpected(reply: SamReply): never {
    throw new SamWorkerError(`Unexpected reply ${reply.type}`);
  }

  return {
    ready,
    async encode(id, pixels) {
      const reply = await request(
        (requestId) => ({ type: "encode", requestId, id, pixels }),
        [pixels.buffer],
      );
      return reply.type === "encoded" ? reply.encoded : unexpected(reply);
    },
    async adopt(id, embedding, model) {
      const reply = await request(
        (requestId) => ({
          type: "adopt",
          requestId,
          id,
          embedding,
          ...(model === undefined ? {} : { model }),
        }),
        [embedding.buffer],
      );
      return reply.type === "encoded" ? reply.encoded : unexpected(reply);
    },
    async prompt(id, prompt) {
      const reply = await request((requestId) => ({ type: "prompt", requestId, id, prompt }));
      return reply.type === "prompted" ? reply.outcome : unexpected(reply);
    },
    async segmentAll(id) {
      const reply = await request((requestId) => ({ type: "segmentAll", requestId, id }));
      return reply.type === "segmented" ? reply.outputs : unexpected(reply);
    },
    async pool(id, outlines) {
      const copies = outlines.map((outline) => Float32Array.from(outline));
      const reply = await request(
        (requestId) => ({ type: "pool", requestId, id, outlines: copies }),
        copies.map((copy) => copy.buffer),
      );
      return reply.type === "pooled" ? [...reply.features] : unexpected(reply);
    },
    prepare(model) {
      if (!closed) {
        worker.postMessage({ type: "prepare", model }, []);
      }
    },
    drop(id) {
      if (!closed) {
        worker.postMessage({ type: "drop", id }, []);
      }
    },
    failure: () => failure ?? startFailure,
    close() {
      if (closed) {
        return;
      }
      closed = true;
      worker.terminate();
      const error = new SamClientClosedError();
      refuseReady(error);
      for (const waiter of waiting.values()) {
        waiter.reject(error);
      }
      waiting.clear();
    },
  };
}
