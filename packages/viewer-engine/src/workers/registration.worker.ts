import { registerThumbnails } from "../camera/registration.ts";
import type { ThumbnailPair } from "../camera/registration-worker.ts";
import { answerInWorker } from "../engine/one-shot-worker.ts";

answerInWorker(self, ({ from, to }: ThumbnailPair) => registerThumbnails(from, to));
