import type { PictureSource } from "./picture-source.ts";

export type PictureProblem = "still-loading" | "missing-tiles" | "failed";

export type ViewPicture =
  | { readonly blob: Blob; readonly name: string; readonly scaled: boolean }
  | { readonly problem: PictureProblem };

const waitLimitMs = 20_000;
const scaleBarMaxPx = 160;
const layerSelector = "[data-in-picture]";

const paintedProperties = [
  "display",
  "visibility",
  "opacity",
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-linecap",
  "stroke-linejoin",
  "vector-effect",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
] as const;

const twoDigits = (value: number) => String(value).padStart(2, "0");

export function pictureName(at: Date): string {
  const day = [at.getFullYear(), twoDigits(at.getMonth() + 1), twoDigits(at.getDate())].join("-");
  const time = [at.getHours(), at.getMinutes(), at.getSeconds()].map(twoDigits).join("");
  return `parfocal-view-${day}-${time}.png`;
}

type Box = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

function standalone(svg: SVGSVGElement, box: Box): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const originals = [svg, ...svg.querySelectorAll("*")];
  const copies = [copy, ...copy.querySelectorAll("*")];
  originals.forEach((original, index) => {
    const target = copies[index] as SVGElement | undefined;
    if (target === undefined) return;
    const style = getComputedStyle(original);
    target.setAttribute(
      "style",
      paintedProperties.map((name) => `${name}:${style.getPropertyValue(name)}`).join(";"),
    );
    target.removeAttribute("class");
  });
  if (svg.dataset["slot"] !== "ruler-line") {
    for (const words of copy.querySelectorAll("text, title, desc")) words.remove();
  }
  for (const name of copy.getAttributeNames()) {
    if (name.startsWith("data-") || name.startsWith("aria-")) copy.removeAttribute(name);
  }
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(box.width));
  copy.setAttribute("height", String(box.height));
  copy.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
  return new XMLSerializer().serializeToString(copy);
}

type Drawing = {
  readonly image: CanvasImageSource;
  readonly box: Box;
  readonly opacity: number;
  readonly crisp: boolean;
};

async function drawingOf(layer: Element, frame: Box): Promise<Drawing | null> {
  const style = getComputedStyle(layer);
  if (!layer.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
  if (layer instanceof HTMLImageElement) {
    const { left, top, width, height } = layer.getBoundingClientRect();
    await layer.decode();
    return {
      image: layer,
      box: { left: left - frame.left, top: top - frame.top, width, height },
      opacity: Number(style.opacity),
      crisp: style.imageRendering === "pixelated",
    };
  }
  if (!(layer instanceof SVGSVGElement) || layer.childElementCount === 0) return null;
  const image = new Image();
  const markup = standalone(layer, frame);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  await image.decode();
  const whole = { left: 0, top: 0, width: frame.width, height: frame.height };
  return { image, box: whole, opacity: 1, crisp: false };
}

function drawScaleBar(
  context: CanvasRenderingContext2D,
  frame: Box,
  bar: { readonly widthPx: number; readonly label: string },
): void {
  const pad = 10;
  const tick = 6;
  const left = 16;
  const height = 42;
  context.font = "600 13px system-ui, sans-serif";
  const width = Math.max(bar.widthPx, context.measureText(bar.label).width) + 2 * pad;
  const top = frame.height - 16 - height;
  context.fillStyle = "rgb(20 20 22 / 0.86)";
  context.beginPath();
  context.roundRect(left, top, width, height, 8);
  context.fill();
  context.fillStyle = "#fff";
  const barLeft = Math.round(left + pad);
  const barTop = Math.round(top + 10);
  context.fillRect(barLeft, barTop + tick - 2, bar.widthPx, 2);
  context.fillRect(barLeft, barTop, 2, tick);
  context.fillRect(barLeft + bar.widthPx - 2, barTop, 2, tick);
  context.textBaseline = "alphabetic";
  context.fillText(bar.label, barLeft, top + height - 9);
}

const pngOf = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
  new Promise((resolve) => {
    canvas.toBlob(resolve, "image/png");
  });

export async function takeViewPicture(
  source: PictureSource,
  { limitMs = waitLimitMs, now = new Date() }: { limitMs?: number; now?: Date } = {},
): Promise<ViewPicture> {
  const { engine, module, host } = source;
  const live = source.live();
  const root = host.parentElement;
  if (live === null || root === null) return { problem: "failed" };
  const signal = AbortSignal.timeout(limitMs);
  try {
    await live.whenIdle(signal);
  } catch {
    return { problem: signal.aborted ? "still-loading" : "failed" };
  }
  if (root.querySelector('[data-testid="tile-placeholder"]')) return { problem: "missing-tiles" };
  const slide = live.picture();
  if (slide === null) return { problem: "failed" };
  const camera = engine.getCamera();
  const frame = host.getBoundingClientRect();
  const layers = [...root.querySelectorAll(layerSelector)].flatMap((layer) =>
    layer instanceof HTMLDivElement ? [...layer.querySelectorAll("svg")] : [layer],
  );
  const drawings = await Promise.all(layers.map((layer) => drawingOf(layer, frame)));

  const canvas = document.createElement("canvas");
  canvas.width = slide.width;
  canvas.height = slide.height;
  const context = canvas.getContext("2d");
  if (context === null) return { problem: "failed" };
  context.fillStyle = getComputedStyle(root).backgroundColor;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(slide, 0, 0);
  context.scale(canvas.width / frame.width, canvas.height / frame.height);
  for (const drawing of drawings) {
    if (drawing === null) continue;
    const { image, box, opacity, crisp } = drawing;
    context.globalAlpha = opacity;
    context.imageSmoothingEnabled = !crisp;
    context.drawImage(image, box.left, box.top, box.width, box.height);
  }
  context.globalAlpha = 1;
  const bar = module.scaleBar({
    zoom: camera.zoom,
    micronsPerPixel: engine.getSlide()?.micronsPerPixel ?? null,
    maxWidthPx: scaleBarMaxPx,
  });
  if (bar !== null) drawScaleBar(context, frame, bar);
  const blob = await pngOf(canvas);
  return blob === null
    ? { problem: "failed" }
    : { blob, name: pictureName(now), scaled: bar !== null };
}
