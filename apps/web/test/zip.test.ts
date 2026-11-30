import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 as nodeCrc32 } from "node:zlib";
import { crc32, zipStore } from "../src/screens/evaluation/zip.ts";

const text = (value: string) => new TextEncoder().encode(value);

test("the checksum matches the one Node computes", () => {
  const bytes = text("annotations.json holds the drawn shapes");
  assert.equal(crc32(bytes), nodeCrc32(bytes));
  assert.equal(crc32(new Uint8Array()), 0);
});

test("a stored zip lists every file once, in order, with its bytes and checksum", () => {
  const files = [
    { name: "annotations.json", bytes: text('{"a":1}') },
    { name: "decisions.csv", bytes: text("slide,decision\nA1,agree\n") },
    { name: "empty.txt", bytes: new Uint8Array() },
  ];
  const zip = zipStore(files);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  assert.equal(view.getUint16(end + 10, true), files.length);
  let at = view.getUint32(end + 16, true);
  const found: { name: string; body: string; crc: number }[] = [];
  for (let index = 0; index < files.length; index += 1) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    assert.equal(view.getUint32(local, true), 0x04034b50);
    const dataAt = local + 30 + view.getUint16(local + 26, true);
    found.push({ name, body: new TextDecoder().decode(zip.subarray(dataAt, dataAt + size)), crc });
    at += 46 + nameLength;
  }
  assert.deepEqual(
    found.map((item) => [item.name, item.body]),
    files.map((item) => [item.name, new TextDecoder().decode(item.bytes)]),
  );
  assert.deepEqual(
    found.map((item) => item.crc),
    files.map((item) => nodeCrc32(item.bytes)),
  );
});
