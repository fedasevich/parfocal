import {
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
  useLayoutEffect,
  useRef,
} from "react";

const controls = "button:not(:disabled), input:not(:disabled)";
const nameOf = '[data-testid="layers-row-name"]';

const steps = {
  ArrowUp: -1,
  ArrowDown: 1,
  Home: Number.NEGATIVE_INFINITY,
  End: Number.POSITIVE_INFINITY,
};

const rowOf = (node: Element) => node.closest<HTMLElement>("[data-key]");

const nameIn = (row: Element | null) => row?.querySelector<HTMLElement>(nameOf) ?? null;

export function useTreeKeys({
  list,
  rows,
  show,
}: {
  list: RefObject<HTMLElement | null>;
  rows: readonly { key: string }[];
  show: (index: number) => void;
}) {
  const stop = useRef<HTMLElement | null>(null);
  const wanted = useRef<string | null>(null);

  const rowNamed = (key: string | undefined) =>
    [...(list.current?.querySelectorAll<HTMLElement>("[data-key]") ?? [])].find(
      (node) => node.dataset["key"] === key,
    ) ?? null;

  const settle = () => {
    const tree = list.current;
    if (tree === null) return;
    const all = [...tree.querySelectorAll<HTMLElement>(controls)];
    const kept = stop.current !== null && all.includes(stop.current) ? stop.current : null;
    stop.current = kept ?? nameIn(tree.querySelector("[data-selected]")) ?? nameIn(tree);
    for (const node of all) node.tabIndex = node === stop.current ? 0 : -1;
  };

  useLayoutEffect(() => {
    if (wanted.current !== null) {
      const name = nameIn(rowNamed(wanted.current));
      if (name !== null) {
        wanted.current = null;
        name.focus({ preventScroll: true });
      }
    }
    settle();
  });

  const onFocus = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.target) || !event.target.matches(controls)) return;
    stop.current = event.target;
    settle();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const from = event.target as HTMLElement;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (!event.currentTarget.contains(from)) return;
    const row = rowOf(from);
    if (row === null) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const inRow = [...row.querySelectorAll<HTMLElement>(controls)];
      const next = inRow[inRow.indexOf(from) + (event.key === "ArrowRight" ? 1 : -1)];
      event.preventDefault();
      event.stopPropagation();
      next?.focus();
      return;
    }
    const step = steps[event.key as keyof typeof steps];
    if (step === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const at = rows.findIndex((item) => item.key === row.dataset["key"]);
    const index = Math.min(rows.length - 1, Math.max(0, at + step));
    const key = rows[index]?.key;
    if (key === undefined) return;
    show(index);
    const name = nameIn(rowNamed(key));
    if (name === null) wanted.current = key;
    else name.focus({ preventScroll: true });
  };

  return { onFocus, onKeyDown };
}
