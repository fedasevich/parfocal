import { answerInWorker } from "../engine/one-shot-worker.ts";
import { cellField } from "../nuclei/cell-fields.ts";

answerInWorker(self, cellField, (field) => (field === null ? [] : [field.grid.values.buffer]));
