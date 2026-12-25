import { answerInWorker } from "../engine/one-shot-worker.ts";
import { densityOfCells } from "../nuclei/density-of-cells.ts";

answerInWorker(self, densityOfCells, (raster) => (raster === null ? [] : [raster.rgba.buffer]));
