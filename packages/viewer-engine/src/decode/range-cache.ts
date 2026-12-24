import type { OpenRequest, RestrictedRange } from "../pixel-source/types.ts";
import { absoluteUrl } from "../pixel-source/url.ts";

export const defaultRangeBlockSize = 256 * 1024;

export const defaultOpeningReadSize = 1024 * 1024;

export const defaultCachedBytes = 100 * 1024 * 1024;

export const defaultCachedBlocks = defaultCachedBytes / defaultRangeBlockSize;

export interface RangeReply {
  readonly status: number;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly contentRange: string | null;
}

export interface RangeCacheStats {
  readonly fetches: number;
  readonly bytes: number;
  readonly blockHits: number;
  readonly blockJoins: number;
  readonly cachedBlocks: number;
}

export type { RestrictedRange };

export interface RangeCacheOptions {
  readonly blockSize?: number;
  readonly maxBlocks?: number;
  readonly openingReadSize?: number;
  readonly fetch?: typeof globalThis.fetch;
  readonly restricted?: Readonly<Record<string, readonly RestrictedRange[]>>;
}

export interface RangeCache {
  get(url: string, range: string | null): Promise<RangeReply>;
  stats(): RangeCacheStats;
  opened(): void;
  clear(): void;
}

interface Block {
  readonly bytes: Uint8Array<ArrayBuffer>;
}

const byteRange = /^bytes=(\d+)-(\d+)$/;

const totalOf = (contentRange: string | null): number | null => {
  const match = /\/(\d+)$/.exec(contentRange ?? "");
  return match ? Number(match[1]) : null;
};

const startOf = (contentRange: string | null): number | null => {
  const match = /^bytes (\d+)-/.exec(contentRange ?? "");
  return match ? Number(match[1]) : null;
};

class RefusedBlocksError extends Error {
  constructor() {
    super("The server refused a whole block run");
    this.name = "RefusedBlocksError";
  }
}

const normalUrl = (url: string): string => {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
};

const overlaps = (ranges: readonly RestrictedRange[], start: number, endExclusive: number) =>
  ranges.some(([from, to]) => start < to && from < endExclusive);

function allowedSegments(
  ranges: readonly RestrictedRange[],
  start: number,
  endExclusive: number,
): (readonly [number, number])[] {
  const segments: (readonly [number, number])[] = [];
  let from = start;
  const sorted = ranges
    .filter(([low, high]) => low < endExclusive && start < high)
    .sort(([a], [b]) => a - b);
  for (const [low, high] of sorted) {
    if (low > from) segments.push([from, low]);
    from = Math.max(from, high);
  }
  if (from < endExclusive) segments.push([from, endExclusive]);
  return segments;
}

