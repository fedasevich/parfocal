import { addDecoder } from "geotiff";

const lzwCompression = 5;

let registered = false;

export function registerLzwDecoder(): void {
  if (registered) return;
  registered = true;
  addDecoder(lzwCompression, () => import("./lzw-decoder.ts").then((module) => module.default));
}
