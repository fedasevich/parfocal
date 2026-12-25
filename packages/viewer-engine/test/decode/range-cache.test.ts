import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createRangeCache,
  defaultCachedBlocks,
  defaultRangeBlockSize,
  rangeCacheFor,
} from "../../src/index.ts";

const blockSize = 16;
const url = "https://slides.example/slide.tiff";

function fileOf(size: number): Uint8Array {
  return Uint8Array.from({ length: size }, (_, index) => index % 251);
}

interface Seen {
  readonly range: string | null;
  readonly signal: AbortSignal | null;
}

function fakeServer(
  file: Uint8Array,
  options: { gate?: Promise<void>; restricted?: readonly (readonly [number, number])[] } = {},
) {
  const seen: Seen[] = [];
  const fetch = async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const range = new Headers(init?.headers).get("range");
    seen.push({ range, signal: init?.signal ?? null });
    await options.gate;
    if (range === null) return new Response(file.slice(), { status: 200 });
    const match = /^bytes=(\d+)-(\d+)$/.exec(range);
    if (match === null) return new Response(null, { status: 400 });
    const start = Number(match[1]);
    const stop = Math.min(Number(match[2]) + 1, file.length);
    const closed = options.restricted ?? [];
    if (closed.some(([from, to]) => start < to && from < stop)) {
      return new Response(null, { status: 403 });
    }
    if (start >= file.length) {
      return new Response(null, {
        status: 416,
        headers: { "content-range": `bytes */${file.length}` },
      });
    }
    const end = Math.min(Number(match[2]), file.length - 1);
    return new Response(file.slice(start, end + 1), {
      status: 206,
      headers: { "content-range": `bytes ${start}-${end}/${file.length}` },
    });
  };
  return { fetch, seen };
}

