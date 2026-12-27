import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeLzw, LzwDataError } from "../../src/pixel-source/tiff/lzw.ts";

function encodeLzw(input: Uint8Array): Uint8Array {
  const bytes: number[] = [];
  let held = 0;
  let bits = 0;
  let width = 9;
  let next = 258;
  let table = new Map<string, number>();
  const put = (code: number) => {
    held = (held << width) | code;
    bits += width;
    while (bits >= 8) {
      bits -= 8;
      bytes.push((held >>> bits) & 255);
      held &= (1 << bits) - 1;
    }
  };
  const codeOf = (text: string) =>
    text.length === 1 ? text.charCodeAt(0) : (table.get(text) ?? -1);
  put(256);
  let run = "";
  for (const value of input) {
    const longer = run + String.fromCharCode(value);
    if (codeOf(longer) !== -1) {
      run = longer;
      continue;
    }
    put(codeOf(run));
    table.set(longer, next++);
    if (next === 4095) {
      put(256);
      table = new Map();
      next = 258;
      width = 9;
    } else if (next >= 1 << width) width++;
    run = String.fromCharCode(value);
  }
  if (run !== "") {
    put(codeOf(run));
    next++;
    if (next >= 1 << width && width < 12) width++;
  }
  put(257);
  if (bits > 0) bytes.push((held << (8 - bits)) & 255);
  return Uint8Array.from(bytes);
}

const noise = (length: number) => {
  let state = 7;
  return Uint8Array.from({ length }, () => {
    state = (state * 48_271) % 2_147_483_647;
    return state & 255;
  });
};

test("LZW data comes back byte for byte, also when its table fills up", () => {
  for (const length of [0, 1, 2, 255, 3834, 3835, 3836, 3837, 3838, 3839, 20_000]) {
    for (const input of [
      noise(length),
      new Uint8Array(length),
      Uint8Array.from({ length }, (_, at) => (at / 7) & 255),
    ]) {
      assert.deepEqual(decodeLzw(encodeLzw(input)), input, `${length} bytes`);
    }
  }
});

test("LZW data that ends early gives what was read and a code never defined is an error", () => {
  const whole = encodeLzw(noise(500));
  const part = decodeLzw(whole.subarray(0, 200));
  assert.ok(part.length > 100 && part.length < 500);
  assert.deepEqual(part, noise(500).subarray(0, part.length));
  const never = Uint8Array.from([0x80, 0x00, 0x7f, 0xff, 0xff]);
  assert.throws(() => decodeLzw(never), LzwDataError);
});
