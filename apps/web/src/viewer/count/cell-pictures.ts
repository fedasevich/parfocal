import type { SmartServices } from "../../aiseg/smart-services.ts";

const halfMicrons = 9;
const halfPixels = 36;
const mostKept = 2000;

export const pictureHalf = (micronsPerPixel: number | null | undefined): number =>
  micronsPerPixel ? halfMicrons / micronsPerPixel : halfPixels;

export type CellPictures = {
  readonly known: (cell: number) => string | null | undefined;
  readonly of: (cell: number, x: number, y: number) => Promise<string | null>;
  readonly close: () => void;
};

type PatchPart = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly downsample: number;
  readonly rgb: Uint8Array | null;
};

export function cutOut(
  patch: PatchPart,
  x: number,
  y: number,
  half: number,
): { readonly side: number; readonly pixels: Uint8ClampedArray<ArrayBuffer> } | null {
  if (patch.rgb === null) return null;
  const side = Math.max(1, Math.round((half * 2) / patch.downsample));
  const left = Math.round((x - half - patch.x) / patch.downsample);
  const top = Math.round((y - half - patch.y) / patch.downsample);
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let down = 0; down < side; down++)
    for (let across = 0; across < side; across++) {
      const [px, py] = [left + across, top + down];
      if (px < 0 || py < 0 || px >= patch.width || py >= patch.height) continue;
      const from = (py * patch.width + px) * 3;
      const to = (down * side + across) * 4;
      for (let part = 0; part < 3; part++) pixels[to + part] = patch.rgb[from + part] ?? 255;
    }
  return { side, pixels };
}

function urlOf(cut: ReturnType<typeof cutOut>): string | null {
  if (cut === null) return null;
  const canvas = document.createElement("canvas");
  canvas.width = cut.side;
  canvas.height = cut.side;
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.putImageData(new ImageData(cut.pixels, cut.side, cut.side), 0, 0);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function cellPictures(services: Promise<SmartServices>, half: number): CellPictures {
  const made = new Map<number, string | null>();
  let turn: Promise<unknown> = Promise.resolve();
  let closed = false;
  const read = async (cell: number, x: number, y: number): Promise<string | null> => {
    const ready = made.get(cell);
    if (ready !== undefined || closed) return ready ?? null;
    try {
      const { reader } = await services;
      const { patch } = await reader.read({ preset: "nuclei", x, y });
      const url = urlOf(cutOut(patch, x, y, half));
      if (made.size >= mostKept) made.clear();
      made.set(cell, url);
      return url;
    } catch {
      return null;
    }
  };
  return {
    known: (cell) => made.get(cell),
    of: (cell, x, y) => {
      const next = turn.then(() => read(cell, x, y));
      turn = next;
      return next;
    },
    close: () => {
      closed = true;
      void services.then(
        (loaded) => loaded.close(),
        () => undefined,
      );
    },
  };
}
