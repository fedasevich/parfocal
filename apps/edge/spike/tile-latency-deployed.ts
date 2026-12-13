import { readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:http2";
import { parseArgs } from "node:util";

type Protocol = "h1" | "h2";
type Phase = "floor" | "cold" | "warm";
type Sample = {
  protocol: Protocol;
  phase: Phase;
  totalMs: number;
  r2Ms: number | null;
  cacheMs: number | null;
  outcome: string;
  colo: string;
  status: number;
  bytes: number;
};
type Reply = { status: number; headers: Record<string, string>; bytes: number };

const { values: options } = parseArgs({
  options: {
    origin: { type: "string", default: "https://app.parfocal.eu" },
    slide: { type: "string", default: "" },
    session: { type: "string", default: "" },
    raw: { type: "string", default: "" },
    cold: { type: "string", default: "60" },
    warmRanges: { type: "string", default: "20" },
    repeats: { type: "string", default: "5" },
    floor: { type: "string", default: "40" },
    rangeBytes: { type: "string", default: "25000" },
    seed: { type: "string", default: "11" },
    protocols: { type: "string", default: "h1,h2" },
  },
});
const origin = options.origin;
const RANGE_BYTES = Number(options.rangeBytes);
const COLD = Number(options.cold);
const WARM_RANGES = Number(options.warmRanges);
const REPEATS = Number(options.repeats);
const FLOOR = Number(options.floor);
if (options.session === "" || options.slide === "") {
  throw new Error("pass --session STORAGE_STATE_JSON and --slide ID");
}
const storage = JSON.parse(readFileSync(options.session, "utf8")) as {
  cookies: { name: string; value: string; domain: string }[];
};
const host = new URL(origin).hostname;
const apiHeaders = {
  Cookie: storage.cookies
    .filter((cookie) => host.endsWith(cookie.domain.replace(/^\./, "")))
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; "),
};

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function metric(timing: string, name: string): number | null {
  const match = new RegExp(`${name};dur=(\\d+(?:\\.\\d+)?)`).exec(timing);
  return match?.[1] === undefined ? null : Number(match[1]);
}

async function h1(path: string, headers: Record<string, string>): Promise<Reply> {
  const response = await fetch(`${origin}${path}`, { headers });
  const body = await response.arrayBuffer();
  return {
    status: response.status,
    headers: Object.fromEntries(response.headers),
    bytes: body.byteLength,
  };
}

const session = connect(origin);
await new Promise<void>((resolve, reject) => {
  session.once("connect", () => resolve());
  session.once("error", reject);
});

function h2(path: string, headers: Record<string, string>): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const stream = session.request({ ":path": path, ...headers });
    let bytes = 0;
    let status = 0;
    let replied: Record<string, string> = {};
    stream.on("response", (head) => {
      status = Number(head[":status"]);
      replied = Object.fromEntries(
        Object.entries(head).map(([name, value]) => [name, String(value)]),
      );
    });
    stream.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
    });
    stream.on("end", () => resolve({ status, headers: replied, bytes }));
    stream.on("error", reject);
    stream.end();
  });
}

const send = { h1, h2 } as const;

async function measure(
  protocol: Protocol,
  phase: Phase,
  path: string,
  headers: Record<string, string>,
  expected: number | null,
): Promise<Sample> {
  const started = performance.now();
  const reply = await send[protocol](path, headers);
  const totalMs = performance.now() - started;
  if (expected !== null && (reply.status !== 206 || reply.bytes !== expected)) {
    throw new Error(`${phase} ${protocol} answered ${reply.status} with ${reply.bytes} bytes`);
  }
  const timing = reply.headers["server-timing"] ?? "";
  return {
    protocol,
    phase,
    totalMs,
    r2Ms: metric(timing, "r2"),
    cacheMs: metric(timing, "cache"),
    outcome: /cache;desc=([\w-]+)/.exec(timing)?.[1] ?? "none",
    colo: reply.headers["cf-ray"]?.split("-")[1] ?? "",
    status: reply.status,
    bytes: reply.bytes,
  };
}

const access = await fetch(`${origin}/api/slides/${options.slide}/tile-access`, {
  headers: apiHeaders,
});
if (access.status !== 200) {
  throw new Error(`tile-access answered ${access.status}`);
}
const accessBody = await access.json<{ token: string; base_path: string; original: string }>();
const path = accessBody.base_path + accessBody.original;
const auth = { authorization: `Bearer ${accessBody.token}` };
const head = await h1(path, { ...auth, range: "bytes=0-1023" });
const size = Number((head.headers["content-range"] ?? "").split("/")[1]);
if (!Number.isFinite(size) || size <= RANGE_BYTES) {
  throw new Error(`could not read the size, status ${head.status}`);
}

const next = random(Number(options.seed) + Date.now());
const samples: Sample[] = [];
for (const protocol of options.protocols.split(",") as Protocol[]) {
  for (let index = 0; index < FLOOR; index += 1) {
    samples.push(await measure(protocol, "floor", path, { range: "bytes=0-9" }, null));
  }
  const own: number[] = [];
  while (own.length < COLD) {
    const start = Math.floor(next() * (size - RANGE_BYTES));
    const range = { ...auth, range: `bytes=${start}-${start + RANGE_BYTES - 1}` };
    const sample = await measure(protocol, "cold", path, range, null);
    if (sample.status === 403) continue;
    if (sample.status !== 206 || sample.bytes !== RANGE_BYTES) {
      throw new Error(`cold ${protocol} answered ${sample.status} with ${sample.bytes} bytes`);
    }
    own.push(start);
    samples.push(sample);
  }
  for (let round = 0; round < REPEATS; round += 1) {
    for (const start of own.slice(0, WARM_RANGES)) {
      const range = { ...auth, range: `bytes=${start}-${start + RANGE_BYTES - 1}` };
      samples.push(await measure(protocol, "warm", path, range, RANGE_BYTES));
    }
  }
}
session.close();

function quantile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? Number.NaN;
}

const groups = new Map<string, Sample[]>();
for (const sample of samples) {
  const name = `${sample.protocol} ${sample.phase}`;
  groups.set(name, [...(groups.get(name) ?? []), sample]);
}
for (const [name, group] of groups) {
  const totals = group.map((sample) => sample.totalMs);
  const r2 = group.flatMap((sample) => (sample.r2Ms === null ? [] : [sample.r2Ms]));
  const cache = group.flatMap((sample) => (sample.cacheMs === null ? [] : [sample.cacheMs]));
  const count = (outcome: string) => group.filter((sample) => sample.outcome === outcome).length;
  console.log(
    [
      name.padEnd(9),
      `n=${group.length}`,
      `p50=${quantile(totals, 0.5).toFixed(1)}`,
      `p95=${quantile(totals, 0.95).toFixed(1)}`,
      `max=${Math.max(...totals).toFixed(1)}`,
      `r2p50=${r2.length > 0 ? quantile(r2, 0.5) : "-"}`,
      `cachep50=${cache.length > 0 ? quantile(cache, 0.5) : "-"}`,
      `hit=${count("hit")} miss=${count("miss")} other=${group.length - count("hit") - count("miss")}`,
      `status=${[...new Set(group.map((sample) => sample.status))].join("/")}`,
      `colo=${[...new Set(group.map((sample) => sample.colo))].join("/")}`,
    ].join(" "),
  );
}
if (options.raw !== "") {
  writeFileSync(options.raw, JSON.stringify({ origin, size, samples }));
}
