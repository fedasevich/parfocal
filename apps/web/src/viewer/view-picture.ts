import type { PictureSource } from "./picture-source.ts";

export type PictureProblem = "still-loading" | "missing-tiles" | "failed";

export type ViewPicture =
  | { readonly blob: Blob; readonly name: string; readonly scaled: boolean }
  | { readonly problem: PictureProblem };

const waitLimitMs = 20_000;
const scaleBarMaxPx = 160;
const layerSelector = "[data-in-picture]";

const painted = /^(fill|stroke|opacity|visibility|display|vector|text-anchor|font-(fam|size$|w))/;

export function pictureName(at: Date): string {
  const local = new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString();
  return `parfocal-view-${local.slice(0, 10)}-${local.slice(11, 19).replaceAll(":", "")}.png`;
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
  const names = [...getComputedStyle(svg)].filter((name) => painted.test(name));
  originals.forEach((original, index) => {
    const target = copies[index] as SVGElement | undefined;
    if (target === undefined) return;
    const style = getComputedStyle(original);
    target.setAttribute(
      "style",
      names.map((name) => `${name}:${style.getPropertyValue(name)}`).join(";"),
    );
    target.removeAttribute("class");
  });
  if (svg.dataset["slot"] !== "ruler-line") {
    for (const words of copy.querySelectorAll("text, title, desc")) words.remove();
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
  return { image, box: { ...frame, left: 0, top: 0 }, opacity: 1, crisp: false };
}

function drawScaleBar(
  context: CanvasRenderingContext2D,
  height: number,
  bar: { readonly widthPx: number; readonly label: string },
): void {
  context.font = "600 13px system-ui, sans-serif";
  const width = Math.max(bar.widthPx, context.measureText(bar.label).width) + 20;
  const top = Math.floor(height) - 58;
  context.fillStyle = "#141416";
  context.beginPath();
  context.roundRect(16, top, width, 42, 8);
  context.fill();
  context.fillStyle = "#fff";
  context.fillRect(26, top + 14, bar.widthPx, 2);
  context.fillRect(26, top + 10, 2, 6);
  context.fillRect(24 + bar.widthPx, top + 10, 2, 6);
  context.fillText(bar.label, 26, top + 33);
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
  const { left, top, width, height } = host.getBoundingClientRect();
  const frame = { left, top, width, height };
  const shown =
    root.querySelector('[data-testid="slide-checker"]')?.getBoundingClientRect() ?? frame;
  const ratio = slide.width / width;
  const cutLeft = Math.ceil((shown.left - left) * ratio);
  const cutTop = Math.ceil((shown.top - top) * ratio);
  const layers = [...root.querySelectorAll(layerSelector)].flatMap((layer) =>
    layer instanceof HTMLDivElement ? [...layer.querySelectorAll("svg")] : [layer],
  );
  const drawings = await Promise.all(layers.map((layer) => drawingOf(layer, frame)));

  const canvas = document.createElement("canvas");
  canvas.width = Math.floor((shown.left - left + shown.width) * ratio) - cutLeft;
  canvas.height = Math.floor((shown.top - top + shown.height) * ratio) - cutTop;
  const context = canvas.getContext("2d");
  if (context === null) return { problem: "failed" };
  context.translate(-cutLeft, -cutTop);
  context.drawImage(slide, 0, 0);
  context.scale(ratio, ratio);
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
    maxWidthPx: Math.min(scaleBarMaxPx, canvas.width / ratio / 2),
  });
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (bar !== null) drawScaleBar(context, canvas.height / ratio, bar);
  const blob = await pngOf(canvas);
  return blob === null
    ? { problem: "failed" }
    : { blob, name: pictureName(now), scaled: bar !== null };
}
