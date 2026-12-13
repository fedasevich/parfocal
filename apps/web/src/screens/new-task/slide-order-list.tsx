import { useLingui } from "@lingui/react/macro";
import { Icon } from "@parfocal/ui/components/icon";
import { cn } from "@parfocal/ui/lib/utils";
import { type KeyboardEvent, type ReactNode, useState } from "react";

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return items;
  next.splice(to, 0, moved);
  return next;
}

export function SlideOrderList({
  ids,
  name,
  onReorder,
  testId,
  rowTestId,
  renderRow,
}: {
  ids: string[];
  name: (id: string) => string;
  onReorder: (ids: string[]) => void;
  testId: string;
  rowTestId: string;
  renderRow: (id: string) => ReactNode;
}) {
  const { t } = useLingui();
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const move = (from: number, to: number) => {
    if (to < 0 || to >= ids.length || from === to) return;
    const id = ids[from];
    if (id === undefined) return;
    onReorder(moveItem(ids, from, to));
    setAnnouncement(t`${name(id)} moved to position ${to + 1} of ${ids.length}`);
  };

  const onKey = (event: KeyboardEvent, index: number) => {
    if (event.key === "ArrowUp") {
      event.preventDefault();
      move(index, index - 1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      move(index, index + 1);
    }
  };

  return (
    <>
      <ol
        className="m-0 grid list-none gap-0.5 p-0"
        data-testid={testId}
        aria-label={t`Slides in review order`}
      >
        {ids.map((id, index) => (
          <li
            key={id}
            data-testid={rowTestId}
            data-slide-id={id}
            draggable={ids.length > 1}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", id);
              setDragging(index);
            }}
            onDragOver={(event) => {
              if (dragging === null) return;
              event.preventDefault();
              setOver(index);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragging !== null) move(dragging, index);
              setDragging(null);
              setOver(null);
            }}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
            className={cn(
              "grid min-h-11 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-sm",
              over === index && dragging !== index && "bg-surface-2",
              dragging === index && "opacity-60",
            )}
          >
            <button
              type="button"
              data-testid="slide-order-handle"
              className="grid size-7 cursor-grab place-items-center rounded-sm border-0 bg-transparent text-fg-dim hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
              aria-label={t`Move ${name(id)}. Position ${index + 1} of ${ids.length}. Arrow up and down change it.`}
              onKeyDown={(event) => onKey(event, index)}
            >
              <Icon name="list" />
            </button>
            <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3">
              {renderRow(id)}
            </span>
          </li>
        ))}
      </ol>
      <span className="sr-only" aria-live="polite" data-testid="slide-order-status">
        {announcement}
      </span>
    </>
  );
}
