import { TableRow } from "@parfocal/ui/components/table";
import { type ComponentProps, useEffect, useRef } from "react";
import { useFolderDraggable, useSlideDropTarget } from "./slide-drag.ts";

export function FolderDropRow({
  accepts,
  onEnter,
  onLeave,
  onDropSlide,
  folderId,
  onFolderDragStart,
  onFolderDragEnd,
  acceptsFolder,
  onFolderEnter,
  onFolderLeave,
  onDropFolder,
  focused,
  ...props
}: ComponentProps<typeof TableRow> & {
  focused: boolean;
  accepts: () => boolean;
  onEnter: () => void;
  onLeave: () => void;
  onDropSlide: () => void;
  folderId: string | undefined;
  onFolderDragStart: (() => void) | undefined;
  onFolderDragEnd: () => void;
  acceptsFolder: (fromId: string) => boolean;
  onFolderEnter: () => void;
  onFolderLeave: () => void;
  onDropFolder: (fromId: string) => void;
}) {
  const ref = useRef<HTMLTableRowElement>(null);
  useFolderDraggable(
    ref,
    folderId,
    onFolderDragStart ? { onStart: onFolderDragStart, onEnd: onFolderDragEnd } : undefined,
  );
  useSlideDropTarget(ref, {
    accepts,
    onEnter,
    onLeave,
    onDrop: onDropSlide,
    acceptsFolder,
    onFolderEnter,
    onFolderLeave,
    onDropFolder,
  });
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: "start" });
  }, [focused]);
  return <TableRow ref={ref} {...props} />;
}