export function createRangeCache(options: RangeCacheOptions = {}): RangeCache {
  const blockSize = options.blockSize ?? defaultRangeBlockSize;
  const maxBlocks = options.maxBlocks ?? Math.max(1, Math.floor(defaultCachedBytes / blockSize));
  const network = options.fetch ?? globalThis.fetch.bind(globalThis);
  const blocks = new Map<string, Block>();
  const pending = new Map<string, Promise<Block>>();
  const plain = new Map<string, Promise<RangeReply>>();
  const totals = new Map<string, number>();
  const refused = new Set<string>();
  const counts = { fetches: 0, bytes: 0, blockHits: 0, blockJoins: 0 };
  let openingGroup = Math.max(1, Math.floor((options.openingReadSize ?? blockSize) / blockSize));

  const blockKey = (url: string, index: number) => `${index}@${url}`;

  const remember = (key: string, block: Block) => {
    blocks.delete(key);
    blocks.set(key, block);
    while (blocks.size > maxBlocks) {
      const oldest = blocks.keys().next();
      if (oldest.done) break;
      blocks.delete(oldest.value);
    }
  };

  const ask = (url: string, headers: HeadersInit): Promise<Response> => {
    counts.fetches++;
    return network(url, { headers });
  };

  const bodyOf = async (response: Response): Promise<Uint8Array<ArrayBuffer>> => {
    const bytes = new Uint8Array(await response.arrayBuffer());
    counts.bytes += bytes.byteLength;
    return bytes;
  };

  const restrictedOf = new Map(
    Object.entries(options.restricted ?? {}).map(([url, ranges]) => [normalUrl(url), ranges]),
  );
  const closedRanges = (url: string): readonly RestrictedRange[] =>
    restrictedOf.size === 0 ? [] : (restrictedOf.get(normalUrl(url)) ?? []);

  const fetchSegment = async (
    url: string,
    first: number,
    last: number,
    from: number,
    to: number,
  ): Promise<Uint8Array<ArrayBuffer> | null> => {
    const response = await ask(url, { Range: `bytes=${from}-${to - 1}` });
    if (response.status !== 206) void response.body?.cancel().catch(() => undefined);
    const contentRange = response.headers.get("content-range");
    const total = totalOf(contentRange);
    if (total !== null) totals.set(url, total);
    if (response.status === 416) return null;
    if (response.status === 403) {
      for (let index = first; index <= last; index++) refused.add(blockKey(url, index));
      throw new RefusedBlocksError();
    }
    if (response.status !== 206 || startOf(contentRange) !== from) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error(`The server answered a range request with status ${response.status}`);
    }
    const bytes = await bodyOf(response);
    const expected = total === null ? to - from : Math.min(to - from, total - from);
    if (total !== null && bytes.byteLength < expected) {
      throw new Error(`The server answered ${bytes.byteLength} of the ${expected} bytes asked for`);
    }
    return bytes;
  };

  const fetchAround = async (
    url: string,
    first: number,
    last: number,
    segments: readonly (readonly [number, number])[],
  ): Promise<Uint8Array<ArrayBuffer>> => {
    const origin = first * blockSize;
    const asked = (last + 1 - first) * blockSize;
    const parts = await Promise.all(
      segments.map(([from, to]) => fetchSegment(url, first, last, from, to)),
    );
    const total = totals.get(url);
    const length = total === undefined ? 0 : Math.max(0, Math.min(asked, total - origin));
    const bytes = new Uint8Array(length);
    parts.forEach((part, at) => {
      const offset = (segments[at]?.[0] ?? origin) - origin;
      if (part !== null && offset < length) {
        bytes.set(part.subarray(0, length - offset), offset);
      }
    });
    return bytes;
  };

  const fetchRun = (url: string, first: number, last: number): Promise<Block>[] => {
    const runStart = first * blockSize;
    const runEnd = (last + 1) * blockSize;
    const closed = closedRanges(url);
    const run = overlaps(closed, runStart, runEnd)
      ? fetchAround(url, first, last, allowedSegments(closed, runStart, runEnd))
      : fetchSegment(url, first, last, runStart, runEnd).then(
          (bytes) => bytes ?? new Uint8Array(0),
        );
    const promises: Promise<Block>[] = [];
    for (let index = first; index <= last; index++) {
      const key = blockKey(url, index);
      const offset = (index - first) * blockSize;
      const block = run.then((bytes) => {
        const own = { bytes: bytes.slice(offset, offset + blockSize) };
        remember(key, own);
        return own;
      });
      pending.set(key, block);
      void block
        .finally(() => {
          if (pending.get(key) === block) pending.delete(key);
        })
        .catch(() => undefined);
      promises.push(block);
    }
    return promises;
  };

  const blockAt = (url: string, index: number): Promise<Block> | Block | undefined => {
    const key = blockKey(url, index);
    const cached = blocks.get(key);
    if (cached) {
      blocks.delete(key);
      blocks.set(key, cached);
      counts.blockHits++;
      return cached;
    }
    const inFlight = pending.get(key);
    if (inFlight) counts.blockJoins++;
    return inFlight;
  };

  const unsatisfiable = (total: number): RangeReply => ({
    status: 416,
    bytes: new Uint8Array(0),
    contentRange: `bytes */${total}`,
  });

  const passThrough = (url: string, range: string | null): Promise<RangeReply> => {
    const key = `${range ?? ""}@${url}`;
    const known = plain.get(key);
    if (known) return known;
    const reply = (async () => {
      const response = await ask(url, range === null ? {} : { Range: range });
      if (range !== null && response.status === 200) {
        void response.body?.cancel().catch(() => undefined);
        throw new Error("The server answered a range request with status 200");
      }
      return {
        status: response.status,
        bytes: await bodyOf(response),
        contentRange: response.headers.get("content-range"),
      };
    })();
    plain.set(key, reply);
    void reply
      .finally(() => {
        plain.delete(key);
      })
      .catch(() => undefined);
    return reply;
  };

  const uncached = async (url: string, range: string | null): Promise<RangeReply> => {
    const reply = await passThrough(url, range);
    return { ...reply, bytes: reply.bytes.slice() };
  };

  const ranged = async (url: string, start: number, end: number): Promise<RangeReply> => {
    const known = totals.get(url);
    if (known !== undefined && start >= known) return unsatisfiable(known);
    const first = Math.floor(start / blockSize);
    const last = Math.floor((known === undefined ? end : Math.min(end, known - 1)) / blockSize);
    const exact = `bytes=${start}-${end}`;
    if (last - first >= maxBlocks) return uncached(url, exact);
    if (overlaps(closedRanges(url), start, end + 1)) return uncached(url, exact);
    for (let index = first; index <= last; index++) {
      if (refused.has(blockKey(url, index))) return uncached(url, exact);
    }
    if (openingGroup > 1) readAround(url, first, last, known);
    try {
      return await fromBlocks(url, start, end, first, last);
    } catch (error) {
      if (error instanceof RefusedBlocksError) return uncached(url, exact);
      throw error;
    }
  };

  const readAround = (url: string, first: number, last: number, known: number | undefined) => {
    const from = Math.floor(first / openingGroup) * openingGroup;
    const lastBlock =
      known === undefined ? Number.POSITIVE_INFINITY : Math.floor((known - 1) / blockSize);
    const to = Math.min(Math.ceil((last + 1) / openingGroup) * openingGroup - 1, lastBlock);
    if (overlaps(closedRanges(url), from * blockSize, (to + 1) * blockSize)) return;
    for (let index = from; index <= to; index++) {
      if (refused.has(blockKey(url, index))) return;
    }
    let missingFrom: number | null = null;
    for (let index = from; index <= to + 1; index++) {
      const held =
        index <= to && (blocks.has(blockKey(url, index)) || pending.has(blockKey(url, index)));
      if (index <= to && !held) {
        missingFrom ??= index;
        continue;
      }
      if (missingFrom !== null) void Promise.allSettled(fetchRun(url, missingFrom, index - 1));
      missingFrom = null;
    }
  };

  const fromBlocks = async (
    url: string,
    start: number,
    end: number,
    first: number,
    last: number,
  ): Promise<RangeReply> => {
    const parts: (Promise<Block> | Block)[] = [];
    let missingFrom: number | null = null;
    const flush = (until: number) => {
      if (missingFrom === null) return;
      parts.push(...fetchRun(url, missingFrom, until));
      missingFrom = null;
    };
    for (let index = first; index <= last; index++) {
      const found = blockAt(url, index);
      if (found === undefined) {
        missingFrom ??= index;
        continue;
      }
      flush(index - 1);
      parts.push(found);
    }
    flush(last);
    const resolved = await Promise.all(parts.map((part) => Promise.resolve(part)));
    const total = totals.get(url) ?? null;
    if (total !== null && start >= total) return unsatisfiable(total);
    const stop = Math.min(end + 1, total ?? end + 1);
    const bytes = new Uint8Array(Math.max(0, stop - start));
    resolved.forEach((part, at) => {
      const blockStart = (first + at) * blockSize;
      const from = Math.max(start, blockStart);
      const to = Math.min(stop, blockStart + part.bytes.byteLength);
      if (to > from)
        bytes.set(part.bytes.subarray(from - blockStart, to - blockStart), from - start);
    });
    return {
      status: 206,
      bytes,
      contentRange: `bytes ${start}-${start + bytes.byteLength - 1}/${total ?? "*"}`,
    };
  };

  return {
    async get(url, range) {
      const match = byteRange.exec(range ?? "");
      if (match === null) return uncached(url, range);
      const start = Number(match[1]);
      const end = Number(match[2]);
      return end < start ? uncached(url, range) : ranged(url, start, end);
    },
    stats() {
      return { ...counts, cachedBlocks: blocks.size };
    },
    opened() {
      openingGroup = 1;
    },
    clear() {
      blocks.clear();
    },
  };
}

export function rangeCacheFor(
  request: Pick<OpenRequest, "url" | "baseUrl" | "fetch" | "restricted">,
  options: Omit<RangeCacheOptions, "fetch" | "restricted"> = {},
): RangeCache {
  const restricted =
    request.restricted === undefined || request.restricted.length === 0
      ? {}
      : { restricted: { [absoluteUrl(request.url, request.baseUrl).href]: request.restricted } };
  return createRangeCache({
    ...options,
    ...(request.fetch === undefined ? {} : { fetch: request.fetch }),
    ...restricted,
  });
}
