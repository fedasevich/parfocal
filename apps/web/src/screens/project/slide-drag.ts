import {
  draggable,
  dropTargetForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import { type RefObject, useEffect, useRef } from "react";
import { slideDragType } from "./slide-move-model.ts";

type SlideDragData = { type: typeof slideDragType; slideId: string };
const folderDragType = "parfocal-folder";
type FolderDragData = { type: typeof folderDragType; folderId: string };

const isSlideDrag = (data: Record<string | symbol, unknown>): data is SlideDragData =>
  data.type === slideDragType && typeof data.slideId === "string";

const isFolderDrag = (data: Record<string | symbol, unknown>): data is FolderDragData =>
  data.type === folderDragType && typeof data.folderId === "string";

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

export function useFolderDraggable(
  ref: RefObject<HTMLElement | null>,
  folderId: string | undefined,
  handlers: { onStart: () => void; onEnd: () => void } | undefined,
) {
  const latest = useLatest({ folderId, handlers });
  const enabled = folderId !== undefined && handlers !== undefined;
  useEffect(() => {
    const element = ref.current;
    if (element === null || !enabled) return;
    return draggable({
      element,
      getInitialData: () => ({ type: folderDragType, folderId: latest.current.folderId ?? "" }),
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
  target: {
    accepts: () => boolean;
    onEnter: () => void;
    onLeave: () => void;
    onDrop: () => void;
    acceptsFolder?: (folderId: string) => boolean;
    onFolderEnter?: () => void;
    onFolderLeave?: () => void;
    onDropFolder?: (folderId: string) => void;
  },
) {
  const latest = useLatest(target);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    return dropTargetForElements({
      element,
      canDrop: ({ source }) =>
        (isSlideDrag(source.data) && latest.current.accepts()) ||
        (isFolderDrag(source.data) &&
          (latest.current.acceptsFolder?.(source.data.folderId) ?? false)),
      getDropEffect: () => "move",
      onDragEnter: ({ source }) => {
        if (isSlideDrag(source.data)) latest.current.onEnter();
        else if (isFolderDrag(source.data)) latest.current.onFolderEnter?.();
      },
      onDragLeave: ({ source }) => {
        if (isSlideDrag(source.data)) latest.current.onLeave();
        else if (isFolderDrag(source.data)) latest.current.onFolderLeave?.();
      },
      onDrop: ({ source }) => {
        if (isSlideDrag(source.data)) latest.current.onDrop();
        else if (isFolderDrag(source.data)) latest.current.onDropFolder?.(source.data.folderId);
      },
    });
  }, [ref, latest]);
}
