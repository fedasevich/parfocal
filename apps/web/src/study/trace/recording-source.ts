import { getStudyTrace, type StudyTrace } from "@parfocal/api-client";
import { okData } from "../../screens/placeholder.tsx";
import { gunzipBase64 } from "../study-upload.ts";
import type { RecordingSource } from "./open-recording.ts";
import type { TraceEvent } from "./trace-model.ts";
import { readStoredBatch, storedIndexes } from "./trace-store.ts";

const eventsOf = async (encoded: string) => (await gunzipBase64(encoded)) as TraceEvent[];

export const uploadedRecording = (sessionKey: string): RecordingSource => ({
  pages: async function* () {
    let from: number | null = 0;
    while (from !== null) {
      const page: StudyTrace | undefined = okData(
        await getStudyTrace(sessionKey, { from, pictures: false }),
      );
      if (page === undefined) throw new Error("The recording did not load");
      for (const part of page.parts)
        yield { sessionId: sessionKey, index: part.seq, events: await eventsOf(part.events_gz) };
      from = page.next;
    }
  },
  loadPart: async (part) => {
    const page = okData(await getStudyTrace(sessionKey, { from: part, limit: 1 }));
    const found = page?.parts.find((entry) => entry.seq === part);
    return found === undefined ? undefined : eventsOf(found.events_gz);
  },
});

export const storedRecording = (sessionId: string): RecordingSource => ({
  pages: async function* () {
    const pictureParts = new Set<number>();
    for (const index of (await storedIndexes(sessionId)).toReversed()) {
      if (pictureParts.has(index)) continue;
      const batch = await readStoredBatch(sessionId, index);
      if (batch === undefined || batch.pictures === true) continue;
      for (const event of batch.events) if (event.k === "picture") pictureParts.add(event.part);
      yield batch;
    }
  },
  loadPart: async (part) => (await readStoredBatch(sessionId, part))?.events,
});