describe("the shared range cache", () => {
  it("fetches contiguous missing blocks in one request and serves repeats from memory", async () => {
    const file = fileOf(100);
    const server = fakeServer(file);
    const cache = createRangeCache({ blockSize, fetch: server.fetch });
    const first = await cache.get(url, "bytes=5-40");
    assert.equal(first.status, 206);
    assert.deepEqual(first.bytes, file.slice(5, 41));
    assert.equal(first.contentRange, "bytes 5-40/100");
    assert.deepEqual(
      server.seen.map(({ range }) => range),
      ["bytes=0-47"],
    );
    const again = await cache.get(url, "bytes=17-30");
    assert.deepEqual(again.bytes, file.slice(17, 31));
    assert.equal(server.seen.length, 1);
    await cache.get(url, "bytes=30-70");
    assert.deepEqual(
      server.seen.map(({ range }) => range),
      ["bytes=0-47", "bytes=48-79"],
    );
    assert.deepEqual(cache.stats(), {
      fetches: 2,
      bytes: 80,
      blockHits: 3,
      blockJoins: 0,
      cachedBlocks: 5,
    });
  });

  it("shares one download between workers asking for the same block at once", async () => {
    let open = () => {};
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const file = fileOf(64);
    const server = fakeServer(file, { gate });
    const cache = createRangeCache({ blockSize, fetch: server.fetch });
    const replies = Promise.all([
      cache.get(url, "bytes=0-9"),
      cache.get(url, "bytes=4-15"),
      cache.get(url, "bytes=8-12"),
    ]);
    open();
    const [a, b, c] = await replies;
    assert.equal(server.seen.length, 1);
    assert.deepEqual(a.bytes, file.slice(0, 10));
    assert.deepEqual(b.bytes, file.slice(4, 16));
    assert.deepEqual(c.bytes, file.slice(8, 13));
    assert.equal(cache.stats().blockJoins, 2);
  });

  it("never hands the network an abort signal, so a finished download always lands in the cache", async () => {
    const file = fileOf(64);
    const server = fakeServer(file);
    const cache = createRangeCache({ blockSize, fetch: server.fetch });
    await cache.get(url, "bytes=0-31");
    assert.deepEqual(
      server.seen.map(({ signal }) => signal),
      [null],
    );
    await cache.get(url, "bytes=0-31");
    assert.equal(server.seen.length, 1);
  });

  it("clips a range at the end of the file and answers 416 past it", async () => {
    const file = fileOf(40);
    const server = fakeServer(file);
    const cache = createRangeCache({ blockSize, fetch: server.fetch });
    const tail = await cache.get(url, "bytes=30-63");
    assert.equal(tail.status, 206);
    assert.deepEqual(tail.bytes, file.slice(30));
    assert.equal(tail.contentRange, "bytes 30-39/40");
    const past = await cache.get(url, "bytes=50-60");
    assert.equal(past.status, 416);
    assert.equal(past.contentRange, "bytes */40");
    assert.equal(server.seen.length, 1);
  });

  it("refuses a reply shorter than the range asked for and caches nothing of it", async () => {
    const file = fileOf(100);
    let short = true;
    const seen: (string | null)[] = [];
    const fetch = (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const range = new Headers(init?.headers).get("range");
      seen.push(range);
      const match = /^bytes=(\d+)-(\d+)$/.exec(range ?? "");
      const start = Number(match?.[1]);
      const end = Math.min(Number(match?.[2]), file.length - 1);
      const body = file.slice(start, short ? start + (end + 1 - start) / 2 : end + 1);
      return Promise.resolve(
        new Response(body, {
          status: 206,
          headers: { "content-range": `bytes ${start}-${end}/${file.length}` },
        }),
      );
    };
    const cache = createRangeCache({ blockSize, fetch });
    await assert.rejects(cache.get(url, "bytes=0-31"), /16 of the 32 bytes asked for/);
    short = false;
    const whole = await cache.get(url, "bytes=0-31");
    assert.deepEqual(whole.bytes, file.slice(0, 32));
    assert.deepEqual(seen, ["bytes=0-31", "bytes=0-31"]);
  });

  it("answers a range longer than it can hold straight from the network", async () => {
    const file = fileOf(40);
    const server = fakeServer(file);
    const cache = createRangeCache({ blockSize, maxBlocks: 4, fetch: server.fetch });
    const range = `bytes=10-${2 ** 44}`;
    const reply = await cache.get(url, range);
    assert.equal(reply.status, 206);
    assert.deepEqual(reply.bytes, file.slice(10));
    assert.deepEqual(
      server.seen.map((request) => request.range),
      [range],
    );
    assert.equal(cache.stats().cachedBlocks, 0);
    const held = await cache.get(url, "bytes=0-39");
    assert.deepEqual(held.bytes, file);
    assert.equal(cache.stats().cachedBlocks, 3);
  });

  it("evicts the least recently used block beyond its limit", async () => {
    const file = fileOf(64);
    const server = fakeServer(file);
    const cache = createRangeCache({ blockSize, maxBlocks: 2, fetch: server.fetch });
    await cache.get(url, "bytes=0-0");
    await cache.get(url, "bytes=16-16");
    await cache.get(url, "bytes=0-0");
    await cache.get(url, "bytes=32-32");
    await cache.get(url, "bytes=0-0");
    await cache.get(url, "bytes=16-16");
    assert.deepEqual(
      server.seen.map(({ range }) => range),
      ["bytes=0-15", "bytes=16-31", "bytes=32-47", "bytes=16-31"],
    );
  });

  it("passes a whole-object request through with its status, sharing it while in flight", async () => {
    const file = fileOf(20);
    const server = fakeServer(file);
    const cache = createRangeCache({ blockSize, fetch: server.fetch });
    const [a, b] = await Promise.all([cache.get(url, null), cache.get(url, null)]);
    assert.equal(a.status, 200);
    assert.deepEqual(a.bytes, file);
    assert.deepEqual(b.bytes, file);
    assert.notEqual(a.bytes.buffer, b.bytes.buffer);
    assert.equal(server.seen.length, 1);
  });

  it("stops reading when a server ignores the range and sends the whole slide", async () => {
    let sent = 0;
    let stopped = false;
    const whole = (() =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>(
            {
              pull(controller) {
                sent += blockSize;
                controller.enqueue(new Uint8Array(blockSize));
                if (sent >= blockSize * 1000) controller.close();
              },
              cancel() {
                stopped = true;
              },
            },
            { highWaterMark: 0 },
          ),
          { status: 200 },
        ),
      )) as typeof globalThis.fetch;
    const cache = createRangeCache({ blockSize, fetch: whole });
    await assert.rejects(cache.get(url, "bytes=0-10"), /status 200/);
    assert.equal(sent, 0);
    assert.ok(stopped);
    stopped = false;
    const exact = createRangeCache({ blockSize, fetch: whole, restricted: { [url]: [[0, 20]] } });
    await assert.rejects(exact.get(url, "bytes=0-10"), /status 200/);
    assert.equal(sent, 0);
    assert.ok(stopped);
  });

  it("closes the answer when a server refuses or sends another range", async () => {
    for (const [status, start] of [
      [403, 0],
      [416, 0],
      [206, 32],
    ] as const) {
      let stopped = false;
      const answer = (() =>
        Promise.resolve(
          new Response(
            new ReadableStream<Uint8Array>(
              {
                cancel() {
                  stopped = true;
                },
              },
              { highWaterMark: 0 },
            ),
            { status, headers: { "content-range": `bytes ${start}-${start + 15}/160` } },
          ),
        )) as typeof globalThis.fetch;
      const cache = createRangeCache({ blockSize, fetch: answer });
      void cache.get(url, "bytes=0-10").catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 5));
      assert.ok(stopped, `status ${status}`);
    }
  });

  it("asks for the exact range when a block would reach into bytes the edge refuses", async () => {
    const file = fileOf(100);
    const server = fakeServer(file, { restricted: [[40, 60]] });
    const cache = createRangeCache({ blockSize, fetch: server.fetch });
    const before = await cache.get(url, "bytes=33-39");
    assert.equal(before.status, 206);
    assert.deepEqual(before.bytes, file.slice(33, 40));
    const after = await cache.get(url, "bytes=60-70");
    assert.deepEqual(after.bytes, file.slice(60, 71));
    const again = await cache.get(url, "bytes=34-38");
    assert.deepEqual(again.bytes, file.slice(34, 39));
    const label = await cache.get(url, "bytes=45-50");
    assert.equal(label.status, 403);
    assert.deepEqual(
      server.seen.map(({ range }) => range),
      ["bytes=32-47", "bytes=33-39", "bytes=48-79", "bytes=60-70", "bytes=34-38", "bytes=45-50"],
    );
  });

  it("reads blocks around the ranges it was told the edge refuses, never asking for one", async () => {
    const file = fileOf(100);
    const closed = [[40, 60]] as const;
    const server = fakeServer(file, { restricted: closed });
    const cache = createRangeCache({
      blockSize,
      fetch: server.fetch,
      restricted: { [url]: closed },
    });
    const before = await cache.get(url, "bytes=33-39");
    assert.deepEqual(before.bytes, file.slice(33, 40));
    const after = await cache.get(url, "bytes=60-70");
    assert.deepEqual(after.bytes, file.slice(60, 71));
    const again = await cache.get(url, "bytes=34-38");
    assert.deepEqual(again.bytes, file.slice(34, 39));
    assert.deepEqual(
      server.seen.map(({ range }) => range),
      ["bytes=32-39", "bytes=60-79"],
    );
    const label = await cache.get(url, "bytes=45-50");
    assert.equal(label.status, 403);
  });

  it("skips a refused tail and clips the run at the end of the file", async () => {
    const file = fileOf(100);
    const closed = [[90, 100]] as const;
    const server = fakeServer(file, { restricted: closed });
    const cache = rangeCacheFor({ url, fetch: server.fetch, restricted: closed }, { blockSize });
    const near = await cache.get(url, "bytes=82-89");
    assert.equal(near.status, 206);
    assert.deepEqual(near.bytes, file.slice(82, 90));
    assert.equal(near.contentRange, "bytes 82-89/100");
    assert.deepEqual(
      server.seen.map(({ range }) => range),
      ["bytes=80-89"],
    );
  });

  it("splits one run into the allowed gaps and fetches them together", async () => {
    const file = fileOf(100);
    const closed = [
      [20, 24],
      [50, 52],
    ] as const;
    const server = fakeServer(file, { restricted: closed });
    const cache = rangeCacheFor({ url, fetch: server.fetch, restricted: closed }, { blockSize });
    const first = await cache.get(url, "bytes=10-19");
    const second = await cache.get(url, "bytes=24-49");
    const third = await cache.get(url, "bytes=52-63");
    assert.deepEqual(first.bytes, file.slice(10, 20));
    assert.deepEqual(second.bytes, file.slice(24, 50));
    assert.deepEqual(third.bytes, file.slice(52, 64));
    assert.deepEqual(
      server.seen.map(({ range }) => range),
      ["bytes=0-19", "bytes=24-31", "bytes=32-49", "bytes=52-63"],
    );
  });

  it("reads a slide in 256 KiB blocks by default and keeps 100 MiB of them", async () => {
    const size = 3 * 1024 * 1024;
    const seen: string[] = [];
    const fetch = (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const range = new Headers(init?.headers).get("range") ?? "";
      seen.push(range);
      const [, from = "0", to = "0"] = /^bytes=(\d+)-(\d+)$/.exec(range) ?? [];
      const start = Number(from);
      const end = Math.min(Number(to), size - 1);
      return Promise.resolve(
        new Response(new Uint8Array(end - start + 1), {
          status: 206,
          headers: { "content-range": `bytes ${start}-${end}/${size}` },
        }),
      );
    };
    const cache = createRangeCache({ fetch });
    const tile = await cache.get(url, "bytes=300000-340000");
    assert.equal(tile.bytes.byteLength, 40001);
    await cache.get(url, "bytes=1000000-1000100");
    await cache.get(url, "bytes=262144-262200");
    assert.deepEqual(seen, ["bytes=262144-524287", "bytes=786432-1048575"]);
    assert.equal(defaultRangeBlockSize, 256 * 1024);
    assert.equal(defaultCachedBlocks * defaultRangeBlockSize, 100 * 1024 * 1024);
  });

  it("reads whole opening groups until the slide is open, then only the blocks asked for", async () => {
    const file = fileOf(200);
    const server = fakeServer(file);
    const cache = createRangeCache({
      blockSize,
      openingReadSize: 4 * blockSize,
      fetch: server.fetch,
    });
    const header = await cache.get(url, "bytes=0-7");
    assert.deepEqual([...header.bytes], [...file.slice(0, 8)]);
    const directory = await cache.get(url, "bytes=50-60");
    assert.deepEqual([...directory.bytes], [...file.slice(50, 61)]);
    assert.deepEqual(
      server.seen.map((entry) => entry.range),
      ["bytes=0-63"],
    );
    const later = await cache.get(url, "bytes=70-75");
    assert.deepEqual([...later.bytes], [...file.slice(70, 76)]);
    assert.deepEqual(
      server.seen.map((entry) => entry.range),
      ["bytes=0-63", "bytes=64-127"],
    );
    cache.opened();
    const tile = await cache.get(url, "bytes=130-135");
    assert.deepEqual([...tile.bytes], [...file.slice(130, 136)]);
    assert.deepEqual(server.seen.at(-1)?.range, "bytes=128-143");
    assert.equal(server.seen.length, 3);
  });

  it("stops an opening group at the end of a file of known size", async () => {
    const file = fileOf(100);
    const server = fakeServer(file);
    const cache = createRangeCache({
      blockSize,
      openingReadSize: 4 * blockSize,
      fetch: server.fetch,
    });
    await cache.get(url, "bytes=0-3");
    const tail = await cache.get(url, "bytes=70-75");
    assert.deepEqual([...tail.bytes], [...file.slice(70, 76)]);
    assert.deepEqual(
      server.seen.map((entry) => entry.range),
      ["bytes=0-63", "bytes=64-111"],
    );
  });
});
