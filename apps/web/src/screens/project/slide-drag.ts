import {
  draggable,
  dropTargetForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { pointerOutsideOfPreview } from "@atlaskit/pragmatic-drag-and-drop/element/pointer-outside-of-preview";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import { type RefObject, useEffect, useRef } from "react";
import { slideDragType } from "./slide-move-model.ts";

type SlideDragData = { type: typeof slideDragType; slideId: string };

const isSlideDrag = (data: Record<string | symbol, unknown>): data is SlideDragData =>
  data.type === slideDragType && typeof data.slideId === "string";

export const slideDragPreviewClass =
  "inline-flex max-w-72 items-center gap-2 rounded-ctl border border-line-strong bg-surf-panel px-3 py-1.5 text-body font-semibold text-fg shadow-lg";

export const renderSlideDragPreview = (container: HTMLElement, title: string) => {
  const chip = document.createElement("div");
  chip.dataset.testid = "slide-drag-preview";
  chip.className = slideDragPreviewClass;
  const name = document.createElement("span");
  name.className = "truncate";
  name.textContent = title;
  chip.append(name);
  container.append(chip);
};

const useLatest = <T>(value: T) => {
  const ref = useRef(value);
  ref.current = value;
  return ref;
};

export function useSlideDraggable(
  ref: RefObject<HTMLElement | null>,
  slide: { id: string; title: string },
  handlers: { onStart: () => void; onEnd: () => void } | undefined,
) {
  const latest = useLatest({ slide, handlers });
  const enabled = handlers !== undefined;
  useEffect(() => {
    const element = ref.current;
    if (element === null || !enabled) return;
    return draggable({
      element,
      getInitialData: () => ({ type: slideDragType, slideId: latest.current.slide.id }),
      onGenerateDragPreview: ({ nativeSetDragImage }) =>
        setCustomNativeDragPreview({
          nativeSetDragImage,
          getOffset: pointerOutsideOfPreview({ x: "12px", y: "8px" }),
          render: ({ container }) => renderSlideDragPreview(container, latest.current.slide.title),
        }),
      onDragStart: () => latest.current.handlers?.onStart(),
      onDrop: () => latest.current.handlers?.onEnd(),
    });
  }, [ref, enabled, latest]);
}

export function useSlideDropTarget(
  ref: RefObject<HTMLElement | null>,
  target: { accepts: () => boolean; onEnter: () => void; onLeave: () => void; onDrop: () => void },
) {
  const latest = useLatest(target);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    return dropTargetForElements({
      element,
      canDrop: ({ source }) => isSlideDrag(source.data) && latest.current.accepts(),
      getDropEffect: () => "move",
      onDragEnter: () => latest.current.onEnter(),
      onDragLeave: () => latest.current.onLeave(),
      onDrop: () => latest.current.onDrop(),
    });
  }, [ref, latest]);
}
