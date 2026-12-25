const pressed =
  "button, a, summary, [role=button], [role=menuitem], [role=option], [role=tab], [role=checkbox], [role=switch], [role=radio]";
const steered =
  "[role=menu], [role=listbox], [role=slider], [role=tablist], [role=radiogroup], [role=dialog], [role=alertdialog]";
const dialogs = "[role=menu], [role=dialog], [role=alertdialog]";

const inside = (target: EventTarget | null, selector: string) =>
  Boolean((target as Element | null)?.closest?.(selector));

let focusedByKeyboard: EventTarget | null = null;

const showsFocus = (target: EventTarget | null) =>
  Boolean((target as Element | null)?.matches?.(":focus-visible"));

globalThis.document?.addEventListener(
  "focusin",
  (event) => {
    focusedByKeyboard = showsFocus(event.target) ? event.target : null;
  },
  true,
);

export function controlOwnsKey(target: EventTarget | null, key: string): boolean {
  if (
    key.startsWith("Arrow") &&
    focusedByKeyboard === target &&
    inside(target, "[role=treegrid]")
  ) {
    return true;
  }
  if (key === "Enter") return inside(target, `${pressed}, ${dialogs}`);
  if (key === " ") return inside(target, pressed) && focusedByKeyboard === target;
  if (key === "ArrowUp" || key === "ArrowDown") {
    return inside(target, `${steered}, [data-arrow-list]`);
  }
  if (key.startsWith("Arrow")) return inside(target, steered);
  return inside(target, dialogs);
}
