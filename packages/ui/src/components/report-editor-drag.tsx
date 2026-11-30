import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import * as React from "react";

const blockDragType = "application/x-parfocal-block";

export type BlockDrag = { kind: "new"; blockKind: string } | { kind: "move"; id: string };

type DragData = Record<string | symbol, unknown>;

const blockDragOf = (data: DragData): BlockDrag | null => {
  if (data.type !== blockDragType) return null;
  const drag = data.drag as BlockDrag | undefined;
  return drag ?? null;
};

const isBlockDrag = ({ source }: { source: { data: DragData } }) =>
  blockDragOf(source.data) !== null;

function useLatest<T>(value: T) {
  const ref = React.useRef(value);
  ref.current = value;
  return ref;
}

const lowerHalf = (element: Element, clientY: number) => {
  const box = element.getBoundingClientRect();
  return clientY > box.top + box.height / 2;
};

export function BlockDragButton({
  drag,
  ...props
}: React.ComponentProps<"button"> & { drag: BlockDrag }) {
  const ref = React.useRef<HTMLButtonElement>(null);
  const latest = useLatest(drag);
  React.useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    return draggable({
      element,
      getInitialData: () => ({ type: blockDragType, drag: latest.current }),
    });
  }, [latest]);
  return <button ref={ref} {...props} />;
}

export function BlockDropZone({
  onHover,
  onDropBlock,
  ...props
}: React.ComponentProps<"div"> & {
  onHover: (after: boolean | null) => void;
  onDropBlock: (drag: BlockDrag, after: boolean) => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const latest = useLatest({ onHover, onDropBlock });
  React.useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    return dropTargetForElements({
      element,
      canDrop: isBlockDrag,
      onDrag: ({ location }) =>
        latest.current.onHover(lowerHalf(element, location.current.input.clientY)),
      onDragLeave: () => latest.current.onHover(null),
      onDrop: ({ source, location }) => {
        latest.current.onHover(null);
        const drag = blockDragOf(source.data);
        if (drag !== null)
          latest.current.onDropBlock(drag, lowerHalf(element, location.current.input.clientY));
      },
    });
  }, [latest]);
  return <div ref={ref} {...props} />;
}

export function PageDropZone({
  enabled,
  onHover,
  onDropBlock,
  ...props
}: React.ComponentProps<"section"> & {
  enabled: boolean;
  onHover: (atEnd: boolean) => void;
  onDropBlock: (drag: BlockDrag) => void;
}) {
  const ref = React.useRef<HTMLElement>(null);
  const latest = useLatest({ onHover, onDropBlock });
  React.useEffect(() => {
    const element = ref.current;
    if (element === null || !enabled) return;
    const ownTarget = (targets: { element: Element }[]) => targets[0]?.element === element;
    return dropTargetForElements({
      element,
      canDrop: isBlockDrag,
      onDrag: ({ location }) => latest.current.onHover(ownTarget(location.current.dropTargets)),
      onDragLeave: () => latest.current.onHover(false),
      onDrop: ({ source, location }) => {
        latest.current.onHover(false);
        const drag = blockDragOf(source.data);
        if (drag !== null && ownTarget(location.current.dropTargets))
          latest.current.onDropBlock(drag);
      },
    });
  }, [enabled, latest]);
  return <section ref={ref} {...props} />;
}

export function useBlockDragEnd(onEnd: () => void) {
  const latest = useLatest(onEnd);
  React.useEffect(
    () => monitorForElements({ canMonitor: isBlockDrag, onDrop: () => latest.current() }),
    [latest],
  );
}
