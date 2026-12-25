export type OneShotReply<Answer> =
  | { readonly ok: true; readonly answer: Answer }
  | { readonly ok: false; readonly message: string };

export interface OneShotScope<Ask, Answer> {
  addEventListener(type: "message", listener: (event: MessageEvent<Ask>) => void): void;
  postMessage(message: OneShotReply<Answer>, transfer: Transferable[]): void;
}

export interface OneShotWorker<Ask, Answer> {
  postMessage(message: Ask): void;
  addEventListener(
    type: "message",
    listener: (event: MessageEvent<OneShotReply<Answer>>) => void,
  ): void;
  addEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
  terminate(): void;
}

export function answerInWorker<Ask, Answer>(
  scope: OneShotScope<Ask, Answer>,
  work: (ask: Ask) => Answer,
  transferOf: (answer: Answer) => Transferable[] = () => [],
): void {
  scope.addEventListener("message", (event) => {
    try {
      const answer = work(event.data);
      scope.postMessage({ ok: true, answer }, transferOf(answer));
    } catch (error) {
      const message = error instanceof Error ? error.message : "The work in the worker failed";
      scope.postMessage({ ok: false, message }, []);
    }
  });
}

export function askWorkerOnce<Ask, Answer>(
  spawn: () => OneShotWorker<Ask, Answer>,
  ask: Ask,
  signal?: AbortSignal,
): Promise<Answer> {
  return new Promise<Answer>((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = spawn();
    const stop = () => {
      worker.terminate();
      reject(new DOMException("The work is no longer needed", "AbortError"));
    };
    const end = () => {
      signal?.removeEventListener("abort", stop);
      worker.terminate();
    };
    signal?.addEventListener("abort", stop, { once: true });
    worker.addEventListener("message", (event) => {
      end();
      if (event.data.ok) resolve(event.data.answer);
      else reject(new Error(event.data.message));
    });
    worker.addEventListener("error", (event) => {
      end();
      reject(new Error(event.message || "The worker failed"));
    });
    worker.postMessage(ask);
  });
}
