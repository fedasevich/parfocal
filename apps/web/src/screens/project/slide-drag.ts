import {
  draggable,
  dropTargetForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import { type RefObject, useEffect, useRef } from "react";
import { slideDragType } from "./slide-move-model.ts";

type SlideDragData = { type: typeof slideDragType; slideId: string };

const isSlideDrag = (data: Record<string | symbol, unknown>): data is SlideDragData =>
  data.type === slideDragType && typeof data.slideId === "string";

const previewTableClass =
  "border-separate border-spacing-0 overflow-hidden rounded-ctl border border-line-strong bg-surf-panel text-body text-fg shadow-lg";

export const renderSlideDragPreview = (container: HTMLElement, row: HTMLElement) => {
  const table = document.createElement("table");
  table.dataset.testid = "slide-drag-preview";
  table.className = previewTableClass;
  table.style.width = `${row.getBoundingClientRect().width}px`;
  const clone = row.cloneNode(true) as HTMLElement;
  for (const marked of [clone, ...clone.querySelectorAll<HTMLElement>("[data-testid]")])
    marked.removeAttribute("data-testid");
  const widths = [...row.children].map((cell) => cell.getBoundingClientRect().width);
  [...clone.children].forEach((cell, index) => {
    if (cell instanceof HTMLElement) {
      cell.style.width = `${widths[index] ?? 0}px`;
      cell.style.boxSizing = "border-box";
    }
  });
  const body = document.createElement("tbody");
  body.append(clone);
  table.append(body);
  container.append(table);
};

const useLatest = <T>(value: T) => {
  const ref = useRef(value);
  ref.current = value;
  return ref;
};

export function useSlideDraggable(
  ref: RefObject<HTMLElement | null>,
  slide: { id: string },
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
      onGenerateDragPreview: ({ nativeSetDragImage, location }) => {
        const box = element.getBoundingClientRect();
        const { clientX, clientY } = location.current.input;
        setCustomNativeDragPreview({
          nativeSetDragImage,
          getOffset: () => ({ x: clientX - box.left, y: clientY - box.top }),
          render: ({ container }) => renderSlideDragPreview(container, element),
        });
      },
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
