import { Children, Fragment, isValidElement, type ReactNode } from "react";

type BusyLayout = "idle" | "icon" | "cover";

function leadsWithIcon(children: ReactNode, iconTypes: readonly unknown[]): boolean {
  const first = Children.toArray(children)[0];
  if (!isValidElement<{ children?: ReactNode }>(first)) return false;
  if (first.type === Fragment) return leadsWithIcon(first.props.children, iconTypes);
  return first.type === "svg" || iconTypes.includes(first.type);
}

function busyLayout(
  busy: boolean,
  children: ReactNode,
  iconTypes: readonly unknown[],
): BusyLayout {
  if (!busy) return "idle";
  return leadsWithIcon(children, iconTypes) ? "icon" : "cover";
}

function pressWhileBusy<Event extends { preventDefault(): void }>(
  busy: boolean,
  onPress: ((event: Event) => void) | undefined,
): ((event: Event) => void) | undefined {
  if (!busy) return onPress;
  return (event) => event.preventDefault();
}

export { type BusyLayout, busyLayout, leadsWithIcon, pressWhileBusy };
