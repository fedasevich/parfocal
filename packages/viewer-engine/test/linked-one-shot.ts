import {
  answerInWorker,
  type OneShotReply,
  type OneShotWorker,
} from "../src/engine/one-shot-worker.ts";

type Listener = (event: { data: never }) => void;

export function linkedOneShot<Ask, Answer>(
  work: ((ask: Ask) => Answer) | null,
  transferOf?: (answer: Answer) => Transferable[],
) {
  const toWorker: Listener[] = [];
  const toClient: Listener[] = [];
  const failures: ((event: { message: string }) => void)[] = [];
  const ended = { count: 0 };
  if (work !== null) {
    const scope = {
      addEventListener: (_type: string, listener: Listener) => toWorker.push(listener),
      postMessage: (message: OneShotReply<Answer>, transfer: Transferable[]) => {
        const data = structuredClone(message, { transfer }) as never;
        queueMicrotask(() => {
          for (const listener of toClient) listener({ data });
        });
      },
    };
    answerInWorker<Ask, Answer>(scope as never, work, transferOf);
  }
  const worker = {
    addEventListener: (type: string, listener: never) => {
      if (type === "message") toClient.push(listener);
      else failures.push(listener);
    },
    postMessage: (message: Ask) => {
      const data = structuredClone(message) as never;
      queueMicrotask(() => {
        for (const listener of toWorker) listener({ data });
      });
    },
    terminate: () => {
      ended.count += 1;
    },
  } as unknown as OneShotWorker<Ask, Answer>;
  return {
    spawn: () => worker,
    ended,
    fail: () => {
      for (const listener of failures) listener({ message: "broken" });
    },
  };
}
