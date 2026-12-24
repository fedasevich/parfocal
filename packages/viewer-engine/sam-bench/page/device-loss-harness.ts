import { createSamClient, type SamClient } from "../../src/sam/worker-client.ts";

const inputValues = 3 * 1024 * 1024;

let client: SamClient | null = null;

async function start(modelsUrl: string): Promise<string> {
  client = createSamClient({ modelsUrl });
  return (await client.ready).provider;
}

async function encode(id: string): Promise<string> {
  if (client === null) throw new Error("The model was not started");
  return client.encode(id, new Float32Array(inputValues)).then(
    () => "encoded",
    (error: unknown) => (error instanceof Error ? error.name : "unknown"),
  );
}

function failure(): string | null {
  return client?.failure()?.name ?? null;
}

function close(): void {
  client?.close();
  client = null;
}

declare global {
  interface Window {
    deviceLoss: {
      start: typeof start;
      encode: typeof encode;
      failure: typeof failure;
      close: typeof close;
    };
  }
}

window.deviceLoss = { start, encode, failure, close };
