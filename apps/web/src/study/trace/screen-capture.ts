import { record } from "rrweb";
import {
  maskScreenEvent,
  privateSelector,
  type ScreenEvent,
  textFieldSelector,
} from "./screen-mask.ts";
import { slideFrameBudget } from "./slide-budget.ts";
import { maskText } from "./trace-model.ts";
import { createTypedText } from "./typed-text.ts";

export const slideFramesPerSecond = 1;

const fullSnapshotMs = 300_000;
const slideCanvasHost = '[data-testid="slide-host"]';
const slideFrameImage = { type: "image/webp", quality: 0.6 };

function privateNodes(): (id: number) => boolean {
  const known = new Set<number>();
  return (id) => {
    if (known.has(id)) return true;
    const node = record.mirror.getNode(id);
    const element = node instanceof Element ? node : node?.parentElement;
    const found = node === null || !node.isConnected || element?.closest(privateSelector) != null;
    if (found) known.add(id);
    return found;
  };
}

function isSlideCanvas(id: number): boolean {
  const node = record.mirror.getNode(id);
  return (
    node instanceof HTMLCanvasElement &&
    node.closest(slideCanvasHost) !== null &&
    node.closest(privateSelector) === null
  );
}

function watchTypedText() {
  const typed = createTypedText();
  const listen = (event: Event) => {
    const field = event.target instanceof Element ? event.target.closest(textFieldSelector) : null;
    if (field === null) return;
    typed.type(field, "value" in field ? String(field.value) : (field.textContent ?? ""));
  };
  window.addEventListener("input", listen, { capture: true, passive: true });
  const hide = (text: string) => typed.hide(text, window.location.search);
  return { hide, stop: () => window.removeEventListener("input", listen, true) };
}

export function startScreenCapture(emit: (event: ScreenEvent) => void): () => void {
  const typed = watchTypedText();
  const rules = { isPrivate: privateNodes(), isSlideCanvas, hideTyped: typed.hide };
  const fits = slideFrameBudget();
  const stop = record({
    emit: (event) => {
      const masked = maskScreenEvent(event, rules);
      const kept = masked === undefined ? undefined : fits(masked);
      if (kept !== undefined) emit(kept);
    },
    checkoutEveryNms: fullSnapshotMs,
    recordCanvas: true,
    inlineImages: false,
    sampling: { mousemove: 50, scroll: 150, input: "last", canvas: slideFramesPerSecond },
    dataURLOptions: slideFrameImage,
    maskAllInputs: true,
    maskTextSelector: privateSelector,
    maskTextFn: maskText,
    maskInputFn: maskText,
  });
  return () => {
    typed.stop();
    stop?.();
  };
}
