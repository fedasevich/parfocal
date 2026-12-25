const pressed =
  "button, a, summary, [role=button], [role=menuitem], [role=option], [role=tab], [role=checkbox], [role=switch], [role=radio]";
const steered =
  "[role=menu], [role=listbox], [role=slider], [role=tablist], [role=radiogroup], [role=dialog], [role=alertdialog]";
const dialogs = "[role=menu], [role=dialog], [role=alertdialog]";

const inside = (target: EventTarget | null, selector: string) =>
  target instanceof Element && target.closest(selector) !== null;

export function controlOwnsKey(target: EventTarget | null, key: string): boolean {
  if (key === "Enter") return inside(target, `${pressed}, ${dialogs}`);
  if (key === " ")
    return inside(target, pressed) && target instanceof Element && target.matches(":focus-visible");
  if (key.startsWith("Arrow")) return inside(target, steered);
  return inside(target, dialogs);
}
