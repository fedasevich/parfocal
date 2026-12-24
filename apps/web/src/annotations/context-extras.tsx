import { Button, type ButtonProps } from "@parfocal/ui/components/button";
import { cn } from "@parfocal/ui/lib/utils";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";
import { createPortal } from "react-dom";

type ExtrasSlot = {
  readonly node: HTMLElement | null;
  readonly place: (node: HTMLElement | null) => void;
};

const ExtrasContext = createContext<ExtrasSlot | null>(null);

export function ContextChip({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="context-chip"
      className={cn(
        "inline-flex min-h-6 items-center rounded-ctl border border-line bg-chrome-2 px-2 font-mono text-caption",
        className,
      )}
      {...props}
    />
  );
}

export function ContextToggle({
  pressed,
  ...props
}: Omit<ButtonProps, "variant" | "size"> & { pressed: boolean }) {
  return (
    <Button
      size="xs"
      variant={pressed ? "selected" : "secondary"}
      aria-pressed={pressed}
      {...props}
    />
  );
}

export function ContextExtrasHost({ children }: { children: ReactNode }) {
  const [node, place] = useState<HTMLElement | null>(null);
  const slot = useMemo(() => ({ node, place }), [node]);
  return <ExtrasContext.Provider value={slot}>{children}</ExtrasContext.Provider>;
}

export function ContextExtrasSlot() {
  const slot = useContext(ExtrasContext);
  if (slot === null) return null;
  return <span ref={slot.place} data-slot="context-extras" className="contents" />;
}

export function ContextExtra({ children }: { children: ReactNode }) {
  const slot = useContext(ExtrasContext);
  if (slot === null) return <>{children}</>;
  return slot.node ? createPortal(children, slot.node) : null;
}
