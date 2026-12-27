const clearCode = 256;
const endCode = 257;
const firstFree = 258;
const narrowest = 9;
const widest = 12;
const tableSize = 1 << widest;

export class LzwDataError extends Error {
  constructor(code: number) {
    super(`The LZW data holds code ${code}, which was never defined`);
    this.name = "LzwDataError";
  }
}

export function decodeLzw(input: Uint8Array): Uint8Array<ArrayBuffer> {
  const prefix = new Uint16Array(tableSize);
  const suffix = new Uint8Array(tableSize);
  const lengths = new Uint16Array(tableSize);
  for (let value = 0; value < clearCode; value++) {
    suffix[value] = value;
    lengths[value] = 1;
  }
  let output = new Uint8Array(Math.max(1024, input.length * 4));
  let written = 0;
  let next = firstFree;
  let width = narrowest;
  let previous = -1;
  let bits = 0;
  let held = 0;
  let at = 0;

  const room = (wanted: number) => {
    if (written + wanted <= output.length) return;
    const larger = new Uint8Array(Math.max(output.length * 2, written + wanted));
    larger.set(output);
    output = larger;
  };

  const write = (code: number): number => {
    const length = lengths[code] ?? 0;
    room(length + 1);
    let current = code;
    for (let place = written + length - 1; place >= written; place--) {
      output[place] = suffix[current] ?? 0;
      current = prefix[current] ?? 0;
    }
    const first = output[written] ?? 0;
    written += length;
    return first;
  };

  const define = (before: number, value: number) => {
    if (next >= tableSize) return;
    prefix[next] = before;
    suffix[next] = value;
    lengths[next] = (lengths[before] ?? 0) + 1;
    next++;
  };

  while (true) {
    while (bits < width && at < input.length) {
      held = ((held << 8) | (input[at++] ?? 0)) & 0xffffff;
      bits += 8;
    }
    if (bits < width) break;
    bits -= width;
    const code = (held >>> bits) & ((1 << width) - 1);
    if (code === endCode) break;
    if (code === clearCode) {
      next = firstFree;
      width = narrowest;
      previous = -1;
      continue;
    }
    if (code < next) {
      const first = write(code);
      if (previous !== -1) define(previous, first);
    } else {
      if (previous === -1 || code !== next) throw new LzwDataError(code);
      const first = write(previous);
      output[written++] = first;
      define(previous, first);
    }
    previous = code;
    if (next + 1 >= 1 << width && width < widest) width++;
  }
  return output.slice(0, written);
}
