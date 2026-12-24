import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { createWasmBinary, loadWasmBinary } from "../../src/sam/wasm-binary.ts";

const wasm = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

function serving(body: Uint8Array, status = 200) {
  return () => Promise.resolve(new Response(body as BodyInit, { status }));
}

test("a plain wasm file is returned as it is", async () => {
  const bytes = await loadWasmBinary("/ort.wasm", serving(wasm));
  assert.deepEqual(new Uint8Array(bytes), wasm);
});

test("a wasm file shipped gzipped is unpacked to the same bytes", async () => {
  const bytes = await loadWasmBinary("/ort.wasm", serving(gzipSync(wasm)));
  assert.deepEqual(new Uint8Array(bytes), wasm);
});

test("a missing wasm file fails with its address", async () => {
  await assert.rejects(
    loadWasmBinary("/ort.wasm", serving(new Uint8Array(), 404)),
    /\/ort\.wasm: 404/,
  );
});

function failingFirst(failures: number) {
  const log = { asked: 0 };
  const fetchBytes = () => {
    log.asked += 1;
    return log.asked <= failures
      ? Promise.reject(new TypeError("Failed to fetch"))
      : serving(wasm)();
  };
  return { log, load: createWasmBinary("/ort.wasm", fetchBytes, 1) };
}

test("a wasm file that failed to load once is asked for again and then kept", async () => {
  const { log, load } = failingFirst(1);
  assert.deepEqual(new Uint8Array(await load()), wasm);
  await load();
  assert.equal(log.asked, 2);
});

test("a wasm file that could not be loaded is not remembered as failed", async () => {
  const { load } = failingFirst(2);
  await assert.rejects(load(), /Failed to fetch/);
  assert.deepEqual(new Uint8Array(await load()), wasm);
});
