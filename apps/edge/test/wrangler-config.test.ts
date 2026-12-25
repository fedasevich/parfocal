import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { DATA_PATH_PREFIXES, HASHED_ASSET_CACHE, HASHED_ASSET_PREFIX } from "../src/index.ts";
import { LIMIT_BINDINGS } from "../src/rate-limits.ts";
import { HSTS, STATIC_HEADERS } from "../src/security-headers.ts";

type Bindings = {
  name: string;
  workers_dev: boolean;
  routes?: { pattern: string; custom_domain: boolean }[];
  r2_buckets: { binding: string; bucket_name: string; jurisdiction?: string }[];
  durable_objects: { bindings: { name: string; class_name: string }[] };
  ratelimits: { name: string; namespace_id: string; simple: { limit: number; period: number } }[];
};
type Config = Bindings & {
  assets: { run_worker_first: string[]; not_found_handling: string; binding: string };
  env: Record<string, Bindings>;
};

const source = readFileSync(fileURLToPath(import.meta.resolve("../wrangler.jsonc")), "utf8");
const config = JSON.parse(source) as Config;
const deployed = {
  production: {
    name: "parfocal-edge",
    hostname: "app.parfocal.eu",
    slides: { binding: "SLIDES", bucket_name: "parfocal-dev-eu", jurisdiction: "eu" },
  },
  staging: {
    name: "parfocal-edge-staging",
    hostname: "staging.parfocal.eu",
    slides: { binding: "SLIDES", bucket_name: "parfocal-staging" },
  },
};

test("the Worker runs first for the page and its own paths, and gets every missing file", () => {
  assert.deepEqual(config.assets.run_worker_first, [
    "/",
    "/index.html",
    "/api/*",
    "/tiles/*",
    "/rt/*",
    "/rt-internal/*",
    "/models/*",
    "/data/*",
  ]);
  for (const prefix of DATA_PATH_PREFIXES) {
    assert.ok(config.assets.run_worker_first.includes(`${prefix}*`), prefix);
  }
  assert.equal(config.assets.not_found_handling, "none");
  assert.equal(config.assets.binding, "ASSETS");
});

test("built files carry the same headers from the _headers file as from the Worker", () => {
  const file = fileURLToPath(import.meta.resolve("../../web/public/_headers"));
  const rules: Record<string, Record<string, string>> = {};
  let rule: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").trimEnd().split("\n")) {
    if (!line.startsWith(" ")) {
      rule = {};
      rules[line] = rule;
      continue;
    }
    const [name = "", ...value] = line.trim().split(": ");
    rule[name] = value.join(": ");
  }
  assert.deepEqual(rules, {
    "/*": {
      ...STATIC_HEADERS,
      "Cross-Origin-Resource-Policy": "same-origin",
      "Strict-Transport-Security": HSTS,
    },
    [`${HASHED_ASSET_PREFIX}*`]: { "Cache-Control": HASHED_ASSET_CACHE },
  });
});

test("each deployed environment repeats every binding the dev Worker has", () => {
  assert.deepEqual(Object.keys(config.env).sort(), Object.keys(deployed).sort());
  for (const [name, expected] of Object.entries(deployed)) {
    const block = config.env[name];
    assert.ok(block);
    assert.equal(block.name, expected.name);
    assert.deepEqual(block.r2_buckets, [expected.slides]);
    assert.deepEqual(block.durable_objects, config.durable_objects);
    assert.deepEqual(
      block.ratelimits.map(({ name: binding, simple }) => ({ binding, simple })),
      config.ratelimits.map(({ name: binding, simple }) => ({ binding, simple })),
    );
  }
});

test("each deployed environment is reachable only at its custom domain", () => {
  for (const [name, expected] of Object.entries(deployed)) {
    const block = config.env[name];
    assert.ok(block);
    assert.equal(block.workers_dev, false);
    assert.deepEqual(block.routes, [{ pattern: expected.hostname, custom_domain: true }]);
  }
});

test("no two Workers share a rate limit namespace", () => {
  const namespaces = [config, ...Object.values(config.env)].flatMap((block) =>
    block.ratelimits.map((limit) => limit.namespace_id),
  );
  assert.equal(new Set(namespaces).size, namespaces.length);
});

test("every Worker binds every limit the code counts, so none answers 503", () => {
  const needed = Object.values(LIMIT_BINDINGS).sort();
  for (const block of [config, ...Object.values(config.env)]) {
    assert.deepEqual(block.ratelimits.map((limit) => limit.name).sort(), needed, block.name);
  }
});

test("no Worker config marks itself a local run or trusts a claimed address", () => {
  assert.doesNotMatch(source, /LOCAL_RUN|TRUST_TEST_CLIENT_ADDRESS/);
});
