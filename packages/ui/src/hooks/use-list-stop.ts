import { type FocusEvent, type KeyboardEvent, useLayoutEffect, useRef } from "react";

const item = "[data-list-item]";
const stop = `${item}[tabindex="0"]`;
const chosen = `${item}[aria-current="true"], ${item}[aria-pressed="true"]`;

const moves: Record<string, (at: number, last: number) => number> = {
  ArrowUp: (at) => Math.max(0, at - 1),
  ArrowDown: (at, last) => Math.min(last, at + 1),
  Home: () => 0,
  End: (_, last) => last,
};

function moveStop(root: HTMLElement, next: HTMLElement) {
  for (const held of root.querySelectorAll<HTMLElement>(stop)) {
    if (held !== next) held.tabIndex = -1;
  }
  next.tabIndex = 0;
}

export function useListStop<T extends HTMLElement>({
  followsChosen = false,
}: {
  followsChosen?: boolean;
} = {}) {
  const ref = useRef<T>(null);
  const visited = useRef(false);
  const wasChosen = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (root === null) return;
    const held = root.querySelector<HTMLElement>(stop);
    if (held !== null && visited.current && !followsChosen) return;
    const current = root.querySelector<HTMLElement>(chosen);
    const changed = followsChosen && current !== wasChosen.current;
    wasChosen.current = current;
    if (held !== null && followsChosen && !changed) return;
    const next = current ?? held ?? root.querySelector<HTMLElement>(item);
    if (next === null) return;
    moveStop(root, next);
    if (changed && current !== null && document.activeElement?.matches(item)) {
      if (root.contains(document.activeElement)) current.focus();
    }
  });

  const onFocus = (event: FocusEvent<T>) => {
    if (!event.target.matches(item)) return;
    visited.current = true;
    moveStop(event.currentTarget, event.target);
  };

  const onKeyDown = (event: KeyboardEvent<T>) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (followsChosen && event.key.startsWith("Arrow")) return;
    const move = moves[event.key];
    if (move === undefined || !(event.target as HTMLElement).matches(item)) return;
    event.preventDefault();
    event.stopPropagation();
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>(item)];
    const at = items.indexOf(event.target as HTMLElement);
    const next = items[move(at, items.length - 1)];
    next?.focus();
    if (followsChosen) next?.click();
  };

  return {
    ref,
    onFocus,
    onKeyDown,
    "data-arrow-list": followsChosen ? undefined : true,
  };
}
