import { record } from "rrweb";
import { maskScreenEvent, privateSelector, type ScreenEvent } from "./screen-mask.ts";
import { maskText } from "./trace-model.ts";

export const slideFramesPerSecond = 1;

export const slideCharactersPerRecording = 40_000_000;

const fullSnapshotMs = 300_000;
const slideFrameImage = { type: "image/webp", quality: 0.6 };

function privateNodes(): (id: number) => boolean {
  const known = new Set<number>();
  return (id) => {
    if (known.has(id)) return true;
    const node = record.mirror.getNode(id);
    const element = node instanceof Element ? node : node?.parentElement;
    const found = node === null || element?.closest(privateSelector) != null;
    if (found) known.add(id);
    return found;
  };
}

const isSlideFrame = (event: ScreenEvent): boolean =>
  event.type === 3 && (event.data as { source?: number } | undefined)?.source === 9;

export function slideFrameBudget(
  limit = slideCharactersPerRecording,
): (event: ScreenEvent) => boolean {
  let used = 0;
  return (event) => {
    if (!isSlideFrame(event)) return true;
    used += JSON.stringify(event).length;
    return used <= limit;
  };
}

export function startScreenCapture(emit: (event: ScreenEvent) => void): () => void {
  const isPrivate = privateNodes();
  const fits = slideFrameBudget();
  const stop = record({
    emit: (event) => {
      if (fits(event)) emit(maskScreenEvent(event, isPrivate));
    },
    checkoutEveryNms: fullSnapshotMs,
    recordCanvas: true,
    inlineImages: true,
    sampling: { mousemove: 50, scroll: 150, input: "last", canvas: slideFramesPerSecond },
    dataURLOptions: slideFrameImage,
    maskAllInputs: true,
    maskTextSelector: privateSelector,
    maskTextFn: maskText,
    maskInputFn: maskText,
  });
  return () => stop?.();
}
