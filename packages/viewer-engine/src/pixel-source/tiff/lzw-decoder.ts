import { BaseDecoder } from "geotiff";
import { decodeLzw } from "./lzw.ts";

export default class LzwDecoder extends BaseDecoder {
  override decodeBlock(buffer: ArrayBufferLike): ArrayBufferLike {
    return decodeLzw(new Uint8Array(buffer)).buffer;
  }
}
