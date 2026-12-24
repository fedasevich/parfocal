import type { PartLoader } from "./picture-cache.ts";
import { withoutPictures, withoutRepeatedMarks } from "./slide-frames.ts";
import { mergeBatches, type TraceBatch, type TraceEvent } from "./trace-model.ts";

export type Recording = { events: TraceEvent[]; loadPart: PartLoader };

export type RecordingSource = {
  pages: () => AsyncIterable<TraceBatch>;
  loadPart: PartLoader;
};

export async function openRecording(source: RecordingSource): Promise<Recording> {
  const batches: TraceBatch[] = [];
  for await (const batch of source.pages()) batches.push(withoutPictures(batch));
  return { events: mergeBatches(withoutRepeatedMarks(batches)), loadPart: source.loadPart };
}
