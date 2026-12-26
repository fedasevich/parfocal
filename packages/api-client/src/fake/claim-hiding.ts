import { getResponse, HttpResponse, http, type RequestHandler } from "msw";

export const fakeStyleKey = "fake-decision-style";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const noClass = 255;
const headStart = 8;

const styleAsked = () => globalThis.sessionStorage?.getItem(fakeStyleKey) ?? null;

const blankKeys = new Set([
  "score",
  "probabilities",
  "other_class",
  "ai_class_id",
  "ai_score",
  "class_index",
]);

const nothingTold: Record<string, Json> = {
  class_counts: [],
  ai_vs_reviewed: { dice: null, cells_agree_percent: null, objects: [] },
  reviewers: { user_ids: [], kappa: null, objects: [] },
};

const countsClasses = (value: Json) =>
  Array.isArray(value) &&
  value.some((item) => item !== null && typeof item === "object" && "object_count" in item);

export function withoutTheClaim(node: Json): Json {
  if (Array.isArray(node)) return node.map(withoutTheClaim);
  if (node === null || typeof node !== "object") return node;
  const picked = node["answer"] === "class";
  return Object.fromEntries(
    Object.entries(node).map(([key, value]): [string, Json] => {
      if (blankKeys.has(key)) return [key, null];
      if (key in nothingTold && "score_bins" in node) return [key, nothingTold[key] ?? null];
      if (key === "score_bins" && Array.isArray(value)) return [key, value.map(() => 0)];
      if (key === "class_name" && "object" in node) return [key, "change" in node ? null : ""];
      if (key === "value" && (value === "agree" || value === "disagree")) return [key, null];
      if (key === "reasons" && picked) return [key, []];
      if (key === "classes" && countsClasses(value)) return [key, []];
      return [key, withoutTheClaim(value)];
    }),
  );
}

async function inflated(body: ArrayBuffer): Promise<Uint8Array> {
  const bytes = new Uint8Array(body);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([body]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

type Head = {
  fields: { name: string; offset: number; length: number }[];
  chunks?: { class_counts?: number[]; unclassified?: number; unsure?: number; count?: number }[];
};

export async function withoutClassBytes(body: ArrayBuffer): Promise<Uint8Array<ArrayBuffer>> {
  const source = await inflated(body);
  const length = new DataView(source.buffer, source.byteOffset).getUint32(4, true);
  const read = new TextDecoder().decode(source.subarray(headStart, headStart + length));
  const head = JSON.parse(read) as Head;
  const data = source.slice(headStart + length);
  for (const { name, offset, length: count } of head.fields) {
    if (name === "class" || name === "alt_class") data.fill(noClass, offset, offset + count);
    if (name === "score" || name === "flags" || name === "probs") {
      data.fill(0, offset, offset + count);
    }
  }
  const told = {
    ...head,
    ...(head.chunks
      ? {
          chunks: head.chunks.map((entry) => ({
            ...entry,
            class_counts: entry.class_counts?.map(() => 0) ?? [],
            unclassified: entry.count ?? 0,
            unsure: 0,
          })),
        }
      : {}),
    classes_hidden: true,
    scores_hidden: true,
  };
  const text = new TextEncoder().encode(JSON.stringify(told));
  const padded = text.length + ((8 - ((text.length + headStart) % 8)) % 8);
  const out = new Uint8Array(headStart + padded + data.length).fill(0x20);
  out.set(source.subarray(0, 4));
  new DataView(out.buffer).setUint32(4, padded, true);
  out.set(text, headStart);
  out.set(data, headStart + padded);
  return out;
}

export function hidingTheClaim(handlers: RequestHandler[]): RequestHandler[] {
  const opened = new Set<string>();
  return [
    http.all("*/api/*", async ({ request }) => {
      const style = styleAsked();
      if (style === null) return undefined;
      const response = await getResponse(handlers, request.clone());
      if (response === undefined || !response.ok) return response;
      const path = new URL(request.url).pathname;
      const slide = /\/slides\/([^/]+)/.exec(path)?.[1];
      if (slide !== undefined && path.endsWith("/submit")) opened.add(slide);
      const submitted = slide === undefined ? opened.size > 0 : opened.has(slide);
      const kind = response.headers.get("content-type") ?? "";
      if (!submitted && /cell-(chunk|summary)/.test(kind)) {
        return new HttpResponse(await withoutClassBytes(await response.arrayBuffer()), {
          headers: { "Content-Type": kind, "Cache-Control": "no-store" },
        });
      }
      if (!kind.includes("json")) return response;
      const read = (await response.json()) as Json;
      const told = submitted ? read : withoutTheClaim(read);
      if (told === null || typeof told !== "object" || Array.isArray(told)) {
        return HttpResponse.json(told, { status: response.status });
      }
      const isTask = /\/review-tasks\/[^/]+$/.test(path);
      const isObjects = /\/slides\/[^/]+\/objects$/.test(path);
      return HttpResponse.json(
        {
          ...told,
          ...(isTask ? { decision: { style } } : {}),
          ...(isObjects ? { claim_hidden: !submitted } : {}),
        },
        { status: response.status },
      );
    }),
    ...handlers,
  ];
}
